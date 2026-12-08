from datetime import date, timedelta
import os
import httpx
import pytest
import pytest_asyncio

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./test_playora_suite.db"

from app.core.config import get_settings  # noqa: E402
get_settings.cache_clear()

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.db.seed import seed_database  # noqa: E402
from app.main import app  # noqa: E402


@pytest_asyncio.fixture(scope="module")
async def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if os.path.exists("test_playora_suite.db"):
        os.remove("test_playora_suite.db")


async def _login(client: httpx.AsyncClient, email: str, password: str = "Playora@123") -> dict:
    res = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.mark.asyncio
async def test_health_and_public_discovery(client: httpx.AsyncClient):
    r = await client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    stats = await client.get("/api/v1/public/stats")
    assert stats.status_code == 200
    assert stats.json()["total_facilities"] >= 6

    facs = await client.get("/api/v1/facilities?location=Bengaluru")
    assert facs.status_code == 200
    assert len(facs.json()) >= 2


@pytest.mark.asyncio
async def test_registration_login_refresh_and_rbac(client: httpx.AsyncClient):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "newplayer@playora.app",
            "full_name": "New Player",
            "password": "StrongPassword123",
            "role": "player",
        },
    )
    assert reg.status_code == 201
    refresh_tok = reg.json()["refresh_token"]

    ref = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_tok})
    assert ref.status_code == 200
    player_headers = {"Authorization": f"Bearer {ref.json()['access_token']}"}

    # Player must be blocked from Admin & Owner endpoints
    assert (await client.get("/api/v1/admin/overview", headers=player_headers)).status_code == 403
    assert (await client.get("/api/v1/owner/facilities", headers=player_headers)).status_code == 403

    admin_headers = await _login(client, "admin@playora.app")
    ov = await client.get("/api/v1/admin/overview", headers=admin_headers)
    assert ov.status_code == 200
    assert ov.json()["total_facilities"] >= 6


@pytest.mark.asyncio
async def test_booking_concurrency_payment_qr_and_cancellation(client: httpx.AsyncClient):
    player_headers = await _login(client, "player@playora.app")
    owner_headers = await _login(client, "owner@playora.app")

    fac = (await client.get("/api/v1/facilities")).json()[0]
    sport_id = fac["sports"][0]["id"]
    target_date = (date.today() + timedelta(days=4)).isoformat()

    avail = (await client.get(f"/api/v1/facilities/{fac['id']}/availability?slot_date={target_date}&sport_id={sport_id}")).json()
    slot = avail["slots"][0]

    # 1. Book slot
    b1 = await client.post(
        "/api/v1/bookings",
        headers=player_headers,
        json={"facility_id": fac["id"], "sport_id": sport_id, "time_slot_id": slot["time_slot_id"], "booking_date": target_date},
    )
    assert b1.status_code == 201
    booking = b1.json()
    assert booking["total_amount"] == slot["price"]

    # 2. Double booking prevented
    b2 = await client.post(
        "/api/v1/bookings",
        headers=player_headers,
        json={"facility_id": fac["id"], "sport_id": sport_id, "time_slot_id": slot["time_slot_id"], "booking_date": target_date},
    )
    assert b2.status_code == 409

    # 3. Create order & reject invalid signature
    ord_r = (await client.post("/api/v1/payments/create-order", headers=player_headers, json={"booking_id": booking["id"]})).json()
    bad_ver = await client.post(
        "/api/v1/payments/verify",
        headers=player_headers,
        json={"booking_id": booking["id"], "order_id": ord_r["order_id"], "payment_id": "pay_bad", "signature": "TAMPERED"},
    )
    assert bad_ver.status_code == 400

    # 4. Valid verification -> QR generated
    ok_ver = await client.post(
        "/api/v1/payments/verify",
        headers=player_headers,
        json={"booking_id": booking["id"], "order_id": ord_r["order_id"], "payment_id": "pay_ok", "signature": "DEV_TEST_VERIFIED"},
    )
    assert ok_ver.status_code == 200
    qr_token = ok_ver.json()["qr_token"]
    assert qr_token.startswith("PLAYORA-QR-")

    # 5. QR first check-in succeeds; repeated check-in prevented
    qr1 = (await client.post("/api/v1/bookings/verify-qr", headers=owner_headers, json={"qr_token": qr_token, "mark_checked_in": True})).json()
    assert qr1["valid"] is True
    qr2 = (await client.post("/api/v1/bookings/verify-qr", headers=owner_headers, json={"qr_token": qr_token, "mark_checked_in": True})).json()
    assert qr2["valid"] is False
    assert qr2["already_checked_in"] is True

    # 6. Cancel booking -> refunded
    can = await client.post(f"/api/v1/bookings/{booking['id']}/cancel", headers=player_headers, json={"reason": "Rain"})
    assert can.status_code == 200
    assert can.json()["status"] == "cancelled"
    assert can.json()["payment_status"] == "refunded"


@pytest.mark.asyncio
async def test_matchmaking_teams_events_and_ai(client: httpx.AsyncClient):
    p1 = await _login(client, "player@playora.app")
    p2 = await _login(client, "ananya@playora.app")

    # Matchmaking: create, join, duplicate join rejected, leave
    m_res = await client.post(
        "/api/v1/matches",
        headers=p1,
        json={
            "sport_id": 1,
            "title": "Pytest 5v5",
            "location": "Bengaluru",
            "match_date": (date.today() + timedelta(days=2)).isoformat(),
            "match_time": "18:00:00",
            "required_players": 10,
        },
    )
    assert m_res.status_code == 201
    mid = m_res.json()["id"]

    assert (await client.post(f"/api/v1/matches/{mid}/join", headers=p2)).status_code == 200
    assert (await client.post(f"/api/v1/matches/{mid}/join", headers=p2)).status_code == 400
    assert (await client.post(f"/api/v1/matches/{mid}/leave", headers=p2)).status_code == 200

    # AI groundedness
    ai_rec = await client.post("/api/v1/ai/recommendations", json={"sport": "Football", "location": "Bengaluru", "max_budget": 2000})
    assert ai_rec.status_code == 200
    assert len(ai_rec.json()["recommendations"]) >= 1

    ai_chat = await client.post("/api/v1/ai/chat", json={"message": "Which football grounds are in Bengaluru?"})
    assert ai_chat.status_code == 200
    assert "Indiranagar" in ai_chat.json()["reply"] or "Bengaluru" in ai_chat.json()["reply"]
