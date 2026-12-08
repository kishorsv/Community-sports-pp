import { useEffect, useState } from 'react';
import { Building2, CalendarCheck, IndianRupee, BarChart3, QrCode, Plus, CheckCircle, XCircle, Clock } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Amenity, Booking, Facility, SportCategory } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';

export default function OwnerDashboard() {
  const { user } = useAuth();
  const { subscribe, addListener, status: wsStatus } = useRealtime();
  const [tab, setTab] = useState<'overview' | 'facilities' | 'slots' | 'bookings' | 'revenue'>('overview');
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [revenue, setRevenue] = useState<any>({ total_revenue: 0, monthly_revenue: 0, transactions: [] });
  const [analytics, setAnalytics] = useState<any>(null);
  const [sports, setSports] = useState<SportCategory[]>([]);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [msg, setMsg] = useState('');

  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState<any>(null);

  const [showAddFac, setShowAddFac] = useState(false);
  const [facForm, setFacForm] = useState({
    name: '',
    description: '',
    address: '',
    city: '',
    base_price_per_hour: 1000,
    requires_manual_approval: false,
    image_url: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80',
    sport_ids: [] as number[],
    amenity_ids: [] as number[],
  });

  const [selectedFacId, setSelectedFacId] = useState<number | null>(null);
  const [slotForm, setSlotForm] = useState({
    start_time: '18:00',
    end_time: '19:00',
    label: 'Peak Evening',
    is_peak: true,
    price_multiplier: 1.25,
  });

  const loadData = () => {
    apiFetch<Facility[]>('/owner/facilities').then((f) => {
      setFacilities(f);
      if (f.length > 0 && !selectedFacId) setSelectedFacId(f[0].id);
    }).catch(() => {});
    apiFetch<Booking[]>('/owner/bookings').then(setBookings).catch(() => {});
    apiFetch('/owner/revenue').then(setRevenue).catch(() => {});
    apiFetch('/owner/analytics').then(setAnalytics).catch(() => {});
    apiFetch<SportCategory[]>('/sports').then(setSports).catch(() => {});
    apiFetch<Amenity[]>('/amenities').then(setAmenities).catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    facilities.forEach((f) => subscribe(`facility:${f.id}`));
  }, [facilities, subscribe]);

  useEffect(() => {
    const off = addListener('*', (ev) => {
      if (['booking.created', 'booking.confirmed', 'booking.cancelled', 'payment.verified', 'slot.updated'].includes(ev.type)) {
        loadData();
      }
    });
    return off;
  }, [addListener]);

  const handleCreateFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/owner/facilities', {
        method: 'POST',
        body: JSON.stringify({
          name: facForm.name,
          description: facForm.description,
          address: facForm.address,
          city: facForm.city,
          base_price_per_hour: Number(facForm.base_price_per_hour),
          requires_manual_approval: facForm.requires_manual_approval,
          sports: facForm.sport_ids.map((id) => ({ sport_id: id })),
          amenity_ids: facForm.amenity_ids,
          images: [{ image_url: facForm.image_url, is_primary: true }],
        }),
      });
      setShowAddFac(false);
      setMsg('Facility registered and submitted for admin verification.');
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFacId) return;
    try {
      await apiFetch(`/owner/facilities/${selectedFacId}/slots`, {
        method: 'POST',
        body: JSON.stringify({
          start_time: `${slotForm.start_time}:00`,
          end_time: `${slotForm.end_time}:00`,
          label: slotForm.label,
          is_peak: slotForm.is_peak,
          price_multiplier: Number(slotForm.price_multiplier),
        }),
      });
      setMsg('Time slot added!');
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleVerifyQR = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrResult(null);
    try {
      const payload = qrInput.startsWith('PLAYORA-QR')
        ? { qr_token: qrInput, mark_checked_in: true }
        : { booking_reference: qrInput, mark_checked_in: true };
      const res = await apiFetch('/bookings/verify-qr', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setQrResult(res);
    } catch (e: any) {
      setQrResult({ error: e.message });
    }
  };

  const handleBookingDecision = async (bookingId: number, action: 'approve' | 'reject') => {
    await apiFetch(`/owner/bookings/${bookingId}/${action}`, {
      method: 'POST',
      body: action === 'reject' ? JSON.stringify({ reason: 'Rejected by ground owner' }) : undefined,
    });
    loadData();
  };

  return (
    <div className="min-h-screen bg-[#F3F9F5]">
      <section className="bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#164A31] pb-12 pt-28 text-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-end sm:px-6 lg:px-8">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-[#DFFF00]">GROUND OWNER PORTAL</span>
              {wsStatus === 'connected' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold text-[#DFFF00]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#DFFF00]" /> LIVE SYNC
                </span>
              )}
            </div>
            <h1 className="mt-1 font-display text-3xl font-bold uppercase sm:text-4xl">
              {user?.owner_profile?.business_name || user?.full_name}
            </h1>
            <p className="text-sm text-white/90">Manage facilities, schedules, peak pricing & revenue</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'overview', label: 'Overview & Analytics' },
              { id: 'facilities', label: `Facilities (${facilities.length})` },
              { id: 'slots', label: 'Slots & Pricing' },
              { id: 'bookings', label: `Bookings & QR (${bookings.length})` },
              { id: 'revenue', label: 'Revenue' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                  tab === t.id ? 'bg-[#DFFF00] text-[#172A36]' : 'border border-white/40 bg-white/15 text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {msg && <p className="mb-5 rounded-2xl bg-[#23833D]/15 px-4 py-3 text-sm font-semibold text-[#23833D]">{msg}</p>}

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <Building2 className="h-5 w-5 text-[#23833D]" />
                <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{analytics?.total_facilities ?? facilities.length}</p>
                <p className="text-xs text-slate-500">Registered Facilities</p>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <CalendarCheck className="h-5 w-5 text-[#49A7D9]" />
                <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{analytics?.today_bookings ?? 0}</p>
                <p className="text-xs text-slate-500">Today's Bookings</p>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <IndianRupee className="h-5 w-5 text-[#23833D]" />
                <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">₹{revenue.monthly_revenue}</p>
                <p className="text-xs text-slate-500">Monthly Revenue</p>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <BarChart3 className="h-5 w-5 text-amber-500" />
                <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{analytics?.utilization_percent ?? 0}%</p>
                <p className="text-xs text-slate-500">Slot Utilization</p>
              </div>
            </div>

            {analytics && (
              <div className="grid gap-6 md:grid-cols-3">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="font-display text-base font-bold uppercase text-[#172A36]">Peak Booking Hours</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {analytics.peak_periods.length === 0 ? (
                      <p className="text-slate-500">No booking data yet.</p>
                    ) : (
                      analytics.peak_periods.map((p: any) => (
                        <div key={p.time} className="flex justify-between rounded-xl bg-[#F3F9F5] p-3">
                          <span className="font-bold text-[#172A36]">{p.time}</span>
                          <span className="font-bold text-[#23833D]">{p.bookings} bookings</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="font-display text-base font-bold uppercase text-[#172A36]">Low-Demand Periods</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {analytics.low_demand_periods.length === 0 ? (
                      <p className="text-slate-500">No booking data yet.</p>
                    ) : (
                      analytics.low_demand_periods.map((p: any) => (
                        <div key={p.time} className="flex justify-between rounded-xl bg-[#F3F9F5] p-3">
                          <span className="font-bold text-[#172A36]">{p.time}</span>
                          <span className="font-bold text-amber-600">{p.bookings} bookings</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="font-display text-base font-bold uppercase text-[#172A36]">Popular Sports</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {analytics.popular_sports.length === 0 ? (
                      <p className="text-slate-500">No booking data yet.</p>
                    ) : (
                      analytics.popular_sports.map((s: any) => (
                        <div key={s.sport} className="flex justify-between rounded-xl bg-[#F3F9F5] p-3">
                          <span className="font-bold text-[#172A36]">{s.sport}</span>
                          <span className="font-bold text-[#176B9B]">{s.bookings}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'facilities' && (
          <div className="space-y-6">
            <div className="flex justify-end">
              <button
                onClick={() => setShowAddFac(!showAddFac)}
                className="flex items-center gap-2 rounded-full bg-[#23833D] px-5 py-2.5 text-xs font-bold uppercase text-white shadow-sm"
              >
                <Plus className="h-4 w-4" /> Register Facility
              </button>
            </div>

            {showAddFac && (
              <form onSubmit={handleCreateFacility} className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:grid-cols-2">
                <input
                  required
                  placeholder="Facility Name"
                  value={facForm.name}
                  onChange={(e) => setFacForm({ ...facForm, name: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <input
                  required
                  placeholder="City"
                  value={facForm.city}
                  onChange={(e) => setFacForm({ ...facForm, city: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <input
                  required
                  placeholder="Full Address"
                  value={facForm.address}
                  onChange={(e) => setFacForm({ ...facForm, address: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] sm:col-span-2"
                />
                <textarea
                  required
                  placeholder="Description (turf quality, lighting, size...)"
                  value={facForm.description}
                  onChange={(e) => setFacForm({ ...facForm, description: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5 text-sm text-[#172A36] sm:col-span-2"
                />
                <input
                  type="number"
                  min={100}
                  required
                  placeholder="Base Price / Hour (INR)"
                  value={facForm.base_price_per_hour}
                  onChange={(e) => setFacForm({ ...facForm, base_price_per_hour: Number(e.target.value) })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <input
                  placeholder="Primary Image URL"
                  value={facForm.image_url}
                  onChange={(e) => setFacForm({ ...facForm, image_url: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <div className="sm:col-span-2">
                  <p className="mb-2 text-xs font-bold uppercase text-slate-500">Select Sports</p>
                  <div className="flex flex-wrap gap-2">
                    {sports.map((s) => {
                      const active = facForm.sport_ids.includes(s.id);
                      return (
                        <button
                          type="button"
                          key={s.id}
                          onClick={() =>
                            setFacForm({
                              ...facForm,
                              sport_ids: active
                                ? facForm.sport_ids.filter((x) => x !== s.id)
                                : [...facForm.sport_ids, s.id],
                            })
                          }
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                            active ? 'bg-[#23833D] text-white' : 'bg-[#F3F9F5] text-[#172A36]'
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <p className="mb-2 text-xs font-bold uppercase text-slate-500">Select Amenities</p>
                  <div className="flex flex-wrap gap-2">
                    {amenities.map((a) => {
                      const active = facForm.amenity_ids.includes(a.id);
                      return (
                        <button
                          type="button"
                          key={a.id}
                          onClick={() =>
                            setFacForm({
                              ...facForm,
                              amenity_ids: active
                                ? facForm.amenity_ids.filter((x) => x !== a.id)
                                : [...facForm.amenity_ids, a.id],
                            })
                          }
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                            active ? 'bg-[#49A7D9] text-white' : 'bg-[#F3F9F5] text-[#172A36]'
                          }`}
                        >
                          {a.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-[#172A36] sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={facForm.requires_manual_approval}
                    onChange={(e) => setFacForm({ ...facForm, requires_manual_approval: e.target.checked })}
                    className="accent-[#23833D]"
                  />
                  Require manual booking approval
                </label>
                <button type="submit" className="rounded-full bg-[#DFFF00] py-3 text-xs font-extrabold uppercase text-[#172A36] sm:col-span-2">
                  Submit for Verification
                </button>
              </form>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {facilities.map((f) => (
                <div key={f.id} className="flex gap-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                  <img src={f.primary_image} alt={f.name} className="h-24 w-28 rounded-2xl object-cover" />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-[#172A36]">{f.name}</h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                          f.verification_status === 'approved'
                            ? 'bg-[#23833D]/15 text-[#23833D]'
                            : f.verification_status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {f.verification_status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">{f.city} · ₹{f.base_price_per_hour}/hr</p>
                    <p className="mt-2 text-xs text-slate-600">
                      Sports: {f.sports.map((s) => s.name).join(', ') || 'None'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'slots' && (
          <div className="max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase text-[#172A36]">
              <Clock className="h-5 w-5 text-[#23833D]" /> Add Time Slot & Dynamic Pricing
            </h2>
            <form onSubmit={handleCreateSlot} className="mt-4 grid gap-4 sm:grid-cols-2">
              <select
                value={selectedFacId || ''}
                onChange={(e) => setSelectedFacId(Number(e.target.value))}
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] sm:col-span-2"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
              <input
                type="time"
                value={slotForm.start_time}
                onChange={(e) => setSlotForm({ ...slotForm, start_time: e.target.value })}
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <input
                type="time"
                value={slotForm.end_time}
                onChange={(e) => setSlotForm({ ...slotForm, end_time: e.target.value })}
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <input
                placeholder="Label (e.g. Peak Evening)"
                value={slotForm.label}
                onChange={(e) => setSlotForm({ ...slotForm, label: e.target.value })}
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <input
                type="number"
                step="0.05"
                min="0.5"
                max="3"
                value={slotForm.price_multiplier}
                onChange={(e) => setSlotForm({ ...slotForm, price_multiplier: Number(e.target.value) })}
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <label className="flex items-center gap-2 text-xs font-semibold text-[#172A36] sm:col-span-2">
                <input
                  type="checkbox"
                  checked={slotForm.is_peak}
                  onChange={(e) => setSlotForm({ ...slotForm, is_peak: e.target.checked })}
                  className="accent-[#23833D]"
                />
                Mark as Peak Hour
              </label>
              <button type="submit" className="rounded-full bg-[#DFFF00] py-3 text-xs font-extrabold uppercase text-[#172A36] sm:col-span-2">
                Create Time Slot
              </button>
            </form>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="space-y-6">
            <form onSubmit={handleVerifyQR} className="flex flex-col gap-3 rounded-3xl border border-[#49A7D9]/40 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
              <QrCode className="h-6 w-6 shrink-0 text-[#23833D]" />
              <input
                required
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Paste QR Token or Booking Reference (e.g. PLY-...)"
                className="flex-1 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <button type="submit" className="rounded-full bg-[#DFFF00] px-6 py-2.5 text-xs font-extrabold uppercase text-[#172A36]">
                Verify & Check-In
              </button>
            </form>

            {qrResult && (
              <div className={`rounded-2xl p-4 text-sm font-semibold ${qrResult.valid ? 'bg-[#23833D]/15 text-[#23833D]' : 'bg-rose-100 text-rose-700'}`}>
                {qrResult.error
                  ? qrResult.error
                  : qrResult.valid
                  ? `VALID PASS: ${qrResult.booking.player_name} · ${qrResult.booking.facility_name} (${qrResult.booking.booking_date} ${qrResult.booking.start_time})`
                  : `INVALID / UNPAID PASS (Status: ${qrResult.booking?.status})`}
              </div>
            )}

            <div className="space-y-3">
              {bookings.map((b) => (
                <div key={b.id} className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#176B9B]">{b.booking_reference}</p>
                    <p className="text-sm font-bold text-[#172A36]">
                      {b.player_name} — {b.facility_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {b.booking_date} ({b.start_time}–{b.end_time}) · ₹{b.total_amount} · Status: {b.status}
                    </p>
                  </div>
                  {b.status === 'pending_approval' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleBookingDecision(b.id, 'approve')}
                        className="flex items-center gap-1 rounded-full bg-[#23833D] px-4 py-1.5 text-xs font-bold text-white"
                      >
                        <CheckCircle className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => handleBookingDecision(b.id, 'reject')}
                        className="flex items-center gap-1 rounded-full border border-rose-300 px-4 py-1.5 text-xs font-bold text-rose-600"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'revenue' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-xs font-bold uppercase text-slate-400">Total Verified Revenue</p>
                <p className="mt-2 font-display text-3xl font-bold text-[#23833D]">₹{revenue.total_revenue}</p>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-xs font-bold uppercase text-slate-400">This Month</p>
                <p className="mt-2 font-display text-3xl font-bold text-[#172A36]">₹{revenue.monthly_revenue}</p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#F3F9F5] text-slate-500">
                  <tr>
                    <th className="p-4">Reference</th>
                    <th className="p-4">Facility</th>
                    <th className="p-4">Player</th>
                    <th className="p-4">Date</th>
                    <th className="p-4">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {revenue.transactions.map((tx: any) => (
                    <tr key={tx.booking_id} className="border-b border-slate-100 text-[#172A36]">
                      <td className="p-4 font-mono font-bold text-[#176B9B]">{tx.booking_reference}</td>
                      <td className="p-4">{tx.facility_name}</td>
                      <td className="p-4">{tx.player_name}</td>
                      <td className="p-4">{tx.booking_date}</td>
                      <td className="p-4 font-bold text-[#23833D]">₹{tx.amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
