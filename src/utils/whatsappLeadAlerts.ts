import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  TIME_SLOTS,
  normalizeMoroccanPhone,
  maskMoroccanPhone,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
  type TimeSlot,
  type VettedProvider,
} from './marketplace.ts';

import {
  evaluateProviderServiceZoneMatch,
  type ServiceZoneMatchReason,
} from './serviceZones.ts';

export type LeadAlertMatchScope = 'neighborhood' | 'city';
export type LeadAlertChannel = 'whatsapp_cloud' | 'twilio_whatsapp' | 'whatsapp_deeplink';
export type LeadAlertDeliveryStatus = 'sent' | 'queued' | 'failed' | 'opened' | 'quoted';

export interface MatchedProviderForAlert {
  providerId: string;
  providerName: string;
  phone: string;
  phoneMasked: string;
  city: MoroccanCity;
  quartier: string;
  matchScope: LeadAlertMatchScope;
  zoneMatchReason?: ServiceZoneMatchReason;
  distanceKm?: number | null;
  isAvailableNow: boolean;
  expressLane?: boolean;
  verifiedBadge: boolean;
  ratingAvg: number;
}

export interface LeadAlertRecord {
  id: string;
  jobId: string;
  jobRef: string;
  clientId: string;
  providerId: string;
  providerName: string;
  providerPhoneMasked: string;
  category: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  jobTitle: string;
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  photoCount: number;
  matchScope: LeadAlertMatchScope;
  channel: LeadAlertChannel;
  deliveryStatus: LeadAlertDeliveryStatus;
  quotePath: string;
  createdAtIso: string;
  createdAtMs?: number;
}

export interface LeadAlertRecipientInput {
  providerId: string;
  providerName: string;
  phone: string;
  matchScope: LeadAlertMatchScope;
  languagePref?: LanguageCode;
  isAvailableNow?: boolean;
  expressLane?: boolean;
}

export interface LeadAlertDispatchPayload {
  jobId: string;
  jobRef: string;
  title: string;
  category: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  photoCount: number;
  lang?: LanguageCode;
  recipients: LeadAlertRecipientInput[];
}

export interface LeadAlertRecipientResult {
  providerId: string;
  providerName: string;
  phoneMasked: string;
  matchScope: LeadAlertMatchScope;
  isAvailableNow?: boolean;
  expressLane?: boolean;
  channel: LeadAlertChannel;
  deliveryStatus: 'sent' | 'queued' | 'failed';
  quotePath: string;
  quoteUrl: string;
  whatsappDeeplink: string;
  messagePreview: string;
  providerMessageId?: string;
  errorReason?: string;
}

export interface LeadAlertDispatchSummary {
  jobId: string;
  jobRef: string;
  gatewayConfigured: boolean;
  gatewayProvider: 'whatsapp_cloud' | 'twilio_whatsapp' | null;
  totalMatched: number;
  neighborhoodMatches: number;
  availableNowMatches?: number;
  expressLaneActive?: boolean;
  sentCount: number;
  queuedCount: number;
  results: LeadAlertRecipientResult[];
}

const NEIGHBORHOOD_STOP_WORDS = new Set([
  'quartier',
  'hay',
  'lotissement',
  'residence',
  'secteur',
  'centre',
  'ville',
  'el',
  'al',
  'de',
  'du',
  'la',
  'le',
  'les',
]);

export function normalizeNeighborhoodText(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff\s-]/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isNeighborhoodMatch(providerQuartier: string, jobNeighborhood: string): boolean {
  const normProvider = normalizeNeighborhoodText(providerQuartier);
  const normJob = normalizeNeighborhoodText(jobNeighborhood);
  if (!normProvider || !normJob) return false;
  if (normProvider === normJob) return true;
  if (normProvider.length >= 4 && normJob.includes(normProvider)) return true;
  if (normJob.length >= 4 && normProvider.includes(normJob)) return true;

  const providerTokens = normProvider
    .split(' ')
    .filter((tok) => tok.length >= 3 && !NEIGHBORHOOD_STOP_WORDS.has(tok));
  const jobTokens = new Set(
    normJob.split(' ').filter((tok) => tok.length >= 3 && !NEIGHBORHOOD_STOP_WORDS.has(tok))
  );

  return providerTokens.some((tok) => jobTokens.has(tok));
}

export function buildLeadAlertDocId(jobId: string, providerId: string): string {
  const safeJob = jobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  const safeProv = providerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${safeJob}_${safeProv}`;
}

export function buildProviderJobQuotePath(jobId: string, autoQuote = true): string {
  const safeJobId = jobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeJobId) return '/provider/jobs';
  return `/provider/jobs?jobId=${encodeURIComponent(safeJobId)}${autoQuote ? '&quote=1' : ''}`;
}

export function sanitizeAppOrigin(rawOrigin: string): string {
  const trimmed = String(rawOrigin || '').trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (isHttps || isLocalHttp) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // ignore invalid origin
  }
  return 'https://moul-lkhedma.ma';
}

export function buildProviderJobQuoteUrl(origin: string, jobId: string, autoQuote = true): string {
  return `${sanitizeAppOrigin(origin)}${buildProviderJobQuotePath(jobId, autoQuote)}`;
}

/**
 * Matches opted-in Maâlems for an incoming client lead, honoring each artisan's
 * configured Neighborhood Service Zones (3-5 quartiers) and/or km service radius.
 * Prioritizes exact selected/primary neighborhood matches, then within-radius (closest first),
 * then legacy city-level fallback for artisans who have not configured zones yet.
 */
export function matchProvidersForJobAlert(params: {
  job: {
    clientId: string;
    category: ServiceCategory;
    city: MoroccanCity;
    neighborhood: string;
    urgency?: JobUrgency;
  };
  providers: VettedProvider[];
  maxRecipients?: number;
}): MatchedProviderForAlert[] {
  const { job, providers, maxRecipients = 10 } = params;
  const isUrgentSos = job.urgency === 'urgent';
  const boundedMax = Math.max(1, Math.min(10, Math.round(maxRecipients)));
  const seenProviderIds = new Set<string>();
  const matched: MatchedProviderForAlert[] = [];

  for (const provider of providers) {
    const providerUid = String(provider.uid || provider.id || '').trim();
    if (!providerUid || providerUid === job.clientId || seenProviderIds.has(providerUid)) {
      continue;
    }
    if (provider.whatsappAlertsOptIn === false) {
      continue;
    }
    if (provider.category !== job.category) {
      continue;
    }
    if (provider.location?.city !== job.city) {
      continue;
    }
    const normalizedPhone = normalizeMoroccanPhone(provider.phone || '');
    if (!/^\+212[5-7]\d{8}$/.test(normalizedPhone)) {
      continue;
    }

    const isAvailableNow = Boolean(provider.isAvailableNow);
    const zoneCheck = evaluateProviderServiceZoneMatch(provider, job.city, job.neighborhood);
    const eligibleViaSosCityExpress = isUrgentSos && isAvailableNow;
    if (!zoneCheck.matches && !eligibleViaSosCityExpress) {
      continue;
    }

    seenProviderIds.add(providerUid);
    const quartier = String(provider.location?.quartier || '').trim();
    const effectiveReason: ServiceZoneMatchReason = zoneCheck.matches
      ? zoneCheck.reason
      : 'city_fallback';
    const matchScope: LeadAlertMatchScope =
      effectiveReason === 'city_fallback' ? 'city' : 'neighborhood';

    matched.push({
      providerId: providerUid,
      providerName: String(provider.fullNameFr || provider.fullNameAr || 'Maâlem').trim().slice(0, 80),
      phone: normalizedPhone,
      phoneMasked: maskMoroccanPhone(normalizedPhone),
      city: provider.location.city,
      quartier,
      matchScope,
      zoneMatchReason: effectiveReason,
      distanceKm: zoneCheck.matches ? zoneCheck.distanceKm : null,
      isAvailableNow,
      expressLane: isUrgentSos && isAvailableNow,
      verifiedBadge: Boolean(provider.verifiedBadge),
      ratingAvg: Number(provider.ratingAvg || 0),
    });
  }

  const reasonRank = (reason?: ServiceZoneMatchReason): number => {
    switch (reason) {
      case 'selected_neighborhood':
      case 'primary_neighborhood':
        return 0;
      case 'within_radius':
        return 1;
      default:
        return 2;
    }
  };

  matched.sort((a, b) => {
    // SOS Dépannage Express Lane: for Urgent 24h jobs, artisans with "Disponible maintenant" ON go strictly first
    if (isUrgentSos && a.isAvailableNow !== b.isAvailableNow) {
      return a.isAvailableNow ? -1 : 1;
    }
    const rankDiff = reasonRank(a.zoneMatchReason) - reasonRank(b.zoneMatchReason);
    if (rankDiff !== 0) return rankDiff;
    if (a.zoneMatchReason === 'within_radius' && b.zoneMatchReason === 'within_radius') {
      const distA = a.distanceKm ?? 9999;
      const distB = b.distanceKm ?? 9999;
      if (distA !== distB) return distA - distB;
    }
    if (a.isAvailableNow !== b.isAvailableNow) {
      return a.isAvailableNow ? -1 : 1;
    }
    if (a.verifiedBadge !== b.verifiedBadge) {
      return a.verifiedBadge ? -1 : 1;
    }
    return b.ratingAvg - a.ratingAvg;
  });

  return matched.slice(0, boundedMax);
}

const AR_CATEGORY_NAMES: Record<ServiceCategory, string> = {
  Plomberie: 'السباكة',
  Électricité: 'الكهرباء',
  Peinture: 'الصباغة',
  'Soutien Scolaire': 'دروس الدعم',
  Ménage: 'التنظيف المنزلي',
  Climatisation: 'التكييف والتبريد',
  Menuiserie: 'النجارة',
  Serrurerie: 'الأقفال والمفاتيح',
  Électroménager: 'إصلاح الأجهزة المنزلية',
  Jardinage: 'البستنة',
  Déménagement: 'نقل الأثاث',
  Maçonnerie: 'البناء والإصلاح',
};

const AR_CITY_NAMES: Record<MoroccanCity, string> = {
  Casablanca: 'الدار البيضاء',
  Rabat: 'الرباط',
  Marrakech: 'مراكش',
  Tangier: 'طنجة',
  Fes: 'فاس',
  Agadir: 'أكادير',
};

export function buildWhatsAppLeadAlertMessage(params: {
  providerName?: string;
  jobRef: string;
  title: string;
  category: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  photoCount: number;
  quoteUrl: string;
  matchScope: LeadAlertMatchScope;
  lang: LanguageCode;
  expressLane?: boolean;
}): string {
  const {
    providerName,
    jobRef,
    title,
    category,
    city,
    neighborhood,
    budgetMad,
    urgency,
    preferredDate,
    preferredTimeSlot,
    photoCount,
    quoteUrl,
    matchScope,
    lang,
    expressLane,
  } = params;

  const isSosExpress = urgency === 'urgent' && expressLane !== false;
  const greetingName = providerName?.trim() ? ` ${providerName.trim()}` : '';

  if (lang === 'ar') {
    const urgencyLabel = isSosExpress
      ? '⚡ تدخل استعجالي (24 ساعة) · أولوية المتاحين الآن'
      : urgency === 'urgent'
      ? '🔴 مستعجل اليوم'
      : urgency === 'this_week'
      ? '🟡 هذا الأسبوع'
      : '🟢 موعد مرن';
    const scopeLine =
      matchScope === 'neighborhood'
        ? `📍 طلب جديد في حيك: ${AR_CITY_NAMES[city]} – ${neighborhood}`
        : `📍 طلب جديد في مدينتك: ${AR_CITY_NAMES[city]} – ${neighborhood}`;
    const photoLine = photoCount > 0 ? `\n📷 ${photoCount} صورة مرفقة للمعاينة` : '';

    return [
      `السلام عليكم معلم${greetingName} 👋`,
      `${urgencyLabel} · ${AR_CATEGORY_NAMES[category]} (#${jobRef})`,
      scopeLine,
      `🔧 ${title}`,
      `💰 الميزانية التقديرية: ${Math.round(budgetMad)} د.م.`,
      `🗓️ ${preferredDate} (${preferredTimeSlot})${photoLine}`,
      `👉 شاهد التفاصيل وأرسل عرض الثمن مباشرة:\n${quoteUrl}`,
    ].join('\n');
  }

  const urgencyLabel = isSosExpress
    ? '⚡ SOS Dépannage (24h) · Priorité Disponible maintenant'
    : urgency === 'urgent'
    ? '🔴 URGENT aujourd’hui'
    : urgency === 'this_week'
    ? '🟡 Cette semaine'
    : '🟢 Planifié';
  const scopeLine =
    matchScope === 'neighborhood'
      ? `📍 Nouveau besoin dans votre quartier : ${city} – ${neighborhood}`
      : `📍 Nouveau besoin dans votre ville : ${city} – ${neighborhood}`;
  const photoLine = photoCount > 0 ? `\n📷 ${photoCount} photo(s) jointe(s)` : '';

  return [
    `Bonjour Maâlem${greetingName} 👋`,
    `${urgencyLabel} · ${category} (#${jobRef})`,
    scopeLine,
    `🔧 ${title}`,
    `💰 Budget indicatif : ${Math.round(budgetMad)} DH`,
    `🗓️ ${preferredDate} (${preferredTimeSlot})${photoLine}`,
    `👉 Voir les détails et envoyer votre devis :\n${quoteUrl}`,
  ].join('\n');
}

export function buildWhatsAppLeadAlertDeeplink(phone: string, message: string): string {
  const normalized = normalizeMoroccanPhone(phone);
  if (!/^\+212[5-7]\d{8}$/.test(normalized)) {
    return '';
  }
  const waDigits = normalized.replace(/^\+/, '');
  return `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MOROCCAN_E164_RE = /^\+212[5-7]\d{8}$/;

export function validateLeadAlertDispatchPayload(
  raw: unknown
): { valid: true; data: LeadAlertDispatchPayload } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Payload must be a JSON object.' };
  }
  const body = raw as Record<string, unknown>;

  const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
  if (!VALID_ID_RE.test(jobId)) {
    return { valid: false, error: 'Invalid jobId.' };
  }

  const jobRef = typeof body.jobRef === 'string' ? body.jobRef.trim().slice(0, 32) : '';
  if (jobRef.length < 3) {
    return { valid: false, error: 'Invalid jobRef.' };
  }

  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
  if (title.length < 3) {
    return { valid: false, error: 'Invalid title.' };
  }

  const category = body.category as ServiceCategory;
  if (!SERVICE_CATEGORIES.includes(category)) {
    return { valid: false, error: 'Invalid category.' };
  }

  const city = body.city as MoroccanCity;
  if (!MOROCCAN_CITIES.includes(city)) {
    return { valid: false, error: 'Invalid city.' };
  }

  const neighborhood =
    typeof body.neighborhood === 'string' ? body.neighborhood.trim().slice(0, 80) : '';
  if (neighborhood.length < 2) {
    return { valid: false, error: 'Invalid neighborhood.' };
  }

  const budgetMad = Math.round(Number(body.budgetMad));
  if (!Number.isFinite(budgetMad) || budgetMad < 50 || budgetMad > 100000) {
    return { valid: false, error: 'Invalid budgetMad.' };
  }

  const urgency = body.urgency as JobUrgency;
  if (urgency !== 'urgent' && urgency !== 'this_week' && urgency !== 'flexible') {
    return { valid: false, error: 'Invalid urgency.' };
  }

  const preferredDate =
    typeof body.preferredDate === 'string' ? body.preferredDate.trim().slice(0, 16) : '';
  if (preferredDate.length < 8) {
    return { valid: false, error: 'Invalid preferredDate.' };
  }

  const preferredTimeSlot = body.preferredTimeSlot as TimeSlot;
  if (!TIME_SLOTS.includes(preferredTimeSlot)) {
    return { valid: false, error: 'Invalid preferredTimeSlot.' };
  }

  const photoCount = Math.max(0, Math.min(3, Math.round(Number(body.photoCount) || 0)));
  const lang: LanguageCode = body.lang === 'ar' ? 'ar' : 'fr';

  if (!Array.isArray(body.recipients) || body.recipients.length === 0 || body.recipients.length > 10) {
    return { valid: false, error: 'recipients must contain between 1 and 10 entries.' };
  }

  const recipients: LeadAlertRecipientInput[] = [];
  const seen = new Set<string>();
  for (const entry of body.recipients) {
    if (!entry || typeof entry !== 'object') {
      return { valid: false, error: 'Invalid recipient entry.' };
    }
    const r = entry as Record<string, unknown>;
    const providerId = typeof r.providerId === 'string' ? r.providerId.trim() : '';
    if (!VALID_ID_RE.test(providerId) || seen.has(providerId)) {
      return { valid: false, error: 'Invalid or duplicate recipient providerId.' };
    }
    const providerName =
      typeof r.providerName === 'string' ? r.providerName.trim().slice(0, 80) : 'Maâlem';
    const normalizedPhone = normalizeMoroccanPhone(typeof r.phone === 'string' ? r.phone : '');
    if (!MOROCCAN_E164_RE.test(normalizedPhone)) {
      return { valid: false, error: `Invalid Moroccan WhatsApp number for recipient ${providerId}.` };
    }
    const matchScope: LeadAlertMatchScope =
      r.matchScope === 'neighborhood' ? 'neighborhood' : 'city';
    const languagePref: LanguageCode = r.languagePref === 'ar' ? 'ar' : lang;
    const isAvailableNow = typeof r.isAvailableNow === 'boolean' ? r.isAvailableNow : undefined;
    const expressLane = typeof r.expressLane === 'boolean' ? r.expressLane : undefined;

    seen.add(providerId);
    recipients.push({
      providerId,
      providerName: providerName.length >= 2 ? providerName : 'Maâlem',
      phone: normalizedPhone,
      matchScope,
      languagePref,
      ...(isAvailableNow !== undefined ? { isAvailableNow } : {}),
      ...(expressLane !== undefined ? { expressLane } : {}),
    });
  }

  return {
    valid: true,
    data: {
      jobId,
      jobRef,
      title,
      category,
      city,
      neighborhood,
      budgetMad,
      urgency,
      preferredDate,
      preferredTimeSlot,
      photoCount,
      lang,
      recipients,
    },
  };
}
