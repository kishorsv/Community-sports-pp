import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  List,
  Map as MapIcon,
  Search,
  Sparkles,
  SlidersHorizontal,
  MapPin,
  Navigation,
  Crosshair,
  Globe,
  Phone,
  Clock,
  Trophy,
  Users,
  ExternalLink,
  Calendar,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Facility, SportCategory } from '../types';
import FacilityCard from '../components/FacilityCard';
import InteractiveMap, {
  IndiaDirectoryClub,
  UserLocation,
  getDirectionsUrl,
  getFacilityCoords,
  haversineKm,
} from '../components/InteractiveMap';
import { useAuth } from '../context/AuthContext';

interface NearbyTournament {
  id: number;
  title: string;
  description?: string;
  sport_name: string;
  organizer_name: string;
  location: string;
  facility_id?: number | null;
  facility_name?: string | null;
  event_date: string;
  start_time: string;
  max_teams: number;
  registered_count: number;
  entry_fee: number;
  distance_km?: number | null;
}

interface NearbyMatch {
  id: number;
  title: string;
  sport_name: string;
  organizer_name: string;
  location: string;
  match_date: string;
  match_time: string;
  required_players: number;
  joined_count: number;
  skill_level: string;
  distance_km?: number | null;
}

interface IndiaDiscoveryResult {
  resolved_location: {
    label: string;
    city: string;
    district: string;
    state: string;
    postcode?: string;
    lat: number;
    lng: number;
    source: string;
  } | null;
  radius_km: number;
  playora_facilities: (Facility & { distance_km?: number | null })[];
  india_directory: IndiaDirectoryClub[];
  tournaments: NearbyTournament[];
  open_matches: NearbyMatch[];
  directory_notice?: string | null;
}

export default function ExplorePage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [sports, setSports] = useState<SportCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedFacilityId, setSelectedFacilityId] = useState<number | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);

  // All-India live discovery state (any city, district, taluk, village, pincode, or live GPS)
  const [activeTab, setActiveTab] = useState<'verified' | 'india' | 'tournaments'>('verified');
  const [indiaQuery, setIndiaQuery] = useState('');
  const [radiusKm, setRadiusKm] = useState(20);
  const [indiaLoading, setIndiaLoading] = useState(false);
  const [indiaError, setIndiaError] = useState('');
  const [indiaResult, setIndiaResult] = useState<IndiaDiscoveryResult | null>(null);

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

  const runIndiaDiscovery = async (opts: { lat?: number; lng?: number; q?: string }) => {
    setIndiaError('');
    setIndiaLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('radius_km', String(radiusKm));
      if (sport) params.set('sport', sport);
      if (opts.lat !== undefined && opts.lng !== undefined) {
        params.set('lat', String(opts.lat));
        params.set('lng', String(opts.lng));
      } else if (opts.q?.trim()) {
        params.set('q', opts.q.trim());
      } else {
        setIndiaError('Enter any city, district, taluk, village, or pincode in India — or click Live GPS.');
        setIndiaLoading(false);
        return;
      }

      const data = await apiFetch<IndiaDiscoveryResult>(`/discovery/india?${params.toString()}`);
      setIndiaResult(data);
      if (data.playora_facilities.length > 0 && activeTab === 'verified') {
        setActiveTab('verified');
      } else if (data.india_directory.length > 0) {
        setActiveTab('india');
      }
      if (data.resolved_location) {
        setViewMode('map');
      }
    } catch (e: any) {
      setIndiaError(e.message || 'Unable to reach All-India live discovery right now.');
    } finally {
      setIndiaLoading(false);
    }
  };

  const handleUseLiveGps = () => {
    setIndiaError('');
    if (!navigator.geolocation) {
      setIndiaError('GPS geolocation is not supported in this browser.');
      return;
    }
    setIndiaLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc: UserLocation = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setUserLocation(loc);
        runIndiaDiscovery({ lat: loc.lat, lng: loc.lng });
      },
      (err) => {
        setIndiaLoading(false);
        setIndiaError(
          err.code === err.PERMISSION_DENIED
            ? 'GPS permission denied. Allow location access in your browser or search any Indian city/district/village manually.'
            : 'Unable to fetch your live GPS coordinates right now.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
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

        {/* All-India Live GPS & District/Village Discovery Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runIndiaDiscovery({ q: indiaQuery });
          }}
          className="mt-4 rounded-3xl border border-[#176B9B]/30 bg-gradient-to-r from-[#071A12] via-[#0F3523] to-[#176B9B] p-4 text-white shadow-lg sm:p-5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#DFFF00]">
                <Globe className="h-3.5 w-3.5" /> All-India Live Sports Club Finder
              </p>
              <p className="mt-0.5 text-xs text-white/85">
                Search ANY city, district, taluk, village, or pincode in India — or allow Live GPS to find nearby clubs &amp; tournaments in real time.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
              <input
                type="text"
                value={indiaQuery}
                onChange={(e) => setIndiaQuery(e.target.value)}
                placeholder="Any village, district, city, or pincode..."
                className="w-full min-w-[210px] rounded-full bg-white px-4 py-2 text-xs text-[#172A36] placeholder-slate-400 focus:outline-none sm:w-64"
              />
              <select
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                aria-label="Search radius"
                className="rounded-full bg-white/15 px-3 py-2 text-xs font-bold text-white backdrop-blur-md focus:outline-none"
              >
                {[5, 10, 20, 50, 100].map((r) => (
                  <option key={r} value={r} className="text-[#172A36]">
                    {r} km
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={indiaLoading}
                className="rounded-full bg-[#DFFF00] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#172A36] transition hover:bg-[#eaff4d] disabled:opacity-60"
              >
                {indiaLoading ? 'Searching...' : 'Search India'}
              </button>
              <button
                type="button"
                onClick={handleUseLiveGps}
                disabled={indiaLoading}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/40 bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/25 disabled:opacity-60"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#DFFF00]" /> Live GPS
              </button>
            </div>
          </div>

          {indiaError && (
            <p className="mt-3 rounded-xl bg-rose-500/20 px-3 py-2 text-xs font-medium text-rose-100">
              {indiaError}
            </p>
          )}
          {indiaResult?.resolved_location && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/10 px-3.5 py-2 text-xs backdrop-blur-sm">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#DFFF00]" />
                Showing results within <strong>{indiaResult.radius_km} km</strong> of{' '}
                <strong>{indiaResult.resolved_location.label}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setIndiaResult(null);
                  setActiveTab('verified');
                }}
                className="font-bold text-[#DFFF00] hover:underline"
              >
                Reset
              </button>
            </div>
          )}
        </form>

        {/* Discovery Result Tabs */}
        {indiaResult && (
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('verified')}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                activeTab === 'verified'
                  ? 'bg-[#23833D] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-[#172A36] hover:border-[#23833D]'
              }`}
            >
              PLAYORA Verified ({indiaResult.playora_facilities.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('india')}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                activeTab === 'india'
                  ? 'bg-[#176B9B] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-[#172A36] hover:border-[#176B9B]'
              }`}
            >
              All-India Clubs — Live Map ({indiaResult.india_directory.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tournaments')}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                activeTab === 'tournaments'
                  ? 'bg-[#172A36] text-[#DFFF00] shadow-sm'
                  : 'border border-slate-200 bg-white text-[#172A36] hover:border-[#172A36]'
              }`}
            >
              Tournaments &amp; Matches ({indiaResult.tournaments.length + indiaResult.open_matches.length})
            </button>
          </div>
        )}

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
        {indiaResult && activeTab === 'india' ? (
          <div className="mt-8 space-y-5">
            {indiaResult.directory_notice && (
              <p className="rounded-2xl bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                {indiaResult.directory_notice}
              </p>
            )}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#172A36]">
                    Live India Sports Clubs Map ({indiaResult.india_directory.length} found)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Green pins = PLAYORA Verified (bookable). Blue pins = OpenStreetMap India directory (unverified until owner registers).
                  </p>
                </div>
                <Link
                  to="/register"
                  className="rounded-full bg-[#23833D] px-4 py-1.5 text-[11px] font-bold text-white hover:bg-[#1a662e]"
                >
                  Own a Club? Register Free
                </Link>
              </div>
              <InteractiveMap
                facilities={indiaResult.playora_facilities}
                externalClubs={indiaResult.india_directory}
                userLocation={
                  userLocation ||
                  (indiaResult.resolved_location
                    ? { lat: indiaResult.resolved_location.lat, lng: indiaResult.resolved_location.lng }
                    : null)
                }
                onUserLocationChange={setUserLocation}
                heightClass="h-[380px]"
              />
            </div>

            {indiaResult.india_directory.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm">
                <p className="font-display text-lg font-bold text-[#172A36]">No external OSM clubs listed in this radius</p>
                <p className="mt-1 text-xs text-slate-500">Try increasing the radius to 50 km or 100 km, or search the district headquarters.</p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {indiaResult.india_directory.map((club) => (
                  <div
                    key={club.id}
                    className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#176B9B]"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-[#176B9B]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#176B9B]">
                          {club.sport}
                        </span>
                        <span className="rounded-full bg-[#F3F9F5] px-2.5 py-0.5 text-[10px] font-bold text-[#23833D]">
                          {club.distance_km.toFixed(1)} km away
                        </span>
                      </div>
                      <h4 className="mt-2.5 font-display text-base font-bold text-[#172A36]">{club.name}</h4>
                      <p className="mt-1 text-xs text-slate-600">{club.address}</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {[club.district, club.state, club.postcode].filter(Boolean).join(' · ')}
                      </p>
                      {club.opening_hours && (
                        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600">
                          <Clock className="h-3.5 w-3.5 text-[#23833D]" /> {club.opening_hours}
                        </p>
                      )}
                      {club.surface && (
                        <p className="mt-1 text-[11px] text-slate-500">Surface: {club.surface}</p>
                      )}
                      <p className="mt-2 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        OpenStreetMap Directory · Unverified on PLAYORA
                      </p>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <a
                        href={getDirectionsUrl(club.latitude, club.longitude, userLocation)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#176B9B] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#12557c]"
                      >
                        <Navigation className="h-3 w-3" /> Directions
                      </a>
                      {club.phone && (
                        <a
                          href={`tel:${club.phone}`}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-[#172A36] hover:border-[#23833D]"
                        >
                          <Phone className="h-3 w-3 text-[#23833D]" /> Call
                        </a>
                      )}
                      {club.website && (
                        <a
                          href={club.website}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-[#172A36] hover:border-[#176B9B]"
                        >
                          <ExternalLink className="h-3 w-3" /> Web
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : indiaResult && activeTab === 'tournaments' ? (
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#172A36]">
                <Trophy className="h-5 w-5 text-[#176B9B]" /> Nearby Tournaments ({indiaResult.tournaments.length})
              </h3>
              {indiaResult.tournaments.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  No upcoming tournaments found near this area yet.{' '}
                  <Link to="/community" className="font-bold text-[#23833D] underline">
                    Create one in Community
                  </Link>
                </div>
              ) : (
                indiaResult.tournaments.map((ev) => (
                  <div key={ev.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#DFFF00] px-2.5 py-0.5 text-[10px] font-bold text-[#172A36]">
                        {ev.sport_name}
                      </span>
                      <span className="text-[11px] font-semibold text-[#176B9B]">
                        {ev.distance_km !== null && ev.distance_km !== undefined ? `${ev.distance_km.toFixed(1)} km · ` : ''}
                        {ev.registered_count}/{ev.max_teams} teams
                      </span>
                    </div>
                    <h4 className="mt-2 font-display text-base font-bold text-[#172A36]">{ev.title}</h4>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-[#23833D]" /> {ev.location}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5 text-[#49A7D9]" /> {ev.event_date} at {ev.start_time} · Entry: ₹{Math.round(ev.entry_fee)}
                    </p>
                    <Link
                      to="/community"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#176B9B] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#12557c]"
                    >
                      Register / View Tournament
                    </Link>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#172A36]">
                <Users className="h-5 w-5 text-[#23833D]" /> Open Match Calls ({indiaResult.open_matches.length})
              </h3>
              {indiaResult.open_matches.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  No open match calls nearby.{' '}
                  <Link to="/community" className="font-bold text-[#23833D] underline">
                    Post a match call
                  </Link>
                </div>
              ) : (
                indiaResult.open_matches.map((m) => (
                  <div key={m.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#F3F9F5] px-2.5 py-0.5 text-[10px] font-bold text-[#23833D]">
                        {m.sport_name} · {m.skill_level}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {m.joined_count}/{m.required_players} players
                      </span>
                    </div>
                    <h4 className="mt-2 font-display text-base font-bold text-[#172A36]">{m.title}</h4>
                    <p className="mt-1 text-xs text-slate-600">{m.location}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {m.match_date} at {m.match_time} · Host: {m.organizer_name}
                    </p>
                    <Link
                      to="/community"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#23833D] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1a662e]"
                    >
                      Join Match
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (() => {
          const baseList = indiaResult && activeTab === 'verified' ? indiaResult.playora_facilities : facilities;
          const displayedFacilities = baseList.filter((f) => {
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
            <div className="chatbot-scroll max-h-[640px] space-y-3 overflow-y-auto pr-1 lg:col-span-5">
              {displayedFacilities.map((fac) => {
                const coords = getFacilityCoords(fac);
                const distKm =
                  userLocation && coords
                    ? haversineKm(userLocation.lat, userLocation.lng, coords[0], coords[1])
                    : null;
                const isSelected = selectedFacilityId === fac.id;
                return (
                  <div
                    key={fac.id}
                    onClick={() => setSelectedFacilityId(fac.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedFacilityId(fac.id);
                    }}
                    className={`flex cursor-pointer items-center gap-4 rounded-2xl border bg-white p-3.5 shadow-sm transition ${
                      isSelected
                        ? 'border-[#23833D] ring-2 ring-[#DFFF00]/80'
                        : 'border-slate-200 hover:border-[#49A7D9]'
                    }`}
                  >
                    <img src={fac.primary_image} alt={fac.name} className="h-20 w-24 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold text-[#172A36]">{fac.name}</p>
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#49A7D9]" />
                        <span className="truncate">{fac.city}</span>
                        {distKm !== null && (
                          <span className="ml-1 shrink-0 rounded-full bg-[#176B9B]/10 px-2 py-0.5 text-[10px] font-bold text-[#176B9B]">
                            {distKm.toFixed(1)} km
                          </span>
                        )}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-[#23833D]">
                          ₹{Math.round(fac.base_price_per_hour)}/hr · ★ {fac.average_rating.toFixed(1)}
                        </p>
                        <Link
                          to={`/facilities/${fac.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-full bg-[#23833D] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#1a662e]"
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex min-h-[420px] flex-col justify-between gap-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-7">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#172A36]">Interactive Venue Map & Coordinates</h3>
                    <p className="text-xs text-slate-500">
                      Click any venue pin or card to focus. Switch between All Pins, Google Map, Google Satellite, or Street Map.
                    </p>
                  </div>
                </div>

                <InteractiveMap
                  facilities={displayedFacilities}
                  externalClubs={indiaResult?.india_directory || []}
                  selectedId={selectedFacilityId}
                  onSelectFacility={setSelectedFacilityId}
                  userLocation={userLocation}
                  onUserLocationChange={setUserLocation}
                  heightClass="h-[380px]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {displayedFacilities.map((fac) => {
                  const coords = getFacilityCoords(fac);
                  const distKm =
                    userLocation && coords
                      ? haversineKm(userLocation.lat, userLocation.lng, coords[0], coords[1])
                      : null;
                  const dirUrl = coords
                    ? getDirectionsUrl(coords[0], coords[1], userLocation)
                    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${fac.name} ${fac.city}`)}`;
                  return (
                    <a
                      key={fac.id}
                      href={dirUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5 transition hover:border-[#23833D]"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#23833D]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#172A36]">{fac.name}</p>
                          <p className="text-xs text-slate-500">
                            {coords ? `${coords[0].toFixed(4)}, ${coords[1].toFixed(4)}` : fac.city}
                            {distKm !== null ? ` · ${distKm.toFixed(1)} km` : ''}
                          </p>
                        </div>
                      </div>
                      <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-[#176B9B]" />
                    </a>
                  );
                })}
              </div>
            </div>
          </div>
          );
        })()}
      </div>
    </div>
  );
}
