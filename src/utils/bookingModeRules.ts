import type { JobPostStatus, ProviderServiceItem } from './marketplace.ts';

/**
 * Maximum distinct quotes allowed per published custom need (`jobPosts/{jobId}`).
 * Harmonized with `MAX_LEAD_UNLOCKS = 3` so homeowners compare 3 quality quotes
 * without being flooded, and each artisan has a fair 1-in-3 shot at winning the job.
 */
export const MAX_QUOTES_PER_JOB_POST = 3;

export type ProviderServiceCtaMode = 'direct_booking' | 'quote_request';

/**
 * Direct Booking is reserved exclusively for standard services with a clear published tariff
 * (`fixed` or `hourly`). Custom/variable work (`quote_required`) must go through
 * `Publier un besoin` (capped at 3 quotes).
 */
export function isServiceDirectBookable(
  service: Pick<ProviderServiceItem, 'pricingModel' | 'priceMad'> | null | undefined
): boolean {
  if (!service) return false;
  if (service.pricingModel === 'quote_required') return false;
  return (
    (service.pricingModel === 'fixed' || service.pricingModel === 'hourly') &&
    Number.isFinite(service.priceMad) &&
    service.priceMad > 0
  );
}

export function resolveProviderServiceCtaMode(
  service: Pick<ProviderServiceItem, 'pricingModel' | 'priceMad'> | null | undefined
): ProviderServiceCtaMode {
  return isServiceDirectBookable(service) ? 'direct_booking' : 'quote_request';
}

export function getDirectBookableCatalogServices(
  services: readonly ProviderServiceItem[]
): ProviderServiceItem[] {
  return services.filter((srv) => srv.isActive && isServiceDirectBookable(srv));
}

export interface JobQuoteCapStatus {
  receivedCount: number;
  maxQuotes: number;
  remainingSlots: number;
  isFull: boolean;
}

export function getJobQuoteCapStatus(
  proposalCount: number | undefined,
  maxQuotes = MAX_QUOTES_PER_JOB_POST
): JobQuoteCapStatus {
  const safeMax = Math.max(1, Math.floor(maxQuotes));
  const receivedCount = Math.max(0, Math.floor(Number(proposalCount) || 0));
  const remainingSlots = Math.max(0, safeMax - receivedCount);
  return {
    receivedCount,
    maxQuotes: safeMax,
    remainingSlots,
    isFull: receivedCount >= safeMax,
  };
}

export interface CanSubmitQuoteCheck {
  allowed: boolean;
  reason?: 'job_closed' | 'quote_cap_reached';
}

/**
 * Evaluates whether an artisan may submit or revise a quote on a job post.
 * Existing proposers may still revise their pending/withdrawn quote in place,
 * whereas a 4th distinct artisan is blocked once `proposalCount >= maxQuotes`.
 */
export function canProviderSubmitQuoteToJob(params: {
  jobStatus: JobPostStatus;
  proposalCount: number;
  hasExistingProposal: boolean;
  maxQuotes?: number;
}): CanSubmitQuoteCheck {
  if (params.jobStatus !== 'open') {
    return { allowed: false, reason: 'job_closed' };
  }
  if (params.hasExistingProposal) {
    return { allowed: true };
  }
  const cap = getJobQuoteCapStatus(params.proposalCount, params.maxQuotes);
  if (cap.isFull) {
    return { allowed: false, reason: 'quote_cap_reached' };
  }
  return { allowed: true };
}
