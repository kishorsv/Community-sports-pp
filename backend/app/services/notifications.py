from datetime import datetime, timedelta, timezone
from typing import List, Optional
from sqlalchemy.orm import Session, joinedload

from app.core.realtime import realtime_manager
from app.models import (
    Booking,
    CommunityEvent,
    EventRegistration,
    Facility,
    MatchRequest,
    Notification,
    PlayerProfile,
    User,
)
from app.services.serializers import create_notification

_IST = timezone(timedelta(hours=5, minutes=30))


def _notif_exists(db: Session, user_id: int, marker: str) -> bool:
    return (
        db.query(Notification.id)
        .filter(Notification.user_id == user_id, Notification.message.contains(marker))
        .first()
        is not None
    )


def check_and_create_reminders(db: Session, user_id: Optional[int] = None) -> List[dict]:
    """Create deduplicated upcoming booking & tournament reminders (24h and 2h windows, IST)."""
    now_ist = datetime.now(_IST)
    created: List[dict] = []

    bq = (
        db.query(Booking)
        .options(joinedload(Booking.facility), joinedload(Booking.time_slot), joinedload(Booking.sport))
        .filter(Booking.status == "confirmed")
    )
    if user_id is not None:
        bq = bq.filter(Booking.user_id == user_id)

    for b in bq.all():
        if not b.time_slot or not b.facility:
            continue
        start_dt = datetime.combine(b.booking_date, b.time_slot.start_time, tzinfo=_IST)
        delta_hours = (start_dt - now_ist).total_seconds() / 3600.0
        if delta_hours <= 0 or delta_hours > 24.5:
            continue

        window_label = "2h" if delta_hours <= 2.25 else "24h"
        marker = f"({b.booking_reference} · {window_label})"
        if _notif_exists(db, b.user_id, marker):
            continue

        when_text = (
            f"in about {max(1, int(round(delta_hours * 60)))} min"
            if delta_hours < 2.25
            else f"on {b.booking_date} at {b.time_slot.start_time.strftime('%H:%M')}"
        )
        title = "Upcoming Slot Reminder" if window_label == "24h" else "Game Starting Soon!"
        msg = (
            f"Don't forget your {b.sport.name if b.sport else 'sports'} booking at "
            f"{b.facility.name} ({b.facility.city}) starting {when_text}. "
            f"Your QR pass is ready in Player Dashboard. {marker}"
        )
        create_notification(
            db,
            b.user_id,
            title,
            msg,
            category="reminder",
            link_url="/dashboard/player",
        )
        created.append({"title": title, "message": msg, "category": "reminder", "link_url": "/dashboard/player"})

    # Tournament reminders (within 24h)
    eq = (
        db.query(EventRegistration)
        .options(joinedload(EventRegistration.event))
    )
    if user_id is not None:
        eq = eq.filter(EventRegistration.user_id == user_id)

    for reg in eq.all():
        ev = reg.event
        if not ev or ev.status != "upcoming" or not ev.start_time:
            continue
        start_dt = datetime.combine(ev.event_date, ev.start_time, tzinfo=_IST)
        delta_hours = (start_dt - now_ist).total_seconds() / 3600.0
        if delta_hours <= 0 or delta_hours > 24.5:
            continue

        marker = f"(Event #{ev.id} · {ev.event_date})"
        if _notif_exists(db, reg.user_id, marker):
            continue

        title = "Tournament Reminder"
        msg = f"Tournament '{ev.title}' at {ev.location} starts on {ev.event_date} at {ev.start_time.strftime('%H:%M')}. {marker}"
        create_notification(
            db,
            reg.user_id,
            title,
            msg,
            category="tournament",
            link_url="/community",
        )
        created.append({"title": title, "message": msg, "category": "tournament", "link_url": "/community"})

    if created:
        db.commit()
    return created


def notify_new_club_opening(db: Session, facility: Facility, approved: bool = False) -> int:
    """Notify users about a new sports club registration/opening in real-time."""
    city_lower = (facility.city or "").lower()
    users = (
        db.query(User)
        .options(joinedload(User.player_profile))
        .filter(User.is_active == True, User.is_suspended == False)
        .limit(100)
        .all()
    )

    title = "New Sports Club Opened!" if approved else "New Sports Club Added"
    msg = (
        f"{facility.name} in {facility.city}"
        f"{f', {facility.state}' if facility.state else ''}"
        + (" is now verified and open for booking!" if approved else " just registered on PLAYORA and is awaiting verification.")
    )
    link = f"/facilities/{facility.id}" if approved else "/dashboard/admin"
    count = 0

    for u in users:
        if u.id == facility.owner_id:
            continue
        role_name = u.role.name if u.role else "player"
        if not approved and role_name != "admin":
            continue
        # Prioritize matching city when approved, or notify active players on small communities
        user_city = (u.player_profile.city if u.player_profile else "") or ""
        if approved and len(users) > 30 and user_city and city_lower and user_city.lower() != city_lower:
            continue
        create_notification(db, u.id, title, msg, category="new_club", link_url=link)
        count += 1

    if approved:
        realtime_manager.publish_sync(
            "facility.opened",
            ["global", "admin:analytics"],
            {
                "facility_id": facility.id,
                "name": facility.name,
                "city": facility.city,
                "state": facility.state,
                "title": title,
                "message": msg,
                "link_url": link,
            },
            db=db,
            actor_id=facility.owner_id,
        )
    return count


def notify_new_tournament(db: Session, ev: CommunityEvent, actor_id: int) -> int:
    """Notify active users about a newly created tournament in real time."""
    users = (
        db.query(User)
        .filter(User.is_active == True, User.is_suspended == False, User.id != actor_id)
        .limit(60)
        .all()
    )
    title = "New Tournament Live!"
    msg = f"'{ev.title}' is open for registration at {ev.location} on {ev.event_date} ({ev.start_time.strftime('%H:%M')})."
    for u in users:
        create_notification(db, u.id, title, msg, category="tournament", link_url="/community")

    realtime_manager.publish_sync(
        "event.created",
        ["global", "admin:analytics"],
        {
            "event_id": ev.id,
            "title": title,
            "message": msg,
            "location": ev.location,
            "link_url": "/community",
        },
        db=db,
        actor_id=actor_id,
    )
    return len(users)


def notify_new_match_call(db: Session, match: MatchRequest, actor_id: int) -> int:
    """Notify nearby/active players when someone posts a match call looking for teammates."""
    loc_lower = (match.location or "").lower()
    users = (
        db.query(User)
        .options(joinedload(User.player_profile))
        .filter(User.is_active == True, User.is_suspended == False, User.id != actor_id)
        .limit(50)
        .all()
    )
    title = "Players Needed for Match"
    msg = f"{match.title} at {match.location} on {match.match_date} ({match.match_time.strftime('%H:%M')}) — {match.required_players} players needed."
    notified = 0
    for u in users:
        if isinstance(u.player_profile, PlayerProfile) and u.player_profile.city:
            if len(users) > 25 and u.player_profile.city.lower() not in loc_lower:
                continue
        create_notification(db, u.id, title, msg, category="match", link_url="/community")
        notified += 1
    return notified
