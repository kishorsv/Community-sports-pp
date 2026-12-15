import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MapPin, Star, Clock, CheckCircle2, Heart, Users, ShieldAlert, QrCode, Plus, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch } from '../lib/api';
import { AvailabilitySlot, Booking, Facility } from '../types';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import GoogleMapEmbed from '../components/GoogleMapEmbed';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function FacilityDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { subscribe, unsubscribe, addListener, status: wsStatus } = useRealtime();

  const [facility, setFacility] = useState<Facility | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [loading, setLoading] = useState(true);

  const [selectedSportId, setSelectedSportId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [isSplit, setIsSplit] = useState(false);
  const [participants, setParticipants] = useState<{ participant_name: string; participant_email: string }[]>([]);
  const [notes, setNotes] = useState('');

  const [bookingStep, setBookingStep] = useState<'select' | 'payment' | 'confirmed'>('select');
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [orderInfo, setOrderInfo] = useState<any>(null);
  const [actionError, setActionError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');

  const loadFacility = () => {
    apiFetch<Facility>(`/facilities/${id}`)
      .then((fac) => {
        setFacility(fac);
        if (fac.sports.length > 0 && !selectedSportId) {
          setSelectedSportId(fac.sports[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadFacility();
  }, [id]);

  const refreshSlots = () => {
    if (!id || !selectedDate) return;
    setSlotsLoading(true);
    const spParam = selectedSportId ? `&sport_id=${selectedSportId}` : '';
    apiFetch<{ slots: AvailabilitySlot[] }>(`/facilities/${id}/availability?slot_date=${selectedDate}${spParam}`)
      .then((res) => setSlots(res.slots))
      .catch(() => setSlots([]))
      .finally(() => setSlotsLoading(false));
  };

  useEffect(() => {
    setSelectedSlot(null);
    refreshSlots();
  }, [id, selectedDate, selectedSportId]);

  useEffect(() => {
    if (!id) return;
    const channel = `facility:${id}`;
    subscribe(channel);
    const offSlot = addListener('slot.updated', (ev) => {
      if (String(ev.data?.facility_id) === String(id)) {
        refreshSlots();
      }
    });
    const offBooking = addListener('booking.created', (ev) => {
      if (String(ev.data?.facility_id) === String(id)) {
        refreshSlots();
      }
    });
    const offCancel = addListener('booking.cancelled', (ev) => {
      if (String(ev.data?.facility_id) === String(id)) {
        refreshSlots();
      }
    });
    return () => {
      unsubscribe(channel);
      offSlot();
      offBooking();
      offCancel();
    };
  }, [id, selectedDate, selectedSportId, subscribe, unsubscribe, addListener]);

  const handleToggleFav = async () => {
    if (!user || !facility) return navigate('/login');
    if (facility.is_favourite) {
      await apiFetch(`/favourites/${facility.id}`, { method: 'DELETE' });
    } else {
      await apiFetch(`/favourites/${facility.id}`, { method: 'POST' });
    }
    setFacility({ ...facility, is_favourite: !facility.is_favourite });
  };

  const handleReserveAndCreateOrder = async () => {
    if (!user) return navigate('/login');
    if (!facility || !selectedSlot || !selectedSportId) return;
    setActionError('');
    setSubmitting(true);
    try {
      const booking = await apiFetch<Booking>('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          facility_id: facility.id,
          sport_id: selectedSportId,
          time_slot_id: selectedSlot.time_slot_id,
          booking_date: selectedDate,
          notes: notes || null,
          is_split_payment: isSplit,
          split_participants: isSplit ? participants.filter((p) => p.participant_email.trim()) : [],
        }),
      });
      setActiveBooking(booking);

      const firstShareId = isSplit && booking.split_shares.length > 0 ? booking.split_shares[0].id : null;
      const order = await apiFetch('/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ booking_id: booking.id, share_id: firstShareId }),
      });
      setOrderInfo({ ...order, share_id: firstShareId });
      setBookingStep('payment');
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPayment = async () => {
    if (!activeBooking || !orderInfo) return;
    setActionError('');
    setSubmitting(true);
    try {
      const confirmed = await apiFetch<Booking>('/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          booking_id: activeBooking.id,
          order_id: orderInfo.order_id,
          payment_id: `pay_${Date.now()}`,
          signature: 'DEV_TEST_VERIFIED',
          share_id: orderInfo.share_id || null,
        }),
      });
      setActiveBooking(confirmed);
      setBookingStep('confirmed');
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facility) return;
    setReviewMsg('');
    try {
      await apiFetch('/reviews', {
        method: 'POST',
        body: JSON.stringify({ facility_id: facility.id, rating, comment }),
      });
      setComment('');
      setReviewMsg('Review submitted!');
      loadFacility();
    } catch (err: any) {
      setReviewMsg(err.message);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-28">
        <div className="h-96 animate-pulse rounded-3xl bg-white" />
      </div>
    );
  }

  if (!facility) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-32 text-center">
        <h1 className="font-display text-2xl font-bold text-[#172A36]">Facility Not Found</h1>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F9F5]">
      {/* Forest-Green Stadium Header Banner */}
      <section className="bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#164A31] pb-14 pt-28 text-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-end sm:px-6 lg:px-8">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {facility.sports.map((s) => (
                <span key={s.id} className="rounded-full bg-[#DFFF00] px-3 py-1 text-xs font-bold text-[#172A36]">
                  {s.name}
                </span>
              ))}
              <span className="flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
                <Star className="h-3.5 w-3.5 fill-[#DFFF00] text-[#DFFF00]" />
                {facility.average_rating.toFixed(1)} ({facility.total_reviews} reviews)
              </span>
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold uppercase sm:text-5xl">{facility.name}</h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm text-white/90">
              <MapPin className="h-4 w-4 text-[#DFFF00]" />
              {facility.address}, {facility.city} {facility.state}
            </p>
          </div>

          <button
            onClick={handleToggleFav}
            className="flex items-center gap-2 self-start rounded-full border border-white/40 bg-white/15 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-md hover:bg-white/25"
          >
            <Heart className={`h-4 w-4 ${facility.is_favourite ? 'fill-rose-400 text-rose-400' : ''}`} />
            {facility.is_favourite ? 'Saved' : 'Save Ground'}
          </button>
        </div>
      </section>

      <div className="mx-auto -mt-6 max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Left: Gallery + Details + Reviews */}
          <div className="space-y-6 lg:col-span-7">
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-md">
              <div className="overflow-hidden rounded-2xl bg-slate-100">
                <img
                  src={facility.images[activeImage]?.image_url || facility.primary_image}
                  alt={facility.name}
                  className="h-80 w-full object-cover sm:h-96"
                />
              </div>
              {facility.images.length > 1 && (
                <div className="flex gap-3 overflow-x-auto">
                  {facility.images.map((img, idx) => (
                    <button
                      key={img.id}
                      onClick={() => setActiveImage(idx)}
                      className={`overflow-hidden rounded-xl border-2 transition ${
                        activeImage === idx ? 'border-[#23833D]' : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={img.image_url} alt={img.caption || ''} className="h-16 w-24 object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">About This Venue</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{facility.description}</p>

              <h3 className="mt-6 text-xs font-bold uppercase tracking-wider text-slate-400">Amenities</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {facility.amenities.map((a) => (
                  <span
                    key={a.id}
                    className="flex items-center gap-1.5 rounded-full bg-[#F3F9F5] px-3.5 py-1.5 text-xs font-semibold text-[#23833D]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {a.name}
                  </span>
                ))}
              </div>

              <h3 className="mt-6 text-xs font-bold uppercase tracking-wider text-slate-400">Operating Hours</h3>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {facility.operating_hours.map((oh) => (
                  <div key={oh.id} className="rounded-2xl bg-[#F3F9F5] p-3 text-xs">
                    <p className="font-bold text-[#172A36]">{DAYS[oh.day_of_week]}</p>
                    <p className="text-slate-500">
                      {oh.is_closed ? 'Closed' : `${oh.open_time} – ${oh.close_time}`}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">Location & Live Map</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-[#49A7D9]" />
                    {facility.address}, {facility.city} {facility.state}
                  </p>
                </div>
              </div>
              <GoogleMapEmbed
                title={`Google Map - ${facility.name}`}
                latitude={facility.latitude}
                longitude={facility.longitude}
                addressQuery={`${facility.name}, ${facility.address}, ${facility.city}`}
                height={300}
              />
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">Verified Reviews</h2>
              {facility.reviews && facility.reviews.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {facility.reviews.map((r) => (
                    <div key={r.id} className="rounded-2xl bg-[#F3F9F5] p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#172A36]">{r.user_name}</span>
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-500">
                          <Star className="h-3.5 w-3.5 fill-amber-400" /> {r.rating}/5
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-600">{r.comment}</p>
                      {r.is_verified_booking && (
                        <span className="mt-2 inline-block text-[11px] font-bold text-[#23833D]">
                          ✓ Verified Booking
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No reviews yet.</p>
              )}

              {user && (
                <form onSubmit={handleSubmitReview} className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                  <h3 className="text-sm font-bold text-[#172A36]">Leave a Review</h3>
                  <div className="flex items-center gap-3">
                    <label className="text-xs text-slate-500">Rating:</label>
                    <select
                      value={rating}
                      onChange={(e) => setRating(Number(e.target.value))}
                      className="rounded-full bg-[#F3F9F5] px-3.5 py-1.5 text-sm text-[#172A36]"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} Stars</option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    required
                    rows={2}
                    placeholder="Share your experience..."
                    className="w-full rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3 text-sm text-[#172A36] focus:border-[#49A7D9] focus:outline-none"
                  />
                  {reviewMsg && <p className="text-xs font-semibold text-[#23833D]">{reviewMsg}</p>}
                  <button
                    type="submit"
                    className="rounded-full bg-[#23833D] px-5 py-2 text-xs font-bold text-white hover:bg-[#1a662e]"
                  >
                    Submit Review
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Right: Live Booking Engine */}
          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
              {/* Animated Booking Progress Stepper */}
              <div className="mb-5 grid grid-cols-3 gap-2">
                {[
                  { id: 'select', label: '1. Slot & Sport' },
                  { id: 'payment', label: '2. Payment' },
                  { id: 'confirmed', label: '3. QR Pass' },
                ].map((st) => {
                  const active = bookingStep === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`rounded-full py-1.5 text-center text-[11px] font-bold transition ${
                        active ? 'bg-[#23833D] text-white shadow-sm' : 'bg-[#F3F9F5] text-slate-400'
                      }`}
                    >
                      {st.label}
                    </div>
                  );
                })}
              </div>
              {bookingStep === 'select' && (
                <>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">Book a Time Slot</h2>
                      {wsStatus === 'connected' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#23833D]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#23833D]">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#23833D]" /> LIVE
                        </span>
                      )}
                    </div>
                    <span className="rounded-full bg-[#DFFF00] px-3 py-1 text-xs font-extrabold text-[#172A36]">
                      From ₹{Math.round(facility.base_price_per_hour)}/hr
                    </span>
                  </div>

                  <div className="mt-5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400">1. Select Sport</label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {facility.sports.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => setSelectedSportId(s.id)}
                          className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
                            selectedSportId === s.id
                              ? 'border-[#23833D] bg-[#23833D] text-white'
                              : 'border-slate-200 bg-[#F3F9F5] text-[#172A36] hover:border-[#49A7D9]'
                          }`}
                        >
                          {s.name} (₹{Math.round(s.hourly_price || facility.base_price_per_hour)})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400">2. Select Date</label>
                    <input
                      type="date"
                      min={new Date().toISOString().split('T')[0]}
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="mt-2 w-full rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] focus:border-[#49A7D9] focus:outline-none"
                    />
                  </div>

                  <div className="mt-5">
                    <label className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
                      <span>3. Available Slots</span>
                      <span className="flex items-center gap-1 text-[11px] font-medium text-amber-600">
                        <Clock className="h-3 w-3" /> Peak pricing marked
                      </span>
                    </label>
                    {slotsLoading ? (
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {[1, 2, 3, 4].map((n) => (
                          <div key={n} className="h-14 animate-pulse rounded-2xl bg-[#F3F9F5]" />
                        ))}
                      </div>
                    ) : slots.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-500">No slots configured for this date.</p>
                    ) : (
                      <div className="mt-3 grid max-h-64 grid-cols-2 gap-2.5 overflow-y-auto pr-1">
                        {slots.map((slot) => {
                          const disabled = slot.status !== 'available';
                          const isSelected = selectedSlot?.time_slot_id === slot.time_slot_id;
                          return (
                            <button
                              key={slot.time_slot_id}
                              disabled={disabled}
                              onClick={() => setSelectedSlot(slot)}
                              className={`rounded-2xl border p-3 text-left transition ${
                                disabled
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 opacity-50'
                                  : isSelected
                                  ? 'border-[#23833D] bg-[#23833D]/10 ring-2 ring-[#23833D]'
                                  : 'border-slate-200 bg-[#F3F9F5] hover:border-[#49A7D9]'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#172A36]">
                                  {slot.start_time} – {slot.end_time}
                                </span>
                                {slot.is_peak && (
                                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                                    PEAK
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex items-center justify-between text-xs">
                                <span className="font-extrabold text-[#23833D]">₹{slot.price}</span>
                                <span className="capitalize text-slate-500">{slot.status}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5">
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-bold text-[#172A36]">
                        <Users className="h-4 w-4 text-[#23833D]" />
                        Split Payment with Teammates
                      </span>
                      <input
                        type="checkbox"
                        checked={isSplit}
                        onChange={(e) => setIsSplit(e.target.checked)}
                        className="h-4 w-4 accent-[#23833D]"
                      />
                    </label>
                    {isSplit && (
                      <div className="mt-3 space-y-2">
                        {participants.map((p, idx) => (
                          <div key={idx} className="flex gap-2">
                            <input
                              type="text"
                              placeholder="Name"
                              value={p.participant_name}
                              onChange={(e) => {
                                const copy = [...participants];
                                copy[idx].participant_name = e.target.value;
                                setParticipants(copy);
                              }}
                              className="w-1/3 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#172A36]"
                            />
                            <input
                              type="email"
                              placeholder="Teammate Email"
                              value={p.participant_email}
                              onChange={(e) => {
                                const copy = [...participants];
                                copy[idx].participant_email = e.target.value;
                                setParticipants(copy);
                              }}
                              className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#172A36]"
                            />
                            <button
                              onClick={() => setParticipants(participants.filter((_, i) => i !== idx))}
                              className="text-rose-500"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => setParticipants([...participants, { participant_name: '', participant_email: '' }])}
                          className="flex items-center gap-1 text-xs font-bold text-[#23833D]"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Teammate
                        </button>
                      </div>
                    )}
                  </div>

                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes (bibs, shuttlecocks...)"
                    className="mt-4 w-full rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-xs text-[#172A36]"
                  />

                  {actionError && (
                    <p className="mt-3 rounded-xl bg-rose-100 px-3 py-2 text-xs font-medium text-rose-700">{actionError}</p>
                  )}

                  <button
                    disabled={!selectedSlot || submitting}
                    onClick={handleReserveAndCreateOrder}
                    className="mt-5 w-full rounded-full bg-[#DFFF00] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-md transition hover:bg-[#eaff4d] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting
                      ? 'Reserving Slot...'
                      : selectedSlot
                      ? `Proceed to Pay ₹${selectedSlot.price}`
                      : 'Select a Time Slot'}
                  </button>
                </>
              )}

              {bookingStep === 'payment' && activeBooking && orderInfo && (
                <div className="space-y-4">
                  <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">Complete Payment</h2>
                  <div className="rounded-2xl bg-[#F3F9F5] p-4 text-sm">
                    <p className="text-slate-500">Booking Reference: <strong className="text-[#172A36]">{activeBooking.booking_reference}</strong></p>
                    <p className="mt-1 text-slate-500">Order ID: <strong className="text-[#172A36]">{orderInfo.order_id}</strong></p>
                    <p className="mt-2 text-lg font-extrabold text-[#23833D]">Amount Due: ₹{orderInfo.amount}</p>
                  </div>

                  {orderInfo.notice && (
                    <div className="flex items-start gap-2 rounded-2xl bg-amber-100 p-3 text-xs text-amber-900">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>{orderInfo.notice}</span>
                    </div>
                  )}

                  {actionError && (
                    <p className="rounded-xl bg-rose-100 px-3 py-2 text-xs text-rose-700">{actionError}</p>
                  )}

                  <button
                    onClick={handleVerifyPayment}
                    disabled={submitting}
                    className="w-full rounded-full bg-[#DFFF00] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-md"
                  >
                    {submitting
                      ? 'Verifying Server-Side...'
                      : orderInfo.gateway_mode === 'razorpay'
                      ? 'Pay with Razorpay'
                      : 'Verify Dev Payment & Generate QR Pass'}
                  </button>
                </div>
              )}

              {bookingStep === 'confirmed' && activeBooking && (
                <div className="space-y-4 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#23833D]/15 text-[#23833D]">
                    <QrCode className="h-6 w-6" />
                  </div>
                  <h2 className="font-display text-2xl font-bold uppercase text-[#172A36]">
                    {activeBooking.status === 'pending_approval' ? 'Awaiting Owner Approval' : 'Booking Confirmed!'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ref: <strong className="text-[#172A36]">{activeBooking.booking_reference}</strong> · {activeBooking.booking_date} ({activeBooking.start_time}–{activeBooking.end_time})
                  </p>
                  {activeBooking.qr_token && (
                    <div className="mx-auto inline-block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <QRCodeSVG value={activeBooking.qr_token} size={150} />
                    </div>
                  )}
                  <button
                    onClick={() => navigate('/dashboard/player')}
                    className="w-full rounded-full bg-[#23833D] py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#1a662e]"
                  >
                    Go to My Bookings
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
