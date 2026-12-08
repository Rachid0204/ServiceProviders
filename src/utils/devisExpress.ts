import {
  TIME_SLOTS,
  computeQuotationTotals,
  getTodayIsoDate,
  type LanguageCode,
  type QuoteAgreementRecord,
  type TimeSlot,
} from './marketplace.ts';

export type { QuoteAgreementRecord };

export interface DevisExpressInput {
  laborCostMad: number;
  materialsCostMad: number;
  arrivalDate: string;
  arrivalTimeSlot: TimeSlot;
  optionalNote?: string;
}

export type DevisExpressFieldErrorKey =
  | 'laborCostMad'
  | 'materialsCostMad'
  | 'proposedPriceMad'
  | 'arrivalDate'
  | 'arrivalTimeSlot'
  | 'optionalNote';

export interface DevisExpressValidationResult {
  valid: boolean;
  errors: Partial<Record<DevisExpressFieldErrorKey, string>>;
  totals: {
    laborCostMad: number;
    materialsCostMad: number;
    totalMad: number;
  };
  arrivalWindowLabel: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a structured arrival date + Moroccan time slot into a crisp display label
 * that fits safely within the 64-char Firestore `estimatedDuration` bound.
 */
export function formatArrivalWindowLabel(
  arrivalDate: string,
  arrivalTimeSlot: TimeSlot
): string {
  const cleanDate = arrivalDate.trim().slice(0, 10);
  return `${cleanDate} · ${arrivalTimeSlot}`.slice(0, 64);
}

/**
 * Resolves a proposal's structured arrival date and slot with graceful fallback
 * to the client's original job request date/slot for legacy proposals.
 */
export function resolveProposalArrivalSlot(params: {
  proposalArrivalDate?: string;
  proposalArrivalTimeSlot?: string;
  fallbackDate?: string;
  fallbackTimeSlot?: string;
}): { arrivalDate: string; arrivalTimeSlot: TimeSlot } {
  const today = getTodayIsoDate();
  const pickDate = (raw?: string): string | null => {
    if (!raw) return null;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    return match ? match[1] : null;
  };

  const arrivalDate =
    pickDate(params.proposalArrivalDate) || pickDate(params.fallbackDate) || today;

  const arrivalTimeSlot: TimeSlot = TIME_SLOTS.includes(
    params.proposalArrivalTimeSlot as TimeSlot
  )
    ? (params.proposalArrivalTimeSlot as TimeSlot)
    : TIME_SLOTS.includes(params.fallbackTimeSlot as TimeSlot)
    ? (params.fallbackTimeSlot as TimeSlot)
    : '09:00 - 12:00';

  return { arrivalDate, arrivalTimeSlot };
}

/**
 * Validates the 3-field Devis Express mini-form:
 * 1. Main-d'œuvre en DH (`laborCostMad`)
 * 2. Estimation matériel (`materialsCostMad`)
 * 3. Créneau d'arrivée (`arrivalDate` + `arrivalTimeSlot`)
 * Never requires open-ended chat text.
 */
export function validateDevisExpressInput(
  input: DevisExpressInput,
  lang: LanguageCode,
  todayIso: string = getTodayIsoDate()
): DevisExpressValidationResult {
  const isAr = lang === 'ar';
  const errors: Partial<Record<DevisExpressFieldErrorKey, string>> = {};

  const rawLabor = Number(input.laborCostMad);
  const rawMaterials = Number(input.materialsCostMad);

  if (!Number.isFinite(rawLabor) || rawLabor < 0 || rawLabor > 100000) {
    errors.laborCostMad = isAr
      ? 'يجب أن تكون تكلفة اليد العاملة بين 0 و 100000 د.م.'
      : 'La main-d’œuvre doit être comprise entre 0 et 100 000 DH.';
  }

  if (!Number.isFinite(rawMaterials) || rawMaterials < 0 || rawMaterials > 100000) {
    errors.materialsCostMad = isAr
      ? 'يجب أن يكون تقدير المواد بين 0 و 100000 د.م.'
      : 'L’estimation matériel doit être comprise entre 0 et 100 000 DH.';
  }

  const totals = computeQuotationTotals(
    Number.isFinite(rawLabor) ? rawLabor : 0,
    Number.isFinite(rawMaterials) ? rawMaterials : 0
  );

  if (totals.totalMad < 50 || totals.totalMad > 100000) {
    errors.proposedPriceMad = isAr
      ? 'المجموع (اليد العاملة + المواد) يجب أن يكون بين 50 و 100000 د.م.'
      : 'Le total (main-d’œuvre + matériel) doit être compris entre 50 DH et 100 000 DH.';
  }

  const cleanDate = (input.arrivalDate || '').trim();
  if (!ISO_DATE_RE.test(cleanDate) || cleanDate < todayIso) {
    errors.arrivalDate = isAr
      ? 'يرجى اختيار تاريخ وصول اليوم أو لاحقاً.'
      : 'Choisissez une date d’arrivée égale ou postérieure à aujourd’hui.';
  }

  if (!TIME_SLOTS.includes(input.arrivalTimeSlot)) {
    errors.arrivalTimeSlot = isAr
      ? 'يرجى اختيار فترة زمنية صالحة للوصول.'
      : 'Sélectionnez un créneau d’arrivée valide.';
  }

  const cleanNote = (input.optionalNote || '').trim();
  if (cleanNote.length > 240) {
    errors.optionalNote = isAr
      ? 'الملاحظة الاختيارية يجب ألا تتجاوز 240 حرفاً.'
      : 'La précision optionnelle ne doit pas dépasser 240 caractères.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    totals,
    arrivalWindowLabel: formatArrivalWindowLabel(cleanDate || todayIso, input.arrivalTimeSlot),
  };
}

export const DEVIS_EXPRESS_SUMMARY_PREFIX_FR = 'Devis Express :';
export const DEVIS_EXPRESS_SUMMARY_PREFIX_AR = 'تسعيرة سريعة:';

/**
 * Generates a structured, schema-compliant summary string (10-500 chars) from the
 * 3 Devis Express fields so artisans never need to type open-ended chat paragraphs.
 */
export function buildDevisExpressSummaryMessage(params: {
  laborCostMad: number;
  materialsCostMad: number;
  arrivalDate: string;
  arrivalTimeSlot: TimeSlot;
  optionalNote?: string;
  lang: LanguageCode;
}): string {
  const cleanNote = (params.optionalNote || '').trim();
  if (cleanNote.length >= 10) {
    return cleanNote.slice(0, 500);
  }

  const totals = computeQuotationTotals(params.laborCostMad, params.materialsCostMad);
  const windowLabel = formatArrivalWindowLabel(params.arrivalDate, params.arrivalTimeSlot);

  const base =
    params.lang === 'ar'
      ? `${DEVIS_EXPRESS_SUMMARY_PREFIX_AR} اليد العاملة ${totals.laborCostMad} د.م. · المواد ${totals.materialsCostMad} د.م. · المجموع ${totals.totalMad} د.م. · الوصول ${windowLabel}`
      : `${DEVIS_EXPRESS_SUMMARY_PREFIX_FR} Main-d’œuvre ${totals.laborCostMad} DH · Matériel ${totals.materialsCostMad} DH · Total ${totals.totalMad} DH · Arrivée ${windowLabel}`;

  return cleanNote ? `${base} — ${cleanNote}`.slice(0, 500) : base.slice(0, 500);
}

/**
 * Detects whether a proposal's `message` was auto-synthesized from the 3 structured
 * fields so client cards don't redundantly repeat structured breakdown data as prose.
 */
export function isAutoGeneratedDevisSummary(message?: string): boolean {
  if (!message) return true;
  const trimmed = message.trim();
  return (
    trimmed.length === 0 ||
    trimmed.startsWith(DEVIS_EXPRESS_SUMMARY_PREFIX_FR) ||
    trimmed.startsWith(DEVIS_EXPRESS_SUMMARY_PREFIX_AR)
  );
}

/**
 * Generates a clean deterministic Agreement Reference from a bookingRef.
 */
export function buildQuoteAgreementRef(bookingRef: string): string {
  const clean = bookingRef.trim().replace(/^AGR-/i, '').slice(0, 28);
  return `AGR-${clean || 'DEVIS'}`.slice(0, 32);
}

/**
 * Builds an immutable, timestamped Devis Express agreement snapshot attached to
 * the booking upon one-tap client acceptance, serving as reference proof in Litiges & Support.
 */
export function buildQuoteAgreementRecord(params: {
  bookingRef: string;
  jobId: string;
  jobRef: string;
  proposalId: string;
  clientId: string;
  providerId: string;
  laborMad?: number;
  materialsMad?: number;
  totalMad: number;
  arrivalDate: string;
  arrivalTimeSlot: TimeSlot;
  acceptedAtIso?: string;
}): QuoteAgreementRecord {
  const safeTotal = Math.max(50, Math.min(200000, Math.round(Number(params.totalMad) || 50)));
  let safeLabor =
    typeof params.laborMad === 'number' && Number.isFinite(params.laborMad) && params.laborMad >= 0
      ? Math.round(params.laborMad)
      : safeTotal;
  let safeMaterials =
    typeof params.materialsMad === 'number' &&
    Number.isFinite(params.materialsMad) &&
    params.materialsMad >= 0
      ? Math.round(params.materialsMad)
      : 0;

  // Enforce strict arithmetic invariant: laborMad + materialsMad === totalMad
  if (safeLabor + safeMaterials !== safeTotal) {
    safeLabor = safeTotal;
    safeMaterials = 0;
  }

  const cleanDate = params.arrivalDate.trim().slice(0, 10);
  const safeSlot: TimeSlot = TIME_SLOTS.includes(params.arrivalTimeSlot)
    ? params.arrivalTimeSlot
    : '09:00 - 12:00';
  const acceptedAtIso = (params.acceptedAtIso || new Date().toISOString()).slice(0, 32);

  return {
    agreementRef: buildQuoteAgreementRef(params.bookingRef),
    jobId: (params.jobId || 'job').slice(0, 128),
    jobRef: (params.jobRef || 'JOB').trim().slice(0, 32),
    proposalId: (params.proposalId || params.providerId).slice(0, 128),
    laborMad: safeLabor,
    materialsMad: safeMaterials,
    totalMad: safeTotal,
    arrivalDate: cleanDate,
    arrivalTimeSlot: safeSlot,
    arrivalWindowLabel: formatArrivalWindowLabel(cleanDate, safeSlot),
    acceptedAtIso,
    clientId: params.clientId.slice(0, 128),
    providerId: params.providerId.slice(0, 128),
  };
}

/**
 * Formats an ISO-8601 UTC acceptance timestamp cleanly for FR/AR agreement displays.
 */
export function formatAgreementTimestamp(iso: string, lang: LanguageCode): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso.slice(0, 19).replace('T', ' ');
  }
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const min = String(dt.getUTCMinutes()).padStart(2, '0');
  return lang === 'ar'
    ? `${yyyy}-${mm}-${dd} · ${hh}:${min} UTC`
    : `${dd}/${mm}/${yyyy} à ${hh}:${min} UTC`;
}

/**
 * Safely parses an optional `quoteAgreement` map from a Firestore booking document.
 */
export function parseQuoteAgreementSnapshot(raw: unknown): QuoteAgreementRecord | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const agreementRef = typeof r.agreementRef === 'string' ? r.agreementRef.trim() : '';
  const acceptedAtIso = typeof r.acceptedAtIso === 'string' ? r.acceptedAtIso.trim() : '';
  const arrivalDate = typeof r.arrivalDate === 'string' ? r.arrivalDate.trim() : '';
  const arrivalTimeSlot = r.arrivalTimeSlot as TimeSlot;
  const totalMad = Number(r.totalMad);
  const laborMad = Number(r.laborMad);
  const materialsMad = Number(r.materialsMad);

  if (
    !agreementRef ||
    !acceptedAtIso ||
    !arrivalDate ||
    !TIME_SLOTS.includes(arrivalTimeSlot) ||
    !Number.isFinite(totalMad) ||
    totalMad < 50
  ) {
    return undefined;
  }

  return {
    agreementRef,
    jobId: String(r.jobId || ''),
    jobRef: String(r.jobRef || ''),
    proposalId: String(r.proposalId || ''),
    laborMad: Number.isFinite(laborMad) && laborMad >= 0 ? Math.round(laborMad) : Math.round(totalMad),
    materialsMad: Number.isFinite(materialsMad) && materialsMad >= 0 ? Math.round(materialsMad) : 0,
    totalMad: Math.round(totalMad),
    arrivalDate,
    arrivalTimeSlot,
    arrivalWindowLabel:
      typeof r.arrivalWindowLabel === 'string' && r.arrivalWindowLabel.trim()
        ? r.arrivalWindowLabel.trim()
        : formatArrivalWindowLabel(arrivalDate, arrivalTimeSlot),
    acceptedAtIso,
    clientId: String(r.clientId || ''),
    providerId: String(r.providerId || ''),
  };
}
