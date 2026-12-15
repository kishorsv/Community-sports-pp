import { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { List, Map as MapIcon, Search, Sparkles, SlidersHorizontal, MapPin, LocateFixed } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Facility, SportCategory } from '../types';
import FacilityCard from '../components/FacilityCard';
import GoogleMapEmbed, { GeoCoords, haversineKm } from '../components/GoogleMapEmbed';
import { useAuth } from '../context/AuthContext';

export default function ExplorePage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [sports, setSports] = useState<SportCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const [location, setLocation] = useState(searchParams.get('location') || '');
  const [sport, setSport] = useState(searchParams.get('sport') || '');
  const [maxPrice, setMaxPrice] = useState('');
  const [availDate, setAvailDate] = useState('');
  const [sortBy, setSortBy] = useState('rating');
  const [minRating, setMinRating] = useState<number>(0);
  const [amenityFilter, setAmenityFilter] = useState('');

  const [showAI, setShowAI] = useState(searchParams.get('ai') === '1');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<any>(null);
  const [selectedMapFacilityId, setSelectedMapFacilityId] = useState<number | null>(null);
  const [userLocation, setUserLocation] = useState<GeoCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'denied'>('idle');
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const requestLiveLocation = () => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('denied');
      return;
    }
    if (gpsStatus === 'active' && watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setGpsStatus('idle');
      return;
    }
    setGpsStatus('locating');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus('active');
      },
      () => {
        setGpsStatus('denied');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  };

  useEffect(() => {
    apiFetch<SportCategory[]>('/sports').then(setSports).catch(() => {});
  }, []);

  const fetchFacilities = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (location.trim()) params.set('location', location.trim());
    if (sport) params.set('sport', sport);
    if (maxPrice) params.set('max_price', maxPrice);
    if (availDate) params.set('available_date', availDate);
    if (sortBy) params.set('sort_by', sortBy);

    apiFetch<Facility[]>(`/facilities?${params.toString()}`)
      .then(setFacilities)
      .catch(() => setFacilities([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchFacilities();
  }, [sport, sortBy]);

  const handleToggleFav = async (facilityId: number, current: boolean) => {
    if (!user) return;
    try {
      if (current) {
        await apiFetch(`/favourites/${facilityId}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/favourites/${facilityId}`, { method: 'POST' });
      }
      setFacilities((prev) =>
        prev.map((f) => (f.id === facilityId ? { ...f, is_favourite: !current } : f))
      );
    } catch {}
  };

  const runAIRecommender = async () => {
    setAiLoading(true);
    try {
      const res = await apiFetch('/ai/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          sport: sport || null,
          location: location.trim() || null,
          max_budget: maxPrice ? Number(maxPrice) : null,
        }),
      });
      setAiResult(res);
    } catch (e: any) {
      setAiResult({ summary: e.message, recommendations: [] });
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F9F5]">
      {/* Forest-Green Stadium Top Banner */}
      <section className="bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#164A31] pb-14 pt-28 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#DFFF00]">
                REAL-TIME AVAILABILITY
              </span>
              <h1 className="mt-2 font-display text-4xl font-bold uppercase tracking-tight sm:text-5xl">
                Explore Sports Grounds
              </h1>
              <p className="mt-2 text-sm text-white/90">
                Compare verified venues, live slot pricing, and amenities across your city.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setShowAI(!showAI)}
                className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                  showAI
                    ? 'bg-[#DFFF00] text-[#172A36]'
                    : 'border border-white/40 bg-white/15 text-white backdrop-blur-md hover:bg-white/25'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                AI Advisor
              </button>
              <div className="flex rounded-full border border-white/30 bg-white/15 p-1 backdrop-blur-md">
                <button
                  onClick={() => setViewMode('list')}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    viewMode === 'list' ? 'bg-white text-[#172A36]' : 'text-white'
                  }`}
                >
                  <List className="h-3.5 w-3.5" /> List
                </button>
                <button
                  onClick={() => setViewMode('map')}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    viewMode === 'map' ? 'bg-white text-[#172A36]' : 'text-white'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" /> Map
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto -mt-6 max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        {/* Clean White Filter Bar */}
        <div className="grid gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-lg sm:grid-cols-2 lg:grid-cols-6">
          <div className="flex items-center gap-2 rounded-full bg-[#F3F9F5] px-4 py-2.5 lg:col-span-2">
            <Search className="h-4 w-4 text-[#23833D]" />
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="City, area, or ground name..."
              className="w-full bg-transparent text-sm text-[#172A36] placeholder-slate-400 focus:outline-none"
            />
          </div>
          <select
            value={sport}
            onChange={(e) => setSport(e.target.value)}
            className="rounded-full bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] focus:outline-none"
          >
            <option value="">All Sports</option>
            {sports.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹/hr"
            className="rounded-full bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] placeholder-slate-400 focus:outline-none"
          />
          <input
            type="date"
            value={availDate}
            onChange={(e) => setAvailDate(e.target.value)}
            className="rounded-full bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] focus:outline-none"
          />
          <div className="flex gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full rounded-full bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] focus:outline-none"
            >
              <option value="rating">Top Rated</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Newest</option>
            </select>
            <button
              onClick={fetchFacilities}
              className="rounded-full bg-[#DFFF00] px-4 py-2.5 text-[#172A36] shadow-sm hover:bg-[#eaff4d]"
              aria-label="Apply Filters"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Rating & Amenity Quick Filters */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            aria-label="Minimum Rating"
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172A36]"
          >
            <option value={0}>All Ratings</option>
            <option value={4.5}>4.5★ & Above</option>
            <option value={4.0}>4.0★ & Above</option>
          </select>
          {['', 'Floodlights', 'Parking', 'Changing Rooms', 'Showers'].map((am) => (
            <button
              key={am || 'all'}
              type="button"
              onClick={() => setAmenityFilter(am)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                amenityFilter === am
                  ? 'bg-[#23833D] text-white'
                  : 'border border-slate-200 bg-white text-[#172A36] hover:border-[#49A7D9]'
              }`}
            >
              {am || 'All Amenities'}
            </button>
          ))}
        </div>

        {/* AI Panel */}
        {showAI && (
          <div className="mt-6 rounded-3xl border border-[#49A7D9]/40 bg-white p-6 shadow-md">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#172A36]">
                  <Sparkles className="h-5 w-5 text-[#23833D]" />
                  PLAYORA AI Facility Advisor
                </h3>
                <p className="text-xs text-slate-500">
                  Recommends strictly from verified database facilities matching your filters.
                </p>
              </div>
              <button
                onClick={runAIRecommender}
                disabled={aiLoading}
                className="rounded-full bg-[#DFFF00] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-sm disabled:opacity-60"
              >
                {aiLoading ? 'Analyzing...' : 'Get AI Recommendations'}
              </button>
            </div>
            {aiResult && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                {aiResult.notice && (
                  <p className="rounded-xl bg-amber-100 px-3 py-2 text-xs text-amber-900">{aiResult.notice}</p>
                )}
                <p className="text-sm text-[#172A36]">{aiResult.summary}</p>
                {aiResult.recommendations?.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {aiResult.recommendations.map((rec: any) => (
                      <Link
                        key={rec.facility.id}
                        to={`/facilities/${rec.facility.id}`}
                        className="rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5 transition hover:border-[#23833D]"
                      >
                        <p className="font-display text-sm font-bold text-[#172A36]">{rec.facility.name}</p>
                        <p className="text-xs text-slate-500">
                          {rec.facility.city} · ₹{Math.round(rec.facility.base_price_per_hour)}/hr
                        </p>
                        <p className="mt-1 text-xs font-semibold text-[#23833D]">{rec.reasons.join(' · ')}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Results */}
        {(() => {
          const displayedFacilities = facilities.filter((f) => {
            if (minRating > 0 && f.average_rating < minRating) return false;
            if (amenityFilter && !f.amenities.some((a) => a.name.toLowerCase() === amenityFilter.toLowerCase())) return false;
            return true;
          });
          if (loading) {
            return (
              <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-80 animate-pulse rounded-3xl bg-white" />
                ))}
              </div>
            );
          }
          if (displayedFacilities.length === 0) {
            return (
              <div className="mt-10 rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
                <p className="font-display text-xl font-bold text-[#172A36]">No facilities match your filters</p>
                <p className="mt-2 text-sm text-slate-500">Try clearing the date, rating, or amenity filter.</p>
              </div>
            );
          }
          if (viewMode === 'list') {
            return (
              <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {displayedFacilities.map((fac) => (
                  <FacilityCard key={fac.id} facility={fac} onToggleFavourite={user ? handleToggleFav : undefined} />
                ))}
              </div>
            );
          }
          const activeMapFacility =
            displayedFacilities.find((f) => f.id === selectedMapFacilityId) || displayedFacilities[0];

          return (
          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              {displayedFacilities.map((fac) => {
                const isSelected = activeMapFacility?.id === fac.id;
                const distKm =
                  userLocation && fac.latitude && fac.longitude
                    ? haversineKm(userLocation, { lat: fac.latitude, lng: fac.longitude })
                    : null;
                return (
                  <div
                    key={fac.id}
                    onClick={() => setSelectedMapFacilityId(fac.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedMapFacilityId(fac.id);
                      }
                    }}
                    className={`flex cursor-pointer items-center gap-4 rounded-2xl border p-3.5 shadow-sm transition ${
                      isSelected
                        ? 'border-[#49A7D9] bg-[#F3F9F5] ring-2 ring-[#49A7D9]/20'
                        : 'border-slate-200 bg-white hover:border-[#49A7D9]'
                    }`}
                  >
                    <img src={fac.primary_image} alt={fac.name} className="h-20 w-24 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold text-[#172A36]">{fac.name}</p>
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5 text-[#49A7D9]" /> {fac.city}
                        {distKm !== null && (
                          <span className="ml-1 rounded-full bg-[#49A7D9]/15 px-2 py-0.5 text-[11px] font-semibold text-[#176B9B]">
                            {distKm.toFixed(1)} km
                          </span>
                        )}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-[#23833D]">
                          ₹{Math.round(fac.base_price_per_hour)}/hr · ★ {fac.average_rating.toFixed(1)}
                        </p>
                        <Link
                          to={`/facilities/${fac.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs font-bold text-[#176B9B] hover:underline"
                        >
                          View Details →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex min-h-[460px] flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#172A36]">
                      {activeMapFacility ? activeMapFacility.name : 'Interactive Venue Map'}
                    </h3>
                    {activeMapFacility && (
                      <p className="text-xs text-slate-500">
                        {activeMapFacility.address}, {activeMapFacility.city}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={requestLiveLocation}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      gpsStatus === 'active'
                        ? 'bg-[#23833D] text-white'
                        : 'border border-slate-200 bg-[#F3F9F5] text-[#172A36] hover:border-[#49A7D9]'
                    }`}
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    {gpsStatus === 'locating'
                      ? 'Locating...'
                      : gpsStatus === 'active'
                      ? 'Live GPS Active'
                      : gpsStatus === 'denied'
                      ? 'GPS Unavailable'
                      : 'Use Live GPS'}
                  </button>
                </div>

                {activeMapFacility && (
                  <GoogleMapEmbed
                    title={`Google Map - ${activeMapFacility.name}`}
                    latitude={activeMapFacility.latitude}
                    longitude={activeMapFacility.longitude}
                    addressQuery={`${activeMapFacility.name}, ${activeMapFacility.address}, ${activeMapFacility.city}`}
                    userLocation={userLocation}
                    height={360}
                  />
                )}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {displayedFacilities.map((fac) => (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => setSelectedMapFacilityId(fac.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      activeMapFacility?.id === fac.id
                        ? 'bg-[#172A36] text-white'
                        : 'bg-[#F3F9F5] text-[#172A36] hover:bg-[#49A7D9]/20'
                    }`}
                  >
                    {fac.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
          );
        })()}
      </div>
    </div>
  );
}
