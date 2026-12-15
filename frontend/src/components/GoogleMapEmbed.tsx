import { Navigation, ExternalLink } from 'lucide-react';

export interface GeoCoords {
  lat: number;
  lng: number;
}

export function haversineKm(a: GeoCoords, b: GeoCoords): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

interface GoogleMapEmbedProps {
  title: string;
  latitude?: number | null;
  longitude?: number | null;
  addressQuery?: string;
  userLocation?: GeoCoords | null;
  height?: number;
  zoom?: number;
}

export default function GoogleMapEmbed({
  title,
  latitude,
  longitude,
  addressQuery,
  userLocation,
  height = 320,
  zoom = 15,
}: GoogleMapEmbedProps) {
  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    !Number.isNaN(latitude) &&
    !Number.isNaN(longitude);

  const query = hasCoords
    ? `${latitude},${longitude}`
    : addressQuery?.trim() || '12.9716,77.5946';

  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

  const embedSrc = apiKey
    ? userLocation && hasCoords
      ? `https://www.google.com/maps/embed/v1/directions?key=${encodeURIComponent(apiKey)}&origin=${userLocation.lat},${userLocation.lng}&destination=${latitude},${longitude}&mode=driving`
      : `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&zoom=${zoom}`
    : `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${zoom}&output=embed`;

  const directionsHref = userLocation
    ? `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${encodeURIComponent(query)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;

  const openMapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

  return (
    <div className="space-y-2.5">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-inner">
        <iframe
          key={embedSrc}
          title={title}
          width="100%"
          height={height}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
          src={embedSrc}
          className="block w-full border-0"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-500">
          {hasCoords ? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}` : addressQuery || 'Verified coordinates'}
        </span>
        <div className="flex items-center gap-2">
          <a
            href={directionsHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#23833D] px-3 py-1.5 font-semibold text-white transition hover:bg-[#1b6930]"
          >
            <Navigation className="h-3.5 w-3.5" />
            Directions
          </a>
          <a
            href={openMapHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 font-semibold text-[#172A36] transition hover:border-[#49A7D9]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open in Google Maps
          </a>
        </div>
      </div>
    </div>
  );
}
