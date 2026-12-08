from datetime import date
from sqlalchemy.orm import Session
from app.models import Booking, Facility, Notification, User


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role.name if user.role else "player",
        "is_verified": user.is_verified,
        "is_active": user.is_active,
        "is_suspended": user.is_suspended,
        "avatar_url": user.avatar_url,
        "created_at": user.created_at,
    }


def compute_slot_price(facility: Facility, slot, sport_id: int | None = None, avail_override: float | None = None) -> float:
    if avail_override is not None:
        return round(float(avail_override), 2)
    if slot.custom_price is not None:
        return round(float(slot.custom_price), 2)
    base = float(facility.base_price_per_hour)
    if sport_id:
        for fs in facility.facility_sports:
            if fs.sport_id == sport_id and fs.hourly_price_override is not None:
                base = float(fs.hourly_price_override)
                break
    return round(base * float(slot.price_multiplier or 1.0), 2)


def serialize_facility(facility: Facility, is_favourite: bool = False) -> dict:
    primary_img = None
    images = []
    for img in facility.images:
        item = {
            "id": img.id,
            "image_url": img.image_url,
            "caption": img.caption,
            "is_primary": img.is_primary,
        }
        images.append(item)
        if img.is_primary and primary_img is None:
            primary_img = img.image_url
    if primary_img is None and images:
        primary_img = images[0]["image_url"]

    sports = [
        {
            "id": fs.sport.id,
            "name": fs.sport.name,
            "slug": fs.sport.slug,
            "icon": fs.sport.icon,
            "hourly_price": fs.hourly_price_override or facility.base_price_per_hour,
        }
        for fs in facility.facility_sports
        if fs.sport
    ]
    amenities = [
        {
            "id": fa.amenity.id,
            "name": fa.amenity.name,
            "icon": fa.amenity.icon,
        }
        for fa in facility.facility_amenities
        if fa.amenity
    ]
    hours = sorted(
        [
            {
                "id": oh.id,
                "day_of_week": oh.day_of_week,
                "open_time": oh.open_time.strftime("%H:%M"),
                "close_time": oh.close_time.strftime("%H:%M"),
                "is_closed": oh.is_closed,
            }
            for oh in facility.operating_hours
        ],
        key=lambda x: x["day_of_week"],
    )
    return {
        "id": facility.id,
        "owner_id": facility.owner_id,
        "owner_name": facility.owner.full_name if facility.owner else None,
        "name": facility.name,
        "slug": facility.slug,
        "description": facility.description,
        "address": facility.address,
        "city": facility.city,
        "state": facility.state,
        "postal_code": facility.postal_code,
        "latitude": facility.latitude,
        "longitude": facility.longitude,
        "base_price_per_hour": facility.base_price_per_hour,
        "requires_manual_approval": facility.requires_manual_approval,
        "verification_status": facility.verification_status,
        "rejection_reason": facility.rejection_reason,
        "is_active": facility.is_active,
        "is_featured": facility.is_featured,
        "timezone": facility.timezone,
        "average_rating": round(float(facility.average_rating or 0.0), 2),
        "total_reviews": facility.total_reviews or 0,
        "primary_image": primary_img,
        "images": images,
        "sports": sports,
        "amenities": amenities,
        "operating_hours": hours,
        "is_favourite": is_favourite,
        "created_at": facility.created_at,
    }


def serialize_booking(booking: Booking) -> dict:
    primary_img = None
    if booking.facility and booking.facility.images:
        for img in booking.facility.images:
            if img.is_primary:
                primary_img = img.image_url
                break
        if not primary_img:
            primary_img = booking.facility.images[0].image_url

    return {
        "id": booking.id,
        "booking_reference": booking.booking_reference,
        "user_id": booking.user_id,
        "player_name": booking.user.full_name if booking.user else None,
        "player_email": booking.user.email if booking.user else None,
        "facility_id": booking.facility_id,
        "facility_name": booking.facility.name if booking.facility else None,
        "facility_city": booking.facility.city if booking.facility else None,
        "facility_address": booking.facility.address if booking.facility else None,
        "facility_image": primary_img,
        "sport_id": booking.sport_id,
        "sport_name": booking.sport.name if booking.sport else None,
        "time_slot_id": booking.time_slot_id,
        "booking_date": booking.booking_date.isoformat(),
        "start_time": booking.start_time.strftime("%H:%M"),
        "end_time": booking.end_time.strftime("%H:%M"),
        "total_amount": booking.total_amount,
        "currency": booking.currency,
        "status": booking.status,
        "payment_status": booking.payment_status,
        "is_split_payment": booking.is_split_payment,
        "qr_token": booking.qr_token,
        "qr_verified_at": booking.qr_verified_at,
        "cancellation_reason": booking.cancellation_reason,
        "cancelled_at": booking.cancelled_at,
        "notes": booking.notes,
        "created_at": booking.created_at,
        "split_shares": [
            {
                "id": s.id,
                "participant_name": s.participant_name,
                "participant_email": s.participant_email,
                "amount_due": s.amount_due,
                "amount_paid": s.amount_paid,
                "status": s.status,
                "paid_at": s.paid_at,
            }
            for s in booking.split_shares
        ],
        "refunds": [
            {
                "id": r.id,
                "amount": r.amount,
                "reason": r.reason,
                "status": r.status,
                "created_at": r.created_at,
            }
            for r in booking.refunds
        ],
    }


def create_notification(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    category: str = "general",
    link_url: str | None = None,
) -> Notification:
    from app.core.realtime import realtime_manager

    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        category=category,
        link_url=link_url,
    )
    db.add(notif)
    realtime_manager.publish_sync(
        "notification.created",
        [f"user:{user_id}"],
        {"title": title, "message": message, "category": category, "link_url": link_url},
    )
    return notif
