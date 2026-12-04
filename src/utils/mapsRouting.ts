import type { LanguageCode, MoroccanCity } from './marketplace';

export type RouteEndpoint = string | { lat: number; lng: number };
export type SupportedTravelMode = 'DRIVING' | 'WALKING';

export interface RouteSummaryDetails {
  distanceMeters: number;
  durationMillis: number;
  steps: Array<{
    instruction: string;
    distanceText: string;
    durationText: string;
  }>;
}

/**
 * Default center coordinates for supported Moroccan cities used when a client
 * requests a route preview before granting live browser GPS permission.
 */
export const MOROCCO_CITY_CENTERS: Record<
  MoroccanCity,
  { lat: number; lng: number; labelFr: string; labelAr: string }
> = {
  Casablanca: {
    lat: 33.5731,
    lng: -7.5898,
    labelFr: 'Centre-ville de Casablanca',
    labelAr: 'وسط مدينة الدار البيضاء',
  },
  Rabat: {
    lat: 34.0209,
    lng: -6.8416,
    labelFr: 'Centre-ville de Rabat',
    labelAr: 'وسط مدينة الرباط',
  },
  Tangier: {
    lat: 35.7595,
    lng: -5.834,
    labelFr: 'Centre-ville de Tanger',
    labelAr: 'وسط مدينة طنجة',
  },
  Marrakech: {
    lat: 31.6295,
    lng: -7.9811,
    labelFr: 'Centre-ville de Marrakech',
    labelAr: 'وسط مدينة مراكش',
  },
  Fes: {
    lat: 34.0331,
    lng: -5.0003,
    labelFr: 'Centre-ville de Fès',
    labelAr: 'وسط مدينة فاس',
  },
  Agadir: {
    lat: 30.4278,
    lng: -9.5981,
    labelFr: "Centre-ville d'Agadir",
    labelAr: 'وسط مدينة أكادير',
  },
};

export function serializeRouteEndpoint(value: RouteEndpoint | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng)
  ) {
    return `${value.lat.toFixed(6)},${value.lng.toFixed(6)}`;
  }
  return '';
}

export function buildRouteRequestKey(
  origin: RouteEndpoint | null | undefined,
  destination: RouteEndpoint | null | undefined,
  travelMode: SupportedTravelMode
): string {
  const originKey = serializeRouteEndpoint(origin);
  const destKey = serializeRouteEndpoint(destination);
  if (!originKey || !destKey) return '';
  return `${originKey}->${destKey}:${travelMode}`;
}

export function formatRouteDistance(distanceMeters: number, lang: LanguageCode): string {
  const safeMeters = Math.max(0, Math.round(distanceMeters || 0));
  if (safeMeters < 1000) {
    return lang === 'ar' ? `${safeMeters} م` : `${safeMeters} m`;
  }
  const km = safeMeters / 1000;
  const formatted = km >= 10 ? Math.round(km).toString() : km.toFixed(1).replace('.', ',');
  return lang === 'ar' ? `${km >= 10 ? Math.round(km) : km.toFixed(1)} كم` : `${formatted} km`;
}

export function formatRouteDuration(durationMillis: number, lang: LanguageCode): string {
  const totalMinutes = Math.max(1, Math.round((durationMillis || 0) / 60000));
  if (totalMinutes < 60) {
    return lang === 'ar' ? `${totalMinutes} دقيقة` : `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (lang === 'ar') {
    return mins > 0 ? `${hours} س ${mins} د` : `${hours} س`;
  }
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

/**
 * Detects Google Maps Platform quota exhaustion errors without producing false
 * positives on empty results (e.g. ZERO_RESULTS or NOT_FOUND).
 */
export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const raw =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
      ? JSON.stringify(err)
      : String(err);
  const upper = raw.toUpperCase();
  return (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDED') ||
    upper.includes('429')
  );
}

/**
 * Resolves the best origin for routing to a provider:
 * 1. Client's live browser GPS position if granted.
 * 2. The provider's Moroccan city center as a realistic local origin preview.
 */
export function resolveRouteOrigin(
  userCoords: { lat: number; lng: number; label?: string } | null,
  fallbackCity: MoroccanCity,
  lang: LanguageCode
): { coords: { lat: number; lng: number }; label: string; isGps: boolean } {
  if (userCoords && Number.isFinite(userCoords.lat) && Number.isFinite(userCoords.lng)) {
    return {
      coords: { lat: userCoords.lat, lng: userCoords.lng },
      label:
        userCoords.label ||
        (lang === 'ar' ? 'موقعي الحالي (GPS)' : 'Ma position actuelle (GPS)'),
      isGps: true,
    };
  }
  const center = MOROCCO_CITY_CENTERS[fallbackCity] ?? MOROCCO_CITY_CENTERS.Casablanca;
  return {
    coords: { lat: center.lat, lng: center.lng },
    label: lang === 'ar' ? center.labelAr : center.labelFr,
    isGps: false,
  };
}
