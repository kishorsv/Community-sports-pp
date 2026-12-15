from datetime import datetime, timezone
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.realtime import realtime_manager
from app.core.security import get_current_user
from app.models import (
    Booking,
    CommunityEvent,
    Complaint,
    EventRegistration,
    Facility,
    FacilityAmenity,
    FacilitySport,
    Favourite,
    MatchParticipant,
    MatchRequest,
    Notification,
    PlayerAchievement,
    PlayerProfile,
    Review,
    Role,
    SportsCategory,
    Team,
    TeamEvent,
    TeamInvitation,
    TeamMember,
    User,
)
from app.schemas.schemas import (
    CommunityEventCreate,
    ComplaintCreate,
    EventRegisterRequest,
    EventResultsRequest,
    MatchRequestCreate,
    ReviewCreate,
    TeamCreate,
    TeamEventCreate,
    TeamInviteRequest,
    TeamJoinByCode,
)
from app.services.serializers import create_notification, serialize_facility
from app.services.notifications import (
    check_and_create_reminders,
    notify_new_match_call,
    notify_new_tournament,
)

router = APIRouter(tags=["Community, Reviews & Notifications"])


# --- Reviews ---
@router.post("/reviews", status_code=status.HTTP_201_CREATED)
def create_review(
    payload: ReviewCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")

    existing = db.query(Review).filter(Review.user_id == current_user.id, Review.facility_id == fac.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="You have already reviewed this facility")

    booking = (
        db.query(Booking)
        .filter(
            Booking.user_id == current_user.id,
            Booking.facility_id == fac.id,
            Booking.status.in_(["confirmed", "completed"]),
        )
        .first()
    )
    review = Review(
        user_id=current_user.id,
        facility_id=fac.id,
        booking_id=booking.id if booking else None,
        rating=payload.rating,
        comment=payload.comment.strip(),
        is_verified_booking=booking is not None,
    )
    db.add(review)
    db.flush()

    stats = db.query(func.avg(Review.rating), func.count(Review.id)).filter(Review.facility_id == fac.id).first()
    fac.average_rating = round(float(stats[0] or 0.0), 2)
    fac.total_reviews = int(stats[1] or 0)

    db.commit()
    db.refresh(review)
    return {
        "id": review.id,
        "facility_id": review.facility_id,
        "rating": review.rating,
        "comment": review.comment,
        "is_verified_booking": review.is_verified_booking,
        "created_at": review.created_at,
    }


# --- Favourites ---
@router.get("/favourites")
def list_favourites(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    favs = (
        db.query(Favourite)
        .options(
            joinedload(Favourite.facility).joinedload(Facility.images),
            joinedload(Favourite.facility).joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Favourite.facility).joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Favourite.facility).joinedload(Facility.operating_hours),
        )
        .filter(Favourite.user_id == current_user.id)
        .all()
    )
    return [serialize_facility(f.facility, is_favourite=True) for f in favs if f.facility]


@router.post("/favourites/{facility_id}", status_code=status.HTTP_201_CREATED)
def add_favourite(
    facility_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    existing = db.query(Favourite).filter(Favourite.user_id == current_user.id, Favourite.facility_id == facility_id).first()
    if not existing:
        db.add(Favourite(user_id=current_user.id, facility_id=facility_id))
        db.commit()
    return {"message": "Added to favourites", "facility_id": facility_id}


@router.delete("/favourites/{facility_id}")
def remove_favourite(
    facility_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Favourite).filter(Favourite.user_id == current_user.id, Favourite.facility_id == facility_id).delete()
    db.commit()
    return {"message": "Removed from favourites", "facility_id": facility_id}


# --- Teams ---
def _serialize_team(team: Team) -> dict:
    return {
        "id": team.id,
        "name": team.name,
        "sport_id": team.sport_id,
        "sport_name": team.sport.name if team.sport else "",
        "captain_id": team.captain_id,
        "captain_name": team.captain.full_name if team.captain else "",
        "city": team.city,
        "description": team.description,
        "max_members": team.max_members,
        "invite_code": team.invite_code,
        "member_count": len(team.members),
        "members": [
            {
                "id": m.id,
                "user_id": m.user_id,
                "name": m.user.full_name if m.user else "",
                "email": m.user.email if m.user else "",
                "role": m.role,
                "status": m.status,
            }
            for m in team.members
        ],
        "created_at": team.created_at,
    }


@router.get("/teams")
def list_teams(
    city: Optional[str] = Query(None),
    sport_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(Team).options(
        joinedload(Team.sport),
        joinedload(Team.captain),
        joinedload(Team.members).joinedload(TeamMember.user),
    )
    if city:
        q = q.filter(Team.city.ilike(f"%{city}%"))
    if sport_id:
        q = q.filter(Team.sport_id == sport_id)
    teams = q.order_by(Team.created_at.desc()).all()
    return [_serialize_team(t) for t in teams]


@router.post("/teams", status_code=status.HTTP_201_CREATED)
def create_team(
    payload: TeamCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sport = db.query(SportsCategory).filter(SportsCategory.id == payload.sport_id).first()
    if not sport:
        raise HTTPException(status_code=404, detail="Sport not found")

    team = Team(
        name=payload.name.strip(),
        sport_id=payload.sport_id,
        captain_id=current_user.id,
        city=payload.city.strip(),
        description=payload.description,
        max_members=payload.max_members,
        invite_code=f"PLY-{secrets.token_hex(3).upper()}",
    )
    db.add(team)
    db.flush()
    db.add(TeamMember(team_id=team.id, user_id=current_user.id, role="captain", status="active"))
    db.commit()
    db.refresh(team)
    return _serialize_team(team)


@router.post("/teams/join")
def join_team_by_code(
    payload: TeamJoinByCode,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = (
        db.query(Team)
        .options(joinedload(Team.members))
        .filter(Team.invite_code == payload.invite_code.strip().upper())
        .first()
    )
    if not team:
        raise HTTPException(status_code=404, detail="Invalid team invite code")
    if len(team.members) >= team.max_members:
        raise HTTPException(status_code=400, detail="Team is already at maximum capacity")

    existing = db.query(TeamMember).filter(TeamMember.team_id == team.id, TeamMember.user_id == current_user.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="You are already a member of this team")

    db.add(TeamMember(team_id=team.id, user_id=current_user.id, role="member", status="active"))
    create_notification(
        db,
        team.captain_id,
        "New Team Member",
        f"{current_user.full_name} joined your team {team.name}.",
        category="match",
    )
    db.commit()
    db.refresh(team)
    return _serialize_team(team)


# --- Community Matchmaking ---
def _serialize_match(m: MatchRequest) -> dict:
    active_participants = [p for p in m.participants if p.status != "removed"]
    return {
        "id": m.id,
        "organizer_id": m.organizer_id,
        "organizer_name": m.organizer.full_name if m.organizer else "",
        "sport_id": m.sport_id,
        "sport_name": m.sport.name if m.sport else "",
        "facility_id": m.facility_id,
        "facility_name": m.facility.name if m.facility else None,
        "title": m.title,
        "location": m.location,
        "match_date": m.match_date.isoformat(),
        "match_time": m.match_time.strftime("%H:%M"),
        "required_players": m.required_players,
        "joined_count": len(active_participants),
        "skill_level": m.skill_level,
        "notes": m.notes,
        "status": m.status,
        "participants": [
            {
                "id": p.id,
                "user_id": p.user_id,
                "name": p.user.full_name if p.user else "",
                "status": p.status,
            }
            for p in active_participants
        ],
        "created_at": m.created_at,
    }


@router.get("/matches")
def list_matches(
    sport_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(MatchRequest).options(
        joinedload(MatchRequest.organizer),
        joinedload(MatchRequest.sport),
        joinedload(MatchRequest.facility),
        joinedload(MatchRequest.participants).joinedload(MatchParticipant.user),
    )
    if sport_id:
        q = q.filter(MatchRequest.sport_id == sport_id)
    if status_filter:
        q = q.filter(MatchRequest.status == status_filter)
    matches = q.order_by(MatchRequest.match_date.asc(), MatchRequest.match_time.asc()).all()
    return [_serialize_match(m) for m in matches]


@router.post("/matches", status_code=status.HTTP_201_CREATED)
def create_match_request(
    payload: MatchRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    match = MatchRequest(
        organizer_id=current_user.id,
        sport_id=payload.sport_id,
        facility_id=payload.facility_id,
        title=payload.title.strip(),
        location=payload.location.strip(),
        match_date=payload.match_date,
        match_time=payload.match_time,
        required_players=payload.required_players,
        skill_level=payload.skill_level,
        notes=payload.notes,
        status="open",
    )
    db.add(match)
    db.flush()
    db.add(MatchParticipant(match_request_id=match.id, user_id=current_user.id, status="approved"))
    notify_new_match_call(db, match, current_user.id)
    realtime_manager.publish_sync(
        "match.created",
        ["global", "admin:analytics"],
        {
            "match_id": match.id,
            "title": "New Match Call",
            "message": f"{match.title} at {match.location} ({match.match_date})",
            "location": match.location,
            "link_url": "/community",
        },
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    db.refresh(match)
    return _serialize_match(match)


@router.post("/matches/{match_id}/join")
def join_match(
    match_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    match = db.query(MatchRequest).options(joinedload(MatchRequest.participants)).filter(MatchRequest.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match request not found")
    if match.status != "open":
        raise HTTPException(status_code=400, detail=f"Match is {match.status}")

    active = [p for p in match.participants if p.status != "removed"]
    if any(p.user_id == current_user.id for p in active):
        raise HTTPException(status_code=400, detail="You have already joined this match")
    if len(active) >= match.required_players:
        raise HTTPException(status_code=400, detail="Match is already full")

    db.add(MatchParticipant(match_request_id=match.id, user_id=current_user.id, status="joined"))
    if len(active) + 1 >= match.required_players:
        match.status = "full"

    create_notification(
        db,
        match.organizer_id,
        "Player Joined Match",
        f"{current_user.full_name} joined your match '{match.title}'.",
        category="match",
    )
    realtime_manager.publish_sync(
        "match.joined",
        ["global", f"user:{match.organizer_id}", "admin:analytics"],
        {"match_id": match.id, "user_id": current_user.id, "user_name": current_user.full_name},
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    db.refresh(match)
    return _serialize_match(match)


@router.post("/matches/{match_id}/leave")
def leave_match(
    match_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    match = db.query(MatchRequest).filter(MatchRequest.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match request not found")
    if match.organizer_id == current_user.id:
        raise HTTPException(status_code=400, detail="Organizer cannot leave their own match")

    part = (
        db.query(MatchParticipant)
        .filter(
            MatchParticipant.match_request_id == match_id,
            MatchParticipant.user_id == current_user.id,
            MatchParticipant.status != "removed",
        )
        .first()
    )
    if not part:
        raise HTTPException(status_code=400, detail="You are not an active participant in this match")

    part.status = "removed"
    if match.status == "full":
        match.status = "open"

    realtime_manager.publish_sync(
        "match.left",
        ["global", f"user:{match.organizer_id}"],
        {"match_id": match.id, "user_id": current_user.id, "user_name": current_user.full_name},
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    db.refresh(match)
    return _serialize_match(match)


@router.post("/matches/{match_id}/participants/{participant_id}/{action}")
def manage_match_participant(
    match_id: int,
    participant_id: int,
    action: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if action not in ("approve", "remove"):
        raise HTTPException(status_code=400, detail="Invalid action")
    match = db.query(MatchRequest).filter(MatchRequest.id == match_id).first()
    if not match or match.organizer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the match organizer can manage participants")

    part = (
        db.query(MatchParticipant)
        .filter(MatchParticipant.id == participant_id, MatchParticipant.match_request_id == match_id)
        .first()
    )
    if not part:
        raise HTTPException(status_code=404, detail="Participant not found")
    part.status = "approved" if action == "approve" else "removed"
    if action == "remove" and match.status == "full":
        match.status = "open"
    db.commit()
    db.refresh(match)
    return _serialize_match(match)


# --- Notifications ---
@router.get("/notifications")
def list_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        check_and_create_reminders(db, user_id=current_user.id)
    except Exception:
        pass
    items = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(40)
        .all()
    )
    return [
        {
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "category": n.category,
            "is_read": n.is_read,
            "link_url": n.link_url,
            "created_at": n.created_at,
        }
        for n in items
    ]


@router.post("/notifications/check-reminders")
def run_reminder_check(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    created = check_and_create_reminders(db, user_id=current_user.id)
    return {"created_count": len(created), "reminders": created}


@router.post("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == current_user.id).first()
    if notif:
        notif.is_read = True
        db.commit()
    return {"message": "Marked as read"}


@router.post("/notifications/read-all")
def mark_all_notifications_read(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == current_user.id, Notification.is_read == False).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read"}


# --- Complaints ---
@router.get("/complaints/my")
def list_my_complaints(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = db.query(Complaint).filter(Complaint.user_id == current_user.id).order_by(Complaint.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "subject": c.subject,
            "description": c.description,
            "status": c.status,
            "admin_resolution": c.admin_resolution,
            "created_at": c.created_at,
        }
        for c in items
    ]


@router.post("/complaints", status_code=status.HTTP_201_CREATED)
def submit_complaint(
    payload: ComplaintCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    comp = Complaint(
        user_id=current_user.id,
        facility_id=payload.facility_id,
        booking_id=payload.booking_id,
        subject=payload.subject.strip(),
        description=payload.description.strip(),
        status="open",
    )
    db.add(comp)
    db.commit()
    db.refresh(comp)
    return {"id": comp.id, "subject": comp.subject, "status": comp.status, "created_at": comp.created_at}


# --- Find Players ---
@router.get("/players")
def list_players(
    city: Optional[str] = Query(None),
    sport: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    player_role = db.query(Role).filter(Role.name == "player").first()
    q = db.query(User).options(joinedload(User.player_profile)).filter(User.is_active == True, User.is_suspended == False)
    if player_role:
        q = q.filter(User.role_id == player_role.id)
    users = q.all()

    results = []
    for u in users:
        prof = u.player_profile
        p_city = prof.city if prof else None
        p_sports = (prof.preferred_sports or []) if prof else []
        if city and (not p_city or city.lower() not in p_city.lower()):
            continue
        if sport and not any(sport.lower() in s.lower() for s in p_sports):
            continue
        results.append({
            "id": u.id,
            "full_name": u.full_name,
            "city": p_city or "India",
            "preferred_sports": p_sports,
            "skill_level": prof.skill_level if prof else "Intermediate",
            "bio": prof.bio if prof else None,
        })
    return results


# --- My Teams & Team Events ---
@router.get("/teams/my")
def list_my_teams(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    member_team_ids = [
        tm.team_id for tm in db.query(TeamMember).filter(TeamMember.user_id == current_user.id).all()
    ]
    if not member_team_ids:
        return []
    teams = (
        db.query(Team)
        .options(joinedload(Team.sport), joinedload(Team.captain), joinedload(Team.members).joinedload(TeamMember.user))
        .filter(Team.id.in_(member_team_ids))
        .all()
    )
    return [_serialize_team(t) for t in teams]


@router.get("/teams/{team_id}/events")
def list_team_events(team_id: int, db: Session = Depends(get_db)):
    events = db.query(TeamEvent).filter(TeamEvent.team_id == team_id).order_by(TeamEvent.event_date.asc()).all()
    return [
        {
            "id": e.id,
            "team_id": e.team_id,
            "title": e.title,
            "event_date": e.event_date.isoformat(),
            "location": e.location,
            "notes": e.notes,
        }
        for e in events
    ]


@router.post("/teams/{team_id}/events", status_code=status.HTTP_201_CREATED)
def create_team_event(
    team_id: int,
    payload: TeamEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    is_member = db.query(TeamMember).filter(TeamMember.team_id == team_id, TeamMember.user_id == current_user.id).first()
    if not is_member:
        raise HTTPException(status_code=403, detail="Only team members can create team events")

    ev = TeamEvent(
        team_id=team_id,
        title=payload.title.strip(),
        event_date=payload.event_date,
        location=payload.location.strip(),
        notes=payload.notes,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return {
        "id": ev.id,
        "team_id": ev.team_id,
        "title": ev.title,
        "event_date": ev.event_date.isoformat(),
        "location": ev.location,
        "notes": ev.notes,
    }


# --- Team Invitations ---
@router.post("/teams/{team_id}/invite", status_code=status.HTTP_201_CREATED)
def invite_to_team(
    team_id: int,
    payload: TeamInviteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    is_member = db.query(TeamMember).filter(TeamMember.team_id == team_id, TeamMember.user_id == current_user.id).first()
    if not is_member:
        raise HTTPException(status_code=403, detail="Only team members can send invitations")

    invitee = db.query(User).filter(User.email == payload.email.lower()).first()
    existing = (
        db.query(TeamInvitation)
        .filter(
            TeamInvitation.team_id == team_id,
            TeamInvitation.invitee_email == payload.email.lower(),
            TeamInvitation.status == "pending",
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="A pending invitation already exists for this email")

    inv = TeamInvitation(
        team_id=team_id,
        inviter_id=current_user.id,
        invitee_id=invitee.id if invitee else None,
        invitee_email=payload.email.lower(),
        status="pending",
    )
    db.add(inv)
    if invitee:
        create_notification(
            db,
            invitee.id,
            "Team Invitation",
            f"{current_user.full_name} invited you to join team '{team.name}'.",
            category="match",
            link_url="/dashboard/player",
        )
        realtime_manager.publish_sync(
            "team.invitation",
            [f"user:{invitee.id}"],
            {"team_id": team.id, "team_name": team.name, "inviter": current_user.full_name},
            db=db,
            actor_id=current_user.id,
        )
    db.commit()
    db.refresh(inv)
    return {"id": inv.id, "team_id": inv.team_id, "invitee_email": inv.invitee_email, "status": inv.status}


@router.get("/teams/invitations/my")
def list_my_team_invitations(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    invs = (
        db.query(TeamInvitation)
        .options(joinedload(TeamInvitation.team).joinedload(Team.sport), joinedload(TeamInvitation.inviter))
        .filter(
            (TeamInvitation.invitee_id == current_user.id)
            | (TeamInvitation.invitee_email == current_user.email.lower())
        )
        .order_by(TeamInvitation.created_at.desc())
        .all()
    )
    return [
        {
            "id": i.id,
            "team_id": i.team_id,
            "team_name": i.team.name if i.team else "",
            "sport_name": i.team.sport.name if i.team and i.team.sport else "",
            "inviter_name": i.inviter.full_name if i.inviter else "",
            "status": i.status,
            "created_at": i.created_at,
        }
        for i in invs
    ]


@router.post("/teams/invitations/{inv_id}/{action}")
def respond_team_invitation(
    inv_id: int,
    action: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if action not in ("accept", "reject"):
        raise HTTPException(status_code=400, detail="Action must be accept or reject")
    inv = db.query(TeamInvitation).options(joinedload(TeamInvitation.team)).filter(TeamInvitation.id == inv_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if inv.invitee_id != current_user.id and inv.invitee_email != current_user.email.lower():
        raise HTTPException(status_code=403, detail="Not authorized to respond to this invitation")
    if inv.status != "pending":
        raise HTTPException(status_code=400, detail=f"Invitation already {inv.status}")

    inv.status = "accepted" if action == "accept" else "rejected"
    inv.responded_at = datetime.now(timezone.utc)
    if action == "accept":
        already = db.query(TeamMember).filter(TeamMember.team_id == inv.team_id, TeamMember.user_id == current_user.id).first()
        if not already:
            db.add(TeamMember(team_id=inv.team_id, user_id=current_user.id, role="member", status="active"))

    create_notification(
        db,
        inv.inviter_id,
        "Team Invitation Response",
        f"{current_user.full_name} {inv.status} your invitation to {inv.team.name}.",
        category="match",
    )
    realtime_manager.publish_sync(
        "team.invitation",
        [f"user:{inv.inviter_id}", f"user:{current_user.id}"],
        {"team_id": inv.team_id, "status": inv.status, "user_name": current_user.full_name},
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    return {"id": inv.id, "status": inv.status}


# --- Community Events & Tournaments ---
def _serialize_event(ev: CommunityEvent) -> dict:
    return {
        "id": ev.id,
        "organizer_id": ev.organizer_id,
        "organizer_name": ev.organizer.full_name if ev.organizer else "",
        "sport_id": ev.sport_id,
        "sport_name": ev.sport.name if ev.sport else "",
        "facility_id": ev.facility_id,
        "facility_name": ev.facility.name if ev.facility else None,
        "title": ev.title,
        "description": ev.description,
        "location": ev.location,
        "event_date": ev.event_date.isoformat(),
        "start_time": ev.start_time.strftime("%H:%M"),
        "max_teams": ev.max_teams,
        "entry_fee": ev.entry_fee,
        "status": ev.status,
        "results_summary": ev.results_summary,
        "registered_count": len(ev.registrations),
        "registrations": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "user_name": r.user.full_name if r.user else "",
                "team_name": r.team.name if r.team else None,
                "status": r.status,
                "points_awarded": r.points_awarded,
            }
            for r in ev.registrations
        ],
    }


@router.get("/events")
def list_events(sport_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    q = db.query(CommunityEvent).options(
        joinedload(CommunityEvent.organizer),
        joinedload(CommunityEvent.sport),
        joinedload(CommunityEvent.facility),
        joinedload(CommunityEvent.registrations).joinedload(EventRegistration.user),
        joinedload(CommunityEvent.registrations).joinedload(EventRegistration.team),
    )
    if sport_id:
        q = q.filter(CommunityEvent.sport_id == sport_id)
    events = q.order_by(CommunityEvent.event_date.asc()).all()
    return [_serialize_event(e) for e in events]


@router.post("/events", status_code=status.HTTP_201_CREATED)
def create_event(
    payload: CommunityEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = CommunityEvent(
        organizer_id=current_user.id,
        sport_id=payload.sport_id,
        facility_id=payload.facility_id,
        title=payload.title.strip(),
        description=payload.description,
        location=payload.location.strip(),
        event_date=payload.event_date,
        start_time=payload.start_time,
        max_teams=payload.max_teams,
        entry_fee=payload.entry_fee,
        status="upcoming",
    )
    db.add(ev)
    db.flush()
    notify_new_tournament(db, ev, current_user.id)
    db.commit()
    db.refresh(ev)
    return _serialize_event(ev)


@router.post("/events/{event_id}/register")
def register_for_event(
    event_id: int,
    payload: EventRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(CommunityEvent).options(joinedload(CommunityEvent.registrations)).filter(CommunityEvent.id == event_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    if len(ev.registrations) >= ev.max_teams:
        raise HTTPException(status_code=400, detail="Event registration is full")
    if any(r.user_id == current_user.id for r in ev.registrations):
        raise HTTPException(status_code=400, detail="You are already registered for this event")

    reg = EventRegistration(
        event_id=ev.id,
        user_id=current_user.id,
        team_id=payload.team_id,
        status="registered",
        points_awarded=15,
    )
    db.add(reg)
    create_notification(
        db,
        current_user.id,
        "Event Registration Confirmed",
        f"You are registered for '{ev.title}' on {ev.event_date}.",
        category="tournament",
        link_url="/community",
    )
    if ev.organizer_id != current_user.id:
        create_notification(
            db,
            ev.organizer_id,
            "New Tournament Registration",
            f"{current_user.full_name} registered for your tournament '{ev.title}'.",
            category="tournament",
            link_url="/community",
        )
    realtime_manager.publish_sync(
        "event.registered",
        ["global", f"user:{ev.organizer_id}"],
        {
            "event_id": ev.id,
            "title": "Tournament Update",
            "message": f"{current_user.full_name} joined '{ev.title}'!",
            "link_url": "/community",
        },
        db=db,
        actor_id=current_user.id,
    )
    db.commit()
    db.refresh(ev)
    return _serialize_event(ev)


@router.post("/events/{event_id}/results")
def update_event_results(
    event_id: int,
    payload: EventResultsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(CommunityEvent).filter(CommunityEvent.id == event_id).first()
    if not ev or (ev.organizer_id != current_user.id and current_user.role.name != "admin"):
        raise HTTPException(status_code=403, detail="Only the organizer or admin can publish results")
    ev.results_summary = payload.results_summary
    ev.status = payload.status
    db.commit()
    db.refresh(ev)
    return _serialize_event(ev)


# --- Genuine Leaderboard & Achievements ---
def _sync_user_achievements(db: Session, user_id: int) -> list[PlayerAchievement]:
    bookings_count = db.query(Booking).filter(Booking.user_id == user_id, Booking.payment_status == "paid").count()
    matches_count = db.query(MatchParticipant).filter(MatchParticipant.user_id == user_id).count()
    events_count = db.query(EventRegistration).filter(EventRegistration.user_id == user_id).count()
    teams_count = db.query(TeamMember).filter(TeamMember.user_id == user_id).count()

    milestones = [
        ("FIRST_BOOKING", "Ground Pioneer", "Completed your first paid facility booking", 25, bookings_count >= 1),
        ("MATCH_PLAYER", "Community Contender", "Joined or organized a community match", 20, matches_count >= 1),
        ("TEAM_CAPTAIN_OR_MEMBER", "Squad Up", "Joined a community sports team", 20, teams_count >= 1),
        ("TOURNAMENT_ENTRY", "Event Challenger", "Registered for a community tournament", 30, events_count >= 1),
    ]
    existing_codes = {a.badge_code for a in db.query(PlayerAchievement).filter(PlayerAchievement.user_id == user_id).all()}
    added = False
    for code, title, desc, pts, earned in milestones:
        if earned and code not in existing_codes:
            db.add(PlayerAchievement(user_id=user_id, badge_code=code, title=title, description=desc, points=pts))
            added = True
    if added:
        db.commit()
    return db.query(PlayerAchievement).filter(PlayerAchievement.user_id == user_id).order_by(PlayerAchievement.earned_at.desc()).all()


@router.get("/achievements/my")
def get_my_achievements(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    badges = _sync_user_achievements(db, current_user.id)
    return [
        {
            "id": b.id,
            "badge_code": b.badge_code,
            "title": b.title,
            "description": b.description,
            "points": b.points,
            "earned_at": b.earned_at,
        }
        for b in badges
    ]


@router.get("/leaderboard")
def get_leaderboard(db: Session = Depends(get_db)):
    player_role = db.query(Role).filter(Role.name == "player").first()
    q = db.query(User).options(joinedload(User.player_profile)).filter(User.is_active == True)
    if player_role:
        q = q.filter(User.role_id == player_role.id)
    players = q.all()

    rankings = []
    for u in players:
        badges = _sync_user_achievements(db, u.id)
        paid_bookings = db.query(Booking).filter(Booking.user_id == u.id, Booking.payment_status == "paid").count()
        matches_joined = db.query(MatchParticipant).filter(MatchParticipant.user_id == u.id).count()
        event_pts = sum(r.points_awarded for r in db.query(EventRegistration).filter(EventRegistration.user_id == u.id).all())
        badge_pts = sum(b.points for b in badges)
        total_points = paid_bookings * 20 + matches_joined * 15 + event_pts + badge_pts

        rankings.append({
            "user_id": u.id,
            "full_name": u.full_name,
            "city": u.player_profile.city if u.player_profile else "India",
            "bookings_count": paid_bookings,
            "matches_count": matches_joined,
            "badges_count": len(badges),
            "points": total_points,
        })

    rankings.sort(key=lambda x: x["points"], reverse=True)
    for idx, r in enumerate(rankings, start=1):
        r["rank"] = idx
    return rankings[:20]
