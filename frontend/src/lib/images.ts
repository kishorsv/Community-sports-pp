import { Facility } from '../types';

export interface SiteMediaItem {
  id: number;
  section_key: string;
  title: string;
  image_url: string;
  alt_text?: string;
  is_active: boolean;
}

export const FALLBACK_SPORTS_SVG =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 500'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0%' stop-color='%23176B9B'/><stop offset='60%' stop-color='%2349A7D9'/><stop offset='100%' stop-color='%2323833D'/></linearGradient></defs><rect width='800' height='500' fill='url(%23g)'/><circle cx='400' cy='230' r='55' fill='%23DFFF00' opacity='0.9'/></svg>";

export const SPORT_IMAGE_CATALOG: Record<string, string> = {
  football: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=900&fm=webp&q=80',
  cricket: 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=900&fm=webp&q=80',
  basketball: 'https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&fm=webp&q=80',
  tennis: 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&fm=webp&q=80',
  badminton: 'https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&fm=webp&q=80',
  volleyball: 'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?auto=format&fit=crop&w=900&fm=webp&q=80',
  swimming: 'https://images.unsplash.com/photo-1519315901367-f34ff9154487?auto=format&fit=crop&w=900&fm=webp&q=80',
  athletics: 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=900&fm=webp&q=80',
  pickleball: 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&fm=webp&q=80',
  padel: 'https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&fm=webp&q=80',
};

export const SECTION_IMAGE_DEFAULTS: Record<string, string> = {
  hero_landscape: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1600&fm=webp&q=85',
  cta_landscape: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=1600&fm=webp&q=85',
  community_1: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&fm=webp&q=80',
  community_2: 'https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&fm=webp&q=80',
};

export function optimizeImageUrl(url: string, width = 1000): string {
  if (!url) return FALLBACK_SPORTS_SVG;
  if (url.startsWith('/') || url.startsWith('data:')) return url;
  if (url.includes('images.unsplash.com') && !url.includes('fm=webp')) {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}fm=webp&w=${width}&q=80`;
  }
  return url;
}

export function getSectionImage(key: string, siteMedia: SiteMediaItem[] = []): string {
  const fromDb = siteMedia.find((m) => m.section_key === key && m.is_active);
  if (fromDb?.image_url) return optimizeImageUrl(fromDb.image_url, 1600);
  return SECTION_IMAGE_DEFAULTS[key] || FALLBACK_SPORTS_SVG;
}

export function getSportImage(slug: string, siteMedia: SiteMediaItem[] = []): string {
  const key = `sport_${slug.toLowerCase()}`;
  const fromDb = siteMedia.find((m) => m.section_key === key && m.is_active);
  if (fromDb?.image_url) return optimizeImageUrl(fromDb.image_url, 900);
  return SPORT_IMAGE_CATALOG[slug.toLowerCase()] || FALLBACK_SPORTS_SVG;
}

export function getFacilityImage(facility: Facility, width = 900): string {
  if (facility.primary_image) return optimizeImageUrl(facility.primary_image, width);
  if (facility.images && facility.images.length > 0) {
    return optimizeImageUrl(facility.images[0].image_url, width);
  }
  const primarySport = facility.sports?.[0]?.slug;
  if (primarySport && SPORT_IMAGE_CATALOG[primarySport]) {
    return SPORT_IMAGE_CATALOG[primarySport];
  }
  return FALLBACK_SPORTS_SVG;
}
