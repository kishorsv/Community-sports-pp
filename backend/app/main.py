from collections import defaultdict
from contextlib import asynccontextmanager
import logging
import os
import time
from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.routers import admin, ai, auth, bookings, community, discovery, facilities, ws
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine, get_db
from app.core.realtime import realtime_manager
from app.db.seed import seed_database

logger = logging.getLogger("playora")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

settings = get_settings()

# Simple in-memory sliding window rate limiter per client IP
_rate_buckets: dict[str, list[float]] = defaultdict(list)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.APP_ENV == "production" and "change-this" in settings.JWT_SECRET_KEY:
        logger.error("CRITICAL: JWT_SECRET_KEY is using a development default in production!")
    if not settings.is_gemini_configured:
        logger.warning("GEMINI_API_KEY not set — AI Chatbot will use deterministic database-grounded retrieval.")
    if not settings.is_razorpay_configured:
        logger.warning("RAZORPAY_KEY_ID/SECRET not set — Payment gateway running in unconfigured dev mode.")
    if not settings.REDIS_URL:
        logger.info("REDIS_URL not set — WebSocket Pub/Sub using single-process in-memory manager.")

    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        seed_database(db)
        logger.info("Database connection verified and schema/seed ready.")
    finally:
        db.close()
    await realtime_manager.startup()
    yield
    await realtime_manager.shutdown()


app = FastAPI(
    title="PLAYORA API",
    description="Smart Community Sports Ground & Facility Booking Platform",
    version="1.0.0",
    lifespan=lifespan,
)

_cors_origins = list(settings.BACKEND_CORS_ORIGINS)
if settings.FRONTEND_URL and settings.FRONTEND_URL not in _cors_origins:
    _cors_origins.append(settings.FRONTEND_URL)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if settings.APP_ENV != "test":
        client_ip = request.client.host if request.client else "unknown"
        now = time.time()
        window_start = now - 60.0
        bucket = [ts for ts in _rate_buckets[client_ip] if ts > window_start]
        if len(bucket) >= settings.RATE_LIMIT_PER_MINUTE:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please try again in a minute."},
            )
        bucket.append(now)
        _rate_buckets[client_ip] = bucket
    response: Response = await call_next(request)
    return response


os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

api_prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=api_prefix)
app.include_router(facilities.router, prefix=api_prefix)
app.include_router(bookings.router, prefix=api_prefix)
app.include_router(community.router, prefix=api_prefix)
app.include_router(admin.router, prefix=api_prefix)
app.include_router(ai.router, prefix=api_prefix)
app.include_router(discovery.router, prefix=api_prefix)
app.include_router(ws.router, prefix=api_prefix)


@app.get("/health")
@app.get("/api/v1/health")
def health_check(db: Session = Depends(get_db)):
    db_status = "connected"
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        logger.error("Database health check failed: %s", exc)
        db_status = "disconnected"
        return JSONResponse(status_code=503, content={"status": "degraded", "database": db_status})

    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "env": settings.APP_ENV,
        "database": db_status,
        "integrations": {
            "gemini": settings.is_gemini_configured,
            "razorpay": settings.is_razorpay_configured,
            "redis": bool(settings.REDIS_URL),
            "google_maps": settings.is_maps_configured,
        },
    }
