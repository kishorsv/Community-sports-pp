from datetime import date, time
import os
import re
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.realtime import realtime_manager
from app.core.security import get_current_user, get_optional_user, require_roles
from app.models import (
    Amenity,
    Availability,
    Booking,
    Facility,
    FacilityAmenity,
    FacilityImage,
    FacilitySport,
    Favourite,
    OperatingHour,
    PlayerProfile,
    Review,
    SiteMedia,
    SportsCategory,
    TimeSlot,
    User,
)
from app.schemas.schemas import (
    AvailabilityBlockRequest,
    FacilityCreate,
    FacilityUpdate,
    TimeSlotCreate,
)
from app.services.serializers import compute_slot_price, serialize_facility

router = APIRouter(tags=["Facilities & Discovery"])
settings = get_settings()


def _slugify(text: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return f"{base}-{secrets.token_hex(3)}"


@router.get("/public/stats")
def get_public_stats(db: Session = Depends(get_db)):
    total_facilities = db.query(Facility).filter(Facility.verification_status == "approved", Facility.is_active == True).count()
    total_players = db.query(User).filter(User.is_active == True).count()
    total_bookings = db.query(Booking).count()
    total_cities = db.query(func.count(func.distinct(Facility.city))).filter(Facility.verification_status == "approved").scalar() or 0
    avg_rating = db.query(func.avg(Review.rating)).scalar()

    recent_reviews = (
        db.query(Review)
        .options(joinedload(Review.user), joinedload(Review.facility))
        .order_by(Review.created_at.desc())
        .limit(3)
        .all()
    )
    testimonials = [
        {
            "id": r.id,
            "author": r.user.full_name if r.user else "Verified Player",
            "facility_name": r.facility.name if r.facility else "",
            "city": r.facility.city if r.facility else "",
            "rating": r.rating,
            "comment": r.comment,
            "is_verified_booking": r.is_verified_booking,
            "created_at": r.created_at,
        }
        for r in recent_reviews
    ]

    return {
        "total_facilities": total_facilities,
        "total_users": total_players,
        "total_bookings": total_bookings,
        "total_cities": total_cities,
        "average_rating": round(float(avg_rating), 2) if avg_rating else None,
        "testimonials": testimonials,
        "integrations": {
            "google_maps_configured": settings.is_maps_configured,
            "razorpay_configured": settings.is_razorpay_configured,
            "gemini_configured": settings.is_gemini_configured,
        },
    }


@router.get("/sports")
def list_sports(db: Session = Depends(get_db)):
    items = db.query(SportsCategory).order_by(SportsCategory.name.asc()).all()
    return [
        {"id": s.id, "name": s.name, "slug": s.slug, "icon": s.icon, "description": s.description}
        for s in items
    ]


@router.get("/amenities")
def list_amenities(db: Session = Depends(get_db)):
    items = db.query(Amenity).order_by(Amenity.name.asc()).all()
    return [{"id": a.id, "name": a.name, "icon": a.icon} for a in items]


@router.get("/media")
def list_public_site_media(db: Session = Depends(get_db)):
    items = (
        db.query(SiteMedia)
        .filter(SiteMedia.is_active == True)
        .order_by(SiteMedia.display_order.asc(), SiteMedia.id.asc())
        .all()
    )
    return [
        {
            "id": m.id,
            "section_key": m.section_key,
            "title": m.title,
            "image_url": m.image_url,
            "alt_text": m.alt_text,
            "is_active": m.is_active,
        }
        for m in items
    ]


@router.get("/facilities")
def list_facilities(
    location: Optional[str] = Query(None),
    sport: Optional[str] = Query(None),
    min_price: Optional[float] = Query(None, ge=0),
    max_price: Optional[float] = Query(None, ge=0),
    available_date: Optional[date] = Query(None),
    featured: Optional[bool] = Query(None),
    sort_by: str = Query("rating", pattern="^(rating|price_asc|price_desc|newest)$"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    query = (
        db.query(Facility)
        .options(
            joinedload(Facility.images),
            joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Facility.operating_hours),
            joinedload(Facility.owner),
        )
        .filter(Facility.verification_status == "approved", Facility.is_active == True)
    )

    if location:
        like_term = f"%{location.strip()}%"
        query = query.filter((Facility.city.ilike(like_term)) | (Facility.address.ilike(like_term)) | (Facility.name.ilike(like_term)))
    if min_price is not None:
        query = query.filter(Facility.base_price_per_hour >= min_price)
    if max_price is not None:
        query = query.filter(Facility.base_price_per_hour <= max_price)
    if featured is not None:
        query = query.filter(Facility.is_featured == featured)

    if sport:
        query = query.join(FacilitySport).join(SportsCategory).filter(
            (SportsCategory.slug == sport.lower()) | (SportsCategory.name.ilike(f"%{sport}%"))
        )

    if sort_by == "price_asc":
        query = query.order_by(Facility.base_price_per_hour.asc())
    elif sort_by == "price_desc":
        query = query.order_by(Facility.base_price_per_hour.desc())
    elif sort_by == "newest":
        query = query.order_by(Facility.created_at.desc())
    else:
        query = query.order_by(Facility.average_rating.desc(), Facility.total_reviews.desc())

    facilities = query.distinct().all()

    fav_ids = set()
    if current_user:
        fav_ids = {f.facility_id for f in db.query(Favourite).filter(Favourite.user_id == current_user.id).all()}

    results = []
    for fac in facilities:
        if available_date:
            # Check if at least one active slot is unbooked & unblocked for that date
            slots = db.query(TimeSlot).filter(TimeSlot.facility_id == fac.id, TimeSlot.is_active == True).all()
            if not slots:
                continue
            booked_ids = {
                b.time_slot_id
                for b in db.query(Booking)
                .filter(
                    Booking.facility_id == fac.id,
                    Booking.booking_date == available_date,
                    Booking.status.in_(["pending_payment", "pending_approval", "confirmed"]),
                )
                .all()
            }
            blocked_ids = {
                a.time_slot_id
                for a in db.query(Availability)
                .filter(
                    Availability.facility_id == fac.id,
                    Availability.slot_date == available_date,
                    Availability.status == "blocked",
                )
                .all()
            }
            if all((s.id in booked_ids or s.id in blocked_ids) for s in slots):
                continue
        results.append(serialize_facility(fac, is_favourite=(fac.id in fav_ids)))

    return results


@router.get("/facilities/{facility_id}")
def get_facility_detail(
    facility_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    fac = (
        db.query(Facility)
        .options(
            joinedload(Facility.images),
            joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Facility.operating_hours),
            joinedload(Facility.owner),
        )
        .filter(Facility.id == facility_id)
        .first()
    )
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")

    # Track recently viewed for players
    if current_user and current_user.player_profile:
        recent = list(current_user.player_profile.recently_viewed_facility_ids or [])
        if facility_id in recent:
            recent.remove(facility_id)
        recent.insert(0, facility_id)
        current_user.player_profile.recently_viewed_facility_ids = recent[:8]
        db.commit()

    is_fav = False
    if current_user:
        is_fav = (
            db.query(Favourite)
            .filter(Favourite.user_id == current_user.id, Favourite.facility_id == facility_id)
            .first()
            is not None
        )

    reviews = (
        db.query(Review)
        .options(joinedload(Review.user))
        .filter(Review.facility_id == facility_id)
        .order_by(Review.created_at.desc())
        .all()
    )
    data = serialize_facility(fac, is_favourite=is_fav)
    data["reviews"] = [
        {
            "id": r.id,
            "user_id": r.user_id,
            "user_name": r.user.full_name if r.user else "Player",
            "rating": r.rating,
            "comment": r.comment,
            "is_verified_booking": r.is_verified_booking,
            "created_at": r.created_at,
        }
        for r in reviews
    ]
    return data


@router.get("/facilities/{facility_id}/availability")
def get_facility_availability(
    facility_id: int,
    slot_date: date = Query(...),
    sport_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    fac = (
        db.query(Facility)
        .options(joinedload(Facility.facility_sports))
        .filter(Facility.id == facility_id)
        .first()
    )
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")

    slots_q = db.query(TimeSlot).filter(TimeSlot.facility_id == facility_id, TimeSlot.is_active == True)
    slots = slots_q.order_by(TimeSlot.start_time.asc()).all()

    booked_slot_ids = {
        b.time_slot_id
        for b in db.query(Booking)
        .filter(
            Booking.facility_id == facility_id,
            Booking.booking_date == slot_date,
            Booking.status.in_(["pending_payment", "pending_approval", "confirmed"]),
        )
        .all()
    }
    avail_map = {
        a.time_slot_id: a
        for a in db.query(Availability)
        .filter(Availability.facility_id == facility_id, Availability.slot_date == slot_date)
        .all()
    }

    items = []
    for s in slots:
        av = avail_map.get(s.id)
        if s.id in booked_slot_ids:
            slot_status = "booked"
        elif av and av.status == "blocked":
            slot_status = "blocked"
        else:
            slot_status = "available"

        price = compute_slot_price(fac, s, sport_id=sport_id, avail_override=av.price_override if av else None)
        items.append({
            "time_slot_id": s.id,
            "start_time": s.start_time.strftime("%H:%M"),
            "end_time": s.end_time.strftime("%H:%M"),
            "label": s.label,
            "is_peak": s.is_peak,
            "price_multiplier": s.price_multiplier,
            "price": price,
            "status": slot_status,
            "blocked_reason": av.blocked_reason if av and slot_status == "blocked" else None,
        })
    return {"facility_id": facility_id, "date": slot_date.isoformat(), "slots": items}


# --- Owner Endpoints ---
@router.get("/owner/facilities")
def list_owner_facilities(
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    facs = (
        db.query(Facility)
        .options(
            joinedload(Facility.images),
            joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Facility.operating_hours),
        )
        .filter(Facility.owner_id == current_user.id)
        .order_by(Facility.created_at.desc())
        .all()
    )
    return [serialize_facility(f) for f in facs]


@router.post("/owner/facilities", status_code=status.HTTP_201_CREATED)
def create_facility(
    payload: FacilityCreate,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac = Facility(
        owner_id=current_user.id,
        name=payload.name.strip(),
        slug=_slugify(payload.name),
        description=payload.description.strip(),
        address=payload.address.strip(),
        city=payload.city.strip(),
        state=payload.state,
        postal_code=payload.postal_code,
        latitude=payload.latitude,
        longitude=payload.longitude,
        base_price_per_hour=payload.base_price_per_hour,
        requires_manual_approval=payload.requires_manual_approval,
        verification_status="pending",
        is_active=True,
    )
    db.add(fac)
    db.flush()

    for sp in payload.sports:
        db.add(FacilitySport(facility_id=fac.id, sport_id=sp.sport_id, hourly_price_override=sp.hourly_price_override))
    for am_id in payload.amenity_ids:
        db.add(FacilityAmenity(facility_id=fac.id, amenity_id=am_id))
    for idx, img in enumerate(payload.images):
        db.add(FacilityImage(facility_id=fac.id, image_url=img.image_url, caption=img.caption, is_primary=(img.is_primary or idx == 0)))

    if payload.operating_hours:
        for oh in payload.operating_hours:
            db.add(OperatingHour(facility_id=fac.id, day_of_week=oh.day_of_week, open_time=oh.open_time, close_time=oh.close_time, is_closed=oh.is_closed))
    else:
        for d in range(7):
            db.add(OperatingHour(facility_id=fac.id, day_of_week=d, open_time=time(6, 0), close_time=time(22, 0), is_closed=False))

    # Create default hourly slots so owner can immediately customize or use them
    default_hours = [(6, 7, "Early Morning", False, 0.9), (7, 8, "Morning", False, 1.0), (17, 18, "Evening", True, 1.2), (18, 19, "Peak Evening", True, 1.3), (19, 20, "Peak Evening", True, 1.3)]
    for sh, eh, label, peak, mult in default_hours:
        db.add(TimeSlot(facility_id=fac.id, start_time=time(sh, 0), end_time=time(eh, 0), label=label, is_peak=peak, price_multiplier=mult))

    from app.services.notifications import notify_new_club_opening
    notify_new_club_opening(db, fac, approved=False)

    db.commit()
    db.refresh(fac)
    return serialize_facility(fac)


@router.put("/owner/facilities/{facility_id}")
def update_facility(
    facility_id: int,
    payload: FacilityUpdate,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    if current_user.role.name != "admin" and fac.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to modify this facility")

    for field in ["name", "description", "address", "city", "state", "postal_code", "latitude", "longitude", "base_price_per_hour", "requires_manual_approval", "is_active"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(fac, field, val)

    if payload.sports is not None:
        db.query(FacilitySport).filter(FacilitySport.facility_id == fac.id).delete()
        for sp in payload.sports:
            db.add(FacilitySport(facility_id=fac.id, sport_id=sp.sport_id, hourly_price_override=sp.hourly_price_override))
    if payload.amenity_ids is not None:
        db.query(FacilityAmenity).filter(FacilityAmenity.facility_id == fac.id).delete()
        for am_id in payload.amenity_ids:
            db.add(FacilityAmenity(facility_id=fac.id, amenity_id=am_id))
    if payload.images is not None:
        db.query(FacilityImage).filter(FacilityImage.facility_id == fac.id).delete()
        for idx, img in enumerate(payload.images):
            db.add(FacilityImage(facility_id=fac.id, image_url=img.image_url, caption=img.caption, is_primary=(img.is_primary or idx == 0)))

    db.commit()
    db.refresh(fac)
    return serialize_facility(fac)


@router.post("/owner/facilities/{facility_id}/slots", status_code=status.HTTP_201_CREATED)
def create_time_slot(
    facility_id: int,
    payload: TimeSlotCreate,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    if current_user.role.name != "admin" and fac.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")
    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=400, detail="end_time must be after start_time")

    slot = TimeSlot(
        facility_id=facility_id,
        sport_id=payload.sport_id,
        start_time=payload.start_time,
        end_time=payload.end_time,
        label=payload.label,
        is_peak=payload.is_peak,
        price_multiplier=payload.price_multiplier,
        custom_price=payload.custom_price,
    )
    db.add(slot)
    db.commit()
    db.refresh(slot)
    return {
        "id": slot.id,
        "facility_id": slot.facility_id,
        "start_time": slot.start_time.strftime("%H:%M"),
        "end_time": slot.end_time.strftime("%H:%M"),
        "label": slot.label,
        "is_peak": slot.is_peak,
        "price_multiplier": slot.price_multiplier,
        "custom_price": slot.custom_price,
    }


@router.delete("/owner/slots/{slot_id}")
def delete_time_slot(
    slot_id: int,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    slot = db.query(TimeSlot).filter(TimeSlot.id == slot_id).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")
    fac = db.query(Facility).filter(Facility.id == slot.facility_id).first()
    if current_user.role.name != "admin" and fac.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")
    slot.is_active = False
    db.commit()
    return {"message": "Time slot deactivated"}


@router.post("/owner/facilities/{facility_id}/availability")
def set_slot_availability(
    facility_id: int,
    payload: AvailabilityBlockRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    if current_user.role.name != "admin" and fac.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    av = (
        db.query(Availability)
        .filter(
            Availability.facility_id == facility_id,
            Availability.time_slot_id == payload.time_slot_id,
            Availability.slot_date == payload.slot_date,
        )
        .first()
    )
    if not av:
        av = Availability(
            facility_id=facility_id,
            time_slot_id=payload.time_slot_id,
            slot_date=payload.slot_date,
        )
        db.add(av)

    av.status = payload.status
    av.blocked_reason = payload.blocked_reason
    av.price_override = payload.price_override
    realtime_manager.publish_sync(
        "slot.updated",
        [f"facility:{facility_id}", f"user:{fac.owner_id}"],
        {
            "facility_id": facility_id,
            "time_slot_id": payload.time_slot_id,
            "slot_date": payload.slot_date.isoformat(),
            "status": av.status,
        },
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    return {"message": "Availability updated", "status": av.status}


@router.post("/uploads/image")
async def upload_facility_image(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    allowed_ext = {".jpg", ".jpeg", ".png", ".webp"}
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, and WEBP images are allowed")

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=400, detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB}MB limit")

    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    safe_name = f"{secrets.token_hex(12)}{ext}"
    file_path = os.path.join(settings.UPLOAD_DIR, safe_name)
    with open(file_path, "wb") as f:
        f.write(content)

    return {"image_url": f"/uploads/{safe_name}", "filename": safe_name}
