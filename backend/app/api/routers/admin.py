from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import require_roles
from app.models import (
    AdminLog,
    Booking,
    BookingPayment,
    Complaint,
    Facility,
    FacilityAmenity,
    FacilitySport,
    Role,
    SiteMedia,
    User,
)
from app.schemas.schemas import AdminComplaintResolve, AdminFacilityVerify, AdminUserAction, SiteMediaUpsert
from app.services.serializers import create_notification, serialize_booking, serialize_facility, serialize_user

router = APIRouter(prefix="/admin", tags=["Admin Portal"])


def _log_admin(db: Session, admin_id: int, action: str, target_type: str, target_id: int | None, details: dict | None = None):
    db.add(AdminLog(admin_id=admin_id, action=action, target_type=target_type, target_id=target_id, details=details))


@router.get("/overview")
def admin_overview(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    total_users = db.query(User).count()
    owner_role = db.query(Role).filter(Role.name == "owner").first()
    total_owners = db.query(User).filter(User.role_id == owner_role.id).count() if owner_role else 0
    total_facilities = db.query(Facility).count()
    pending_facilities = db.query(Facility).filter(Facility.verification_status == "pending").count()
    total_bookings = db.query(Booking).count()
    paid_bookings = db.query(Booking).filter(Booking.payment_status == "paid").all()
    total_revenue = round(sum(b.total_amount for b in paid_bookings), 2)
    open_complaints = db.query(Complaint).filter(Complaint.status.in_(["open", "in_review"])).count()

    return {
        "total_users": total_users,
        "total_owners": total_owners,
        "total_facilities": total_facilities,
        "pending_facilities": pending_facilities,
        "total_bookings": total_bookings,
        "total_revenue": total_revenue,
        "open_complaints": open_complaints,
    }


@router.get("/facilities")
def admin_list_facilities(
    status_filter: str | None = Query(None),
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    q = db.query(Facility).options(
        joinedload(Facility.images),
        joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
        joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
        joinedload(Facility.operating_hours),
        joinedload(Facility.owner),
    )
    if status_filter:
        q = q.filter(Facility.verification_status == status_filter)
    return [serialize_facility(f) for f in q.order_by(Facility.created_at.desc()).all()]


@router.post("/facilities/{facility_id}/verify")
def admin_verify_facility(
    facility_id: int,
    payload: AdminFacilityVerify,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")

    fac.verification_status = payload.status
    fac.rejection_reason = payload.rejection_reason if payload.status == "rejected" else None
    _log_admin(db, current_user.id, f"facility_{payload.status}", "facility", fac.id, {"reason": payload.rejection_reason})
    create_notification(
        db,
        fac.owner_id,
        f"Facility {payload.status.title()}",
        f"Your facility '{fac.name}' has been {payload.status} by platform administration.",
        category="system",
        link_url=f"/facilities/{fac.id}" if payload.status == "approved" else "/dashboard/owner",
    )
    if payload.status == "approved":
        from app.services.notifications import notify_new_club_opening
        notify_new_club_opening(db, fac, approved=True)
    db.commit()
    return {"message": f"Facility {payload.status}", "facility_id": fac.id, "verification_status": fac.verification_status}


@router.get("/users")
def admin_list_users(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    users = db.query(User).options(joinedload(User.role)).order_by(User.created_at.desc()).all()
    return [serialize_user(u) for u in users]


@router.post("/users/{user_id}/suspend")
def admin_suspend_user(
    user_id: int,
    payload: AdminUserAction,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot suspend your own admin account")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_suspended = payload.is_suspended
    _log_admin(
        db,
        current_user.id,
        "user_suspended" if payload.is_suspended else "user_unsuspended",
        "user",
        user.id,
        {"reason": payload.reason},
    )
    db.commit()
    return {"message": "User status updated", "user_id": user.id, "is_suspended": user.is_suspended}


@router.get("/bookings")
def admin_list_bookings(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    bookings = (
        db.query(Booking)
        .options(
            joinedload(Booking.facility).joinedload(Facility.images),
            joinedload(Booking.sport),
            joinedload(Booking.user),
            joinedload(Booking.split_shares),
            joinedload(Booking.refunds),
        )
        .order_by(Booking.created_at.desc())
        .limit(100)
        .all()
    )
    return [serialize_booking(b) for b in bookings]


@router.get("/payments")
def admin_list_payments(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    payments = db.query(BookingPayment).order_by(BookingPayment.created_at.desc()).limit(100).all()
    return [
        {
            "id": p.id,
            "booking_id": p.booking_id,
            "provider": p.provider,
            "order_id": p.order_id,
            "payment_id": p.payment_id,
            "amount": p.amount,
            "currency": p.currency,
            "status": p.status,
            "created_at": p.created_at,
        }
        for p in payments
    ]


@router.get("/complaints")
def admin_list_complaints(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    items = db.query(Complaint).options(joinedload(Complaint.user)).order_by(Complaint.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "user_id": c.user_id,
            "user_name": c.user.full_name if c.user else "",
            "user_email": c.user.email if c.user else "",
            "facility_id": c.facility_id,
            "booking_id": c.booking_id,
            "subject": c.subject,
            "description": c.description,
            "status": c.status,
            "admin_resolution": c.admin_resolution,
            "created_at": c.created_at,
        }
        for c in items
    ]


@router.post("/complaints/{complaint_id}/resolve")
def admin_resolve_complaint(
    complaint_id: int,
    payload: AdminComplaintResolve,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    comp = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="Complaint not found")
    comp.status = payload.status
    comp.admin_resolution = payload.admin_resolution
    _log_admin(db, current_user.id, f"complaint_{payload.status}", "complaint", comp.id, {"resolution": payload.admin_resolution})
    create_notification(
        db,
        comp.user_id,
        "Complaint Updated",
        f"Your complaint '{comp.subject}' is now {payload.status}.",
        category="system",
    )
    db.commit()
    return {"message": "Complaint updated", "status": comp.status}


@router.get("/logs")
def admin_list_logs(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    logs = db.query(AdminLog).options(joinedload(AdminLog.admin)).order_by(AdminLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "admin_name": l.admin.full_name if l.admin else "System",
            "action": l.action,
            "target_type": l.target_type,
            "target_id": l.target_id,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in logs
    ]


# --- Admin Site Media & Banner Management ---
@router.get("/media")
def admin_list_media(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    items = db.query(SiteMedia).order_by(SiteMedia.display_order.asc(), SiteMedia.id.asc()).all()
    return [
        {
            "id": m.id,
            "section_key": m.section_key,
            "title": m.title,
            "image_url": m.image_url,
            "alt_text": m.alt_text,
            "is_active": m.is_active,
            "display_order": m.display_order,
        }
        for m in items
    ]


@router.post("/media")
def admin_upsert_media(
    payload: SiteMediaUpsert,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    item = db.query(SiteMedia).filter(SiteMedia.section_key == payload.section_key.strip()).first()
    if item:
        item.title = payload.title.strip()
        item.image_url = payload.image_url.strip()
        item.alt_text = payload.alt_text
        item.is_active = payload.is_active
        item.display_order = payload.display_order
    else:
        item = SiteMedia(
            section_key=payload.section_key.strip(),
            title=payload.title.strip(),
            image_url=payload.image_url.strip(),
            alt_text=payload.alt_text,
            is_active=payload.is_active,
            display_order=payload.display_order,
        )
        db.add(item)
    _log_admin(db, current_user.id, "site_media_upserted", "site_media", item.id, {"section_key": item.section_key})
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "section_key": item.section_key,
        "title": item.title,
        "image_url": item.image_url,
        "alt_text": item.alt_text,
        "is_active": item.is_active,
    }


@router.delete("/media/{media_id}")
def admin_delete_media(
    media_id: int,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    item = db.query(SiteMedia).filter(SiteMedia.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")
    db.delete(item)
    _log_admin(db, current_user.id, "site_media_deleted", "site_media", media_id)
    db.commit()
    return {"message": "Media deleted"}
