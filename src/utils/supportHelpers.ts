import {
  STAGE1_PAYMENT_INSTRUCTIONS,
  normalizeWhatsAppDigits,
} from '../config/pricing';
import type {
  BookingRecord,
  DisputeStatus,
  LanguageCode,
} from './marketplace';

export type LightweightSupportStatus = 'open' | 'resolved';

export interface SupportWhatsAppUrlParams {
  supportPhone?: string;
  lang: LanguageCode;
  booking?: {
    id?: string;
    bookingRef: string;
    serviceType?: string;
    preferredDate?: string;
    providerName?: string;
    quoteAgreement?: Pick<NonNullable<BookingRecord['quoteAgreement']>, 'agreementRef'>;
  } | null;
  bookingRefFallback?: string;
  userName?: string;
  issueSummary?: string;
}

/**
 * Collapses legacy multi-stage arbitration statuses into a lightweight 2-state
 * support lifecycle (`open` vs `resolved`) appropriate for early-stage operations.
 */
export function simplifySupportStatus(status: DisputeStatus): LightweightSupportStatus {
  return status === 'resolved' || status === 'closed' ? 'resolved' : 'open';
}

export function getSupportStatusLabel(status: DisputeStatus, lang: LanguageCode): string {
  const simplified = simplifySupportStatus(status);
  if (lang === 'ar') {
    return simplified === 'resolved' ? 'تمت المعالجة' : 'قيد المتابعة';
  }
  return simplified === 'resolved' ? 'Traité' : 'En attente';
}

/**
 * Builds a direct WhatsApp Support deep-link pre-filled with the user's booking ID,
 * service summary, and optional timestamped Devis Express agreement reference.
 */
export function buildSupportWhatsAppUrl(params: SupportWhatsAppUrlParams): string {
  const rawPhone =
    (params.supportPhone || '').trim() ||
    STAGE1_PAYMENT_INSTRUCTIONS.defaultSupportWhatsAppPhone;
  const digits = normalizeWhatsAppDigits(rawPhone);

  const ref = (params.booking?.bookingRef || params.bookingRefFallback || '').trim();
  const serviceType = (params.booking?.serviceType || '').trim();
  const preferredDate = (params.booking?.preferredDate || '').trim();
  const agreementRef = (params.booking?.quoteAgreement?.agreementRef || '').trim();
  const userName = (params.userName || '').trim();
  const issueSummary = (params.issueSummary || '').trim();

  const lines: string[] = [];

  if (params.lang === 'ar') {
    lines.push('السلام عليكم فريق دعم مول الخدمة، أحتاج إلى مساعدة بخصوص حجز.');
    if (ref) lines.push(`رقم الحجز: #${ref}`);
    if (serviceType) lines.push(`الخدمة: ${serviceType}`);
    if (preferredDate) lines.push(`التاريخ: ${preferredDate}`);
    if (agreementRef) lines.push(`مرجع الاتفاق: #${agreementRef}`);
    if (issueSummary) lines.push(`الموضوع: ${issueSummary}`);
    if (userName) lines.push(`الاسم: ${userName}`);
  } else {
    lines.push("Bonjour le support Moul L'Khedma, j'ai besoin d'aide concernant une réservation.");
    if (ref) lines.push(`Référence réservation : #${ref}`);
    if (serviceType) lines.push(`Service : ${serviceType}`);
    if (preferredDate) lines.push(`Date : ${preferredDate}`);
    if (agreementRef) lines.push(`Accord Devis Express : #${agreementRef}`);
    if (issueSummary) lines.push(`Sujet : ${issueSummary}`);
    if (userName) lines.push(`Nom : ${userName}`);
  }

  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}
