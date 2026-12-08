import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, Star, ArrowUpRight } from 'lucide-react';
import { Facility } from '../types';
import { getFacilityImage } from '../lib/images';
import SmartImage from './SmartImage';

interface Props {
  facility: Facility;
  onToggleFavourite?: (facilityId: number, current: boolean) => void;
}

export default function FacilityCard({ facility, onToggleFavourite }: Props) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 6, ry: x * 6 });
  };

  return (
    <div
      data-cursor="VIEW"
      onMouseMove={handleMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
      style={{
        transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        transition: tilt.rx === 0 && tilt.ry === 0 ? 'transform 0.4s ease' : 'transform 0.08s ease-out',
      }}
      className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-md shadow-slate-200/60 transition-shadow duration-300 hover:border-[#49A7D9] hover:shadow-2xl"
    >
      <div className="relative h-56 overflow-hidden bg-slate-100">
        <SmartImage
          src={getFacilityImage(facility, 900)}
          alt={facility.name}
          width={900}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#172A36]/75 via-transparent to-transparent" />

        <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
          {facility.sports.slice(0, 2).map((s) => (
            <span
              key={s.id}
              className="rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-[#176B9B] shadow-sm backdrop-blur-sm"
            >
              {s.name}
            </span>
          ))}
        </div>

        {onToggleFavourite && (
          <button
            onClick={(e) => {
              e.preventDefault();
              onToggleFavourite(facility.id, facility.is_favourite);
            }}
            className="absolute right-3.5 top-3.5 rounded-full bg-white/90 p-2 text-[#172A36] shadow-sm transition hover:scale-110 hover:text-rose-500"
            aria-label="Toggle Favourite"
          >
            <Heart className={`h-4 w-4 ${facility.is_favourite ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        )}

        <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-center justify-between">
          <div className="flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-[#172A36] shadow-sm">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            <span>{facility.average_rating.toFixed(1)}</span>
            <span className="font-normal text-slate-500">({facility.total_reviews})</span>
          </div>
          <span className="rounded-full bg-[#DFFF00] px-3.5 py-1 text-xs font-extrabold text-[#172A36] shadow-sm transition group-hover:scale-105">
            ₹{Math.round(facility.base_price_per_hour)}/hr
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#23833D]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#23833D]" />
            Available Today
          </span>
          <span className="text-xs font-medium text-slate-500">{facility.city}</span>
        </div>

        <h3 className="mt-1.5 font-display text-lg font-bold text-[#172A36] transition group-hover:text-[#176B9B]">
          {facility.name}
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#49A7D9]" />
          <span className="truncate">{facility.address}</span>
        </p>

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {facility.amenities.slice(0, 3).map((a) => (
            <span key={a.id} className="rounded-full bg-[#F3F9F5] px-2.5 py-1 text-[11px] font-medium text-[#23833D]">
              {a.name}
            </span>
          ))}
        </div>

        <div className="mt-auto grid grid-cols-2 gap-2.5 pt-5">
          <Link
            to={`/facilities/${facility.id}`}
            className="flex items-center justify-center rounded-full border border-slate-200 bg-white py-2.5 text-xs font-bold text-[#172A36] transition hover:border-[#49A7D9] hover:text-[#176B9B]"
          >
            View Details
          </Link>
          <Link
            to={`/facilities/${facility.id}`}
            className="flex items-center justify-center gap-1 rounded-full bg-[#23833D] py-2.5 text-xs font-bold text-white transition hover:bg-[#1b6930]"
          >
            Book Now
            <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
