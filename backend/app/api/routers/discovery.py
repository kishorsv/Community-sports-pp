import asyncio
from datetime import date, datetime, timedelta, timezone
import math
import time
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query
import httpx
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models import (
    CommunityEvent,
    Facility,
    FacilityAmenity,
    FacilitySport,
    MatchRequest,
)
from app.services.serializers import serialize_facility

router = APIRouter(prefix="/discovery", tags=["All-India Live Discovery"])

_CACHE: Dict[str, Tuple[float, dict]] = {}
_CACHE_TTL_SECONDS = 300  # 5 minutes

_SPORTS_KEYWORDS = [
    "sports",
    "cricket",
    "football",
    "badminton",
    "tennis",
    "basketball",
    "stadium",
    "swimming",
    "volleyball",
    "turf",
    "club",
]

_VALID_OSM_KEYS = {"leisure", "club", "sport"}
_VALID_OSM_VALUES = {
    "sports_centre",
    "sports_hall",
    "stadium",
    "pitch",
    "swimming_pool",
    "track",
    "fitness_centre",
    "sport",
    "multi",
    "cricket",
    "football",
    "soccer",
    "badminton",
    "tennis",
    "basketball",
    "volleyball",
    "swimming",
    "table_tennis",
    "hockey",
    "kabaddi",
    "golf",
    "padel",
    "pickleball",
    "squash",
    "athletics",
    "skating",
    "ice_rink",
    "fitness",
    "recreation_ground",
    "playground",
}

_HEADERS = {
    "User-Agent": "PLAYORA-Community-Sports/1.0 (https://community-sports-pp-ffpl.vercel.app)",
    "Accept": "application/json",
}


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2) ** 2
    )
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _format_address_from_photon(props: dict) -> str:
    parts = [
        props.get("street"),
        props.get("locality") or props.get("district"),
        props.get("city") or props.get("county"),
        props.get("state"),
        props.get("postcode"),
    ]
    seen: List[str] = []
    for p in parts:
        val = str(p).strip() if p else ""
        if val and val.lower() not in {x.lower() for x in seen}:
            seen.append(val)
    return ", ".join(seen) or "India"


async def _reverse_geocode_india(client: httpx.AsyncClient, lat: float, lng: float) -> dict:
    try:
        resp = await client.get(
            "https://photon.komoot.io/reverse",
            params={"lat": lat, "lon": lng},
            timeout=8.0,
        )
        if resp.status_code == 200:
            feats = resp.json().get("features", [])
            if feats:
                p = feats[0].get("properties", {})
                city = p.get("city") or p.get("town") or p.get("village") or p.get("county") or ""
                district = p.get("county") or p.get("district") or city
                state = p.get("state") or ""
                return {
                    "label": ", ".join(x for x in [p.get("district") or p.get("locality"), city, state] if x)
                    or f"{lat:.4f}, {lng:.4f}",
                    "city": city,
                    "district": district,
                    "state": state,
                    "postcode": p.get("postcode") or "",
                    "lat": lat,
                    "lng": lng,
                    "source": "gps",
                }
    except Exception:
        pass
    return {
        "label": f"{lat:.4f}, {lng:.4f}",
        "city": "",
        "district": "",
        "state": "",
        "postcode": "",
        "lat": lat,
        "lng": lng,
        "source": "gps",
    }


async def _geocode_india_place(client: httpx.AsyncClient, query: str) -> Optional[dict]:
    q_clean = query.strip()
    if not q_clean:
        return None
    # Primary: Nominatim (handles districts, taluks, villages, pincodes across India very accurately)
    try:
        resp = await client.get(
            "https://nominatim.openstreetmap.org/search",
            params={
                "q": q_clean if "india" in q_clean.lower() else f"{q_clean}, India",
                "format": "jsonv2",
                "countrycodes": "in",
                "addressdetails": 1,
                "limit": 1,
            },
            timeout=9.0,
        )
        if resp.status_code == 200:
            rows = resp.json()
            if rows:
                row = rows[0]
                addr = row.get("address") or {}
                city = (
                    addr.get("city")
                    or addr.get("town")
                    or addr.get("village")
                    or addr.get("suburb")
                    or addr.get("municipality")
                    or addr.get("county")
                    or ""
                )
                district = addr.get("state_district") or addr.get("county") or city
                state = addr.get("state") or ""
                return {
                    "label": row.get("display_name") or q_clean,
                    "city": city,
                    "district": district,
                    "state": state,
                    "postcode": addr.get("postcode") or "",
                    "lat": float(row["lat"]),
                    "lng": float(row["lon"]),
                    "source": "search",
                }
    except Exception:
        pass

    # Fallback: Photon
    try:
        resp = await client.get(
            "https://photon.komoot.io/api/",
            params={"q": q_clean, "limit": 5},
            timeout=8.0,
        )
        if resp.status_code == 200:
            for feat in resp.json().get("features", []):
                p = feat.get("properties") or {}
                if (p.get("countrycode") or "").upper() != "IN":
                    continue
                coords = (feat.get("geometry") or {}).get("coordinates") or []
                if len(coords) < 2:
                    continue
                city = p.get("city") or p.get("county") or p.get("name") or ""
                state = p.get("state") or ""
                return {
                    "label": ", ".join(x for x in [p.get("name"), city, state, "India"] if x),
                    "city": city,
                    "district": p.get("county") or p.get("district") or city,
                    "state": state,
                    "postcode": p.get("postcode") or "",
                    "lat": float(coords[1]),
                    "lng": float(coords[0]),
                    "source": "search",
                }
    except Exception:
        pass

    return None


def _is_sports_feature(props: dict) -> bool:
    osm_key = (props.get("osm_key") or "").lower()
    osm_val = (props.get("osm_value") or "").lower()
    name = (props.get("name") or "").lower()
    if osm_key in _VALID_OSM_KEYS and osm_val in _VALID_OSM_VALUES:
        return True
    if osm_key == "leisure" and osm_val not in ("park", "garden", "nature_reserve"):
        return True
    if any(k in name for k in _SPORTS_KEYWORDS):
        return osm_key not in ("boundary", "place", "highway", "railway")
    return False


async def _fetch_photon_clubs(
    client: httpx.AsyncClient,
    term: str,
    lat: float,
    lng: float,
    bbox: str,
    use_tags: bool,
) -> List[dict]:
    params: List[Tuple[str, Any]] = [
        ("q", term),
        ("lat", lat),
        ("lon", lng),
        ("bbox", bbox),
        ("limit", 25),
    ]
    if use_tags:
        params.extend(
            [
                ("osm_tag", "leisure:sports_centre"),
                ("osm_tag", "leisure:stadium"),
                ("osm_tag", "leisure:pitch"),
                ("osm_tag", "leisure:swimming_pool"),
                ("osm_tag", "club:sport"),
            ]
        )
    try:
        resp = await client.get("https://photon.komoot.io/api/", params=params, timeout=9.0)
        if resp.status_code != 200:
            return []
        return resp.json().get("features", [])
    except Exception:
        return []


async def _fetch_nominatim_clubs(
    client: httpx.AsyncClient,
    term: str,
    viewbox: str,
) -> List[dict]:
    try:
        resp = await client.get(
            "https://nominatim.openstreetmap.org/search",
            params={
                "q": term,
                "format": "jsonv2",
                "countrycodes": "in",
                "viewbox": viewbox,
                "bounded": 1,
                "addressdetails": 1,
                "extratags": 1,
                "limit": 15,
            },
            timeout=9.0,
        )
        if resp.status_code != 200:
            return []
        return resp.json()
    except Exception:
        return []


@router.get("/india")
async def discover_all_india(
    q: Optional[str] = Query(None, description="City, district, taluk, village, pincode, or club name in India"),
    lat: Optional[float] = Query(None, ge=-90, le=90),
    lng: Optional[float] = Query(None, ge=-180, le=180),
    sport: Optional[str] = Query(None),
    radius_km: float = Query(20.0, ge=1.0, le=100.0),
    db: Session = Depends(get_db),
):
    """Real-time all-India sports club discovery combining live OpenStreetMap data, PLAYORA verified venues, and nearby tournaments."""
    has_coords = lat is not None and lng is not None
    query_text = (q or "").strip()
    sport_text = (sport or "").strip()

    if not has_coords and not query_text:
        raise HTTPException(status_code=400, detail="Provide either live GPS coordinates (lat, lng) or a place name in India.")

    cache_key = f"{query_text.lower()}|{round(lat, 3) if lat is not None else ''}|{round(lng, 3) if lng is not None else ''}|{sport_text.lower()}|{int(radius_km)}"
    now = time.time()
    cached_external: Optional[dict] = None
    if cache_key in _CACHE and now - _CACHE[cache_key][0] < _CACHE_TTL_SECONDS:
        cached_external = _CACHE[cache_key][1]

    directory_notice: Optional[str] = None
    resolved: Optional[dict] = None
    india_directory: List[dict] = []

    if cached_external is not None:
        resolved = cached_external["resolved"]
        india_directory = cached_external["india_directory"]
        directory_notice = cached_external.get("directory_notice")
    else:
        async with httpx.AsyncClient(headers=_HEADERS, follow_redirects=True) as client:
            if has_coords:
                resolved = await _reverse_geocode_india(client, lat, lng)  # type: ignore[arg-type]
            else:
                resolved = await _geocode_india_place(client, query_text)

            if not resolved:
                return {
                    "resolved_location": None,
                    "radius_km": radius_km,
                    "playora_facilities": [],
                    "india_directory": [],
                    "tournaments": [],
                    "open_matches": [],
                    "directory_notice": f"Could not find '{query_text}' in India. Try including the district or state (e.g. 'Mandya, Karnataka').",
                    "sources": ["playora_db", "openstreetmap_photon_nominatim"],
                }

            c_lat = resolved["lat"]
            c_lng = resolved["lng"]
            lat_delta = radius_km / 111.0
            lng_delta = radius_km / max(20.0, 111.0 * math.cos(math.radians(c_lat)))
            bbox = f"{c_lng - lng_delta:.5f},{c_lat - lat_delta:.5f},{c_lng + lng_delta:.5f},{c_lat + lat_delta:.5f}"
            viewbox = f"{c_lng - lng_delta:.5f},{c_lat + lat_delta:.5f},{c_lng + lng_delta:.5f},{c_lat - lat_delta:.5f}"

            search_terms = [sport_text] if sport_text else ["sports", "stadium", "cricket", "football", "badminton"]
            tasks = [
                _fetch_photon_clubs(client, "sports", c_lat, c_lng, bbox, use_tags=True),
                _fetch_photon_clubs(client, search_terms[0], c_lat, c_lng, bbox, use_tags=False),
                _fetch_nominatim_clubs(client, f"{sport_text} sports club".strip() if sport_text else "sports club", viewbox),
            ]
            if len(search_terms) > 1:
                tasks.append(_fetch_photon_clubs(client, "stadium", c_lat, c_lng, bbox, use_tags=False))
                tasks.append(_fetch_photon_clubs(client, "cricket", c_lat, c_lng, bbox, use_tags=False))
                tasks.append(_fetch_photon_clubs(client, "badminton", c_lat, c_lng, bbox, use_tags=False))

            results = await asyncio.gather(*tasks, return_exceptions=True)

            dedup: Dict[str, dict] = {}
            any_external_ok = False

            # Process Photon feature lists
            for idx, res in enumerate(results):
                if isinstance(res, Exception) or not isinstance(res, list):
                    continue
                if res:
                    any_external_ok = True
                is_nominatim = idx == 2
                if is_nominatim:
                    for item in res:
                        try:
                            f_lat = float(item["lat"])
                            f_lng = float(item["lon"])
                        except Exception:
                            continue
                        dist = _haversine_km(c_lat, c_lng, f_lat, f_lng)
                        if dist > radius_km:
                            continue
                        name = (item.get("name") or item.get("display_name", "").split(",")[0]).strip()
                        if not name:
                            continue
                        key = f"{name.lower()}|{round(f_lat, 3)}|{round(f_lng, 3)}"
                        addr = item.get("address") or {}
                        extra = item.get("extratags") or {}
                        dedup[key] = {
                            "id": f"osm-{item.get('osm_id') or key}",
                            "name": name,
                            "category": (item.get("type") or item.get("category") or "sports_centre").replace("_", " ").title(),
                            "sport": (extra.get("sport") or sport_text or item.get("type") or "Multi-Sport").replace(";", ", ").replace("_", " ").title(),
                            "address": item.get("display_name") or "",
                            "city": addr.get("city") or addr.get("town") or addr.get("village") or resolved.get("city") or "",
                            "district": addr.get("state_district") or addr.get("county") or resolved.get("district") or "",
                            "state": addr.get("state") or resolved.get("state") or "",
                            "postcode": addr.get("postcode") or "",
                            "latitude": f_lat,
                            "longitude": f_lng,
                            "distance_km": round(dist, 2),
                            "phone": extra.get("phone") or extra.get("contact:phone") or None,
                            "website": extra.get("website") or extra.get("contact:website") or None,
                            "opening_hours": extra.get("opening_hours") or None,
                            "surface": extra.get("surface") or None,
                            "source": "openstreetmap",
                            "is_verified_playora": False,
                        }
                else:
                    for feat in res:
                        props = feat.get("properties") or {}
                        if (props.get("countrycode") or "").upper() != "IN":
                            continue
                        if not _is_sports_feature(props):
                            continue
                        coords = (feat.get("geometry") or {}).get("coordinates") or []
                        if len(coords) < 2:
                            continue
                        f_lat, f_lng = float(coords[1]), float(coords[0])
                        dist = _haversine_km(c_lat, c_lng, f_lat, f_lng)
                        if dist > radius_km:
                            continue
                        name = (props.get("name") or "").strip()
                        if not name:
                            continue
                        key = f"{name.lower()}|{round(f_lat, 3)}|{round(f_lng, 3)}"
                        if key in dedup:
                            continue
                        osm_val = (props.get("osm_value") or "sports_centre").replace("_", " ").title()
                        dedup[key] = {
                            "id": f"osm-{props.get('osm_id') or key}",
                            "name": name,
                            "category": osm_val,
                            "sport": (sport_text or osm_val).replace("_", " ").title(),
                            "address": _format_address_from_photon(props),
                            "city": props.get("city") or props.get("town") or props.get("village") or resolved.get("city") or "",
                            "district": props.get("county") or props.get("district") or resolved.get("district") or "",
                            "state": props.get("state") or resolved.get("state") or "",
                            "postcode": props.get("postcode") or "",
                            "latitude": f_lat,
                            "longitude": f_lng,
                            "distance_km": round(dist, 2),
                            "phone": None,
                            "website": None,
                            "opening_hours": None,
                            "surface": None,
                            "source": "openstreetmap",
                            "is_verified_playora": False,
                        }

            india_directory = sorted(dedup.values(), key=lambda x: x["distance_km"])[:40]
            if not any_external_ok and not india_directory:
                directory_notice = "Live OpenStreetMap directory returned no matching sports clubs for this radius. Try expanding the search radius (e.g. 50 km or 100 km)."

            _CACHE[cache_key] = (
                now,
                {
                    "resolved": resolved,
                    "india_directory": india_directory,
                    "directory_notice": directory_notice,
                },
            )

    # Query verified PLAYORA facilities from real DB
    c_lat = resolved["lat"]
    c_lng = resolved["lng"]
    city_lower = (resolved.get("city") or "").lower()
    state_lower = (resolved.get("state") or "").lower()
    district_lower = (resolved.get("district") or "").lower()
    q_lower = query_text.lower()

    db_facilities = (
        db.query(Facility)
        .options(
            joinedload(Facility.images),
            joinedload(Facility.facility_sports).joinedload(FacilitySport.sport),
            joinedload(Facility.facility_amenities).joinedload(FacilityAmenity.amenity),
            joinedload(Facility.operating_hours),
            joinedload(Facility.owner),
        )
        .filter(Facility.is_active == True, Facility.verification_status == "approved")
        .all()
    )

    playora_facilities: List[dict] = []
    for fac in db_facilities:
        if sport_text:
            if not any(
                sport_text.lower() in (fs.sport.slug.lower() + " " + fs.sport.name.lower())
                for fs in fac.facility_sports
                if fs.sport
            ):
                continue

        dist: Optional[float] = None
        if fac.latitude is not None and fac.longitude is not None:
            dist = round(_haversine_km(c_lat, c_lng, fac.latitude, fac.longitude), 2)

        text_match = (
            (q_lower and (q_lower in fac.city.lower() or q_lower in fac.name.lower() or q_lower in fac.address.lower() or q_lower in (fac.state or "").lower()))
            or (city_lower and city_lower in fac.city.lower())
            or (district_lower and district_lower in fac.city.lower())
        )
        if (dist is not None and dist <= radius_km) or text_match:
            item = serialize_facility(fac)
            item["distance_km"] = dist
            item["is_verified_playora"] = True
            playora_facilities.append(item)

    playora_facilities.sort(key=lambda x: x["distance_km"] if x["distance_km"] is not None else 99999.0)

    # Upcoming tournaments & open matches near this place / city / radius
    today = date.today()
    events = (
        db.query(CommunityEvent)
        .options(
            joinedload(CommunityEvent.sport),
            joinedload(CommunityEvent.facility),
            joinedload(CommunityEvent.organizer),
            joinedload(CommunityEvent.registrations),
        )
        .filter(CommunityEvent.status == "upcoming", CommunityEvent.event_date >= today)
        .order_by(CommunityEvent.event_date.asc())
        .all()
    )

    tournaments: List[dict] = []
    for ev in events:
        if sport_text and ev.sport and sport_text.lower() not in (ev.sport.slug.lower() + " " + ev.sport.name.lower()):
            continue
        ev_dist: Optional[float] = None
        if ev.facility and ev.facility.latitude is not None and ev.facility.longitude is not None:
            ev_dist = round(_haversine_km(c_lat, c_lng, ev.facility.latitude, ev.facility.longitude), 2)
        loc_lower = (ev.location or "").lower()
        near_ev = (
            (ev_dist is not None and ev_dist <= max(radius_km, 40.0))
            or (city_lower and city_lower in loc_lower)
            or (state_lower and state_lower in loc_lower)
            or (q_lower and q_lower in loc_lower)
        )
        if near_ev or (not tournaments and len(events) > 0 and radius_km >= 50):
            tournaments.append(
                {
                    "id": ev.id,
                    "title": ev.title,
                    "description": ev.description,
                    "sport_name": ev.sport.name if ev.sport else "Multi-Sport",
                    "organizer_name": ev.organizer.full_name if ev.organizer else "PLAYORA Organizer",
                    "location": ev.location,
                    "facility_id": ev.facility_id,
                    "facility_name": ev.facility.name if ev.facility else None,
                    "event_date": str(ev.event_date),
                    "start_time": ev.start_time.strftime("%H:%M") if ev.start_time else "",
                    "max_teams": ev.max_teams,
                    "registered_count": len(ev.registrations),
                    "entry_fee": ev.entry_fee,
                    "distance_km": ev_dist,
                }
            )

    matches = (
        db.query(MatchRequest)
        .options(
            joinedload(MatchRequest.sport),
            joinedload(MatchRequest.organizer),
            joinedload(MatchRequest.participants),
            joinedload(MatchRequest.facility),
        )
        .filter(MatchRequest.status == "open", MatchRequest.match_date >= today)
        .order_by(MatchRequest.match_date.asc())
        .all()
    )

    open_matches: List[dict] = []
    for m in matches:
        if sport_text and m.sport and sport_text.lower() not in (m.sport.slug.lower() + " " + m.sport.name.lower()):
            continue
        m_dist: Optional[float] = None
        if m.facility and m.facility.latitude is not None and m.facility.longitude is not None:
            m_dist = round(_haversine_km(c_lat, c_lng, m.facility.latitude, m.facility.longitude), 2)
        loc_lower = (m.location or "").lower()
        if (
            (m_dist is not None and m_dist <= max(radius_km, 40.0))
            or (city_lower and city_lower in loc_lower)
            or (q_lower and q_lower in loc_lower)
        ):
            active_p = [p for p in m.participants if p.status != "removed"]
            open_matches.append(
                {
                    "id": m.id,
                    "title": m.title,
                    "sport_name": m.sport.name if m.sport else "Multi-Sport",
                    "organizer_name": m.organizer.full_name if m.organizer else "",
                    "location": m.location,
                    "match_date": str(m.match_date),
                    "match_time": m.match_time.strftime("%H:%M") if m.match_time else "",
                    "required_players": m.required_players,
                    "joined_count": len(active_p),
                    "skill_level": m.skill_level,
                    "distance_km": m_dist,
                }
            )

    return {
        "resolved_location": resolved,
        "radius_km": radius_km,
        "playora_facilities": playora_facilities,
        "india_directory": india_directory,
        "tournaments": tournaments,
        "open_matches": open_matches,
        "directory_notice": directory_notice,
        "sources": ["playora_db", "openstreetmap_photon_nominatim"],
    }
