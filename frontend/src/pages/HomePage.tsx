import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Search,
  MapPin,
  Sparkles,
  ArrowRight,
  Users,
  Trophy,
  Calendar,
  Star,
  Send,
  Building2,
  BarChart3,
  Clock,
  ChevronDown,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Facility } from '../types';
import { getFacilityImage, getSectionImage, getSportImage, SiteMediaItem } from '../lib/images';
import FacilityCard from '../components/FacilityCard';
import MagneticButton from '../components/MagneticButton';
import SmartImage from '../components/SmartImage';
import FeaturedSlideshow from '../components/FeaturedSlideshow';
import { AIChatPanel } from '../components/AIChatbot';

const HeroBall3D = lazy(() => import('../components/HeroBall3D'));

gsap.registerPlugin(ScrollTrigger);

const SPORT_SHOWCASE = [
  { name: 'Football', slug: 'football', desc: 'FIFA-grade 5v5, 7v7 & 11v11 floodlit turf pitches' },
  { name: 'Cricket', slug: 'cricket', desc: 'Box cricket arenas, turf nets & bowling machine lanes' },
  { name: 'Basketball', slug: 'basketball', desc: 'FIBA-spec indoor maplewood & outdoor street courts' },
  { name: 'Badminton', slug: 'badminton', desc: 'BWF-certified cushioned synthetic indoor courts' },
  { name: 'Tennis', slug: 'tennis', desc: 'DecoTurf hard courts & floodlit championship clubs' },
  { name: 'Volleyball', slug: 'volleyball', desc: 'Sand & indoor hardwood courts for 6v6 leagues' },
];

export default function HomePage() {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [location, setLocation] = useState('');
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });

  // Inline AI Ground Finder state
  const [aiSport, setAiSport] = useState('Football');
  const [aiCity, setAiCity] = useState('Bengaluru');
  const [aiBudget, setAiBudget] = useState('1500');
  const [aiResult, setAiResult] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [liveMatches, setLiveMatches] = useState<any[]>([]);
  const [liveTeams, setLiveTeams] = useState<any[]>([]);
  const [siteMedia, setSiteMedia] = useState<SiteMediaItem[]>([]);

  useEffect(() => {
    Promise.all([
      apiFetch<Facility[]>('/facilities'),
      apiFetch('/public/stats'),
      apiFetch('/matches').catch(() => []),
      apiFetch('/teams').catch(() => []),
      apiFetch<SiteMediaItem[]>('/media').catch(() => []),
    ])
      .then(([fac, st, m, t, med]) => {
        setFacilities(fac);
        setStats(st);
        setLiveMatches(m.slice(0, 2));
        setLiveTeams(t.slice(0, 2));
        setSiteMedia(med);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        gsap.from('.gsap-sport-card', {
          y: 36,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: 'power3.out',
          scrollTrigger: { trigger: '#sports', start: 'top 82%' },
        });
        gsap.from('.gsap-how-line', {
          scaleX: 0,
          transformOrigin: 'left center',
          duration: 0.9,
          ease: 'power2.out',
          scrollTrigger: { trigger: '#how-it-works', start: 'top 78%' },
        });
      }, rootRef);
      return () => ctx.revert();
    });
    return () => mm.revert();
  }, [loading]);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const nx = (e.clientX / window.innerWidth - 0.5) * 18;
    const ny = (e.clientY / window.innerHeight - 0.5) * 18;
    setMouseOffset({ x: nx, y: ny });
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (location.trim()) params.set('location', location.trim());
    navigate(`/explore?${params.toString()}`);
  };

  const runAICompanion = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    try {
      const res = await apiFetch('/ai/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          sport: aiSport || null,
          location: aiCity || null,
          max_budget: aiBudget ? Number(aiBudget) : null,
        }),
      });
      setAiResult(res);
    } catch (err: any) {
      setAiResult({ summary: err.message, recommendations: [] });
    } finally {
      setAiLoading(false);
    }
  };

  const featuredTop = facilities.filter((f) => f.is_featured).slice(0, 4);
  const spotlightFacility = featuredTop[0] || facilities[0];

  return (
    <div ref={rootRef} className="overflow-x-hidden">
      {/* CINEMATIC NORVA-INSPIRED NIGHT STADIUM HERO */}
      <section
        onMouseMove={handleHeroMouseMove}
        className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#071A12] pb-12 pt-28 text-white"
      >
        {/* Night Football Stadium Background + Atmospheric Fog */}
        <div
          className="pointer-events-none absolute inset-0 z-0 opacity-40 transition-transform duration-300 ease-out"
          style={{ transform: `translate3d(${-mouseOffset.x * 0.4}px, ${-mouseOffset.y * 0.4}px, 0) scale(1.06)` }}
        >
          <SmartImage
            src="https://images.unsplash.com/photo-1518091043764-a1c4c57591ab?auto=format&fit=crop&w=1600&fm=webp&q=85"
            alt="Night Football Stadium Lights"
            priority={true}
            width={1600}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-b from-[#071A12]/85 via-[#0B2B1C]/75 to-[#06130D]" />

        {/* Dramatic Stadium Floodlight Glows & Atmospheric Fog */}
        <div className="pointer-events-none absolute -left-24 top-10 z-0 h-96 w-96 rounded-full bg-[#23833D]/35 blur-[120px]" />
        <div className="pointer-events-none absolute right-0 top-0 z-0 h-[28rem] w-[28rem] rounded-full bg-[#DFFF00]/15 blur-[140px]" />

        {/* Giant Translucent PLAYORA Typography Behind Hero Elements */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 left-0 right-0 z-0 select-none overflow-hidden text-center"
          style={{ transform: `translate3d(${mouseOffset.x * 0.5}px, 0, 0)` }}
        >
          <span className="font-display text-[20vw] font-bold uppercase leading-[0.82] tracking-tighter text-white/[0.06]">
            PLAYORA
          </span>
        </div>

        {/* Main Hero Content */}
        <div className="relative z-10 mx-auto my-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            {/* Left Column: Oversized Headline & CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 26 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65 }}
              className="lg:col-span-7"
            >
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-widest text-[#DFFF00] backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5" />
                NEXT-GEN SPORTS BOOKING ECOSYSTEM
              </span>

              <h1 className="mt-5 font-display text-5xl font-bold leading-[0.98] tracking-tight text-white sm:text-6xl lg:text-7xl">
                Every Game
                <br />
                <span className="text-[#DFFF00]">Creates New Champions.</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">
                Discover incredible sports facilities, connect with players, and book your next game with PLAYORA.
              </p>

              {/* Search Pill */}
              <form
                onSubmit={handleHeroSearch}
                className="mt-7 flex max-w-xl flex-col gap-2 rounded-full border border-white/20 bg-white/10 p-2 backdrop-blur-xl sm:flex-row sm:items-center"
              >
                <div className="flex flex-1 items-center gap-2.5 px-4 py-1.5">
                  <MapPin className="h-4 w-4 text-[#DFFF00]" />
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Search city or arena (Bengaluru, Mumbai...)"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-300 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="flex items-center justify-center gap-2 rounded-full bg-[#DFFF00] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#071A12] transition hover:bg-[#eaff4d]"
                >
                  <Search className="h-3.5 w-3.5" />
                  Search
                </button>
              </form>

              {/* Primary & Secondary CTAs */}
              <div className="mt-6 flex flex-wrap gap-3.5">
                <MagneticButton>
                  <Link
                    to="/explore"
                    className="inline-block rounded-full bg-[#DFFF00] px-7 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#071A12] shadow-xl transition hover:bg-[#eaff4d]"
                  >
                    EXPLORE FACILITIES
                  </Link>
                </MagneticButton>
                <MagneticButton>
                  <Link
                    to="/community"
                    className="inline-block rounded-full border border-white/30 bg-white/10 px-7 py-3.5 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-md transition hover:bg-white/20"
                  >
                    JOIN THE COMMUNITY
                  </Link>
                </MagneticButton>
              </div>

              {/* Verified Real DB Stats Strip */}
              {stats && (
                <div className="mt-8 inline-flex flex-wrap gap-6 rounded-2xl border border-white/15 bg-white/5 px-5 py-3.5 backdrop-blur-md">
                  <div>
                    <p className="font-display text-2xl font-bold text-[#DFFF00]">{stats.total_facilities}</p>
                    <p className="text-[11px] uppercase tracking-wider text-slate-300">Verified Grounds</p>
                  </div>
                  <div className="border-l border-white/15 pl-6">
                    <p className="font-display text-2xl font-bold text-white">{stats.total_cities}</p>
                    <p className="text-[11px] uppercase tracking-wider text-slate-300">Active Cities</p>
                  </div>
                  <div className="border-l border-white/15 pl-6">
                    <p className="font-display text-2xl font-bold text-white">{stats.total_users}</p>
                    <p className="text-[11px] uppercase tracking-wider text-slate-300">Players & Owners</p>
                  </div>
                </div>
              )}
            </motion.div>

            {/* Right Column: Action Player + Layered Transparent Glass Frames */}
            <div className="relative flex items-center justify-center lg:col-span-5">
              {/* Outer Layered Glass Frame */}
              <div
                className="pointer-events-none absolute -inset-4 rounded-[2.5rem] border border-white/15 bg-white/[0.04] backdrop-blur-sm"
                style={{ transform: `translate3d(${mouseOffset.x * 0.7}px, ${mouseOffset.y * 0.7}px, 0)` }}
              />
              <div
                className="pointer-events-none absolute inset-3 -rotate-2 rounded-[2rem] border border-[#DFFF00]/30 bg-gradient-to-tr from-[#23833D]/20 to-transparent"
                style={{ transform: `translate3d(${-mouseOffset.x * 0.5}px, ${-mouseOffset.y * 0.5}px, 0)` }}
              />

              {/* Main Action Player Card */}
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.7, delay: 0.15 }}
                className="relative h-[420px] w-full max-w-md overflow-hidden rounded-[2rem] border border-white/25 bg-[#0B2B1C] shadow-2xl sm:h-[470px]"
              >
                <SmartImage
                  src="https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=1000&fm=webp&q=85"
                  alt="Football Player in Action"
                  priority={true}
                  width={1000}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#071A12] via-transparent to-transparent" />

                {/* Floating 3D Sports Ball Accent */}
                <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 opacity-90">
                  <Suspense fallback={null}>
                    <HeroBall3D />
                  </Suspense>
                </div>

                {/* Floating Featured Ground Card */}
                {spotlightFacility && (
                  <Link
                    to={`/facilities/${spotlightFacility.id}`}
                    className="absolute bottom-4 left-4 right-4 flex items-center gap-3 rounded-2xl border border-white/25 bg-[#071A12]/80 p-3 backdrop-blur-xl transition hover:border-[#DFFF00]"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl">
                      <SmartImage
                        src={getFacilityImage(spotlightFacility, 300)}
                        alt={spotlightFacility.name}
                        width={300}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-xs font-bold text-white">{spotlightFacility.name}</p>
                      <p className="text-[11px] text-slate-300">{spotlightFacility.city} · Live Slots</p>
                    </div>
                    <span className="rounded-full bg-[#DFFF00] px-3 py-1 text-xs font-extrabold text-[#071A12]">
                      ₹{Math.round(spotlightFacility.base_price_per_hour)}/hr
                    </span>
                  </Link>
                )}
              </motion.div>
            </div>
          </div>
        </div>

        {/* Scroll Indicator */}
        <a
          href="#sports"
          className="relative z-10 mx-auto mt-6 flex flex-col items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-white/80 transition hover:text-[#DFFF00]"
        >
          <span>Scroll to Explore</span>
          <ChevronDown className="h-4 w-4 animate-bounce" />
        </a>
      </section>

      {/* SECTION A: SPORTS */}
      <section id="sports" className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#23833D]">MULTI-SPORT ARENAS</span>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-[#172A36] sm:text-4xl">
                Explore Sports
              </h2>
            </div>
            <Link to="/explore" className="flex items-center gap-1.5 text-sm font-bold text-[#23833D] hover:underline">
              View all sports <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SPORT_SHOWCASE.map((sp) => (
              <div key={sp.slug} className="gsap-sport-card">
                <Link
                  to={`/explore?sport=${sp.slug}`}
                  className="group relative flex h-72 flex-col justify-end overflow-hidden rounded-3xl shadow-md"
                >
                  <div className="absolute inset-0">
                    <SmartImage
                      src={getSportImage(sp.slug, siteMedia)}
                      alt={sp.name}
                      width={900}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                    />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#071A12]/90 via-[#071A12]/35 to-transparent" />
                  <div className="relative z-10 p-6 text-white">
                    <h3 className="font-display text-2xl font-bold uppercase">{sp.name}</h3>
                    <p className="mt-1 text-xs text-slate-200">{sp.desc}</p>
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#DFFF00] px-3.5 py-1 text-[11px] font-bold uppercase text-[#071A12]">
                      Explore <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION B: DISCOVER FACILITIES */}
      <section id="facilities" className="bg-[#F3F9F5] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#23833D]">VERIFIED VENUES</span>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-[#172A36] sm:text-4xl">
                Discover Facilities
              </h2>
            </div>
            <Link
              to="/explore"
              className="rounded-full bg-[#071A12] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#23833D]"
            >
              View All Grounds
            </Link>
          </div>

          {loading ? (
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-96 animate-pulse rounded-3xl bg-white" />
              ))}
            </div>
          ) : (
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {facilities.slice(0, 6).map((fac) => (
                <FacilityCard key={fac.id} facility={fac} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* FEATURED ARENA SLIDESHOW */}
      <FeaturedSlideshow facilities={featuredTop.length > 0 ? featuredTop : facilities.slice(0, 4)} />

      {/* SECTION C: HOW IT WORKS */}
      <section id="how-it-works" className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#23833D]">SEAMLESS WORKFLOW</span>
            <h2 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-[#172A36] sm:text-4xl">
              How PLAYORA Works
            </h2>
          </div>

          <div className="relative mt-12">
            <div className="gsap-how-line pointer-events-none absolute left-8 right-8 top-6 hidden h-0.5 bg-gradient-to-r from-[#0F3523] via-[#23833D] to-[#DFFF00] lg:block" />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { num: '01', title: 'DISCOVER', desc: 'Find verified sports facilities around you with live filters.' },
                { num: '02', title: 'COMPARE', desc: 'Compare hourly rates, amenities, ratings, and open slots.' },
                { num: '03', title: 'BOOK', desc: 'Reserve your ground with solo or teammate split payment.' },
                { num: '04', title: 'PLAY', desc: 'Scan your instant QR booking pass at the venue and play.' },
              ].map((step, idx) => (
                <motion.div
                  key={step.num}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: idx * 0.08 }}
                  className="rounded-3xl border border-slate-200 bg-[#F3F9F5] p-6 transition hover:border-[#23833D]"
                >
                  <span className="font-display text-4xl font-bold text-[#23833D]">{step.num}.</span>
                  <h3 className="mt-4 font-display text-xl font-bold uppercase text-[#172A36]">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION D: COMMUNITY */}
      <section className="bg-[#F3F9F5] py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="grid grid-cols-2 gap-4 lg:col-span-6">
            <div className="h-56 overflow-hidden rounded-3xl shadow-md sm:h-64">
              <SmartImage
                src={getSectionImage('community_1', siteMedia)}
                alt="Community Football Match"
                width={700}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="mt-8 h-56 overflow-hidden rounded-3xl shadow-md sm:h-64">
              <SmartImage
                src={getSectionImage('community_2', siteMedia)}
                alt="Community Tennis"
                width={700}
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6">
            <span className="text-xs font-bold uppercase tracking-widest text-[#23833D]">TEAM CONNECT & MATCHMAKING</span>
            <h2 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-[#172A36] sm:text-4xl">
              Find Teammates. Join Tournaments.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              Build your squad, invite teammates, join open local matches, enter tournaments, and split turf costs fairly.
            </p>
            {(liveMatches.length > 0 || liveTeams.length > 0) && (
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {liveMatches.map((m) => (
                  <Link key={`m-${m.id}`} to="/community" className="rounded-2xl border border-slate-200 bg-white p-3.5 hover:border-[#23833D]">
                    <span className="text-[10px] font-bold uppercase text-[#23833D]">LIVE MATCH · {m.sport_name}</span>
                    <p className="mt-1 font-display text-sm font-bold text-[#172A36]">{m.title}</p>
                    <p className="text-xs text-slate-500">{m.joined_count}/{m.required_players} players · {m.match_date}</p>
                  </Link>
                ))}
                {liveTeams.map((t) => (
                  <Link key={`t-${t.id}`} to="/community" className="rounded-2xl border border-slate-200 bg-white p-3.5 hover:border-[#0F3523]">
                    <span className="text-[10px] font-bold uppercase text-[#0F3523]">LOCAL TEAM · {t.sport_name}</span>
                    <p className="mt-1 font-display text-sm font-bold text-[#172A36]">{t.name}</p>
                    <p className="text-xs text-slate-500">{t.city} · {t.member_count} members</p>
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                { icon: Users, label: 'Find Teammates Nearby' },
                { icon: Calendar, label: 'Join Local Open Matches' },
                { icon: Trophy, label: 'Enter Community Tournaments' },
                { icon: Sparkles, label: 'Split Turf Costs Fairly' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm">
                  <item.icon className="h-5 w-5 text-[#23833D]" />
                  <span className="text-xs font-bold text-[#172A36]">{item.label}</span>
                </div>
              ))}
            </div>
            <Link
              to="/community"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#23833D] px-7 py-3.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#1a662e]"
            >
              Explore Community Hub <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION E: FACILITY OWNERS */}
      <section id="owners" className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 rounded-3xl border border-slate-200 bg-[#F3F9F5] p-8 shadow-sm lg:grid-cols-12 lg:p-12">
            <div className="lg:col-span-7">
              <span className="text-xs font-bold uppercase tracking-widest text-[#23833D]">FOR FACILITY OWNERS</span>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-[#172A36] sm:text-4xl">
                Turn Your Ground Into a Smart Sports Hub
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Register facilities, manage bookings and approvals, control slot availability and peak pricing, and monitor verified business analytics.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {[
                  { icon: Building2, label: 'Register & Verify Facilities' },
                  { icon: Calendar, label: 'Manage Live Bookings' },
                  { icon: Clock, label: 'Control Slot Availability & Pricing' },
                  { icon: BarChart3, label: 'Business & Revenue Analytics' },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2.5 rounded-2xl bg-white p-3 text-xs font-bold text-[#172A36]">
                    <item.icon className="h-4 w-4 text-[#23833D]" />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  to="/register?role=owner"
                  className="rounded-full bg-[#23833D] px-7 py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-md hover:bg-[#1a662e]"
                >
                  Register Your Facility
                </Link>
                <Link
                  to="/dashboard/owner"
                  className="rounded-full border border-slate-300 bg-white px-7 py-3.5 text-xs font-bold uppercase tracking-wider text-[#172A36] hover:border-[#23833D]"
                >
                  Owner Portal
                </Link>
              </div>
            </div>
            <div className="h-72 overflow-hidden rounded-3xl lg:col-span-5 lg:h-80">
              <SmartImage
                src={getSectionImage('cta_landscape', siteMedia)}
                alt="Sports Ground Owner Management"
                width={800}
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION F: PLAYORA AI */}
      <section id="ai-assistant" className="bg-[#F3F9F5] py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl sm:p-10">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#071A12]/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#071A12]">
                <Sparkles className="h-3.5 w-3.5 text-[#23833D]" /> PLAYORA AI ASSISTANT
              </span>
              <h2 className="mt-3 font-display text-3xl font-bold uppercase text-[#172A36] sm:text-4xl">
                YOUR PERSONAL SPORTS COMPANION.
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Search facilities by budget, check tomorrow&apos;s live slots, or ask questions in English, ಕನ್ನಡ, or हिन्दी.
              </p>
            </div>

            <form onSubmit={runAICompanion} className="mt-8 grid gap-3 sm:grid-cols-4">
              <input
                value={aiSport}
                onChange={(e) => setAiSport(e.target.value)}
                placeholder="Sport (e.g. Football)"
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-3 text-sm text-[#172A36] focus:border-[#23833D] focus:outline-none"
              />
              <input
                value={aiCity}
                onChange={(e) => setAiCity(e.target.value)}
                placeholder="City (e.g. Bengaluru)"
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-3 text-sm text-[#172A36] focus:border-[#23833D] focus:outline-none"
              />
              <input
                type="number"
                value={aiBudget}
                onChange={(e) => setAiBudget(e.target.value)}
                placeholder="Max ₹/hr"
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-3 text-sm text-[#172A36] focus:border-[#23833D] focus:outline-none"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="flex items-center justify-center gap-2 rounded-full bg-[#DFFF00] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-[#071A12] shadow-md hover:bg-[#eaff4d] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {aiLoading ? 'Matching...' : 'Find Grounds'}
              </button>
            </form>

            {aiResult && (
              <div className="mt-6 space-y-3 rounded-2xl border border-slate-200 bg-[#F3F9F5] p-5">
                {aiResult.notice && (
                  <p className="rounded-xl bg-amber-100 px-3 py-2 text-xs font-medium text-amber-900">
                    {aiResult.notice}
                  </p>
                )}
                <p className="text-sm font-medium text-[#172A36]">{aiResult.summary}</p>
                {aiResult.recommendations?.length > 0 && (
                  <div className="grid gap-3 pt-2 sm:grid-cols-3">
                    {aiResult.recommendations.map((rec: any) => (
                      <Link
                        key={rec.facility.id}
                        to={`/facilities/${rec.facility.id}`}
                        className="rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-[#23833D]"
                      >
                        <p className="font-display text-sm font-bold text-[#172A36]">{rec.facility.name}</p>
                        <p className="text-xs text-slate-500">
                          {rec.facility.city} · ₹{Math.round(rec.facility.base_price_per_hour)}/hr
                        </p>
                        <p className="mt-1 text-[11px] font-semibold text-[#23833D]">{rec.reasons.join(' · ')}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 border-t border-slate-100 pt-6">
              <AIChatPanel />
            </div>
          </div>
        </div>
      </section>

      {/* GENUINE TESTIMONIALS */}
      {stats?.testimonials?.length > 0 && (
        <section className="bg-white py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-[#23833D]">VERIFIED PLAYER VOICES</span>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-[#172A36] sm:text-4xl">
                Real Reviews From The Pitch
              </h2>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {stats.testimonials.map((t: any) => (
                <div key={t.id} className="rounded-3xl border border-slate-200 bg-[#F3F9F5] p-6 shadow-sm">
                  <div className="flex items-center gap-1 text-amber-400">
                    {Array.from({ length: t.rating }).map((_, idx) => (
                      <Star key={idx} className="h-4 w-4 fill-amber-400" />
                    ))}
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#172A36]">"{t.comment}"</p>
                  <div className="mt-4 border-t border-slate-200 pt-3">
                    <p className="font-display text-sm font-bold text-[#172A36]">{t.author}</p>
                    <p className="text-xs text-slate-500">
                      {t.facility_name} · {t.city}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SECTION G: FINAL CTA */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#071A12] via-[#0F3523] to-[#23833D] py-24 text-center text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-4xl font-bold uppercase tracking-tight sm:text-6xl">
            YOUR GAME. YOUR MOMENT. <span className="text-[#DFFF00]">YOUR PLAYORA.</span>
          </h2>
          <p className="mt-4 text-base text-slate-200 sm:text-lg">
            Book verified sports facilities in seconds and step onto the pitch ready to play.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link
              to="/explore"
              className="rounded-full bg-[#DFFF00] px-8 py-4 text-xs font-extrabold uppercase tracking-wider text-[#071A12] shadow-xl hover:bg-[#eaff4d]"
            >
              BOOK YOUR NEXT GAME
            </Link>
            <Link
              to="/register"
              className="rounded-full border-2 border-white/40 bg-white/10 px-8 py-4 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm hover:bg-white/20"
            >
              JOIN PLAYORA
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
