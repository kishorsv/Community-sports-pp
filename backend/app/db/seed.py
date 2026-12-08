from datetime import date, time, timedelta
import secrets
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import (
    Amenity,
    CommunityEvent,
    EventRegistration,
    Facility,
    FacilityAmenity,
    FacilityImage,
    FacilitySport,
    MatchParticipant,
    MatchRequest,
    OperatingHour,
    OwnerProfile,
    PlayerProfile,
    Review,
    Role,
    SiteMedia,
    SportsCategory,
    Team,
    TeamMember,
    TimeSlot,
    User,
)


def seed_database(db: Session) -> None:
    # 1. Roles
    role_defs = [
        ("player", "Player / Customer who discovers and books sports facilities"),
        ("owner", "Sports Ground Owner who manages facilities, slots, and revenue"),
        ("admin", "Platform Administrator with full operational oversight"),
    ]
    roles = {}
    for name, desc in role_defs:
        role = db.query(Role).filter(Role.name == name).first()
        if not role:
            role = Role(name=name, description=desc)
            db.add(role)
            db.flush()
        roles[name] = role

    # 2. Sports Categories
    sport_defs = [
        ("Football", "football", "trophy", "5v5, 7v7, and 11v11 FIFA-grade turf pitches"),
        ("Cricket", "cricket", "target", "Box cricket arenas, turf nets, and floodlit grounds"),
        ("Badminton", "badminton", "wind", "BWF-certified wooden and synthetic indoor courts"),
        ("Tennis", "tennis", "circle-dot", "Hard, clay, and floodlit championship courts"),
        ("Basketball", "basketball", "dribbble", "Indoor maplewood and outdoor half/full courts"),
        ("Pickleball", "pickleball", "sparkles", "Dedicated tournament-spec pickleball courts"),
        ("Padel", "padel", "layers", "Panoramic glass-walled padel courts"),
        ("Swimming", "swimming", "waves", "Temperature-controlled Olympic & lap pools"),
    ]
    sports = {}
    for name, slug, icon, desc in sport_defs:
        sp = db.query(SportsCategory).filter(SportsCategory.slug == slug).first()
        if not sp:
            sp = SportsCategory(name=name, slug=slug, icon=icon, description=desc)
            db.add(sp)
            db.flush()
        sports[slug] = sp

    # 3. Amenities
    amenity_defs = [
        ("Floodlights", "sun"),
        ("Changing Rooms", "shirt"),
        ("Parking", "car"),
        ("Drinking Water", "droplets"),
        ("First Aid", "heart-pulse"),
        ("Equipment Rental", "package"),
        ("Cafe & Refreshments", "coffee"),
        ("Showers", "shower-head"),
        ("CCTV Security", "shield-check"),
        ("Spectator Seating", "users"),
    ]
    amenities = {}
    for name, icon in amenity_defs:
        am = db.query(Amenity).filter(Amenity.name == name).first()
        if not am:
            am = Amenity(name=name, icon=icon)
            db.add(am)
            db.flush()
        amenities[name] = am

    # Seed default curated SiteMedia if empty
    if db.query(SiteMedia).count() == 0:
        default_media = [
            ("hero_landscape", "Hero Sky & Turf Landscape", "https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1600&q=85", "Floodlit green football turf under open sky", 1),
            ("cta_landscape", "Final CTA Stadium Landscape", "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=1600&q=85", "Green stadium pitch at golden hour", 2),
            ("community_1", "Community Football Match", "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80", "Community football players on turf", 3),
            ("community_2", "Community Tennis Doubles", "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80", "Players on outdoor tennis court", 4),
            ("sport_football", "Football", "https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=900&q=80", "Football turf pitch", 5),
            ("sport_cricket", "Cricket", "https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=900&q=80", "Floodlit cricket stadium", 6),
            ("sport_basketball", "Basketball", "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80", "Indoor basketball court", 7),
            ("sport_tennis", "Tennis", "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80", "Championship tennis court", 8),
            ("sport_badminton", "Badminton", "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80", "Indoor badminton court", 9),
            ("sport_volleyball", "Volleyball", "https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?auto=format&fit=crop&w=900&q=80", "Volleyball match", 10),
            ("sport_swimming", "Swimming", "https://images.unsplash.com/photo-1519315901367-f34ff9154487?auto=format&fit=crop&w=900&q=80", "Olympic lap pool", 11),
            ("sport_athletics", "Athletics", "https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=900&q=80", "Synthetic running track", 12),
        ]
        for key, title, url, alt, order in default_media:
            db.add(SiteMedia(section_key=key, title=title, image_url=url, alt_text=alt, is_active=True, display_order=order))

    # Skip seeding demo users & facilities if facilities already exist
    if db.query(Facility).count() > 0:
        if db.query(CommunityEvent).count() == 0:
            player_user = db.query(User).filter(User.email == "player@playora.app").first()
            fac0 = db.query(Facility).first()
            if player_user and fac0:
                ev1 = CommunityEvent(
                    organizer_id=player_user.id,
                    sport_id=sports["football"].id,
                    facility_id=fac0.id,
                    title="Bengaluru Weekend 7v7 Cup",
                    description="Knockout 7v7 community turf tournament with floodlit finals.",
                    location=f"{fac0.name}, {fac0.city}",
                    event_date=date.today() + timedelta(days=7),
                    start_time=time(17, 0),
                    max_teams=12,
                    entry_fee=1500.0,
                    status="upcoming",
                )
                ev2 = CommunityEvent(
                    organizer_id=player_user.id,
                    sport_id=sports["badminton"].id,
                    title="Koramangala Doubles Open",
                    description="Community mixed & mens doubles badminton championship.",
                    location="SmashLab Indoor Badminton Hub, Bengaluru",
                    event_date=date.today() + timedelta(days=10),
                    start_time=time(9, 0),
                    max_teams=16,
                    entry_fee=600.0,
                    status="upcoming",
                )
                db.add_all([ev1, ev2])
                db.flush()
                db.add(EventRegistration(event_id=ev1.id, user_id=player_user.id, status="registered", points_awarded=15))
        db.commit()
        return

    # 4. Demo Users
    admin_user = User(
        email="admin@playora.app",
        full_name="Arjun Mehta (Admin)",
        phone="+91-9800000001",
        password_hash=hash_password("Playora@123"),
        role_id=roles["admin"].id,
        is_verified=True,
        is_active=True,
    )
    owner_user = User(
        email="owner@playora.app",
        full_name="Vikram Rao",
        phone="+91-9800000002",
        password_hash=hash_password("Playora@123"),
        role_id=roles["owner"].id,
        is_verified=True,
        is_active=True,
    )
    player_user = User(
        email="player@playora.app",
        full_name="Rohan Kapoor",
        phone="+91-9800000003",
        password_hash=hash_password("Playora@123"),
        role_id=roles["player"].id,
        is_verified=True,
        is_active=True,
    )
    player_two = User(
        email="ananya@playora.app",
        full_name="Ananya Sharma",
        phone="+91-9800000004",
        password_hash=hash_password("Playora@123"),
        role_id=roles["player"].id,
        is_verified=True,
        is_active=True,
    )
    db.add_all([admin_user, owner_user, player_user, player_two])
    db.flush()

    db.add(OwnerProfile(
        user_id=owner_user.id,
        business_name="Apex Arena Sports Pvt Ltd",
        gst_or_tax_id="29ABCDE1234F1Z5",
        payout_account="HDFC-XXXX-8821",
        is_kyc_verified=True,
    ))
    db.add(PlayerProfile(
        user_id=player_user.id,
        city="Bengaluru",
        preferred_sports=["Football", "Badminton", "Pickleball"],
        skill_level="Competitive",
        bio="Midfielder & weekend badminton regular.",
    ))
    db.add(PlayerProfile(
        user_id=player_two.id,
        city="Bengaluru",
        preferred_sports=["Tennis", "Badminton"],
        skill_level="Intermediate",
        bio="Always up for doubles matches after work.",
    ))

    # 5. Facilities
    facility_specs = [
        {
            "name": "Apex Turf Arena — Indiranagar",
            "slug": "apex-turf-arena-indiranagar",
            "description": "FIFA-quality shock-absorbent artificial turf with LED stadium floodlights, dugout seating, and pro-grade box cricket nets.",
            "address": "100 Feet Road, HAL 2nd Stage, Indiranagar",
            "city": "Bengaluru",
            "state": "Karnataka",
            "postal_code": "560038",
            "lat": 12.9784,
            "lng": 77.6408,
            "price": 1400.0,
            "featured": True,
            "manual": False,
            "sports": [("football", 1400.0), ("cricket", 1200.0)],
            "amenities": ["Floodlights", "Changing Rooms", "Parking", "Drinking Water", "First Aid", "CCTV Security"],
            "images": [
                ("https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80", "Main 7v7 Floodlit Turf", True),
                ("https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=1200&q=80", "Evening Match Pitch", False),
            ],
        },
        {
            "name": "SmashLab Indoor Badminton Hub",
            "slug": "smashlab-indoor-badminton-hub",
            "description": "8 BWF-approved cushioned synthetic courts with anti-glare overhead lighting, pro-shop stringing, and air-conditioned lounge.",
            "address": "14th Main, Koramangala 4th Block",
            "city": "Bengaluru",
            "state": "Karnataka",
            "postal_code": "560034",
            "lat": 12.9352,
            "lng": 77.6245,
            "price": 650.0,
            "featured": True,
            "manual": False,
            "sports": [("badminton", 650.0), ("pickleball", 700.0)],
            "amenities": ["Changing Rooms", "Parking", "Drinking Water", "Equipment Rental", "Cafe & Refreshments", "Showers"],
            "images": [
                ("https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1200&q=80", "BWF Synthetic Court", True),
                ("https://images.unsplash.com/photo-1613918108466-292b78a8ef95?auto=format&fit=crop&w=1200&q=80", "Indoor Court Lighting", False),
            ],
        },
        {
            "name": "Skyline Padel & Tennis Club",
            "slug": "skyline-padel-tennis-club",
            "description": "Rooftop panoramic padel courts and DecoTurf hard tennis courts overlooking the Mumbai skyline with coaching & equipment rental.",
            "address": "Link Road, Bandra West",
            "city": "Mumbai",
            "state": "Maharashtra",
            "postal_code": "400050",
            "lat": 19.0596,
            "lng": 72.8295,
            "price": 1800.0,
            "featured": True,
            "manual": True,
            "sports": [("tennis", 1600.0), ("padel", 2000.0), ("pickleball", 1100.0)],
            "amenities": ["Floodlights", "Changing Rooms", "Parking", "Cafe & Refreshments", "Equipment Rental", "Spectator Seating"],
            "images": [
                ("https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=1200&q=80", "Championship Hard Court", True),
                ("https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=1200&q=80", "Evening Tennis Session", False),
            ],
        },
        {
            "name": "Deccan Hoops & Multisport Arena",
            "slug": "deccan-hoops-multisport-arena",
            "description": "FIBA-spec indoor maplewood basketball court and high-ceiling futsal enclosure built for leagues and corporate tournaments.",
            "address": "Financial District, Gachibowli",
            "city": "Hyderabad",
            "state": "Telangana",
            "postal_code": "500032",
            "lat": 17.4401,
            "lng": 78.3489,
            "price": 1500.0,
            "featured": True,
            "manual": False,
            "sports": [("basketball", 1500.0), ("football", 1700.0)],
            "amenities": ["Floodlights", "Changing Rooms", "Parking", "First Aid", "Spectator Seating", "Drinking Water"],
            "images": [
                ("https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1200&q=80", "Indoor Maplewood Court", True),
            ],
        },
        {
            "name": "Velocity Cricket & Turf Park",
            "slug": "velocity-cricket-turf-park",
            "description": "Full-length bowling machine lanes, floodlit box cricket arena, and high-density turf with video replay analysis.",
            "address": "Sector 29, DLF Phase IV",
            "city": "Delhi NCR",
            "state": "Haryana",
            "postal_code": "122002",
            "lat": 28.4675,
            "lng": 77.0816,
            "price": 1300.0,
            "featured": False,
            "manual": False,
            "sports": [("cricket", 1300.0), ("football", 1450.0)],
            "amenities": ["Floodlights", "Parking", "Drinking Water", "Equipment Rental", "CCTV Security"],
            "images": [
                ("https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=1200&q=80", "Floodlit Cricket Nets", True),
            ],
        },
        {
            "name": "AquaPulse Olympic Aquatics",
            "slug": "aquapulse-olympic-aquatics",
            "description": "Temperature-controlled 50m Olympic pool with electronic timing pads, heated showers, and dedicated lap lanes.",
            "address": "Baner Road, Balewadi",
            "city": "Pune",
            "state": "Maharashtra",
            "postal_code": "411045",
            "lat": 18.5679,
            "lng": 73.7707,
            "price": 500.0,
            "featured": False,
            "manual": False,
            "sports": [("swimming", 500.0)],
            "amenities": ["Changing Rooms", "Showers", "Parking", "First Aid", "CCTV Security"],
            "images": [
                ("https://images.unsplash.com/photo-1519315901367-f34ff9154487?auto=format&fit=crop&w=1200&q=80", "50m Competition Pool", True),
            ],
        },
    ]

    created_facilities = []
    slot_windows = [
        (time(6, 0), time(7, 0), "Early Morning", False, 0.85),
        (time(7, 0), time(8, 0), "Morning", False, 1.0),
        (time(8, 0), time(9, 0), "Morning", False, 1.0),
        (time(16, 0), time(17, 0), "Afternoon", False, 0.9),
        (time(17, 0), time(18, 0), "Evening", True, 1.2),
        (time(18, 0), time(19, 0), "Peak Evening", True, 1.3),
        (time(19, 0), time(20, 0), "Peak Evening", True, 1.3),
        (time(20, 0), time(21, 0), "Prime Night", True, 1.25),
        (time(21, 0), time(22, 0), "Night", False, 1.0),
    ]

    for spec in facility_specs:
        fac = Facility(
            owner_id=owner_user.id,
            name=spec["name"],
            slug=spec["slug"],
            description=spec["description"],
            address=spec["address"],
            city=spec["city"],
            state=spec["state"],
            postal_code=spec["postal_code"],
            latitude=spec["lat"],
            longitude=spec["lng"],
            base_price_per_hour=spec["price"],
            requires_manual_approval=spec["manual"],
            verification_status="approved",
            is_active=True,
            is_featured=spec["featured"],
            average_rating=4.8 if spec["featured"] else 4.6,
            total_reviews=1,
        )
        db.add(fac)
        db.flush()

        for url, caption, is_primary in spec["images"]:
            db.add(FacilityImage(facility_id=fac.id, image_url=url, caption=caption, is_primary=is_primary))

        primary_sport_id = None
        for sp_slug, sp_price in spec["sports"]:
            if primary_sport_id is None:
                primary_sport_id = sports[sp_slug].id
            db.add(FacilitySport(facility_id=fac.id, sport_id=sports[sp_slug].id, hourly_price_override=sp_price))

        for am_name in spec["amenities"]:
            db.add(FacilityAmenity(facility_id=fac.id, amenity_id=amenities[am_name].id))

        for day in range(7):
            db.add(OperatingHour(facility_id=fac.id, day_of_week=day, open_time=time(6, 0), close_time=time(22, 0), is_closed=False))

        for st, et, label, is_peak, mult in slot_windows:
            db.add(TimeSlot(
                facility_id=fac.id,
                sport_id=primary_sport_id,
                start_time=st,
                end_time=et,
                label=label,
                is_peak=is_peak,
                price_multiplier=mult,
                is_active=True,
            ))

        created_facilities.append(fac)

    # 6. Genuine Seed Reviews (linked to real users & facilities)
    db.add(Review(
        user_id=player_user.id,
        facility_id=created_facilities[0].id,
        rating=5,
        comment="Superb FIFA-grade turf and bright floodlights. Zero puddles even after rain.",
        is_verified_booking=True,
    ))
    db.add(Review(
        user_id=player_two.id,
        facility_id=created_facilities[1].id,
        rating=5,
        comment="Clean courts, great grip, and smooth QR check-in at reception.",
        is_verified_booking=True,
    ))

    # 7. Seed Community Team & Match Request
    team = Team(
        name="Indiranagar Strikers FC",
        sport_id=sports["football"].id,
        captain_id=player_user.id,
        city="Bengaluru",
        description="Friendly 7v7 squad playing every Wednesday & Saturday evening.",
        max_members=14,
        invite_code=f"IND-{secrets.token_hex(3).upper()}",
    )
    db.add(team)
    db.flush()
    db.add(TeamMember(team_id=team.id, user_id=player_user.id, role="captain", status="active"))
    db.add(TeamMember(team_id=team.id, user_id=player_two.id, role="member", status="active"))

    match = MatchRequest(
        organizer_id=player_user.id,
        sport_id=sports["football"].id,
        facility_id=created_facilities[0].id,
        title="7v7 Floodlit Friendly Match",
        location="Apex Turf Arena — Indiranagar, Bengaluru",
        match_date=date.today() + timedelta(days=2),
        match_time=time(19, 0),
        required_players=14,
        skill_level="Intermediate",
        notes="Bring turf studs. Cost split equally among all 14 players.",
        status="open",
    )
    db.add(match)
    db.flush()
    db.add(MatchParticipant(match_request_id=match.id, user_id=player_user.id, status="approved"))
    db.add(MatchParticipant(match_request_id=match.id, user_id=player_two.id, status="joined"))

    db.commit()
