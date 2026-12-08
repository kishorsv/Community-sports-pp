import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, MapPin, Star, CheckCircle2, Pause, Play } from 'lucide-react';
import { Facility } from '../types';
import { getFacilityImage } from '../lib/images';
import SmartImage from './SmartImage';

export default function FeaturedSlideshow({ facilities }: { facilities: Facility[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (paused || facilities.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % facilities.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, [paused, facilities.length]);

  if (!facilities.length) return null;

  const current = facilities[index % facilities.length];

  const prevSlide = () => {
    setPaused(true);
    setIndex((prev) => (prev - 1 + facilities.length) % facilities.length);
  };

  const nextSlide = () => {
    setPaused(true);
    setIndex((prev) => (prev + 1) % facilities.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    setPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(dx) > 45) {
      if (dx > 0) prevSlide();
      else nextSlide();
    }
    touchStartX.current = null;
  };

  return (
    <section
      className="bg-gradient-to-br from-[#071A12] via-[#0F3523] to-[#1A4D33] py-20 text-white"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between">
          <span className="inline-block rounded-full bg-[#DFFF00] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#172A36]">
            FEATURED ARENA SHOWCASE
          </span>

          {facilities.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume slideshow' : 'Pause slideshow'}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/35 bg-white/15 text-white transition hover:bg-white/25"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={prevSlide}
                aria-label="Previous featured facility"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/35 bg-white/15 text-white transition hover:bg-[#DFFF00] hover:text-[#172A36]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={nextSlide}
                aria-label="Next featured facility"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/35 bg-white/15 text-white transition hover:bg-[#DFFF00] hover:text-[#172A36]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.4 }}
            className="grid items-center gap-10 lg:grid-cols-12"
          >
            <div className="lg:col-span-6">
              <h2 className="font-display text-3xl font-bold uppercase sm:text-5xl">{current.name}</h2>
              <p className="mt-2 flex items-center gap-1.5 text-sm text-white/90">
                <MapPin className="h-4 w-4 text-[#DFFF00]" />
                {current.address}, {current.city}
              </p>
              <p className="mt-4 text-sm leading-relaxed text-white/90">{current.description}</p>

              <div className="mt-5 flex flex-wrap gap-2">
                {current.amenities.slice(0, 5).map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#DFFF00]" />
                    {a.name}
                  </span>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <Link
                  to={`/facilities/${current.id}`}
                  className="rounded-full bg-[#DFFF00] px-7 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-lg transition hover:bg-[#eaff4d]"
                >
                  BOOK THIS ARENA — ₹{Math.round(current.base_price_per_hour)}/HR
                </Link>
                <div className="flex items-center gap-1.5 text-sm font-bold">
                  <Star className="h-4 w-4 fill-[#DFFF00] text-[#DFFF00]" />
                  {current.average_rating.toFixed(1)} Verified Rating
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-80 overflow-hidden rounded-3xl border-4 border-white/30 shadow-2xl sm:h-[400px]">
                <SmartImage
                  src={getFacilityImage(current, 1200)}
                  alt={current.name}
                  width={1200}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {facilities.length > 1 && (
          <div className="mt-8 flex justify-center gap-2">
            {facilities.map((f, idx) => (
              <button
                key={f.id}
                onClick={() => {
                  setPaused(true);
                  setIndex(idx);
                }}
                aria-label={`Show ${f.name}`}
                className={`h-2 rounded-full transition-all ${
                  idx === index % facilities.length ? 'w-8 bg-[#DFFF00]' : 'w-2.5 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
