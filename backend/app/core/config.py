from functools import lru_cache
import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_ROOT_DIR = _BACKEND_DIR.parent
_IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_BACKEND_DIR / ".env"), str(_ROOT_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "PLAYORA"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    DATABASE_URL: str = "sqlite:////tmp/playora.db" if _IS_VERCEL else "sqlite:///./playora.db"

    JWT_SECRET_KEY: str = "playora-dev-secret-key-change-in-production-32chars"
    JWT_REFRESH_SECRET_KEY: str = "playora-dev-refresh-key-change-in-production-32chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    RATE_LIMIT_PER_MINUTE: int = 120
    UPLOAD_DIR: str = "/tmp/uploads" if _IS_VERCEL else "uploads"
    MAX_UPLOAD_SIZE_MB: int = 5
    REDIS_URL: str = ""

    GEMINI_API_KEY: str = ""
    GOOGLE_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    GOOGLE_CLIENT_ID: str = ""
    POSTGRES_URL: str = ""
    POSTGRES_PRISMA_URL: str = ""
    SUPABASE_DB_URL: str = ""

    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    GOOGLE_MAPS_API_KEY: str = ""
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_PROJECT_ID: str = ""

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@playora.app"

    @property
    def is_razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET)

    @property
    def effective_gemini_key(self) -> str:
        key = (
            self.GEMINI_API_KEY
            or self.GOOGLE_API_KEY
            or os.environ.get("GEMINI_API_KEY", "")
            or os.environ.get("GOOGLE_API_KEY", "")
            or ""
        ).strip()
        if key in ("", "your_actual_api_key", "YOUR_GEMINI_API_KEY"):
            return ""
        return key

    @property
    def is_gemini_configured(self) -> bool:
        return bool(self.effective_gemini_key)

    @property
    def is_smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_USER and self.SMTP_PASSWORD)

    @property
    def is_maps_configured(self) -> bool:
        return bool(self.GOOGLE_MAPS_API_KEY)

    @property
    def effective_google_client_id(self) -> str:
        return (
            self.GOOGLE_CLIENT_ID
            or os.environ.get("GOOGLE_CLIENT_ID", "")
            or os.environ.get("VITE_GOOGLE_CLIENT_ID", "")
        ).strip()

    @property
    def effective_firebase_project_id(self) -> str:
        return (
            self.FIREBASE_PROJECT_ID
            or os.environ.get("FIREBASE_PROJECT_ID", "")
            or os.environ.get("VITE_FIREBASE_PROJECT_ID", "")
        ).strip()

    @property
    def is_firebase_auth_configured(self) -> bool:
        return bool(self.effective_firebase_project_id or self.FIREBASE_CREDENTIALS_PATH.strip())

    @property
    def is_google_auth_configured(self) -> bool:
        return bool(self.effective_google_client_id)

    @property
    def effective_database_url(self) -> str:
        candidates = [
            os.environ.get("DATABASE_URL", "").strip(),
            os.environ.get("POSTGRES_URL", "").strip(),
            os.environ.get("POSTGRES_PRISMA_URL", "").strip(),
            os.environ.get("SUPABASE_DB_URL", "").strip(),
            self.POSTGRES_URL.strip(),
            self.POSTGRES_PRISMA_URL.strip(),
            self.SUPABASE_DB_URL.strip(),
            self.DATABASE_URL.strip(),
        ]
        # Prefer any explicit PostgreSQL URL over the default SQLite path
        raw = next((c for c in candidates if c.startswith(("postgres://", "postgresql://", "postgresql+"))), "")
        if not raw:
            raw = self.DATABASE_URL.strip()
        if raw.startswith("postgres://"):
            raw = "postgresql+psycopg://" + raw[len("postgres://"):]
        elif raw.startswith("postgresql://") and "+psycopg" not in raw:
            raw = "postgresql+psycopg://" + raw[len("postgresql://"):]
        return raw

    @property
    def is_persistent_database(self) -> bool:
        return self.effective_database_url.startswith("postgresql") or (not _IS_VERCEL)


@lru_cache()
def get_settings() -> Settings:
    return Settings()
