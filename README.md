# PLAYORA — Smart Community Sports Ground & Facility Booking Platform

PLAYORA is a full-stack sports facility booking ecosystem connecting **Players**, **Sports Ground Owners**, and **Platform Administrators**.

## Architecture & Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS v4, Framer Motion, React Router v7, Lucide Icons, `qrcode.react`
- **Backend:** Python, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic
- **Database:** PostgreSQL (production) / SQLite (zero-config local development)
- **Auth & Security:** JWT access + refresh tokens, bcrypt password hashing, RBAC (`player`, `owner`, `admin`), rate limiting, CORS, server-side pricing & transactional double-booking prevention
- **Integrations:** Razorpay (with HMAC-SHA256 signature verification), Google Gemini API (`google-genai`, strictly grounded in database records), Google Maps coordinate links, SMTP notifications

## Project Structure

- `backend/app/models/models.py` — 24+ normalized SQLAlchemy models (`roles`, `users`, `player_profiles`, `owner_profiles`, `facilities`, `facility_images`, `sports_categories`, `facility_sports`, `amenities`, `facility_amenities`, `operating_hours`, `time_slots`, `availability`, `bookings`, `booking_payments`, `split_payment_shares`, `refunds`, `reviews`, `favourites`, `teams`, `team_members`, `match_requests`, `match_participants`, `notifications`, `complaints`, `admin_logs`)
- `backend/alembic/` — Alembic migrations (`initial_schema` included)
- `backend/app/api/routers/` — Modular REST APIs (`auth`, `facilities`, `bookings`, `community`, `admin`, `ai`)
- `frontend/src/pages/` — Public pages (`HomePage`, `ExplorePage`, `FacilityDetailsPage`, `CommunityPage`, `AuthPages`) and role-protected dashboards (`PlayerDashboard`, `OwnerDashboard`, `AdminDashboard`)

## Local Development Setup

### 1. Environment Variables
Copy `.env.example` to `.env` in the repository root and configure your keys:
- `DATABASE_URL` (defaults to `sqlite:///./playora.db`; set `postgresql+psycopg://...` for PostgreSQL)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (optional in local dev; shows explicit unconfigured dev-verification mode when omitted)
- `GEMINI_API_KEY` (optional in local dev; falls back to deterministic database matching with an explicit notice when omitted)
- `GOOGLE_MAPS_API_KEY`, `SMTP_*` (optional)

### 2. Run Backend (FastAPI + Swagger)
```powershell
cd backend
python -m alembic upgrade head
python -m uvicorn app.main:app --reload --port 8000
```
Swagger API documentation is available at `http://localhost:8000/docs`.

### 3. Run Frontend (Vite)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### Seeded Demo Accounts (Password: `Playora@123`)
- **Player:** `player@playora.app`
- **Ground Owner:** `owner@playora.app`
- **Admin:** `admin@playora.app`

## Running Tests

```powershell
cd backend
python -m pytest -v
```

```powershell
cd frontend
npm run build
```

## Production Deployment

1. **Database:** Provision Managed PostgreSQL (Render, Neon, or Supabase) and set `DATABASE_URL=postgresql+psycopg://user:pass@host:5432/playora`.
2. **Backend (Render):** Deploy `backend/` with build command `pip install -r requirements.txt && alembic upgrade head` and start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `APP_ENV=production` and all secrets.
3. **Frontend (Vercel):** Deploy `frontend/` with build command `npm run build`, output directory `dist`, and `VITE_API_BASE_URL=https://your-backend-url/api/v1`.
4. Kishor sv
5. 
   
