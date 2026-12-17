from datetime import date, datetime, time
from typing import Any, List, Optional
from pydantic import BaseModel, EmailStr, Field


# --- Auth & Users ---
class UserRegister(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: Optional[str] = Field(None, max_length=32)
    password: str = Field(..., min_length=8, max_length=128)
    role: str = Field(default="player", pattern="^(player|owner)$")
    business_name: Optional[str] = Field(None, max_length=160)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class GoogleAuthRequest(BaseModel):
    id_token: str = Field(..., min_length=20)
    role: str = Field(default="player", pattern="^(player|owner)$")
    consent_granted: bool = False
    phone: Optional[str] = Field(None, max_length=32)
    business_name: Optional[str] = Field(None, max_length=160)


class FirebaseAuthRequest(BaseModel):
    id_token: str = Field(..., min_length=20)
    role: str = Field(default="player", pattern="^(player|owner)$")
    consent_granted: bool = False
    full_name: Optional[str] = Field(None, max_length=120)
    phone: Optional[str] = Field(None, max_length=32)
    business_name: Optional[str] = Field(None, max_length=160)


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(..., min_length=8, max_length=128)


class EmailVerifyRequest(BaseModel):
    token: str


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    phone: Optional[str] = None
    role: str
    is_verified: bool
    is_active: bool
    is_suspended: bool
    avatar_url: Optional[str] = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    phone: Optional[str] = Field(None, max_length=32)
    avatar_url: Optional[str] = Field(None, max_length=512)
    city: Optional[str] = Field(None, max_length=100)
    preferred_sports: Optional[List[str]] = None
    skill_level: Optional[str] = Field(None, max_length=50)
    bio: Optional[str] = None
    business_name: Optional[str] = Field(None, max_length=160)
    gst_or_tax_id: Optional[str] = Field(None, max_length=64)
    payout_account: Optional[str] = Field(None, max_length=120)


# --- Facilities & Slots ---
class FacilityImageIn(BaseModel):
    image_url: str
    caption: Optional[str] = None
    is_primary: bool = False


class FacilitySportIn(BaseModel):
    sport_id: int
    hourly_price_override: Optional[float] = Field(None, gt=0)


class OperatingHourIn(BaseModel):
    day_of_week: int = Field(..., ge=0, le=6)
    open_time: time
    close_time: time
    is_closed: bool = False


class FacilityCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=10)
    address: str = Field(..., min_length=5, max_length=255)
    city: str = Field(..., min_length=2, max_length=100)
    state: Optional[str] = None
    postal_code: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    base_price_per_hour: float = Field(..., gt=0)
    requires_manual_approval: bool = False
    sports: List[FacilitySportIn] = Field(default_factory=list)
    amenity_ids: List[int] = Field(default_factory=list)
    images: List[FacilityImageIn] = Field(default_factory=list)
    operating_hours: List[OperatingHourIn] = Field(default_factory=list)


class FacilityUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=3, max_length=160)
    description: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    base_price_per_hour: Optional[float] = Field(None, gt=0)
    requires_manual_approval: Optional[bool] = None
    is_active: Optional[bool] = None
    sports: Optional[List[FacilitySportIn]] = None
    amenity_ids: Optional[List[int]] = None
    images: Optional[List[FacilityImageIn]] = None
    operating_hours: Optional[List[OperatingHourIn]] = None


class TimeSlotCreate(BaseModel):
    sport_id: Optional[int] = None
    start_time: time
    end_time: time
    label: Optional[str] = None
    is_peak: bool = False
    price_multiplier: float = Field(default=1.0, gt=0, le=5.0)
    custom_price: Optional[float] = Field(None, gt=0)


class AvailabilityBlockRequest(BaseModel):
    time_slot_id: int
    slot_date: date
    status: str = Field(..., pattern="^(available|blocked)$")
    blocked_reason: Optional[str] = None
    price_override: Optional[float] = Field(None, gt=0)


# --- Bookings & Payments ---
class SplitShareInput(BaseModel):
    participant_name: str = Field(..., min_length=1, max_length=120)
    participant_email: EmailStr


class BookingCreate(BaseModel):
    facility_id: int
    sport_id: int
    time_slot_id: int
    booking_date: date
    notes: Optional[str] = None
    is_split_payment: bool = False
    split_participants: List[SplitShareInput] = Field(default_factory=list)


class BookingCancelRequest(BaseModel):
    reason: Optional[str] = "Cancelled by user"


class PaymentCreateOrder(BaseModel):
    booking_id: int
    share_id: Optional[int] = None


class PaymentVerifyRequest(BaseModel):
    booking_id: int
    order_id: str
    payment_id: str
    signature: str
    share_id: Optional[int] = None


class QRVerifyRequest(BaseModel):
    qr_token: Optional[str] = None
    booking_reference: Optional[str] = None
    mark_checked_in: bool = True


# --- Reviews, Teams, Matchmaking, Complaints ---
class ReviewCreate(BaseModel):
    facility_id: int
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field(..., min_length=3, max_length=1000)


class TeamCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    sport_id: int
    city: str = Field(..., min_length=2, max_length=100)
    description: Optional[str] = None
    max_members: int = Field(default=12, ge=2, le=50)


class TeamJoinByCode(BaseModel):
    invite_code: str


class TeamInviteRequest(BaseModel):
    email: EmailStr


class MatchRequestCreate(BaseModel):
    sport_id: int
    facility_id: Optional[int] = None
    title: str = Field(..., min_length=3, max_length=160)
    location: str = Field(..., min_length=3, max_length=160)
    match_date: date
    match_time: time
    required_players: int = Field(..., ge=2, le=30)
    skill_level: str = "All Levels"
    notes: Optional[str] = None


class ComplaintCreate(BaseModel):
    facility_id: Optional[int] = None
    booking_id: Optional[int] = None
    subject: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=10)


class AdminFacilityVerify(BaseModel):
    status: str = Field(..., pattern="^(approved|rejected)$")
    rejection_reason: Optional[str] = None


class AdminUserAction(BaseModel):
    is_suspended: bool
    reason: Optional[str] = None


class AdminComplaintResolve(BaseModel):
    status: str = Field(..., pattern="^(in_review|resolved|dismissed)$")
    admin_resolution: str = Field(..., min_length=3)


class AIRecommendationRequest(BaseModel):
    sport: Optional[str] = None
    location: Optional[str] = None
    max_budget: Optional[float] = Field(None, gt=0)
    preferred_time: Optional[str] = None
    amenities: List[str] = Field(default_factory=list)
    notes: Optional[str] = None


class ChatTurn(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1, max_length=2000)


class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    history: List[ChatTurn] = Field(default_factory=list)
    language: Optional[str] = Field(default="auto", pattern="^(auto|en|kn|hi|ta|te|ml)$")
    session_id: Optional[str] = Field(default=None, max_length=64)


class AISupportTicketRequest(BaseModel):
    subject: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=5, max_length=2000)
    booking_id: Optional[int] = None
    facility_id: Optional[int] = None


class AIOwnerPriceUpdateRequest(BaseModel):
    facility_id: int
    new_base_price: float = Field(..., gt=0)
    confirmed: bool = False


class CommunityEventCreate(BaseModel):
    sport_id: int
    facility_id: Optional[int] = None
    title: str = Field(..., min_length=3, max_length=160)
    description: Optional[str] = None
    location: str = Field(..., min_length=3, max_length=160)
    event_date: date
    start_time: time
    max_teams: int = Field(default=16, ge=2, le=64)
    entry_fee: float = Field(default=0.0, ge=0)


class EventRegisterRequest(BaseModel):
    team_id: Optional[int] = None


class EventResultsRequest(BaseModel):
    results_summary: str = Field(..., min_length=3)
    status: str = Field(default="completed", pattern="^(ongoing|completed)$")


class TeamEventCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    event_date: date
    location: str = Field(..., min_length=3, max_length=160)
    notes: Optional[str] = None


class SiteMediaUpsert(BaseModel):
    section_key: str = Field(..., min_length=2, max_length=64)
    title: str = Field(..., min_length=2, max_length=160)
    image_url: str = Field(..., min_length=5, max_length=512)
    alt_text: Optional[str] = None
    is_active: bool = True
    display_order: int = 0
