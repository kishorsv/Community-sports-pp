from datetime import datetime, timedelta, timezone
import secrets
from fastapi import APIRouter, Depends, HTTPException, status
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
    ForgotPasswordRequest,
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


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email is already registered")

    role = db.query(Role).filter(Role.name == payload.role).first()
    if not role:
        role = Role(name=payload.role, description=f"{payload.role.title()} role")
        db.add(role)
        db.flush()

    verification_token = secrets.token_urlsafe(24)
    user = User(
        email=payload.email.lower(),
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
    user = db.query(User).filter(User.email == payload.email.lower()).first()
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
    user = db.query(User).filter(User.email == payload.email.lower()).first()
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
