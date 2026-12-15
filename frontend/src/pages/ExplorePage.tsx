import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { List, Map as MapIcon, Search, Sparkles, SlidersHorizontal, MapPin } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Facility, SportCategory } from '../types';
import FacilityCard from '../components/FacilityCard';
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
          return (
          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              {displayedFacilities.map((fac) => (
                <Link
                  key={fac.id}
                  to={`/facilities/${fac.id}`}
                  className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-[#49A7D9]"
                >
                  <img src={fac.primary_image} alt={fac.name} className="h-20 w-24 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-bold text-[#172A36]">{fac.name}</p>
                    <p className="flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-[#49A7D9]" /> {fac.city}
                    </p>
                    <p className="mt-1 text-xs font-extrabold text-[#23833D]">
                      ₹{Math.round(fac.base_price_per_hour)}/hr · ★ {fac.average_rating.toFixed(1)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
            <div className="flex min-h-[420px] flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
              <div>
                <h3 className="font-display text-lg font-bold text-[#172A36]">Interactive Venue Map & Coordinates</h3>
                {import.meta.env.VITE_GOOGLE_MAPS_API_KEY && displayedFacilities[0] ? (
                  <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200">
                    <iframe
                      title="PLAYORA Facility Map"
                      width="100%"
                      height="260"
                      loading="lazy"
                      src={`https://www.google.com/maps/embed/v1/place?key=${import.meta.env.VITE_GOOGLE_MAPS_API_KEY}&q=${displayedFacilities[0].latitude || 12.9716},${displayedFacilities[0].longitude || 77.5946}`}
                    />
                  </div>
                ) : (
                  <p className="mt-1 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Google Maps API key (<code>VITE_GOOGLE_MAPS_API_KEY</code>) is not configured for embedded map tiles. Use the verified venue coordinates below to open Google Maps directions.
                  </p>
                )}
              </div>
              <div className="my-6 grid gap-3 sm:grid-cols-2">
                {displayedFacilities.map((fac) => (
                  <a
                    key={fac.id}
                    href={`https://www.google.com/maps/search/?api=1&query=${fac.latitude || 12.9716},${fac.longitude || 77.5946}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5 transition hover:border-[#23833D]"
                  >
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#23833D]" />
                    <div>
                      <p className="text-sm font-bold text-[#172A36]">{fac.name}</p>
                      <p className="text-xs text-slate-500">
                        {fac.latitude ? `${fac.latitude.toFixed(4)}, ${fac.longitude?.toFixed(4)}` : fac.city}
                      </p>
                    </div>
                  </a>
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
