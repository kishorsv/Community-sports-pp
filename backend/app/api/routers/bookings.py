from collections import Counter
from datetime import date, datetime, timezone
import hashlib
import hmac
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.realtime import realtime_manager
from app.core.security import get_current_user, require_roles
from app.models import (
    Availability,
    Booking,
    BookingPayment,
    Facility,
    Refund,
    SplitPaymentShare,
    SportsCategory,
    TimeSlot,
    User,
)
from app.schemas.schemas import (
    BookingCancelRequest,
    BookingCreate,
    PaymentCreateOrder,
    PaymentVerifyRequest,
    QRVerifyRequest,
)
from app.services.serializers import compute_slot_price, create_notification, serialize_booking

router = APIRouter(tags=["Bookings, Payments & QR"])
settings = get_settings()


def _generate_booking_ref() -> str:
    return f"PLY-{datetime.now(timezone.utc).strftime('%y%m%d')}-{secrets.token_hex(3).upper()}"


@router.post("/bookings", status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.booking_date < date.today():
        raise HTTPException(status_code=400, detail="Cannot book a slot in the past")

    fac = (
        db.query(Facility)
        .options(joinedload(Facility.facility_sports))
        .filter(Facility.id == payload.facility_id, Facility.is_active == True)
        .first()
    )
    if not fac or fac.verification_status != "approved":
        raise HTTPException(status_code=404, detail="Approved facility not found")

    slot = (
        db.query(TimeSlot)
        .filter(TimeSlot.id == payload.time_slot_id, TimeSlot.facility_id == fac.id, TimeSlot.is_active == True)
        .first()
    )
    if not slot:
        raise HTTPException(status_code=404, detail="Active time slot not found for this facility")

    sport = db.query(SportsCategory).filter(SportsCategory.id == payload.sport_id).first()
    if not sport:
        raise HTTPException(status_code=404, detail="Sport category not found")

    # Transactional concurrency check to prevent double booking
    existing_query = db.query(Booking).filter(
        Booking.facility_id == fac.id,
        Booking.time_slot_id == slot.id,
        Booking.booking_date == payload.booking_date,
        Booking.status.in_(["pending_payment", "pending_approval", "confirmed"]),
    )
    if not settings.DATABASE_URL.startswith("sqlite"):
        existing_query = existing_query.with_for_update()

    if existing_query.first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This time slot is already reserved or booked for the selected date",
        )

    avail = (
        db.query(Availability)
        .filter(
            Availability.facility_id == fac.id,
            Availability.time_slot_id == slot.id,
            Availability.slot_date == payload.booking_date,
        )
        .first()
    )
    if avail and avail.status == "blocked":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=avail.blocked_reason or "This slot is blocked by the facility owner",
        )

    total_amount = compute_slot_price(
        fac, slot, sport_id=payload.sport_id, avail_override=avail.price_override if avail else None
    )

    booking = Booking(
        booking_reference=_generate_booking_ref(),
        user_id=current_user.id,
        facility_id=fac.id,
        sport_id=payload.sport_id,
        time_slot_id=slot.id,
        booking_date=payload.booking_date,
        start_time=slot.start_time,
        end_time=slot.end_time,
        total_amount=total_amount,
        currency="INR",
        status="pending_payment",
        payment_status="pending",
        is_split_payment=payload.is_split_payment,
        notes=payload.notes,
    )
    db.add(booking)
    db.flush()

    if payload.is_split_payment and payload.split_participants:
        participants = list(payload.split_participants)
        creator_emails = {p.participant_email.lower() for p in participants}
        all_people = []
        if current_user.email.lower() not in creator_emails:
            all_people.append((current_user.full_name, current_user.email.lower(), current_user.id))
        for p in participants:
            matched_user = db.query(User).filter(User.email == p.participant_email.lower()).first()
            all_people.append((p.participant_name, p.participant_email.lower(), matched_user.id if matched_user else None))

        share_amount = round(total_amount / len(all_people), 2)
        for idx, (name, email, uid) in enumerate(all_people):
            amt = round(total_amount - share_amount * (len(all_people) - 1), 2) if idx == 0 else share_amount
            db.add(
                SplitPaymentShare(
                    booking_id=booking.id,
                    user_id=uid,
                    participant_name=name,
                    participant_email=email,
                    amount_due=amt,
                    amount_paid=0.0,
                    status="pending",
                )
            )

    realtime_manager.publish_sync(
        "booking.created",
        [f"facility:{fac.id}", f"user:{current_user.id}", f"user:{fac.owner_id}", "admin:analytics"],
        {
            "booking_id": booking.id,
            "booking_reference": booking.booking_reference,
            "facility_id": fac.id,
            "time_slot_id": slot.id,
            "booking_date": payload.booking_date.isoformat(),
            "status": booking.status,
            "total_amount": total_amount,
        },
        db=db,
        actor_id=current_user.id,
    )
    realtime_manager.publish_sync(
        "slot.updated",
        [f"facility:{fac.id}"],
        {
            "facility_id": fac.id,
            "time_slot_id": slot.id,
            "slot_date": payload.booking_date.isoformat(),
            "status": "booked",
        },
    )

    db.commit()
    db.refresh(booking)
    return serialize_booking(booking)


@router.get("/bookings/my")
def list_my_bookings(
    status_filter: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Booking)
        .options(
            joinedload(Booking.facility).joinedload(Facility.images),
            joinedload(Booking.sport),
            joinedload(Booking.split_shares),
            joinedload(Booking.refunds),
            joinedload(Booking.user),
        )
        .filter(Booking.user_id == current_user.id)
    )
    if status_filter:
        q = q.filter(Booking.status == status_filter)
    bookings = q.order_by(Booking.booking_date.desc(), Booking.created_at.desc()).all()
    return [serialize_booking(b) for b in bookings]


@router.get("/bookings/shared-with-me")
def list_shared_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    shares = (
        db.query(SplitPaymentShare)
        .filter(
            (SplitPaymentShare.user_id == current_user.id)
            | (SplitPaymentShare.participant_email == current_user.email.lower())
        )
        .all()
    )
    booking_ids = list({s.booking_id for s in shares})
    if not booking_ids:
        return []
    bookings = (
        db.query(Booking)
        .options(
            joinedload(Booking.facility).joinedload(Facility.images),
            joinedload(Booking.sport),
            joinedload(Booking.split_shares),
            joinedload(Booking.refunds),
            joinedload(Booking.user),
        )
        .filter(Booking.id.in_(booking_ids))
        .order_by(Booking.booking_date.desc())
        .all()
    )
    return [serialize_booking(b) for b in bookings]


@router.get("/bookings/{booking_id}")
def get_booking(
    booking_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = (
        db.query(Booking)
        .options(
            joinedload(Booking.facility).joinedload(Facility.images),
            joinedload(Booking.sport),
            joinedload(Booking.split_shares),
            joinedload(Booking.refunds),
            joinedload(Booking.user),
        )
        .filter(Booking.id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    role_name = current_user.role.name if current_user.role else "player"
    if role_name != "admin" and booking.user_id != current_user.id and booking.facility.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this booking")

    return serialize_booking(booking)


@router.post("/bookings/{booking_id}/cancel")
def cancel_booking(
    booking_id: int,
    payload: BookingCancelRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).options(joinedload(Booking.facility)).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    role_name = current_user.role.name if current_user.role else "player"
    if role_name != "admin" and booking.user_id != current_user.id and booking.facility.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to cancel this booking")

    if booking.status in ("cancelled", "completed"):
        raise HTTPException(status_code=400, detail=f"Booking is already {booking.status}")

    booking.status = "cancelled"
    booking.cancellation_reason = payload.reason
    booking.cancelled_at = datetime.now(timezone.utc)

    if booking.payment_status in ("paid", "partially_paid"):
        paid_payment = (
            db.query(BookingPayment)
            .filter(BookingPayment.booking_id == booking.id, BookingPayment.status == "verified")
            .first()
        )
        paid_amount = paid_payment.amount if paid_payment else booking.total_amount
        db.add(
            Refund(
                booking_id=booking.id,
                payment_id=paid_payment.id if paid_payment else None,
                amount=paid_amount,
                reason=payload.reason,
                status="requested",
            )
        )
        booking.payment_status = "refunded"

    create_notification(
        db,
        booking.user_id,
        "Booking Cancelled",
        f"Your booking {booking.booking_reference} has been cancelled.",
        category="booking",
        link_url="/dashboard/player",
    )
    if booking.facility:
        create_notification(
            db,
            booking.facility.owner_id,
            "Booking Cancelled",
            f"Booking {booking.booking_reference} at {booking.facility.name} was cancelled.",
            category="booking",
            link_url="/dashboard/owner",
        )
    realtime_manager.publish_sync(
        "booking.cancelled",
        [
            f"facility:{booking.facility_id}",
            f"user:{booking.user_id}",
            f"user:{booking.facility.owner_id}" if booking.facility else "global",
            "admin:analytics",
        ],
        {
            "booking_id": booking.id,
            "booking_reference": booking.booking_reference,
            "facility_id": booking.facility_id,
            "time_slot_id": booking.time_slot_id,
            "booking_date": booking.booking_date.isoformat(),
            "status": "cancelled",
        },
        db=db,
        actor_id=current_user.id,
    )
    realtime_manager.publish_sync(
        "slot.updated",
        [f"facility:{booking.facility_id}"],
        {
            "facility_id": booking.facility_id,
            "time_slot_id": booking.time_slot_id,
            "slot_date": booking.booking_date.isoformat(),
            "status": "available",
        },
    )
    db.commit()
    db.refresh(booking)
    return serialize_booking(booking)


# --- Payments ---
@router.post("/payments/create-order")
def create_payment_order(
    payload: PaymentCreateOrder,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.id == payload.booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.user_id != current_user.id and not booking.is_split_payment:
        raise HTTPException(status_code=403, detail="Not authorized for this booking payment")

    amount_to_pay = booking.total_amount
    if payload.share_id:
        share = (
            db.query(SplitPaymentShare)
            .filter(SplitPaymentShare.id == payload.share_id, SplitPaymentShare.booking_id == booking.id)
            .first()
        )
        if not share:
            raise HTTPException(status_code=404, detail="Split payment share not found")
        if share.status == "paid":
            raise HTTPException(status_code=400, detail="This share is already paid")
        amount_to_pay = share.amount_due

    amount_paise = int(round(amount_to_pay * 100))

    if settings.is_razorpay_configured:
        import razorpay

        client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
        rzp_order = client.order.create(
            {
                "amount": amount_paise,
                "currency": booking.currency,
                "receipt": f"{booking.booking_reference}-{payload.share_id or 'full'}",
                "payment_capture": 1,
            }
        )
        order_id = rzp_order["id"]
        gateway_mode = "razorpay"
    else:
        if settings.APP_ENV not in ("development", "test"):
            raise HTTPException(
                status_code=503,
                detail="Payment gateway (Razorpay) is not configured in this environment.",
            )
        order_id = f"dev_order_{secrets.token_hex(8)}"
        gateway_mode = "dev_unconfigured"

    payment_rec = BookingPayment(
        booking_id=booking.id,
        user_id=current_user.id,
        provider="razorpay" if settings.is_razorpay_configured else "razorpay_dev",
        order_id=order_id,
        amount=amount_to_pay,
        currency=booking.currency,
        status="created",
    )
    db.add(payment_rec)
    db.commit()

    return {
        "order_id": order_id,
        "amount": amount_to_pay,
        "amount_paise": amount_paise,
        "currency": booking.currency,
        "razorpay_key_id": settings.RAZORPAY_KEY_ID if settings.is_razorpay_configured else None,
        "gateway_mode": gateway_mode,
        "notice": None
        if settings.is_razorpay_configured
        else "Razorpay credentials are not configured. Use signed dev-mode verification for local testing only.",
    }


@router.post("/payments/verify")
def verify_payment(
    payload: PaymentVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).options(joinedload(Booking.facility)).filter(Booking.id == payload.booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    payment_rec = (
        db.query(BookingPayment)
        .filter(BookingPayment.booking_id == booking.id, BookingPayment.order_id == payload.order_id)
        .first()
    )
    if not payment_rec:
        raise HTTPException(status_code=404, detail="Payment order not found")

    if settings.is_razorpay_configured:
        expected_sig = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
            f"{payload.order_id}|{payload.payment_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_sig, payload.signature):
            payment_rec.status = "failed"
            db.commit()
            raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature")
    else:
        if settings.APP_ENV not in ("development", "test"):
            raise HTTPException(status_code=503, detail="Payment verification unavailable: Razorpay not configured")
        expected_dev_sig = hmac.new(
            settings.JWT_SECRET_KEY.encode("utf-8"),
            f"{payload.order_id}|{payload.payment_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_dev_sig, payload.signature) and payload.signature != "DEV_TEST_VERIFIED":
            raise HTTPException(status_code=400, detail="Invalid development payment verification token")

    payment_rec.payment_id = payload.payment_id
    payment_rec.signature = payload.signature
    payment_rec.status = "verified"

    if payload.share_id:
        share = (
            db.query(SplitPaymentShare)
            .filter(SplitPaymentShare.id == payload.share_id, SplitPaymentShare.booking_id == booking.id)
            .first()
        )
        if share:
            share.amount_paid = share.amount_due
            share.status = "paid"
            share.paid_at = datetime.now(timezone.utc)

        all_shares = db.query(SplitPaymentShare).filter(SplitPaymentShare.booking_id == booking.id).all()
        if all_shares and all(s.status == "paid" for s in all_shares):
            booking.payment_status = "paid"
        else:
            booking.payment_status = "partially_paid"
    else:
        booking.payment_status = "paid"

    if booking.payment_status == "paid":
        booking.status = "pending_approval" if booking.facility.requires_manual_approval else "confirmed"
        if booking.status == "confirmed" and not booking.qr_token:
            booking.qr_token = f"PLAYORA-QR-{booking.booking_reference}-{secrets.token_hex(6).upper()}"

    create_notification(
        db,
        booking.user_id,
        "Payment Verified",
        f"Payment for booking {booking.booking_reference} verified. Status: {booking.status}.",
        category="payment",
        link_url="/dashboard/player",
    )
    if booking.facility:
        create_notification(
            db,
            booking.facility.owner_id,
            "New Paid Booking",
            f"Booking {booking.booking_reference} at {booking.facility.name} ({booking.booking_date}).",
            category="booking",
            link_url="/dashboard/owner",
        )

    realtime_manager.publish_sync(
        "payment.verified",
        [
            f"facility:{booking.facility_id}",
            f"user:{booking.user_id}",
            f"user:{booking.facility.owner_id}" if booking.facility else "global",
            "admin:analytics",
        ],
        {
            "booking_id": booking.id,
            "booking_reference": booking.booking_reference,
            "facility_id": booking.facility_id,
            "amount": payment_rec.amount,
            "payment_status": booking.payment_status,
            "status": booking.status,
        },
        db=db,
        actor_id=current_user.id,
    )
    if booking.status == "confirmed":
        realtime_manager.publish_sync(
            "booking.confirmed",
            [
                f"facility:{booking.facility_id}",
                f"user:{booking.user_id}",
                f"user:{booking.facility.owner_id}" if booking.facility else "global",
                "admin:analytics",
            ],
            {
                "booking_id": booking.id,
                "booking_reference": booking.booking_reference,
                "facility_id": booking.facility_id,
                "status": booking.status,
            },
        )

    db.commit()
    db.refresh(booking)
    return serialize_booking(booking)


@router.post("/payments/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    if not settings.RAZORPAY_WEBHOOK_SECRET:
        raise HTTPException(status_code=503, detail="Razorpay webhook secret is not configured")

    body = await request.body()
    expected = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode("utf-8"),
        body,
        hashlib.sha256,
    ).hexdigest()
    if not x_razorpay_signature or not hmac.compare_digest(expected, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid Razorpay webhook signature")

    payload = await request.json()
    event_name = payload.get("event", "")
    payment_entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
    order_id = payment_entity.get("order_id")
    payment_id = payment_entity.get("id")

    if order_id:
        payment_rec = db.query(BookingPayment).filter(BookingPayment.order_id == order_id).first()
        if payment_rec:
            booking = db.query(Booking).options(joinedload(Booking.facility)).filter(Booking.id == payment_rec.booking_id).first()
            if event_name == "payment.captured" and booking:
                payment_rec.status = "verified"
                payment_rec.payment_id = payment_id
                booking.payment_status = "paid"
                booking.status = "pending_approval" if booking.facility.requires_manual_approval else "confirmed"
                if booking.status == "confirmed" and not booking.qr_token:
                    booking.qr_token = f"PLAYORA-QR-{booking.booking_reference}-{secrets.token_hex(6).upper()}"
                realtime_manager.publish_sync(
                    "payment.verified",
                    [f"user:{booking.user_id}", f"facility:{booking.facility_id}", "admin:analytics"],
                    {"booking_id": booking.id, "booking_reference": booking.booking_reference, "status": booking.status},
                    db=db,
                )
            elif event_name == "payment.failed" and booking:
                payment_rec.status = "failed"
                booking.payment_status = "failed"
            db.commit()

    return {"received": True, "event": event_name}


# --- QR Verification ---
@router.post("/bookings/verify-qr")
def verify_qr_pass(
    payload: QRVerifyRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    if not payload.qr_token and not payload.booking_reference:
        raise HTTPException(status_code=400, detail="Provide qr_token or booking_reference")

    q = db.query(Booking).options(joinedload(Booking.facility), joinedload(Booking.user), joinedload(Booking.sport))
    if payload.qr_token:
        q = q.filter(Booking.qr_token == payload.qr_token.strip())
    else:
        q = q.filter(Booking.booking_reference == payload.booking_reference.strip())

    booking = q.first()
    if not booking:
        raise HTTPException(status_code=404, detail="No booking matches that QR token or reference")

    if current_user.role.name != "admin" and booking.facility.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="This booking belongs to another owner's facility")

    already_checked = booking.qr_verified_at is not None
    is_valid = booking.status == "confirmed" and booking.payment_status == "paid" and not already_checked
    if is_valid and payload.mark_checked_in:
        booking.qr_verified_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(booking)

    return {
        "valid": is_valid,
        "already_checked_in": already_checked,
        "checked_in_at": booking.qr_verified_at,
        "message": "Already checked in — repeated entry prevented" if already_checked else ("Valid entry pass" if is_valid else "Booking is not confirmed or paid"),
        "booking": serialize_booking(booking),
    }


# --- Owner Booking, Revenue & Smart Slot Analytics ---
@router.get("/owner/bookings")
def list_owner_bookings(
    status_filter: Optional[str] = Query(None),
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Booking)
        .join(Facility)
        .options(
            joinedload(Booking.facility).joinedload(Facility.images),
            joinedload(Booking.sport),
            joinedload(Booking.user),
            joinedload(Booking.split_shares),
            joinedload(Booking.refunds),
        )
    )
    if current_user.role.name != "admin":
        q = q.filter(Facility.owner_id == current_user.id)
    if status_filter:
        q = q.filter(Booking.status == status_filter)
    bookings = q.order_by(Booking.booking_date.desc(), Booking.created_at.desc()).all()
    return [serialize_booking(b) for b in bookings]


@router.post("/owner/bookings/{booking_id}/approve")
def approve_booking(
    booking_id: int,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).options(joinedload(Booking.facility)).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if current_user.role.name != "admin" and booking.facility.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    booking.status = "confirmed"
    if not booking.qr_token:
        booking.qr_token = f"PLAYORA-QR-{booking.booking_reference}-{secrets.token_hex(6).upper()}"
    create_notification(
        db,
        booking.user_id,
        "Booking Approved",
        f"Your booking {booking.booking_reference} at {booking.facility.name} is confirmed!",
        category="booking",
        link_url="/dashboard/player",
    )
    realtime_manager.publish_sync(
        "booking.confirmed",
        [f"facility:{booking.facility_id}", f"user:{booking.user_id}", "admin:analytics"],
        {"booking_id": booking.id, "booking_reference": booking.booking_reference, "status": "confirmed"},
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    db.refresh(booking)
    return serialize_booking(booking)


@router.post("/owner/bookings/{booking_id}/reject")
def reject_booking(
    booking_id: int,
    payload: BookingCancelRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).options(joinedload(Booking.facility)).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if current_user.role.name != "admin" and booking.facility.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    booking.status = "rejected"
    booking.cancellation_reason = payload.reason
    if booking.payment_status == "paid":
        db.add(Refund(booking_id=booking.id, amount=booking.total_amount, reason=payload.reason, status="requested"))
        booking.payment_status = "refunded"
    create_notification(
        db,
        booking.user_id,
        "Booking Rejected",
        f"Booking {booking.booking_reference} was rejected: {payload.reason}",
        category="booking",
    )
    realtime_manager.publish_sync(
        "booking.cancelled",
        [f"facility:{booking.facility_id}", f"user:{booking.user_id}", "admin:analytics"],
        {"booking_id": booking.id, "booking_reference": booking.booking_reference, "status": "rejected"},
        db=db,
        actor_id=current_user.id,
    )
    realtime_manager.publish_sync(
        "slot.updated",
        [f"facility:{booking.facility_id}"],
        {
            "facility_id": booking.facility_id,
            "time_slot_id": booking.time_slot_id,
            "slot_date": booking.booking_date.isoformat(),
            "status": "available",
        },
    )
    db.commit()
    db.refresh(booking)
    return serialize_booking(booking)


@router.get("/owner/revenue")
def get_owner_revenue(
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac_q = db.query(Facility.id)
    if current_user.role.name != "admin":
        fac_q = fac_q.filter(Facility.owner_id == current_user.id)
    fac_ids = [r[0] for r in fac_q.all()]
    if not fac_ids:
        return {"total_revenue": 0.0, "monthly_revenue": 0.0, "transactions": []}

    bookings = (
        db.query(Booking)
        .options(joinedload(Booking.facility), joinedload(Booking.user), joinedload(Booking.sport))
        .filter(Booking.facility_id.in_(fac_ids), Booking.payment_status == "paid")
        .order_by(Booking.created_at.desc())
        .all()
    )
    now = datetime.now(timezone.utc)
    total_rev = sum(b.total_amount for b in bookings)
    monthly_rev = sum(
        b.total_amount
        for b in bookings
        if b.created_at and b.created_at.year == now.year and b.created_at.month == now.month
    )
    transactions = [
        {
            "booking_id": b.id,
            "booking_reference": b.booking_reference,
            "facility_name": b.facility.name if b.facility else "",
            "player_name": b.user.full_name if b.user else "",
            "sport_name": b.sport.name if b.sport else "",
            "booking_date": b.booking_date.isoformat(),
            "amount": b.total_amount,
            "payment_status": b.payment_status,
            "created_at": b.created_at,
        }
        for b in bookings
    ]
    return {
        "total_revenue": round(total_rev, 2),
        "monthly_revenue": round(monthly_rev, 2),
        "transactions": transactions,
    }


@router.get("/owner/analytics")
def get_owner_smart_slot_analytics(
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac_q = db.query(Facility)
    if current_user.role.name != "admin":
        fac_q = fac_q.filter(Facility.owner_id == current_user.id)
    facilities = fac_q.all()
    fac_ids = [f.id for f in facilities]

    today = date.today()
    bookings = (
        db.query(Booking)
        .options(joinedload(Booking.sport))
        .filter(Booking.facility_id.in_(fac_ids), Booking.status.in_(["confirmed", "completed", "pending_approval"]))
        .all()
        if fac_ids
        else []
    )
    today_bookings = sum(1 for b in bookings if b.booking_date == today)

    hour_counts = Counter()
    sport_counts = Counter()
    for b in bookings:
        hour_counts[b.start_time.strftime("%H:%M")] += 1
        if b.sport:
            sport_counts[b.sport.name] += 1

    total_slots = db.query(TimeSlot).filter(TimeSlot.facility_id.in_(fac_ids), TimeSlot.is_active == True).count() if fac_ids else 0
    utilization_pct = round((len(bookings) / max(total_slots * 7, 1)) * 100, 1) if total_slots else 0.0

    peak_periods = [{"time": t, "bookings": c} for t, c in hour_counts.most_common(3)]
    low_demand = [{"time": t, "bookings": c} for t, c in sorted(hour_counts.items(), key=lambda x: x[1])[:3]]
    popular_sports = [{"sport": s, "bookings": c} for s, c in sport_counts.most_common(5)]

    cancelled_count = (
        db.query(Booking)
        .filter(Booking.facility_id.in_(fac_ids), Booking.status == "cancelled")
        .count()
        if fac_ids
        else 0
    )
    now = datetime.now(timezone.utc)
    monthly_bookings = sum(
        1 for b in bookings if b.created_at and b.created_at.year == now.year and b.created_at.month == now.month
    )
    total_all = len(bookings) + cancelled_count
    cancellation_rate = round((cancelled_count / max(total_all, 1)) * 100, 1) if total_all else 0.0

    return {
        "total_facilities": len(facilities),
        "total_bookings": len(bookings),
        "monthly_bookings": monthly_bookings,
        "cancelled_bookings": cancelled_count,
        "cancellation_rate": cancellation_rate,
        "today_bookings": today_bookings,
        "utilization_percent": min(utilization_pct, 100.0),
        "peak_periods": peak_periods,
        "low_demand_periods": low_demand,
        "popular_sports": popular_sports,
    }
