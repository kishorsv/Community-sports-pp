import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  Radio,
} from 'lucide-react';
import { Facility } from '../types';

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface IndiaDirectoryClub {
  id: string;
  name: string;
  category: string;
  sport: string;
  address: string;
  city: string;
  district: string;
  state: string;
  postcode?: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  phone?: string | null;
  website?: string | null;
  opening_hours?: string | null;
  surface?: string | null;
}

type MapMode = 'google' | 'google_sat' | 'pins' | 'satellite' | 'carto';

const LEAFLET_LAYERS: Record<
  'pins' | 'satellite' | 'carto',
  { label: string; url: string; attribution: string; subdomains?: string[]; maxZoom: number }
> = {
  pins: {
    label: 'All Pins',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 19,
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery &copy; Esri',
    maxZoom: 19,
  },
  carto: {
    label: 'Clean Street',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    subdomains: ['a', 'b', 'c', 'd'],
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
};

const OSM_FALLBACK = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19,
};

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getDirectionsUrl(
  lat: number,
  lng: number,
  userLocation?: UserLocation | null
): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${lat},${lng}`,
  });
  if (userLocation) {
    params.set('origin', `${userLocation.lat},${userLocation.lng}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function getGoogleEmbedUrl(
  lat: number,
  lng: number,
  zoom: number,
  satellite: boolean,
  userLocation?: UserLocation | null
): string {
  const safeLat = Number(lat).toFixed(6);
  const safeLng = Number(lng).toFixed(6);
  const safeZoom = Math.min(20, Math.max(4, Math.round(zoom)));

  if (userLocation && !satellite) {
    const oLat = Number(userLocation.lat).toFixed(6);
    const oLng = Number(userLocation.lng).toFixed(6);
    return `https://www.google.com/maps/embed?origin=mfe&pb=!1m9!4m8!4m3!3m2!1d${oLat}!2d${oLng}!4m3!3m2!1d${safeLat}!2d${safeLng}`;
  }

  if (satellite) {
    return `https://www.google.com/maps/embed?origin=mfe&pb=!1m4!2m1!1s${safeLat},${safeLng}!5e1!6i${safeZoom}`;
  }

  return `https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s${safeLat},${safeLng}!6i${safeZoom}`;
}

export function getFacilityCoords(facility: Facility): [number, number] | null {
  if (
    typeof facility.latitude === 'number' &&
    typeof facility.longitude === 'number' &&
    Number.isFinite(facility.latitude) &&
    Number.isFinite(facility.longitude)
  ) {
    return [facility.latitude, facility.longitude];
  }
  return null;
}

function buildMarkerIcon(price: number, selected: boolean) {
  const formattedPrice = `₹${Math.round(price)}`;
  const bg = selected ? '#DFFF00' : '#23833D';
  const fg = selected ? '#172A36' : '#FFFFFF';
  const border = selected ? '#172A36' : '#FFFFFF';
  const scale = selected ? 'transform:scale(1.12);z-index:1000;' : '';

  return L.divIcon({
    className: 'playora-price-marker-wrapper',
    html: `<div style="${scale}display:inline-flex;align-items:center;gap:4px;background:${bg};color:${fg};border:2px solid ${border};border-radius:9999px;padding:3px 9px;font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:11px;line-height:1.1;white-space:nowrap;box-shadow:0 6px 16px rgba(23,42,54,0.28);transition:transform 0.15s ease;">
      <span>${formattedPrice}</span>
    </div>`,
    iconSize: [58, 26],
    iconAnchor: [29, 26],
    popupAnchor: [0, -28],
  });
}

function buildExternalMarkerIcon(label: string) {
  const shortLabel = label.length > 14 ? `${label.slice(0, 12)}…` : label;
  return L.divIcon({
    className: 'playora-price-marker-wrapper',
    html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#176B9B;color:#FFFFFF;border:2px solid #FFFFFF;border-radius:9999px;padding:3px 8px;font-family:'Inter',sans-serif;font-weight:700;font-size:10px;line-height:1.1;white-space:nowrap;box-shadow:0 5px 14px rgba(23,42,54,0.25);">${shortLabel.replace(/[<>&"']/g, '')}</div>`,
    iconSize: [72, 24],
    iconAnchor: [36, 24],
    popupAnchor: [0, -26],
  });
}

function buildUserIcon() {
  return L.divIcon({
    className: 'playora-user-marker-wrapper',
    html: `<div class="playora-gps-dot"><span class="playora-gps-ring"></span><span class="playora-gps-core"></span></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export default function InteractiveMap({
  facilities,
  externalClubs = [],
  selectedId,
  onSelectFacility,
  userLocation,
  onUserLocationChange,
  heightClass = 'h-[360px]',
  showFitAll = true,
  initialZoom = 15,
}: {
  facilities: Facility[];
  externalClubs?: IndiaDirectoryClub[];
  selectedId?: number | null;
  onSelectFacility?: (id: number) => void;
  userLocation?: UserLocation | null;
  onUserLocationChange?: (loc: UserLocation | null) => void;
  heightClass?: string;
  showFitAll?: boolean;
  initialZoom?: number;
}) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const externalMarkersRef = useRef<L.Marker[]>([]);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const userAccuracyRef = useRef<L.Circle | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const tileErrorCountRef = useRef<number>(0);
  const effectiveUserLocRef = useRef<UserLocation | null>(null);
  const lastFacilityKeyRef = useRef<string>('');
  const usedOsmFallbackRef = useRef<boolean>(false);

  const validFacilities = useMemo(
    () =>
      facilities
        .map((f) => ({ facility: f, coords: getFacilityCoords(f) }))
        .filter((item): item is { facility: Facility; coords: [number, number] } => item.coords !== null),
    [facilities]
  );

  // Default to live Google Maps embed for a single venue, and fast multi-pin Esri map when showing multiple venues.
  const [mode, setMode] = useState<MapMode>(() => (validFacilities.length === 1 ? 'google' : 'pins'));
  const [tracking, setTracking] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  const [internalUserLoc, setInternalUserLoc] = useState<UserLocation | null>(null);

  const isGoogleEmbed = mode === 'google' || mode === 'google_sat';
  const effectiveUserLoc = userLocation !== undefined ? userLocation : internalUserLoc;
  effectiveUserLocRef.current = effectiveUserLoc;

  const updateUserLoc = (loc: UserLocation | null) => {
    setInternalUserLoc(loc);
    onUserLocationChange?.(loc);
  };

  // Stop live GPS watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  // Initialize Leaflet map when switching to a multi-pin / Leaflet mode
  useEffect(() => {
    if (isGoogleEmbed || !containerRef.current || mapRef.current) return;

    const firstCoords = validFacilities[0]?.coords || [12.9716, 77.5946];
    const map = L.map(containerRef.current, {
      center: firstCoords,
      zoom: validFacilities.length === 1 ? initialZoom : 5,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    mapRef.current = map;
    lastFacilityKeyRef.current = '';

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersRef.current.clear();
      externalMarkersRef.current = [];
      userMarkerRef.current = null;
      userAccuracyRef.current = null;
      lastFacilityKeyRef.current = '';
    };
  }, [isGoogleEmbed]);

  // Load/switch Leaflet tile layer cleanly (Esri / CARTO with OSM fallback)
  useEffect(() => {
    const map = mapRef.current;
    if (isGoogleEmbed || !map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileErrorCountRef.current = 0;
    usedOsmFallbackRef.current = false;

    const cfg = LEAFLET_LAYERS[mode as 'pins' | 'satellite' | 'carto'];
    const tl = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      subdomains: cfg.subdomains || ['a', 'b', 'c'],
      maxZoom: cfg.maxZoom,
    });

    tl.on('tileerror', () => {
      tileErrorCountRef.current += 1;
      if (!usedOsmFallbackRef.current && tileErrorCountRef.current >= 5 && mapRef.current) {
        usedOsmFallbackRef.current = true;
        setFallbackNotice('Primary tile layer was slow on this network — switched to OpenStreetMap.');
        if (tileLayerRef.current) mapRef.current.removeLayer(tileLayerRef.current);
        const osm = L.tileLayer(OSM_FALLBACK.url, {
          attribution: OSM_FALLBACK.attribution,
          maxZoom: OSM_FALLBACK.maxZoom,
        });
        osm.addTo(mapRef.current);
        tileLayerRef.current = osm;
      }
    });

    tl.addTo(map);
    tileLayerRef.current = tl;
  }, [mode, isGoogleEmbed]);

  // Helper to build XSS-safe interactive popup node
  const createPopupElement = (fac: Facility, coords: [number, number]) => {
    const wrap = document.createElement('div');
    wrap.className = 'playora-map-popup';

    const title = document.createElement('p');
    title.className = 'playora-map-popup-title';
    title.textContent = fac.name;
    wrap.appendChild(title);

    const meta = document.createElement('p');
    meta.className = 'playora-map-popup-meta';
    const currentLoc = effectiveUserLocRef.current;
    const dist =
      currentLoc !== null
        ? ` · ${haversineKm(currentLoc.lat, currentLoc.lng, coords[0], coords[1]).toFixed(1)} km away`
        : '';
    meta.textContent = `${fac.city} · ₹${Math.round(fac.base_price_per_hour)}/hr · ★ ${fac.average_rating.toFixed(1)}${dist}`;
    wrap.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'playora-map-popup-actions';

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'playora-map-popup-btn-primary';
    viewBtn.textContent = 'View & Book';
    viewBtn.onclick = () => navigate(`/facilities/${fac.id}`);
    actions.appendChild(viewBtn);

    const dirLink = document.createElement('a');
    dirLink.href = getDirectionsUrl(coords[0], coords[1], currentLoc);
    dirLink.target = '_blank';
    dirLink.rel = 'noreferrer';
    dirLink.className = 'playora-map-popup-btn-secondary';
    dirLink.textContent = 'Directions';
    actions.appendChild(dirLink);

    wrap.appendChild(actions);
    return wrap;
  };

  // Sync facility markers when in Leaflet mode
  useEffect(() => {
    const map = mapRef.current;
    if (isGoogleEmbed || !map) return;

    markersRef.current.forEach((marker) => map.removeLayer(marker));
    markersRef.current.clear();

    validFacilities.forEach(({ facility, coords }) => {
      const isSelected = selectedId === facility.id;
      const marker = L.marker(coords, {
        icon: buildMarkerIcon(facility.base_price_per_hour, isSelected),
        zIndexOffset: isSelected ? 1000 : 0,
      }).addTo(map);

      marker.bindPopup(() => createPopupElement(facility, coords), {
        maxWidth: 260,
        closeButton: true,
      });

      marker.on('click', () => {
        onSelectFacility?.(facility.id);
      });

      markersRef.current.set(facility.id, marker);
    });

    const facilityKey = validFacilities.map((v) => `${v.facility.id}:${v.coords[0]},${v.coords[1]}`).join('|');
    if (facilityKey !== lastFacilityKeyRef.current) {
      lastFacilityKeyRef.current = facilityKey;
      if (validFacilities.length === 1 && externalClubs.length === 0) {
        map.setView(validFacilities[0].coords, initialZoom, { animate: false });
      } else if (validFacilities.length > 1 && !selectedId && externalClubs.length === 0) {
        const bounds = L.latLngBounds(validFacilities.map((v) => v.coords));
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
      }
    }
  }, [validFacilities, isGoogleEmbed]);

  // Sync external All-India OpenStreetMap sports club pins (sky-blue markers)
  useEffect(() => {
    const map = mapRef.current;
    if (isGoogleEmbed || !map) return;

    externalMarkersRef.current.forEach((m) => map.removeLayer(m));
    externalMarkersRef.current = [];

    externalClubs.forEach((club) => {
      const marker = L.marker([club.latitude, club.longitude], {
        icon: buildExternalMarkerIcon(club.name),
      }).addTo(map);

      marker.bindPopup(() => {
        const wrap = document.createElement('div');
        wrap.className = 'playora-map-popup';

        const badge = document.createElement('p');
        badge.style.margin = '0 0 3px';
        badge.style.fontSize = '10px';
        badge.style.fontWeight = '700';
        badge.style.color = '#176B9B';
        badge.textContent = `INDIA DIRECTORY · ${club.sport}`;
        wrap.appendChild(badge);

        const title = document.createElement('p');
        title.className = 'playora-map-popup-title';
        title.textContent = club.name;
        wrap.appendChild(title);

        const meta = document.createElement('p');
        meta.className = 'playora-map-popup-meta';
        meta.textContent = `${club.address || `${club.city}, ${club.state}`} · ${club.distance_km.toFixed(1)} km away`;
        wrap.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'playora-map-popup-actions';

        const dirLink = document.createElement('a');
        dirLink.href = getDirectionsUrl(club.latitude, club.longitude, effectiveUserLocRef.current);
        dirLink.target = '_blank';
        dirLink.rel = 'noreferrer';
        dirLink.className = 'playora-map-popup-btn-primary';
        dirLink.textContent = 'Directions';
        actions.appendChild(dirLink);

        if (club.phone) {
          const callLink = document.createElement('a');
          callLink.href = `tel:${club.phone}`;
          callLink.className = 'playora-map-popup-btn-secondary';
          callLink.textContent = 'Call';
          actions.appendChild(callLink);
        }

        wrap.appendChild(actions);
        return wrap;
      }, { maxWidth: 270, closeButton: true });

      externalMarkersRef.current.push(marker);
    });

    if (externalClubs.length > 0 && !selectedId) {
      const pts: [number, number][] = [
        ...validFacilities.map((v) => v.coords),
        ...externalClubs.map((c) => [c.latitude, c.longitude] as [number, number]),
      ];
      if (effectiveUserLocRef.current) {
        pts.push([effectiveUserLocRef.current.lat, effectiveUserLocRef.current.lng]);
      }
      if (pts.length > 0) {
        map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 13 });
      }
    }
  }, [externalClubs, isGoogleEmbed]);

  // Highlight selected marker and fly smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (isGoogleEmbed || !map) return;

    validFacilities.forEach(({ facility }) => {
      const marker = markersRef.current.get(facility.id);
      if (!marker) return;
      const isSelected = selectedId === facility.id;
      marker.setIcon(buildMarkerIcon(facility.base_price_per_hour, isSelected));
      marker.setZIndexOffset(isSelected ? 1000 : 0);
    });

    if (selectedId) {
      const target = validFacilities.find((v) => v.facility.id === selectedId);
      const marker = markersRef.current.get(selectedId);
      if (target) {
        map.flyTo(target.coords, Math.max(map.getZoom(), 14), { duration: 0.7 });
      }
      if (marker) {
        marker.openPopup();
      }
    }
  }, [selectedId, validFacilities, isGoogleEmbed]);

  // Render live user GPS marker & accuracy circle in Leaflet mode
  useEffect(() => {
    const map = mapRef.current;
    if (isGoogleEmbed || !map) return;

    if (!effectiveUserLoc) {
      if (userMarkerRef.current) {
        map.removeLayer(userMarkerRef.current);
        userMarkerRef.current = null;
      }
      if (userAccuracyRef.current) {
        map.removeLayer(userAccuracyRef.current);
        userAccuracyRef.current = null;
      }
      return;
    }

    const pos: [number, number] = [effectiveUserLoc.lat, effectiveUserLoc.lng];
    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker(pos, { icon: buildUserIcon(), zIndexOffset: 900 })
        .addTo(map)
        .bindPopup('Your live GPS location');
    } else {
      userMarkerRef.current.setLatLng(pos);
    }

    const radius = effectiveUserLoc.accuracy && effectiveUserLoc.accuracy > 0 ? effectiveUserLoc.accuracy : 60;
    if (!userAccuracyRef.current) {
      userAccuracyRef.current = L.circle(pos, {
        radius,
        color: '#49A7D9',
        fillColor: '#49A7D9',
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(map);
    } else {
      userAccuracyRef.current.setLatLng(pos);
      userAccuracyRef.current.setRadius(radius);
    }
  }, [effectiveUserLoc, isGoogleEmbed]);

  const toggleLiveGps = () => {
    setGpsError('');
    if (tracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setTracking(false);
      return;
    }

    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.');
      return;
    }

    setTracking(true);
    let fittedOnce = false;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const nextLoc: UserLocation = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        updateUserLoc(nextLoc);
        // Keep both the user AND the venue(s) visible instead of flying away from the venue pin
        if (!fittedOnce && mapRef.current) {
          fittedOnce = true;
          const pts: [number, number][] = validFacilities.map((v) => v.coords);
          pts.push([nextLoc.lat, nextLoc.lng]);
          if (pts.length > 1) {
            mapRef.current.fitBounds(L.latLngBounds(pts), { padding: [44, 44], maxZoom: 15 });
          } else {
            mapRef.current.flyTo([nextLoc.lat, nextLoc.lng], 14, { duration: 0.7 });
          }
        }
      },
      (err) => {
        setTracking(false);
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Enable GPS to see live route & distance.'
            : 'Unable to fetch live GPS location right now.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  };

  const fitAllVenues = () => {
    const map = mapRef.current;
    if (!map || (validFacilities.length === 0 && externalClubs.length === 0)) return;
    if (validFacilities.length === 1 && externalClubs.length === 0 && !effectiveUserLoc) {
      map.flyTo(validFacilities[0].coords, initialZoom, { duration: 0.6 });
      return;
    }
    const pts: [number, number][] = [
      ...validFacilities.map((v) => v.coords),
      ...externalClubs.map((c) => [c.latitude, c.longitude] as [number, number]),
    ];
    if (effectiveUserLoc) pts.push([effectiveUserLoc.lat, effectiveUserLoc.lng]);
    map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 14 });
  };

  const selectedTarget = selectedId
    ? validFacilities.find((v) => v.facility.id === selectedId) || validFacilities[0]
    : validFacilities[0];

  const liveDistanceKm =
    effectiveUserLoc && selectedTarget
      ? haversineKm(
          effectiveUserLoc.lat,
          effectiveUserLoc.lng,
          selectedTarget.coords[0],
          selectedTarget.coords[1]
        )
      : null;

  const googleEmbedSrc = selectedTarget
    ? getGoogleEmbedUrl(
        selectedTarget.coords[0],
        selectedTarget.coords[1],
        initialZoom,
        mode === 'google_sat',
        effectiveUserLoc
      )
    : getGoogleEmbedUrl(12.9716, 77.5946, 12, mode === 'google_sat', null);

  const buttons: { key: MapMode; label: string }[] =
    validFacilities.length > 1 || externalClubs.length > 0
      ? [
          { key: 'pins', label: 'All Pins' },
          { key: 'google', label: 'Google Map' },
          { key: 'google_sat', label: 'Google Satellite' },
          { key: 'satellite', label: 'Satellite (Fast)' },
          { key: 'carto', label: 'Street Map' },
        ]
      : [
          { key: 'google', label: 'Google Map' },
          { key: 'google_sat', label: 'Google Satellite' },
          { key: 'pins', label: 'Street Map' },
          { key: 'satellite', label: 'Satellite' },
        ];

  return (
    <div className="space-y-2.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <Layers className="h-3.5 w-3.5 text-[#176B9B]" />
          </span>
          {buttons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => {
                setFallbackNotice('');
                setMode(btn.key);
              }}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                mode === btn.key
                  ? 'bg-[#172A36] text-[#DFFF00] shadow-sm'
                  : 'border border-slate-200 bg-[#F3F9F5] text-[#172A36] hover:border-[#49A7D9]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleLiveGps}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition ${
              tracking
                ? 'bg-[#176B9B] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-[#172A36] hover:border-[#176B9B] hover:text-[#176B9B]'
            }`}
          >
            {tracking ? (
              <Radio className="h-3.5 w-3.5 animate-pulse text-[#DFFF00]" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" />
            )}
            {tracking ? 'Live GPS On' : 'Live GPS'}
          </button>

          {!isGoogleEmbed && showFitAll && validFacilities.length > 1 && (
            <button
              type="button"
              onClick={fitAllVenues}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-[#172A36] hover:border-[#23833D] hover:text-[#23833D]"
            >
              <Maximize2 className="h-3 w-3" /> Fit All
            </button>
          )}

          {selectedTarget && (
            <a
              href={getDirectionsUrl(selectedTarget.coords[0], selectedTarget.coords[1], effectiveUserLoc)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-[#23833D] px-3 py-1 text-[11px] font-bold text-white transition hover:bg-[#1a662e]"
            >
              <Navigation className="h-3 w-3" /> Directions <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Focused venue & live distance strip when showing Google Maps embed */}
      {isGoogleEmbed && selectedTarget && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F3F9F5] px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[#172A36]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#23833D]" />
            {selectedTarget.facility.name} ({selectedTarget.facility.city})
          </span>
          {liveDistanceKm !== null && (
            <span className="rounded-full bg-[#176B9B]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#176B9B]">
              {liveDistanceKm.toFixed(1)} km from you · Live Google Route
            </span>
          )}
        </div>
      )}

      {gpsError && (
        <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">{gpsError}</p>
      )}
      {fallbackNotice && (
        <p className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">{fallbackNotice}</p>
      )}

      {/* Map Viewport */}
      <div
        data-lenis-prevent
        className={`relative z-0 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-inner ${heightClass}`}
      >
        {isGoogleEmbed ? (
          <iframe
            key={googleEmbedSrc}
            title={selectedTarget ? `Google Map - ${selectedTarget.facility.name}` : 'PLAYORA Google Map'}
            src={googleEmbedSrc}
            className="h-full w-full border-0"
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
          />
        ) : (
          <div ref={containerRef} className="h-full w-full" />
        )}
      </div>
    </div>
  );
}
