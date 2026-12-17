from datetime import datetime, timedelta, timezone
import secrets
from fastapi import APIRouter, Depends, HTTPException, status
import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models import OwnerProfile, PlayerProfile, Role, User
from app.schemas.schemas import (
    EmailVerifyRequest,
    FirebaseAuthRequest,
    ForgotPasswordRequest,
    GoogleAuthRequest,
    ProfileUpdate,
    RefreshTokenRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserLogin,
    UserRegister,
)
from app.services.serializers import create_notification, serialize_user

router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


@router.get("/providers")
def get_auth_providers():
    """Safe public metadata for enabled auth methods & database persistence status."""
    db_url = settings.effective_database_url
    return {
        "firebase_enabled": settings.is_firebase_auth_configured,
        "firebase_project_id": settings.effective_firebase_project_id or None,
        "google_enabled": settings.is_google_auth_configured,
        "google_client_id": settings.effective_google_client_id if settings.is_google_auth_configured else None,
        "database_type": "postgresql" if db_url.startswith("postgresql") else "sqlite",
        "persistent_database": settings.is_persistent_database,
    }


def _verify_firebase_id_token(id_token: str) -> dict:
    """Verify Firebase Auth ID token using firebase-admin or Google's public Firebase certs."""
    if not settings.is_firebase_auth_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Auth is not configured on backend. Set FIREBASE_PROJECT_ID (or FIREBASE_CREDENTIALS_PATH).",
        )

    decoded = None
    if settings.FIREBASE_CREDENTIALS_PATH.strip():
        try:
            import firebase_admin
            from firebase_admin import auth as fb_auth, credentials

            if not firebase_admin._apps:
                cred = credentials.Certificate(settings.FIREBASE_CREDENTIALS_PATH.strip())
                firebase_admin.initialize_app(cred)
            decoded = fb_auth.verify_id_token(id_token)
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Firebase authentication token.",
            )
    else:
        try:
            from google.auth.transport import requests as google_requests
            from google.oauth2 import id_token as google_id_token

            decoded = google_id_token.verify_firebase_token(
                id_token,
                google_requests.Request(),
                audience=settings.effective_firebase_project_id,
            )
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Firebase authentication token.",
            )

    email = (decoded.get("email") or "").strip().lower()
    if not email or not decoded.get("uid") and not decoded.get("user_id") and not decoded.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Firebase token missing email or UID.")

    return {
        "uid": decoded.get("uid") or decoded.get("user_id") or decoded.get("sub"),
        "email": email,
        "email_verified": bool(decoded.get("email_verified", False)),
        "full_name": (decoded.get("name") or email.split("@")[0]).strip(),
        "avatar_url": decoded.get("picture"),
    }


@router.post("/firebase")
def firebase_auth_bridge(payload: FirebaseAuthRequest, db: Session = Depends(get_db)):
    """Verify Firebase Auth token and issue backend JWT for booking, facility, and AI endpoints."""
    fb = _verify_firebase_id_token(payload.id_token)
    user = db.query(User).filter(User.email == fb["email"]).first()

    if user:
        if not user.is_active or user.is_suspended:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account is suspended or inactive")
        if fb.get("avatar_url") and not user.avatar_url:
            user.avatar_url = fb["avatar_url"]
        if fb["email_verified"] and not user.is_verified:
            user.is_verified = True
        db.commit()
        db.refresh(user)
        role_name = user.role.name if user.role else "player"
        return {
            "needs_consent": False,
            "is_new_user": False,
            "access_token": create_access_token(str(user.id), role_name),
            "refresh_token": create_refresh_token(str(user.id), role_name),
            "token_type": "bearer",
            "user": serialize_user(user),
        }

    if not payload.consent_granted:
        return {
            "needs_consent": True,
            "is_new_user": True,
            "profile": {
                "uid": fb["uid"],
                "email": fb["email"],
                "full_name": (payload.full_name or fb["full_name"]).strip(),
                "avatar_url": fb.get("avatar_url"),
            },
            "message": "Please confirm your role and grant permission to create your PLAYORA account.",
        }

    role = db.query(Role).filter(Role.name == payload.role).first()
    if not role:
        role = Role(name=payload.role, description=f"{payload.role.title()} role")
        db.add(role)
        db.flush()

    full_name = (payload.full_name or fb["full_name"]).strip() or fb["email"].split("@")[0]
    user = User(
        email=fb["email"],
        full_name=full_name,
        phone=payload.phone,
        avatar_url=fb.get("avatar_url"),
        password_hash=hash_password(secrets.token_urlsafe(32)),
        role_id=role.id,
        is_active=True,
        is_verified=fb["email_verified"],
        verification_token=None,
    )
    db.add(user)
    db.flush()

    if payload.role == "owner":
        db.add(
            OwnerProfile(
                user_id=user.id,
                business_name=(payload.business_name or "").strip() or f"{full_name} Sports",
            )
        )
    else:
        db.add(PlayerProfile(user_id=user.id, preferred_sports=[]))

    create_notification(
        db,
        user.id,
        "Welcome to PLAYORA",
        "Your account was created securely via Firebase Authentication.",
        category="system",
    )
    db.commit()
    db.refresh(user)

    return {
        "needs_consent": False,
        "is_new_user": True,
        "access_token": create_access_token(str(user.id), role.name),
        "refresh_token": create_refresh_token(str(user.id), role.name),
        "token_type": "bearer",
        "user": serialize_user(user),
    }


def _verify_google_id_token(id_token: str) -> dict:
    expected_aud = settings.effective_google_client_id
    if not expected_aud:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID in backend environment variables.",
        )
    try:
        resp = httpx.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": id_token},
            timeout=10.0,
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Google authentication servers right now.",
        )
    if resp.status_code != 200:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired Google token.")

    info = resp.json()
    if info.get("aud") != expected_aud:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token audience mismatch.")

    email_verified = str(info.get("email_verified", "")).lower() == "true"
    email = (info.get("email") or "").strip().lower()
    if not email or not email_verified:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google account email is not verified.")

    return {
        "email": email,
        "full_name": (info.get("name") or email.split("@")[0]).strip(),
        "avatar_url": info.get("picture"),
        "google_sub": info.get("sub"),
    }


@router.post("/google")
def google_auth(payload: GoogleAuthRequest, db: Session = Depends(get_db)):
    """Verified Google Sign-In / Sign-Up. Never silently creates a new account without explicit user permission."""
    gprofile = _verify_google_id_token(payload.id_token)
    user = db.query(User).filter(User.email == gprofile["email"]).first()

    if user:
        if not user.is_active or user.is_suspended:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account is suspended or inactive")
        if gprofile.get("avatar_url") and not user.avatar_url:
            user.avatar_url = gprofile["avatar_url"]
        if not user.is_verified:
            user.is_verified = True
        db.commit()
        db.refresh(user)
        role_name = user.role.name if user.role else "player"
        return {
            "needs_consent": False,
            "is_new_user": False,
            "access_token": create_access_token(str(user.id), role_name),
            "refresh_token": create_refresh_token(str(user.id), role_name),
            "token_type": "bearer",
            "user": serialize_user(user),
        }

    # New user: REQUIRE explicit permission checkbox & role choice before creating account
    if not payload.consent_granted:
        return {
            "needs_consent": True,
            "is_new_user": True,
            "profile": {
                "email": gprofile["email"],
                "full_name": gprofile["full_name"],
                "avatar_url": gprofile["avatar_url"],
            },
            "message": "Please review your Google profile and grant permission to create your PLAYORA account.",
        }

    role = db.query(Role).filter(Role.name == payload.role).first()
    if not role:
        role = Role(name=payload.role, description=f"{payload.role.title()} role")
        db.add(role)
        db.flush()

    user = User(
        email=gprofile["email"],
        full_name=gprofile["full_name"],
        phone=payload.phone,
        avatar_url=gprofile.get("avatar_url"),
        password_hash=hash_password(secrets.token_urlsafe(32)),
        role_id=role.id,
        is_active=True,
        is_verified=True,
        verification_token=None,
    )
    db.add(user)
    db.flush()

    if payload.role == "owner":
        db.add(
            OwnerProfile(
                user_id=user.id,
                business_name=(payload.business_name or "").strip() or f"{gprofile['full_name']} Sports",
            )
        )
    else:
        db.add(PlayerProfile(user_id=user.id, preferred_sports=[]))

    create_notification(
        db,
        user.id,
        "Welcome to PLAYORA",
        "Your account was created securely with your verified Google permission.",
        category="system",
    )
    db.commit()
    db.refresh(user)

    return {
        "needs_consent": False,
        "is_new_user": True,
        "access_token": create_access_token(str(user.id), role.name),
        "refresh_token": create_refresh_token(str(user.id), role.name),
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, db: Session = Depends(get_db)):
    norm_email = str(payload.email).strip().lower()
    existing = db.query(User).filter(User.email == norm_email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email is already registered")

    role = db.query(Role).filter(Role.name == payload.role).first()
    if not role:
        role = Role(name=payload.role, description=f"{payload.role.title()} role")
        db.add(role)
        db.flush()

    verification_token = secrets.token_urlsafe(24)
    user = User(
        email=norm_email,
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role_id=role.id,
        is_active=True,
        is_verified=False,
        verification_token=verification_token,
    )
    db.add(user)
    db.flush()

    if payload.role == "owner":
        db.add(
            OwnerProfile(
                user_id=user.id,
                business_name=payload.business_name or f"{payload.full_name.strip()} Sports",
            )
        )
    else:
        db.add(PlayerProfile(user_id=user.id, preferred_sports=[]))

    create_notification(
        db,
        user.id,
        "Welcome to PLAYORA",
        "Your account has been created. Verify your email to unlock all features.",
        category="system",
    )
    db.commit()
    db.refresh(user)

    access_token = create_access_token(str(user.id), role.name)
    refresh_token = create_refresh_token(str(user.id), role.name)

    response = {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": serialize_user(user),
        "email_delivery": "sent" if settings.is_smtp_configured else "smtp_not_configured",
    }
    if settings.APP_ENV == "development" and not settings.is_smtp_configured:
        response["dev_verification_token"] = verification_token
    return response


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLogin, db: Session = Depends(get_db)):
    norm_email = str(payload.email).strip().lower()
    user = db.query(User).filter(User.email == norm_email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active or user.is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account is suspended or inactive")

    role_name = user.role.name if user.role else "player"
    return {
        "access_token": create_access_token(str(user.id), role_name),
        "refresh_token": create_refresh_token(str(user.id), role_name),
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@router.post("/refresh")
def refresh_tokens(payload: RefreshTokenRequest, db: Session = Depends(get_db)):
    decoded = decode_refresh_token(payload.refresh_token)
    user_id = decoded.get("sub")
    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user or not user.is_active or user.is_suspended:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user for refresh")
    role_name = user.role.name if user.role else "player"
    return {
        "access_token": create_access_token(str(user.id), role_name),
        "refresh_token": create_refresh_token(str(user.id), role_name),
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@router.post("/verify-email")
def verify_email(payload: EmailVerifyRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.verification_token == payload.token).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token")
    user.is_verified = True
    user.verification_token = None
    db.commit()
    return {"message": "Email verified successfully", "is_verified": True}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == str(payload.email).strip().lower()).first()
    if not user:
        return {
            "message": "If an account exists for that email, reset instructions have been prepared.",
            "email_delivery": "sent" if settings.is_smtp_configured else "smtp_not_configured",
        }
    reset_token = secrets.token_urlsafe(24)
    user.reset_token = reset_token
    user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(hours=1)
    db.commit()
    resp = {
        "message": "Password reset token generated.",
        "email_delivery": "sent" if settings.is_smtp_configured else "smtp_not_configured",
    }
    if settings.APP_ENV == "development" and not settings.is_smtp_configured:
        resp["dev_reset_token"] = reset_token
    return resp


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.reset_token == payload.token).first()
    if not user or not user.reset_token_expires_at:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset token")
    exp = user.reset_token_expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token has expired")
    user.password_hash = hash_password(payload.new_password)
    user.reset_token = None
    user.reset_token_expires_at = None
    db.commit()
    return {"message": "Password has been reset successfully"}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data = serialize_user(current_user)
    if current_user.player_profile:
        data["player_profile"] = {
            "city": current_user.player_profile.city,
            "preferred_sports": current_user.player_profile.preferred_sports or [],
            "skill_level": current_user.player_profile.skill_level,
            "bio": current_user.player_profile.bio,
            "recently_viewed_facility_ids": current_user.player_profile.recently_viewed_facility_ids or [],
        }
    if current_user.owner_profile:
        data["owner_profile"] = {
            "business_name": current_user.owner_profile.business_name,
            "gst_or_tax_id": current_user.owner_profile.gst_or_tax_id,
            "payout_account": current_user.owner_profile.payout_account,
            "is_kyc_verified": current_user.owner_profile.is_kyc_verified,
        }
    return data


@router.put("/profile")
def update_profile(
    payload: ProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url

    role_name = current_user.role.name if current_user.role else "player"
    if role_name == "player":
        profile = current_user.player_profile or PlayerProfile(user_id=current_user.id)
        if payload.city is not None:
            profile.city = payload.city
        if payload.preferred_sports is not None:
            profile.preferred_sports = payload.preferred_sports
        if payload.skill_level is not None:
            profile.skill_level = payload.skill_level
        if payload.bio is not None:
            profile.bio = payload.bio
        db.add(profile)
    elif role_name == "owner":
        profile = current_user.owner_profile or OwnerProfile(
            user_id=current_user.id, business_name=f"{current_user.full_name} Sports"
        )
        if payload.business_name is not None:
            profile.business_name = payload.business_name
        if payload.gst_or_tax_id is not None:
            profile.gst_or_tax_id = payload.gst_or_tax_id
        if payload.payout_account is not None:
            profile.payout_account = payload.payout_account
        db.add(profile)

    db.commit()
    db.refresh(current_user)
    return get_me(current_user=current_user, db=db)
