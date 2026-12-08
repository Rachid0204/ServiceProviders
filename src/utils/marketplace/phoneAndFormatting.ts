import { PHONE_REGEX, type LanguageCode } from './types.ts';

export function compareCreatedDesc(
  a: { createdAtMs?: number; createdAtIso: string },
  b: { createdAtMs?: number; createdAtIso: string }
): number {
  const aMs = typeof a.createdAtMs === 'number' && Number.isFinite(a.createdAtMs) ? a.createdAtMs : 0;
  const bMs = typeof b.createdAtMs === 'number' && Number.isFinite(b.createdAtMs) ? b.createdAtMs : 0;
  if (bMs !== aMs) return bMs - aMs;
  return b.createdAtIso.localeCompare(a.createdAtIso);
}

/**
 * Returns today's date in YYYY-MM-DD format in the Moroccan Africa/Casablanca timezone (AUD-006).
 */
export function getTodayIsoDate(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Casablanca',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) {
      return `${y}-${m}-${d}`;
    }
  } catch {
    // Fallback if environment lacks Intl timeZone database
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Validates that an image URL uses a safe scheme (HTTPS, local bundled asset, or ephemeral preview blob).
 */
export function isSafeImageUrl(url: string | undefined, allowBlob = false): boolean {
  if (!url || url.length > 2048) return false;
  if (url.startsWith('https://')) return true;
  if (/^\/src\/assets\/images\/[a-zA-Z0-9_.-]+$/.test(url)) return true;
  if (allowBlob && url.startsWith('blob:')) return true;
  return false;
}

/**
 * Normalizes a Moroccan phone input (e.g. "06 61 23 45 67", "212661234567", "+212 661-234567")
 * into strict +212[5-7]XXXXXXXX format when possible.
 */
export function normalizeMoroccanPhone(raw: string): string {
  const digitsAndPlus = raw.replace(/[\s\-().]/g, '');
  if (digitsAndPlus.startsWith('0') && digitsAndPlus.length === 10) {
    return '+212' + digitsAndPlus.slice(1);
  }
  if (digitsAndPlus.startsWith('212') && digitsAndPlus.length === 12) {
    return '+' + digitsAndPlus;
  }
  if (digitsAndPlus.startsWith('00212') && digitsAndPlus.length === 14) {
    return '+212' + digitsAndPlus.slice(5);
  }
  return digitsAndPlus;
}

export function isValidMoroccanPhone(phone: string): boolean {
  const normalized = normalizeMoroccanPhone(phone);
  return normalized.length >= 12 && normalized.length <= 16 && PHONE_REGEX.test(normalized);
}

/**
 * Masks a valid Moroccan phone number for public catalog views (AUD-016) so raw phone numbers
 * are not exposed in initial public DOM markup (e.g. "+212661428910" -> "+212 6•• ••• •10").
 * Returns empty string `''` when the phone is missing or invalid.
 */
export function maskMoroccanPhone(phone: string): string {
  if (!phone || !isValidMoroccanPhone(phone)) {
    return '';
  }
  const normalized = normalizeMoroccanPhone(phone);
  const countryCode = normalized.slice(0, 4); // +212
  const firstDigit = normalized.slice(4, 5); // 5, 6, or 7
  const lastTwo = normalized.slice(-2);
  return `${countryCode} ${firstDigit}•• ••• •${lastTwo}`;
}

export function maskMoroccanCin(rawCin: string): string {
  const cleaned = rawCin.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (cleaned.length < 4) return cleaned;
  const prefix = cleaned.slice(0, 2);
  const suffix = cleaned.slice(-2);
  return `${prefix}-••••${suffix}`;
}

/**
 * Formats a Moroccan phone number into digits-only `212...` and builds a `https://wa.me/{phone}?text={encoded}` link
 * pre-filled in French or Arabic with the booking reference and service category.
 * Returns empty string `''` when no valid Moroccan phone number is provided (AUD-010: never dial a fake fallback number).
 */
export function buildWhatsAppUrl(params: {
  phone: string;
  lang: LanguageCode;
  providerName: string;
  category: string;
  bookingRef?: string;
  serviceType?: string;
}): string {
  if (!params.phone || !isValidMoroccanPhone(params.phone)) {
    return '';
  }
  const normalized = normalizeMoroccanPhone(params.phone);
  const waPhone = normalized.replace(/^\+/, '').replace(/[^0-9]/g, '');
  if (!waPhone) {
    return '';
  }
  const refPartFr = params.bookingRef ? ` [Réf: ${params.bookingRef}]` : '';
  const refPartAr = params.bookingRef ? ` [مرجع الطلب: ${params.bookingRef}]` : '';
  const serviceDetail = params.serviceType ? ` (${params.serviceType})` : '';

  const message =
    params.lang === 'ar'
      ? `السلام عليكم ${params.providerName}، أتواصل معك عبر منصة مول الخدمة بخصوص خدمة ${params.category}${serviceDetail}${refPartAr}.`
      : `Bonjour ${params.providerName}, je vous contacte via Moul L'Khedma concernant une intervention en ${params.category}${serviceDetail}${refPartFr}.`;

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Formats an integer amount in Moroccan Dirhams (MAD / DH) according to active language.
 */
export function formatMadCurrency(amountMad: number, lang: LanguageCode): string {
  const rounded = Math.round(amountMad);
  const formattedNumber = rounded.toLocaleString('fr-MA');
  return lang === 'ar' ? `${formattedNumber} د.م.` : `${formattedNumber} DH`;
}

/**
 * Calculates great-circle Haversine distance in kilometers between two coordinates, rounded to 1 decimal place.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}
