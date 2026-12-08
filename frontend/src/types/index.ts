export type UserRole = 'player' | 'owner' | 'admin';

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone?: string;
  role: UserRole;
  is_verified: boolean;
  is_active: boolean;
  is_suspended: boolean;
  avatar_url?: string;
  created_at: string;
  player_profile?: {
    city?: string;
    preferred_sports: string[];
    skill_level: string;
    bio?: string;
    recently_viewed_facility_ids: number[];
  };
  owner_profile?: {
    business_name: string;
    gst_or_tax_id?: string;
    payout_account?: string;
    is_kyc_verified: boolean;
  };
}

export interface SportCategory {
  id: number;
  name: string;
  slug: string;
  icon?: string;
  description?: string;
  hourly_price?: number;
}

export interface Amenity {
  id: number;
  name: string;
  icon?: string;
}

export interface FacilityImage {
  id: number;
  image_url: string;
  caption?: string;
  is_primary: boolean;
}

export interface OperatingHour {
  id: number;
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
}

export interface ReviewItem {
  id: number;
  user_id: number;
  user_name: string;
  rating: number;
  comment: string;
  is_verified_booking: boolean;
  created_at: string;
}

export interface Facility {
  id: number;
  owner_id: number;
  owner_name?: string;
  name: string;
  slug: string;
  description: string;
  address: string;
  city: string;
  state?: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
  base_price_per_hour: number;
  requires_manual_approval: boolean;
  verification_status: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  is_active: boolean;
  is_featured: boolean;
  timezone: string;
  average_rating: number;
  total_reviews: number;
  primary_image?: string;
  images: FacilityImage[];
  sports: SportCategory[];
  amenities: Amenity[];
  operating_hours: OperatingHour[];
  is_favourite: boolean;
  reviews?: ReviewItem[];
}

export interface AvailabilitySlot {
  time_slot_id: number;
  start_time: string;
  end_time: string;
  label?: string;
  is_peak: boolean;
  price_multiplier: number;
  price: number;
  status: 'available' | 'booked' | 'blocked';
  blocked_reason?: string;
}

export interface SplitShare {
  id: number;
  participant_name: string;
  participant_email: string;
  amount_due: number;
  amount_paid: number;
  status: 'pending' | 'paid';
  paid_at?: string;
}

export interface Booking {
  id: number;
  booking_reference: string;
  user_id: number;
  player_name?: string;
  player_email?: string;
  facility_id: number;
  facility_name?: string;
  facility_city?: string;
  facility_address?: string;
  facility_image?: string;
  sport_id: number;
  sport_name?: string;
  time_slot_id: number;
  booking_date: string;
  start_time: string;
  end_time: string;
  total_amount: number;
  currency: string;
  status: 'pending_payment' | 'pending_approval' | 'confirmed' | 'completed' | 'cancelled' | 'rejected';
  payment_status: 'pending' | 'paid' | 'partially_paid' | 'refunded' | 'failed';
  is_split_payment: boolean;
  qr_token?: string;
  qr_verified_at?: string;
  cancellation_reason?: string;
  notes?: string;
  created_at: string;
  split_shares: SplitShare[];
}

export interface Team {
  id: number;
  name: string;
  sport_id: number;
  sport_name: string;
  captain_id: number;
  captain_name: string;
  city: string;
  description?: string;
  max_members: number;
  invite_code: string;
  member_count: number;
  members: { id: number; user_id: number; name: string; email: string; role: string; status: string }[];
}

export interface MatchRequest {
  id: number;
  organizer_id: number;
  organizer_name: string;
  sport_id: number;
  sport_name: string;
  facility_id?: number;
  facility_name?: string;
  title: string;
  location: string;
  match_date: string;
  match_time: string;
  required_players: number;
  joined_count: number;
  skill_level: string;
  notes?: string;
  status: string;
  participants: { id: number; user_id: number; name: string; status: string }[];
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  link_url?: string;
  created_at: string;
}
