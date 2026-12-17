from collections import Counter
from datetime import date, timedelta
import difflib
import json
import logging
import re
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user, get_optional_user, require_roles
from app.models import (
    Availability,
    Booking,
    ChatConversation,
    ChatMessage,
    CommunityEvent,
    Complaint,
    Facility,
    FacilityAmenity,
    FacilitySport,
    MatchRequest,
    Notification,
    PlayerProfile,
    Role,
    SportsCategory,
    TimeSlot,
    User,
)
from app.schemas.schemas import (
    AIChatRequest,
    AIOwnerPriceUpdateRequest,
    AIRecommendationRequest,
    AISupportTicketRequest,
)
from app.services.serializers import compute_slot_price, create_notification, serialize_facility

router = APIRouter(prefix="/ai", tags=["AI Recommendations & Chatbot 2.0"])
settings = get_settings()
logger = logging.getLogger("playora.ai")


def _classify_gemini_error(exc: Exception) -> str:
    msg = str(exc)
    low = msg.lower()
    if "api_key_invalid" in low or "invalid api key" in low or "401" in low or "403" in low or "permission" in low:
        return "Gemini API key is invalid or unauthorized; answered using verified database retrieval."
    if "429" in low or "quota" in low or "resource_exhausted" in low or "rate" in low:
        return "Gemini API quota or rate limit exceeded; answered using verified database retrieval."
    if "timeout" in low or "timed out" in low or "connect" in low:
        return "Gemini API timed out or is unreachable; answered using verified database retrieval."
    return "Gemini AI service is temporarily unavailable; answered using verified database retrieval."


def _call_gemini(prompt: str) -> str:
    import time
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=settings.effective_gemini_key,
        http_options=types.HttpOptions(timeout=25000),
    )
    last_exc: Optional[Exception] = None
    for attempt in range(2):
        try:
            resp = client.models.generate_content(model=settings.GEMINI_MODEL, contents=prompt)
            if not resp or not getattr(resp, "text", None):
                raise RuntimeError("Empty response from Gemini API")
            return resp.text.strip()
        except Exception as exc:
            last_exc = exc
            if attempt == 0 and ("503" in str(exc) or "unavailable" in str(exc).lower()):
                time.sleep(1.2)
                continue
            raise
    raise last_exc or RuntimeError("Gemini call failed")


@router.get("/status")
def get_ai_status():
    if not settings.is_gemini_configured:
        return {
            "gemini_configured": False,
            "gemini_connection": "not_configured",
            "model": settings.GEMINI_MODEL,
            "mode": "db_grounded_assistant",
        }
    try:
        _call_gemini("Reply with OK")
        return {
            "gemini_configured": True,
            "gemini_connection": "success",
            "model": settings.GEMINI_MODEL,
            "mode": "gemini_grounded",
        }
    except Exception as exc:
        logger.warning("Gemini /ai/status check failed: %s", exc)
        return {
            "gemini_configured": True,
            "gemini_connection": "error",
            "model": settings.GEMINI_MODEL,
            "mode": "db_grounded_assistant",
            "error": _classify_gemini_error(exc),
        }

# Multilingual keyword normalization (Kannada & Hindi -> canonical English terms)
MULTILINGUAL_MAP = {
    # Kannada
    "ಫುಟ್ಬಾಲ್": "football",
    "ಕ್ರಿಕೆಟ್": "cricket",
    "ಬ್ಯಾಡ್ಮಿಂಟನ್": "badminton",
    "ಟೆನ್ನಿಸ್": "tennis",
    "ಬಾಸ್ಕೆಟ್ಬಾಲ್": "basketball",
    "ಈಜು": "swimming",
    "ಬೆಂಗಳೂರು": "bengaluru",
    "ಮುಂಬೈ": "mumbai",
    "ಬುಕಿಂಗ್": "booking",
    "ಬುಕ್": "book",
    "ಬೆಲೆ": "price",
    "ಪಾರ್ಕಿಂಗ್": "parking",
    "ನಾಳೆ": "tomorrow",
    "ಇಂದು": "today",
    "ಸಮಯ": "slots",
    "ದೂರು": "support",
    # Hindi
    "फुटबॉल": "football",
    "क्रिकेट": "cricket",
    "बैडमिंटन": "badminton",
    "टेनिस": "tennis",
    "बास्केटबॉल": "basketball",
    "तैराकी": "swimming",
    "बेंगलुरु": "bengaluru",
    "मुंबई": "mumbai",
    "बुकिंग": "booking",
    "बुक": "book",
    "कीमत": "price",
    "पार्किंग": "parking",
    "कल": "tomorrow",
    "आज": "today",
    "स्लॉट": "slots",
    "शिकायत": "support",
}


def _detect_language(text: str, explicit: str = "auto") -> str:
    if explicit in ("en", "kn", "hi", "ta", "te", "ml"):
        return explicit
    for ch in text:
        code = ord(ch)
        if 0x0C80 <= code <= 0x0CFF:
            return "kn"
        if 0x0900 <= code <= 0x097F:
            return "hi"
        if 0x0B80 <= code <= 0x0BFF:
            return "ta"
        if 0x0C00 <= code <= 0x0C7F:
            return "te"
        if 0x0D00 <= code <= 0x0D7F:
            return "ml"
    return "en"


def _normalize_query(text: str, vocab: list[str]) -> str:
    lowered = text.lower()
    for src, dst in MULTILINGUAL_MAP.items():
        if src in lowered:
            lowered = lowered.replace(src, f" {dst} ")

    tokens = re.findall(r"[a-z0-9]+", lowered)
    normalized_tokens = []
    for tok in tokens:
        if len(tok) >= 4 and tok not in vocab:
            close = difflib.get_close_matches(tok, vocab, n=1, cutoff=0.78)
            normalized_tokens.append(close[0] if close else tok)
        else:
            normalized_tokens.append(tok)
    return " ".join(normalized_tokens)


def _extract_budget(text: str) -> Optional[float]:
    m = re.search(r"(?:under|below|less than|max|budget|₹|rs\.?)\s*(\d{2,5})", text)
    if m:
        return float(m.group(1))
    return None


def _extract_target_date(text: str) -> date:
    if "tomorrow" in text:
        return date.today() + timedelta(days=1)
    m = re.search(r"(\d{4}-\d{2}-\d{2})", text)
    if m:
        try:
            return date.fromisoformat(m.group(1))
        except ValueError:
            pass
    return date.today()


def _get_live_slots_for_facility(db: Session, fac: Facility, target_date: date) -> list[dict]:
    slots = db.query(TimeSlot).filter(TimeSlot.facility_id == fac.id, TimeSlot.is_active == True).order_by(TimeSlot.start_time.asc()).all()
    booked_ids = {
        b.time_slot_id
        for b in db.query(Booking)
        .filter(
            Booking.facility_id == fac.id,
            Booking.booking_date == target_date,
            Booking.status.in_(["pending_payment", "pending_approval", "confirmed"]),
        )
        .all()
    }
    avail_map = {
        a.time_slot_id: a
        for a in db.query(Availability)
        .filter(Availability.facility_id == fac.id, Availability.slot_date == target_date)
        .all()
    }
    out = []
    for s in slots:
        av = avail_map.get(s.id)
        if s.id in booked_ids:
            st = "booked"
        elif av and av.status == "blocked":
            st = "blocked"
        else:
            st = "available"
        out.append({
            "time_slot_id": s.id,
            "time": f"{s.start_time.strftime('%H:%M')}-{s.end_time.strftime('%H:%M')}",
            "is_peak": s.is_peak,
            "price": compute_slot_price(fac, s, avail_override=av.price_override if av else None),
            "status": st,
        })
    return out


@router.post("/recommendations")
def recommend_facilities(payload: AIRecommendationRequest, db: Session = Depends(get_db)):
    facilities = (
        db.query(Facility)
        .options(
            joinedload(Facility.images),
            joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Facility.operating_hours),
            joinedload(Facility.time_slots),
        )
        .filter(Facility.verification_status == "approved", Facility.is_active == True)
        .all()
    )

    scored = []
    for fac in facilities:
        score = 0
        reasons = []
        fac_sports = [fs.sport.name.lower() for fs in fac.facility_sports if fs.sport]
        fac_amenities = [fa.amenity.name.lower() for fa in fac.facility_amenities if fa.amenity]

        if payload.sport:
            if any(payload.sport.lower() in s for s in fac_sports):
                score += 40
                reasons.append(f"Offers {payload.sport}")
            else:
                continue

        if payload.location:
            loc_l = payload.location.lower()
            if loc_l in fac.city.lower() or loc_l in fac.address.lower() or loc_l in fac.name.lower():
                score += 30
                reasons.append(f"Located in {fac.city}")

        if payload.max_budget is not None:
            if fac.base_price_per_hour <= payload.max_budget:
                score += 20
                reasons.append(f"Within budget (₹{int(fac.base_price_per_hour)}/hr)")
            else:
                continue

        if payload.amenities:
            matched_am = [am for am in payload.amenities if any(am.lower() in fa for fa in fac_amenities)]
            if matched_am:
                score += len(matched_am) * 5
                reasons.append(f"Includes {', '.join(matched_am)}")

        score += int((fac.average_rating or 0) * 2)
        scored.append((score, fac, reasons))

    scored.sort(key=lambda x: x[0], reverse=True)
    top_candidates = scored[:5]

    grounding_data = [
        {
            "id": fac.id,
            "name": fac.name,
            "city": fac.city,
            "address": fac.address,
            "base_price_per_hour": fac.base_price_per_hour,
            "average_rating": fac.average_rating,
            "sports": [fs.sport.name for fs in fac.facility_sports if fs.sport],
            "amenities": [fa.amenity.name for fa in fac.facility_amenities if fa.amenity],
        }
        for _, fac, _ in top_candidates
    ]

    ai_summary = None
    ai_mode = "database_matched"
    notice = None

    if settings.is_gemini_configured and grounding_data:
        try:
            prompt = (
                "You are PLAYORA's Sports Facility Advisor. "
                "Recommend facilities ONLY from the JSON database records below. "
                "NEVER invent facility names, prices, amenities, or time slots. "
                f"User preferences: {json.dumps(payload.model_dump())}\n"
                f"Verified Database Facilities: {json.dumps(grounding_data)}\n"
                "Respond in 3-4 concise sentences."
            )
            ai_summary = _call_gemini(prompt)
            ai_mode = "gemini_grounded"
        except Exception as exc:
            logger.warning("Gemini recommendation error: %s", exc)
            notice = _classify_gemini_error(exc)
    else:
        notice = "Gemini API key is not configured. Showing deterministic matches from verified database facilities."

    if not ai_summary:
        if top_candidates:
            names = ", ".join(
                f"{fac.name} ({fac.city}, ₹{int(fac.base_price_per_hour)}/hr)" for _, fac, _ in top_candidates[:3]
            )
            ai_summary = f"Based on verified database listings, your top matches are: {names}."
        else:
            ai_summary = "No approved facilities matched all filter criteria. Try broadening your budget or location."

    return {
        "ai_mode": ai_mode,
        "notice": notice,
        "summary": ai_summary,
        "recommendations": [
            {
                "facility": serialize_facility(fac),
                "match_score": score,
                "reasons": reasons or ["Verified top-rated facility"],
            }
            for score, fac, reasons in top_candidates
        ],
    }


@router.post("/chat")
def ai_sports_chat(
    payload: AIChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    raw_msg = payload.message.strip()
    if not raw_msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    lang = _detect_language(raw_msg, payload.language or "auto")

    facilities = (
        db.query(Facility)
        .options(
            joinedload(Facility.images),
            joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Facility.time_slots),
        )
        .filter(Facility.verification_status == "approved", Facility.is_active == True)
        .all()
    )
    sports = db.query(SportsCategory).all()
    events = db.query(CommunityEvent).filter(CommunityEvent.status == "upcoming").limit(6).all()
    matches = db.query(MatchRequest).filter(MatchRequest.status == "open").limit(6).all()

    vocab = (
        [s.name.lower() for s in sports]
        + [f.city.lower() for f in facilities]
        + ["football", "cricket", "badminton", "tennis", "basketball", "volleyball", "swimming", "pickleball", "padel"]
        + ["bengaluru", "mumbai", "hyderabad", "delhi", "pune", "parking", "floodlights", "showers", "booking", "tomorrow", "today", "compare", "revenue", "support", "cancel", "refund"]
    )
    norm_msg = _normalize_query(raw_msg, vocab)
    recent_context = " ".join(
        [_normalize_query(t.content, vocab) for t in payload.history[-4:] if t.role == "user"] + [norm_msg]
    )
    max_budget = _extract_budget(norm_msg)
    target_date = _extract_target_date(norm_msg)

    # Role context
    user_role = current_user.role.name if current_user and current_user.role else "guest"

    # Match facilities by sport, city, amenity, name, budget, and live availability
    matched = []
    for f in facilities:
        f_sports = [fs.sport.name.lower() for fs in f.facility_sports if fs.sport]
        f_ams = [fa.amenity.name.lower() for fa in f.facility_amenities if fa.amenity]
        text_hit = (
            f.city.lower() in norm_msg
            or f.name.lower() in norm_msg
            or any(sp in norm_msg for sp in f_sports)
            or any(am in norm_msg for am in f_ams)
        )
        if not text_hit and payload.history:
            text_hit = (
                f.city.lower() in recent_context
                or f.name.lower() in recent_context
                or any(sp in recent_context for sp in f_sports)
            )
        if max_budget is not None and f.base_price_per_hour > max_budget:
            continue
        if text_hit or max_budget is not None:
            matched.append(f)

    # Fallback if user asks generic "nearby" or "available tomorrow"
    if not matched and any(w in norm_msg for w in ("near", "ground", "available", "tomorrow", "today", "compare")):
        matched = facilities[:4]
    matched = matched[:4]

    matched_cards = []
    for f in matched:
        live_slots = _get_live_slots_for_facility(db, f, target_date)
        avail_slots = [s for s in live_slots if s["status"] == "available"]
        primary_img = next((img.image_url for img in f.images if img.is_primary), f.images[0].image_url if f.images else None)
        matched_cards.append({
            "id": f.id,
            "name": f.name,
            "city": f.city,
            "price": f.base_price_per_hour,
            "rating": round(float(f.average_rating or 0), 1),
            "image": primary_img,
            "sports": [fs.sport.name for fs in f.facility_sports if fs.sport],
            "available_date": target_date.isoformat(),
            "available_slots_count": len(avail_slots),
            "sample_slots": avail_slots[:3],
        })

    # User bookings & notifications (if authenticated)
    user_bookings_data = []
    user_notifs = []
    if current_user:
        user_bookings = (
            db.query(Booking)
            .options(joinedload(Booking.facility), joinedload(Booking.sport))
            .filter(Booking.user_id == current_user.id)
            .order_by(Booking.booking_date.desc())
            .limit(5)
            .all()
        )
        user_bookings_data = [
            {
                "reference": b.booking_reference,
                "facility": b.facility.name if b.facility else "",
                "sport": b.sport.name if b.sport else "",
                "date": b.booking_date.isoformat(),
                "time": f"{b.start_time.strftime('%H:%M')}-{b.end_time.strftime('%H:%M')}",
                "status": b.status,
                "payment_status": b.payment_status,
                "total_amount": b.total_amount,
            }
            for b in user_bookings
        ]
        notifs = (
            db.query(Notification)
            .filter(Notification.user_id == current_user.id)
            .order_by(Notification.created_at.desc())
            .limit(4)
            .all()
        )
        user_notifs = [{"title": n.title, "message": n.message, "is_read": n.is_read} for n in notifs]

    # Owner analytics context (strictly gated by role)
    owner_summary = None
    if user_role in ("owner", "admin"):
        owner_facs = db.query(Facility).filter(Facility.owner_id == current_user.id).all()
        owner_fac_ids = [of.id for of in owner_facs]
        owner_bookings = (
            db.query(Booking).filter(Booking.facility_id.in_(owner_fac_ids)).all() if owner_fac_ids else []
        )
        today_str = date.today()
        today_b = [b for b in owner_bookings if b.booking_date == today_str]
        paid_rev = sum(b.total_amount for b in owner_bookings if b.payment_status == "paid")
        hour_counts = Counter(b.start_time.strftime("%H:%M") for b in owner_bookings)
        owner_summary = {
            "total_facilities": len(owner_facs),
            "today_bookings": len(today_b),
            "total_bookings": len(owner_bookings),
            "verified_revenue": round(paid_rev, 2),
            "popular_hours": [h for h, _ in hour_counts.most_common(3)],
        }

    # Gemini API if configured
    gemini_notice = None
    if settings.is_gemini_configured:
        try:
            lang_instruction = {
                "kn": "Reply in natural Kannada (ಕನ್ನಡ).",
                "hi": "Reply in natural Hindi (हिन्दी).",
                "ta": "Reply in natural Tamil (தமிழ்).",
                "te": "Reply in natural Telugu (తెలుగు).",
                "ml": "Reply in natural Malayalam (മലയാളം).",
                "en": "Reply in clear English.",
            }.get(lang, "Reply in clear English.")
            history_text = "\n".join(f"{t.role.upper()}: {t.content}" for t in payload.history[-6:])
            prompt = (
                "You are PLAYORA AI 2.0 — Sports Discovery, Booking, Community & Owner Assistant.\n"
                f"{lang_instruction}\n"
                "STRICT RULES:\n"
                "1. NEVER invent facility names, prices, slots, bookings, or payment statuses.\n"
                "2. Use ONLY the verified Database Context below.\n"
                "3. Never expose user emails, phone numbers, or private data.\n\n"
                f"Database Context: {json.dumps({'matched_facilities': matched_cards, 'sports': [s.name for s in sports], 'upcoming_events': [e.title for e in events], 'open_matches': [m.title for m in matches], 'user_role': user_role, 'user_bookings': user_bookings_data, 'owner_summary': owner_summary})}\n"
                f"History:\n{history_text}\nUSER: {raw_msg}\nASSISTANT:"
            )
            reply_text = _call_gemini(prompt)
            return _persist_and_return_chat(
                db=db,
                current_user=current_user,
                session_id=payload.session_id,
                lang=lang,
                raw_msg=raw_msg,
                reply=reply_text,
                ai_mode="gemini_grounded",
                notice=None,
                matched_cards=matched_cards,
                suggested_replies=_build_suggestions(user_role, matched_cards),
            )
        except Exception as exc:
            logger.warning("Gemini chat error: %s", exc)
            gemini_notice = _classify_gemini_error(exc)

    # Deterministic Multilingual & Role-Aware Engine
    reply = ""
    if any(w in norm_msg for w in ("revenue", "today booking", "my facility", "owner analytics", "owner stats")):
        if user_role not in ("owner", "admin"):
            reply = "Owner analytics and revenue summaries are restricted to authenticated Ground Owners. Please sign in with an Owner account."
        else:
            reply = (
                f"Owner Summary: You manage {owner_summary['total_facilities']} facility(ies), "
                f"have {owner_summary['today_bookings']} booking(s) today ({owner_summary['total_bookings']} total), "
                f"and ₹{owner_summary['verified_revenue']} in verified revenue. "
                f"Popular hours: {', '.join(owner_summary['popular_hours']) or 'No bookings yet'}."
            )
    elif "compare" in norm_msg and len(matched_cards) >= 2:
        a, b = matched_cards[0], matched_cards[1]
        reply = (
            f"Comparison ({target_date.isoformat()}):\n"
            f"1. {a['name']} ({a['city']}): ₹{int(a['price'])}/hr · {a['rating']}★ · {a['available_slots_count']} slots open\n"
            f"2. {b['name']} ({b['city']}): ₹{int(b['price'])}/hr · {b['rating']}★ · {b['available_slots_count']} slots open"
        )
    elif any(w in norm_msg for w in ("notification", "alert", "update")):
        if not current_user:
            reply = "Please sign in to check your live notifications and booking updates."
        elif not user_notifs:
            reply = "You have no notifications right now."
        else:
            reply = "Recent notifications: " + " | ".join(f"{n['title']}: {n['message']}" for n in user_notifs[:3])
    elif any(w in norm_msg for w in ("my booking", "booking status", "reservation")):
        if not current_user:
            reply = "Please sign in to view your live booking status, payment status, and QR entry passes."
        elif not user_bookings_data:
            reply = f"You have no bookings yet, {current_user.full_name}. Try searching for a ground to reserve a slot!"
        else:
            reply = "Your recent bookings: " + "; ".join(
                f"{b['reference']} at {b['facility']} on {b['date']} ({b['time']}) — {b['status']} (Payment: {b['payment_status']})"
                for b in user_bookings_data[:3]
            )
    elif any(w in norm_msg for w in ("teammate", "find player", "nearby player")):
        player_role = db.query(Role).filter(Role.name == "player").first()
        q_players = db.query(User).options(joinedload(User.player_profile)).filter(User.is_active == True)
        if player_role:
            q_players = q_players.filter(User.role_id == player_role.id)
        safe_players = [
            f"{u.full_name} ({u.player_profile.city if u.player_profile else 'India'} · {', '.join(u.player_profile.preferred_sports or [])})"
            for u in q_players.limit(4).all()
        ]
        reply = (
            "Community players active on PLAYORA (public profiles only): "
            + ("; ".join(safe_players) if safe_players else "No players found.")
            + " Visit Community Hub to join or organize a match!"
        )
    elif matched_cards:
        lines = []
        for c in matched_cards[:3]:
            slots_str = ", ".join(f"{s['time']} (₹{int(s['price'])})" for s in c["sample_slots"]) or "Check calendar"
            lines.append(
                f"• {c['name']} ({c['city']}) — ₹{int(c['price'])}/hr, {c['rating']}★ · {c['available_slots_count']} slots open on {c['available_date']} ({slots_str})"
            )
        prefix = {
            "kn": "ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಹೊಂದುವ ಪರಿಶೀಲಿತ ಕ್ರೀಡಾಂಗಣಗಳು:\n",
            "hi": "आपकी खोज से मेल खाने वाले सत्यापित स्पोर्ट्स ग्राउंड:\n",
            "ta": "உங்கள் தேடலுக்குப் பொருந்தும் சரிபார்க்கப்பட்ட மைதானங்கள்:\n",
            "te": "మీ శోధనకు సరిపోయే ధృవీకరించిన మైదానాలు:\n",
            "ml": "നിങ്ങളുടെ തിരയലിന് അനുയോജ്യമായ പരിശോധിച്ച ഗ്രൗണ്ടുകൾ:\n",
            "en": "Here are verified grounds matching your request:\n",
        }.get(lang, "Here are verified grounds matching your request:\n")
        reply = prefix + "\n".join(lines)
    elif any(w in norm_msg for w in ("support", "issue", "problem", "complaint", "feedback")):
        reply = (
            "You can submit a real support ticket right here using the 'Report Issue' button below, "
            "or check your existing tickets in your dashboard."
        )
    elif any(w in norm_msg for w in ("cancel", "refund")):
        reply = (
            "To cancel a booking, go to Player Dashboard → My Bookings and click Cancel. "
            "If the booking was paid, a refund request is automatically created and tracked."
        )
    elif any(w in norm_msg for w in ("event", "tournament")):
        ev_str = ", ".join(f"{e.title} ({e.event_date})" for e in events) or "No upcoming events"
        reply = f"Upcoming community tournaments & events: {ev_str}. Register in the Community Hub!"
    elif any(w in norm_msg for w in ("match", "team")):
        m_str = ", ".join(f"{m.title} at {m.location}" for m in matches) or "No open matches"
        reply = f"Open community matches: {m_str}. Join or create teams in the Community Hub!"
    else:
        sp_str = ", ".join(s.name for s in sports)
        reply = {
            "kn": f"PLAYORA ನಲ್ಲಿ {len(facilities)} ಪರಿಶೀಲಿತ ಕ್ರೀಡಾಂಗಣಗಳಿವೆ ({sp_str}). ನಗರ, ಕ್ರೀಡೆ ಅಥವಾ ಬಜೆಟ್ ಕೇಳಿ!",
            "hi": f"PLAYORA पर {len(facilities)} सत्यापित ग्राउंड उपलब्ध हैं ({sp_str})। शहर, खेल या बजट पूछें!",
            "ta": f"PLAYORA இல் {len(facilities)} சரிபார்க்கப்பட்ட மைதானங்கள் உள்ளன ({sp_str}). நகரம், விளையாட்டு அல்லது பட்ஜெட் கேளுங்கள்!",
            "te": f"PLAYORA లో {len(facilities)} ధృవీకరించిన మైదానాలు ఉన్నాయి ({sp_str}). నగరం, క్రీడ లేదా బడ్జెట్ అడగండి!",
            "ml": f"PLAYORA-യിൽ {len(facilities)} പരിശോധിച്ച ഗ്രൗണ്ടുകൾ ഉണ്ട് ({sp_str}). നഗരം, കായികം അല്ലെങ്കിൽ ബജറ്റ് ചോദിക്കൂ!",
            "en": f"PLAYORA has {len(facilities)} verified facilities across {sp_str}. Ask me to find grounds, check tomorrow's slots, compare venues, or check your bookings!",
        }.get(lang, f"PLAYORA has {len(facilities)} verified facilities across {sp_str}. Ask me to find grounds, check tomorrow's slots, compare venues, or check your bookings!")

    return _persist_and_return_chat(
        db=db,
        current_user=current_user,
        session_id=payload.session_id,
        lang=lang,
        raw_msg=raw_msg,
        reply=reply,
        ai_mode="db_grounded_assistant",
        notice=gemini_notice
        or (None if settings.is_gemini_configured else "Gemini API key not configured; answering directly from verified database records."),
        matched_cards=matched_cards,
        suggested_replies=_build_suggestions(user_role, matched_cards),
    )


def _persist_and_return_chat(
    db: Session,
    current_user: Optional[User],
    session_id: Optional[str],
    lang: str,
    raw_msg: str,
    reply: str,
    ai_mode: str,
    notice: Optional[str],
    matched_cards: list[dict],
    suggested_replies: list[str],
) -> dict:
    sid = session_id or f"chat_{secrets.token_hex(8)}"
    conv = db.query(ChatConversation).filter(ChatConversation.session_id == sid).first()
    if not conv:
        conv = ChatConversation(session_id=sid, user_id=current_user.id if current_user else None, language=lang)
        db.add(conv)
        db.flush()
    elif current_user and not conv.user_id:
        conv.user_id = current_user.id

    db.add(ChatMessage(conversation_id=conv.id, role="user", content=raw_msg))
    db.add(ChatMessage(conversation_id=conv.id, role="assistant", content=reply, ai_mode=ai_mode))
    db.commit()

    return {
        "session_id": sid,
        "ai_mode": ai_mode,
        "language": lang,
        "notice": notice,
        "reply": reply,
        "matched_facilities": matched_cards,
        "suggested_replies": suggested_replies,
    }


@router.get("/conversations/my")
def list_my_chat_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    convs = (
        db.query(ChatConversation)
        .options(joinedload(ChatConversation.messages))
        .filter(ChatConversation.user_id == current_user.id)
        .order_by(ChatConversation.updated_at.desc())
        .limit(10)
        .all()
    )
    return [
        {
            "id": c.id,
            "session_id": c.session_id,
            "language": c.language,
            "updated_at": c.updated_at,
            "messages": [
                {"id": m.id, "role": m.role, "content": m.content, "created_at": m.created_at}
                for m in c.messages[-10:]
            ],
        }
        for c in convs
    ]


def _build_suggestions(role: str, matched_cards: list[dict]) -> list[str]:
    if role in ("owner", "admin"):
        return ["Show today's bookings & revenue", "Popular booking hours", "Check open complaints"]
    if matched_cards:
        return [
            f"Compare {matched_cards[0]['name']} and {matched_cards[1]['name']}" if len(matched_cards) >= 2 else "Show grounds available tomorrow",
            "Which facilities have parking?",
            "How does QR entry work?",
        ]
    return [
        "Football grounds in Bengaluru",
        "Show badminton courts under ₹800",
        "Find players for a match",
        "Check my bookings",
    ]


@router.post("/support-ticket", status_code=status.HTTP_201_CREATED)
def create_ai_support_ticket(
    payload: AISupportTicketRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket = Complaint(
        user_id=current_user.id,
        facility_id=payload.facility_id,
        booking_id=payload.booking_id,
        subject=payload.subject.strip(),
        description=payload.description.strip(),
        status="open",
    )
    db.add(ticket)
    create_notification(
        db,
        current_user.id,
        "Support Ticket Created",
        f"Your support ticket '{ticket.subject}' has been logged (status: open).",
        category="system",
    )
    db.commit()
    db.refresh(ticket)
    return {
        "id": ticket.id,
        "subject": ticket.subject,
        "status": ticket.status,
        "created_at": ticket.created_at,
    }


@router.get("/support-tickets/my")
def list_my_support_tickets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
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


@router.post("/owner/update-price")
def ai_owner_update_price(
    payload: AIOwnerPriceUpdateRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    if current_user.role.name != "admin" and fac.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only update pricing for your own facilities")

    if not payload.confirmed:
        return {
            "requires_confirmation": True,
            "message": f"Confirm updating {fac.name} base price from ₹{fac.base_price_per_hour} to ₹{payload.new_base_price}/hr?",
        }

    fac.base_price_per_hour = payload.new_base_price
    db.commit()
    return {
        "requires_confirmation": False,
        "facility_id": fac.id,
        "facility_name": fac.name,
        "new_base_price": fac.base_price_per_hour,
    }
