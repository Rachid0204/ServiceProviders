import {
  CITY_COORDINATES,
  calculateDistanceKm,
  type LanguageCode,
  type MoroccanCity,
  type VettedProvider,
} from './marketplace.ts';

export interface MoroccanNeighborhoodOption {
  nameFr: string;
  nameAr: string;
  lat: number;
  lng: number;
  aliases?: string[];
}

export const SERVICE_RADIUS_OPTIONS_KM = [3, 5, 8, 12, 15, 25] as const;
export const MIN_RECOMMENDED_SERVICE_ZONES = 3;
export const MAX_SERVICE_NEIGHBORHOODS = 5;
export const DEFAULT_SERVICE_RADIUS_KM = 8;
export const MIN_SERVICE_RADIUS_KM = 1;
export const MAX_SERVICE_RADIUS_KM = 50;

export const MOROCCAN_CITY_NEIGHBORHOODS: Record<MoroccanCity, MoroccanNeighborhoodOption[]> = {
  Casablanca: [
    { nameFr: 'Bernoussi', nameAr: 'سيدي البرنوصي', lat: 33.6119, lng: -7.4981, aliases: ['sidi bernoussi'] },
    { nameFr: 'Aïn Sebaâ', nameAr: 'عين السبع', lat: 33.6062, lng: -7.5356, aliases: ['ain sebaa'] },
    { nameFr: 'Sidi Moumen', nameAr: 'سيدي مومن', lat: 33.5955, lng: -7.5231 },
    { nameFr: 'Hay Mohammadi', nameAr: 'الحي المحمدي', lat: 33.5882, lng: -7.5608 },
    { nameFr: 'Maârif', nameAr: 'المعاريف', lat: 33.5824, lng: -7.6327, aliases: ['maarif'] },
    { nameFr: 'Gauthier', nameAr: 'غوتييه', lat: 33.5892, lng: -7.6292 },
    { nameFr: 'Racine', nameAr: 'راسين', lat: 33.5919, lng: -7.6398 },
    { nameFr: 'Bourgogne', nameAr: 'بورغون', lat: 33.5985, lng: -7.6382 },
    { nameFr: 'Anfa', nameAr: 'أنفا', lat: 33.5936, lng: -7.6584 },
    { nameFr: 'Aïn Diab', nameAr: 'عين الذئاب', lat: 33.5951, lng: -7.6746, aliases: ['ain diab'] },
    { nameFr: 'Oasis', nameAr: 'الوازيس', lat: 33.5597, lng: -7.6311 },
    { nameFr: 'Californie', nameAr: 'كاليفورنيا', lat: 33.5416, lng: -7.6321 },
    { nameFr: 'Mers Sultan', nameAr: 'مرس السلطان', lat: 33.5778, lng: -7.6143 },
    { nameFr: 'Hay Hassani', nameAr: 'الحي الحسني', lat: 33.5567, lng: -7.6695 },
    { nameFr: 'Oulfa', nameAr: 'الألفة', lat: 33.5482, lng: -7.6801 },
    { nameFr: 'Sidi Maârouf', nameAr: 'سيدي معروف', lat: 33.5276, lng: -7.6485, aliases: ['sidi maarouf'] },
  ],
  Rabat: [
    { nameFr: 'Agdal', nameAr: 'أكدال', lat: 33.9985, lng: -6.8479 },
    { nameFr: 'Hay Riad', nameAr: 'حي الرياض', lat: 33.9585, lng: -6.8675 },
    { nameFr: 'Souissi', nameAr: 'السويسي', lat: 33.9721, lng: -6.8378 },
    { nameFr: 'Hassan', nameAr: 'حسان', lat: 34.0209, lng: -6.8325 },
    { nameFr: 'Océan', nameAr: 'المحيط', lat: 34.0226, lng: -6.8511, aliases: ['ocean'] },
    { nameFr: 'Akkari', nameAr: 'العكاري', lat: 34.0067, lng: -6.8685 },
    { nameFr: 'Yacoub El Mansour', nameAr: 'يعقوب المنصور', lat: 33.9912, lng: -6.8794 },
    { nameFr: 'Hay Nahda', nameAr: 'حي النهضة', lat: 33.9798, lng: -6.8229 },
    { nameFr: 'Témara', nameAr: 'تمارة', lat: 33.9267, lng: -6.9066, aliases: ['temara'] },
  ],
  Marrakech: [
    { nameFr: 'Guéliz', nameAr: 'جليز', lat: 31.6358, lng: -8.0102, aliases: ['gueliz'] },
    { nameFr: 'Hivernage', nameAr: 'الحي الشتوي', lat: 31.6227, lng: -8.0129 },
    { nameFr: 'Médina', nameAr: 'المدينة القديمة', lat: 31.6295, lng: -7.9811, aliases: ['medina'] },
    { nameFr: 'Sidi Ghanem', nameAr: 'سيدي غانم', lat: 31.6626, lng: -8.0273 },
    { nameFr: 'Daoudiate', nameAr: 'الداوديات', lat: 31.6531, lng: -7.9978 },
    { nameFr: 'Semlalia', nameAr: 'السملالية', lat: 31.6461, lng: -8.0135 },
    { nameFr: 'Massira', nameAr: 'المسيرة', lat: 31.6378, lng: -8.0542 },
    { nameFr: 'Targa', nameAr: 'تاركة', lat: 31.6548, lng: -8.0563 },
    { nameFr: 'M’hamid', nameAr: 'المحاميد', lat: 31.5958, lng: -8.0376, aliases: ['mhamid', 'm hamid'] },
  ],
  Tangier: [
    { nameFr: 'Malabata', nameAr: 'مالاباطا', lat: 35.7767, lng: -5.7834 },
    { nameFr: 'Iberia', nameAr: 'إيبيريا', lat: 35.7819, lng: -5.8214 },
    { nameFr: 'Marshan', nameAr: 'مرشان', lat: 35.7896, lng: -5.8226 },
    { nameFr: 'Centre Ville', nameAr: 'وسط المدينة', lat: 35.7745, lng: -5.8039, aliases: ['tanger city center'] },
    { nameFr: 'Beni Makada', nameAr: 'بني مكادة', lat: 35.7518, lng: -5.8141 },
    { nameFr: 'Boukhalef', nameAr: 'بوخالف', lat: 35.7294, lng: -5.8935 },
    { nameFr: 'California', nameAr: 'كاليفورنيا', lat: 35.7783, lng: -5.8398 },
    { nameFr: 'Mesnana', nameAr: 'مسنانة', lat: 35.7582, lng: -5.8473 },
  ],
  Fes: [
    { nameFr: 'Ville Nouvelle', nameAr: 'المدينة الجديدة', lat: 34.0341, lng: -4.9998 },
    { nameFr: 'Champ de Course', nameAr: 'شان دو كورس', lat: 34.0312, lng: -5.0124 },
    { nameFr: 'Narjiss', nameAr: 'النرجس', lat: 34.0117, lng: -4.9889 },
    { nameFr: 'Saïss', nameAr: 'سايس', lat: 33.9985, lng: -5.0021, aliases: ['saiss'] },
    { nameFr: 'Mont Fleuri', nameAr: 'مون فلوري', lat: 34.0195, lng: -4.9922 },
    { nameFr: 'Atlas', nameAr: 'الأطلس', lat: 34.0273, lng: -4.9854 },
    { nameFr: 'Bensouda', nameAr: 'بنسودة', lat: 34.0218, lng: -5.0598 },
    { nameFr: 'Médina', nameAr: 'فاس البالي', lat: 34.0631, lng: -4.9742, aliases: ['medina', 'fes el bali'] },
  ],
  Agadir: [
    { nameFr: 'Talborjt', nameAr: 'تالبرجت', lat: 30.4278, lng: -9.5981 },
    { nameFr: 'Hay Salam', nameAr: 'حي السلام', lat: 30.4091, lng: -9.5554 },
    { nameFr: 'Dakhla', nameAr: 'الداخلة', lat: 30.4139, lng: -9.5665 },
    { nameFr: 'Sonaba', nameAr: 'صونابا', lat: 30.4063, lng: -9.5951 },
    { nameFr: 'Founty', nameAr: 'فونتي', lat: 30.4017, lng: -9.5892 },
    { nameFr: 'Anza', nameAr: 'أنزا', lat: 30.4484, lng: -9.6501 },
    { nameFr: 'Tilila', nameAr: 'تيليلا', lat: 30.3991, lng: -9.5245 },
    { nameFr: 'Bensergao', nameAr: 'بنسركاو', lat: 30.3924, lng: -9.5582 },
  ],
};

const ZONE_STOP_WORDS = new Set([
  'quartier',
  'hay',
  'lotissement',
  'residence',
  'secteur',
  'centre',
  'ville',
  'sidi',
  'ain',
  'el',
  'al',
  'de',
  'du',
  'la',
  'le',
  'les',
  'et',
]);

export function normalizeZoneText(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06ff\s-]/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isZoneNeighborhoodMatch(a: string, b: string): boolean {
  const normA = normalizeZoneText(a);
  const normB = normalizeZoneText(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (normA.length >= 4 && normB.includes(normA)) return true;
  if (normB.length >= 4 && normA.includes(normB)) return true;

  const tokensA = normA
    .split(' ')
    .filter((tok) => tok.length >= 3 && !ZONE_STOP_WORDS.has(tok));
  const tokensB = new Set(
    normB.split(' ').filter((tok) => tok.length >= 3 && !ZONE_STOP_WORDS.has(tok))
  );
  if (tokensA.length === 0 || tokensB.size === 0) return false;
  return tokensA.some((tok) => tokensB.has(tok));
}

export function getNeighborhoodsForCity(city: MoroccanCity): MoroccanNeighborhoodOption[] {
  return MOROCCAN_CITY_NEIGHBORHOODS[city] ?? [];
}

export function findNeighborhoodOption(
  city: MoroccanCity,
  rawName: string
): MoroccanNeighborhoodOption | null {
  const normTarget = normalizeZoneText(rawName);
  if (!normTarget) return null;
  const options = getNeighborhoodsForCity(city);

  for (const option of options) {
    const candidates = [option.nameFr, option.nameAr, ...(option.aliases ?? [])];
    for (const candidate of candidates) {
      if (normalizeZoneText(candidate) === normTarget) {
        return option;
      }
    }
  }

  for (const option of options) {
    const candidates = [option.nameFr, option.nameAr, ...(option.aliases ?? [])];
    if (candidates.some((candidate) => isZoneNeighborhoodMatch(candidate, rawName))) {
      return option;
    }
  }

  return null;
}

export function getLocalizedNeighborhoodName(
  city: MoroccanCity,
  rawName: string,
  lang: LanguageCode
): string {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return '';
  if (lang !== 'ar') return trimmed;
  const matched = findNeighborhoodOption(city, trimmed);
  return matched ? matched.nameAr : trimmed;
}

export function resolveNeighborhoodCoords(
  city: MoroccanCity,
  neighborhood: string
): { lat: number; lng: number } | null {
  const matched = findNeighborhoodOption(city, neighborhood);
  if (!matched) return null;
  return { lat: matched.lat, lng: matched.lng };
}

export function sanitizeServiceNeighborhoods(
  rawList: readonly string[] | undefined | null,
  maxItems = MAX_SERVICE_NEIGHBORHOODS
): string[] {
  if (!Array.isArray(rawList)) return [];
  const cap = Math.max(1, Math.min(MAX_SERVICE_NEIGHBORHOODS, Math.round(maxItems)));
  const cleaned: string[] = [];
  const seenKeys = new Set<string>();

  for (const entry of rawList) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (trimmed.length < 2) continue;
    const key = normalizeZoneText(trimmed);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= cap) break;
  }

  return cleaned;
}

export function sanitizeServiceRadiusKm(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = Math.round(Number(raw));
  if (!Number.isFinite(num) || num < MIN_SERVICE_RADIUS_KM || num > MAX_SERVICE_RADIUS_KM) {
    return undefined;
  }
  return num;
}

export function hasConfiguredServiceZones(
  provider: Pick<VettedProvider, 'serviceNeighborhoods' | 'serviceRadiusKm'>
): boolean {
  const hasNeighborhoods =
    Array.isArray(provider.serviceNeighborhoods) &&
    sanitizeServiceNeighborhoods(provider.serviceNeighborhoods).length > 0;
  const hasRadius = sanitizeServiceRadiusKm(provider.serviceRadiusKm) !== undefined;
  return hasNeighborhoods || hasRadius;
}

export function getProviderCoveredNeighborhoods(
  provider: Pick<VettedProvider, 'location' | 'serviceNeighborhoods'>
): string[] {
  const explicit = sanitizeServiceNeighborhoods(provider.serviceNeighborhoods);
  if (explicit.length > 0) return explicit;
  const primary = String(provider.location?.quartier || '').trim();
  return primary.length >= 2 ? [primary] : [];
}

function resolveProviderAnchorCoords(
  provider: Pick<VettedProvider, 'location'>
): { lat: number; lng: number } | null {
  const city = provider.location?.city;
  if (!city) return null;
  const cityCenter = CITY_COORDINATES[city];
  const lat = provider.location?.lat;
  const lng = provider.location?.lng;
  const hasCustomGps =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (!cityCenter ||
      Math.abs(lat - cityCenter.lat) > 0.002 ||
      Math.abs(lng - cityCenter.lng) > 0.002);

  if (hasCustomGps) {
    return { lat, lng };
  }

  const quartierCoords = resolveNeighborhoodCoords(city, provider.location?.quartier || '');
  if (quartierCoords) {
    return quartierCoords;
  }

  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { lat, lng };
  }

  return cityCenter ?? null;
}

export type ServiceZoneMatchReason =
  | 'selected_neighborhood'
  | 'primary_neighborhood'
  | 'within_radius'
  | 'city_fallback'
  | 'outside_zone'
  | 'wrong_city';

export interface ServiceZoneMatchResult {
  matches: boolean;
  reason: ServiceZoneMatchReason;
  distanceKm: number | null;
  matchedNeighborhood?: string;
}

/**
 * Evaluates whether a client request in `(targetCity, targetNeighborhood)` falls inside
 * a Maâlem's profitable service zone:
 * 1. Different city -> never matches (`wrong_city`).
 * 2. Matches any explicitly selected `serviceNeighborhoods` -> `selected_neighborhood`.
 * 3. Matches primary base `location.quartier` -> `primary_neighborhood`.
 * 4. If provider configured explicit neighborhoods and/or `serviceRadiusKm`:
 *    - Matches if `serviceRadiusKm` is set AND Haversine distance to the target neighborhood <= `serviceRadiusKm`.
 *    - Otherwise -> `outside_zone` (e.g., Bernoussi plumber excluded from Aïn Diab lead!).
 * 5. Legacy fallback when provider has not yet configured specific zones or radius -> `city_fallback`.
 */
export function evaluateProviderServiceZoneMatch(
  provider: Pick<VettedProvider, 'location' | 'serviceNeighborhoods' | 'serviceRadiusKm'>,
  targetCity: MoroccanCity,
  targetNeighborhood: string
): ServiceZoneMatchResult {
  if (!provider.location || provider.location.city !== targetCity) {
    return { matches: false, reason: 'wrong_city', distanceKm: null };
  }

  const targetCoords = resolveNeighborhoodCoords(targetCity, targetNeighborhood);
  const providerCoords = resolveProviderAnchorCoords(provider);
  const distanceKm =
    targetCoords && providerCoords
      ? calculateDistanceKm(
          providerCoords.lat,
          providerCoords.lng,
          targetCoords.lat,
          targetCoords.lng
        )
      : null;

  const explicitZones = sanitizeServiceNeighborhoods(provider.serviceNeighborhoods);
  const radiusKm = sanitizeServiceRadiusKm(provider.serviceRadiusKm);

  const matchedSelected = explicitZones.find((zone) => {
    if (isZoneNeighborhoodMatch(zone, targetNeighborhood)) return true;
    const zoneOpt = findNeighborhoodOption(targetCity, zone);
    const targetOpt = findNeighborhoodOption(targetCity, targetNeighborhood);
    return Boolean(zoneOpt && targetOpt && zoneOpt.nameFr === targetOpt.nameFr);
  });

  if (matchedSelected) {
    return {
      matches: true,
      reason: 'selected_neighborhood',
      distanceKm,
      matchedNeighborhood: matchedSelected,
    };
  }

  const primaryQuartier = String(provider.location.quartier || '').trim();
  const primaryQuartierAr = String(provider.location.quartierAr || '').trim();
  const primaryOpt = findNeighborhoodOption(targetCity, primaryQuartier);
  const targetOpt = findNeighborhoodOption(targetCity, targetNeighborhood);
  const matchesPrimary =
    isZoneNeighborhoodMatch(primaryQuartier, targetNeighborhood) ||
    (primaryQuartierAr.length > 0 && isZoneNeighborhoodMatch(primaryQuartierAr, targetNeighborhood)) ||
    Boolean(primaryOpt && targetOpt && primaryOpt.nameFr === targetOpt.nameFr);

  if (matchesPrimary) {
    return {
      matches: true,
      reason: 'primary_neighborhood',
      distanceKm: distanceKm ?? 0,
      matchedNeighborhood: primaryQuartier,
    };
  }

  const configured = explicitZones.length > 0 || radiusKm !== undefined;
  if (configured) {
    if (radiusKm !== undefined && distanceKm !== null && distanceKm <= radiusKm) {
      return {
        matches: true,
        reason: 'within_radius',
        distanceKm,
      };
    }
    return {
      matches: false,
      reason: 'outside_zone',
      distanceKm,
    };
  }

  return {
    matches: true,
    reason: 'city_fallback',
    distanceKm,
  };
}

/**
 * Formats a concise human-readable summary of covered neighborhoods and km radius
 * for provider cards, public profiles, and WhatsApp alert bars.
 */
export function formatProviderServiceZonesSummary(
  provider: Pick<VettedProvider, 'location' | 'serviceNeighborhoods' | 'serviceRadiusKm'>,
  lang: LanguageCode,
  maxVisible = 2
): string {
  const city = provider.location.city;
  const zones = getProviderCoveredNeighborhoods(provider);
  const radiusKm = sanitizeServiceRadiusKm(provider.serviceRadiusKm);
  const localized = zones.map((z) => getLocalizedNeighborhoodName(city, z, lang));

  const visible = localized.slice(0, maxVisible);
  const remaining = localized.length - visible.length;
  const sep = lang === 'ar' ? '، ' : ', ';
  const listPart = remaining > 0 ? `${visible.join(sep)} +${remaining}` : visible.join(sep);

  const radiusUnit = lang === 'ar' ? 'كلم' : 'km';
  if (listPart && radiusKm) {
    return `${listPart} · ≤ ${radiusKm} ${radiusUnit}`;
  }
  if (listPart) return listPart;
  if (radiusKm) return `≤ ${radiusKm} ${radiusUnit}`;
  return '';
}
