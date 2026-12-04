import {
  formatMadCurrency,
  isSafeImageUrl,
  validateJobPostInput,
  validateServiceRequestInput,
  type BookingStatus,
  type JobPostRecord,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type PaymentMethod,
  type ServiceCategory,
  type TimeSlot,
  type UserProfileRecord,
  type VettedProvider,
} from './marketplace';
import type { UserProfileTabId } from './profileLogic';
import { hasConfiguredServiceZones } from './serviceZones';
import { interpolateCopy, uiText } from '../i18n/uiCopy';

export type BookingWizardStep = 1 | 2 | 3;

export interface BookingWizardValidationInput {
  clientName: string;
  clientPhone: string;
  serviceType: string;
  neighborhood: string;
  addressPin: string;
  description: string;
  preferredDate: string;
  todayIso: string;
  preferredTimeSlot: TimeSlot;
  hasAnyAvailableSlot: boolean;
  chosenSlotAvailable: boolean;
  paymentMethod: PaymentMethod;
}

export interface BookingWizardStepValidation {
  valid: boolean;
  errors: Record<string, string>;
}

/**
 * Validates only the fields belonging to a specific Booking Wizard step so users
 * receive immediate, localized feedback before advancing.
 */
export function validateBookingStep(
  step: BookingWizardStep,
  input: BookingWizardValidationInput,
  lang: LanguageCode
): BookingWizardStepValidation {
  const full = validateServiceRequestInput(
    {
      clientName: input.clientName,
      clientPhone: input.clientPhone,
      serviceType: input.serviceType,
      neighborhood: input.neighborhood,
      addressPin: input.addressPin,
      description: input.description,
      preferredDate: input.preferredDate,
      preferredTimeSlot: input.preferredTimeSlot,
      paymentMethod: input.paymentMethod,
    },
    lang
  );

  const errors: Record<string, string> = {};

  if (step === 1) {
    if (full.errors.serviceType) errors.serviceType = full.errors.serviceType;
    if (full.errors.description) errors.description = full.errors.description;
  } else if (step === 2) {
    if (full.errors.neighborhood) errors.neighborhood = full.errors.neighborhood;
    if (full.errors.addressPin) errors.addressPin = full.errors.addressPin;
    if (full.errors.preferredDate) {
      errors.preferredDate = full.errors.preferredDate;
    } else if (input.preferredDate < input.todayIso) {
      errors.preferredDate = uiText(lang).booking.veuillezChoisirUneDateEgaleOu;
    } else if (!input.hasAnyAvailableSlot || !input.chosenSlotAvailable) {
      errors.preferredDate = uiText(lang).booking.slotNoneAvailable;
    }
  } else {
    if (full.errors.clientName) errors.clientName = full.errors.clientName;
    if (full.errors.clientPhone) errors.clientPhone = full.errors.clientPhone;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface ProviderReadinessItem {
  id: 'profile' | 'rates' | 'skills' | 'cin';
  completed: boolean;
  targetTab: UserProfileTabId;
}

export interface ProviderReadinessSummary {
  items: ProviderReadinessItem[];
  completedCount: number;
  totalCount: number;
  percent: number;
  isComplete: boolean;
}

/**
 * Evaluates a Maâlem's profile completeness across 4 actionable trust criteria.
 */
export function computeProviderReadiness(
  profile: UserProfileRecord | null,
  provider: VettedProvider | null
): ProviderReadinessSummary {
  const hasNameAndPhone = Boolean(
    (profile?.fullName || provider?.fullNameFr || '').trim().length >= 2 &&
      (profile?.phone || provider?.phone || '').trim().length >= 8
  );
  const bioText = (provider?.bioFr || provider?.bioAr || profile?.bio || '').trim();
  const profileComplete = hasNameAndPhone && bioText.length >= 10;

  const hourly = provider?.hourlyRateMAD ?? profile?.hourlyRateMad ?? 0;
  const ratesComplete = Number.isFinite(hourly) && hourly >= 50 && hourly <= 50000;

  const hasTrade = Boolean(
    provider?.category || (profile?.specialty && profile.specialty !== 'none')
  );
  const hasSkills = Boolean(provider?.skills && provider.skills.length > 0);
  const skillsComplete = hasTrade && (Boolean(provider) ? hasSkills : true);

  const cinComplete = Boolean(provider?.verifiedBadge || profile?.verifiedBadge);

  const items: ProviderReadinessItem[] = [
    { id: 'profile', completed: profileComplete, targetTab: 'account' },
    { id: 'rates', completed: ratesComplete, targetTab: 'account' },
    { id: 'skills', completed: skillsComplete, targetTab: 'account' },
    { id: 'cin', completed: cinComplete, targetTab: 'account' },
  ];

  const completedCount = items.filter((item) => item.completed).length;
  const totalCount = items.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return {
    items,
    completedCount,
    totalCount,
    percent,
    isComplete: completedCount === totalCount,
  };
}

export interface CompactBookingStepState {
  isCancelled: boolean;
  /** 0..4 index corresponding to Requested -> Accepted -> In Progress -> Completed -> Reviewed */
  activeIndex: number;
}

export function getCompactBookingStepState(status: BookingStatus): CompactBookingStepState {
  if (status === 'cancelled') {
    return { isCancelled: true, activeIndex: -1 };
  }
  if (status === 'pending') return { isCancelled: false, activeIndex: 0 };
  if (status === 'accepted') return { isCancelled: false, activeIndex: 1 };
  if (status === 'in_progress') return { isCancelled: false, activeIndex: 2 };
  if (status === 'completed') return { isCancelled: false, activeIndex: 3 };
  return { isCancelled: false, activeIndex: 4 };
}

export interface AdvancedDiscoveryFilterState {
  quartierQuery: string;
  maxHourlyRateMAD: number;
  sliderMaxHourlyRate: number;
  verifiedOnly: boolean;
  availableNowOnly: boolean;
  favoritesOnly: boolean;
  nearMeActive: boolean;
}

/**
 * Counts active advanced filters stored inside the mobile slide-over Filter Drawer.
 */
export function countAdvancedDiscoveryFilters(state: AdvancedDiscoveryFilterState): number {
  let count = 0;
  if (state.quartierQuery.trim() !== '') count += 1;
  if (state.maxHourlyRateMAD < state.sliderMaxHourlyRate) count += 1;
  if (state.verifiedOnly) count += 1;
  if (state.availableNowOnly) count += 1;
  if (state.favoritesOnly) count += 1;
  if (state.nearMeActive) count += 1;
  return count;
}

export type ActiveWorkspaceMode = 'client' | 'provider';

export const WORKSPACE_MODE_STORAGE_KEY = 'moul_lkhedma_workspace_mode';

/**
 * Resolves the single active workspace role ('client' or 'provider') for navigation chrome
 * following the Airbnb/Fiverr single active-mode pattern.
 */
export function resolveActiveWorkspaceMode(params: {
  effectiveRole: UserProfileRecord['role'] | null | undefined;
  preferredMode: ActiveWorkspaceMode | null;
  pathname: string;
}): ActiveWorkspaceMode {
  const { effectiveRole, preferredMode, pathname } = params;
  if (effectiveRole === 'provider') return 'provider';
  if (effectiveRole !== 'both') return 'client';

  if (pathname.startsWith('/provider')) return 'provider';
  if (pathname === '/dashboard' || pathname === '/requests') return 'client';
  return preferredMode ?? 'client';
}

export const COLD_START_VERIFIED_PROVIDER_THRESHOLD = 100;
export const CREDIBLE_RESPONSE_SLA_MIN_SAMPLES = 25;
export const CREDIBLE_LIVE_SOS_COUNT_THRESHOLD = 10;

export interface HomepageTrustMetric {
  id: 'cin' | 'supply' | 'pricing' | 'response';
  value: string;
  label: string;
  tone: 'neutral' | 'emerald' | 'amber';
}

/**
 * Returns evergreen value propositions for the homepage KPI bar during cold-start:
 * - Supply KPI hides raw verified counts until > 100 verified pros.
 * - Response-time KPI NEVER promises a hardcoded "< 25 min" SLA; it shows
 *   cash-on-completion trust copy until backed by >= 25 real measured confirmations.
 */
export function getHomepageTrustMetrics(params: {
  verifiedProviderCount: number;
  lang: LanguageCode;
  measuredMedianResponseMinutes?: number | null;
  measuredResponseSampleCount?: number;
}): HomepageTrustMetric[] {
  const {
    verifiedProviderCount,
    lang,
    measuredMedianResponseMinutes = null,
    measuredResponseSampleCount = 0,
  } = params;
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;

  const hasScaleSupply = verifiedProviderCount > COLD_START_VERIFIED_PROVIDER_THRESHOLD;
  const supplyValue = hasScaleSupply
    ? interpolateCopy(ux.trustMetricVerifiedProsValue, { v0: verifiedProviderCount })
    : ux.trustMetricTradesValue;
  const supplyLabel = hasScaleSupply
    ? ux.trustMetricVerifiedProsLabel
    : ux.trustMetricTradesLabel;

  const hasOperationalResponseSla =
    typeof measuredMedianResponseMinutes === 'number' &&
    Number.isFinite(measuredMedianResponseMinutes) &&
    measuredMedianResponseMinutes > 0 &&
    measuredResponseSampleCount >= CREDIBLE_RESPONSE_SLA_MIN_SAMPLES;

  const fourthValue = hasOperationalResponseSla
    ? interpolateCopy(ux.trustMetricMeasuredResponseValue, {
        v0: Math.round(measuredMedianResponseMinutes),
      })
    : ux.trustMetricResponseValue;
  const fourthLabel = hasOperationalResponseSla
    ? ux.trustMetricMeasuredResponseLabel
    : ux.trustMetricResponseLabel;

  return [
    {
      id: 'cin',
      value: ux.trustMetricCinValue,
      label: ux.trustMetricCinLabel,
      tone: 'neutral',
    },
    {
      id: 'supply',
      value: supplyValue,
      label: supplyLabel,
      tone: 'neutral',
    },
    {
      id: 'pricing',
      value: ux.trustMetricQuoteValue,
      label: ux.trustMetricQuoteLabel,
      tone: 'emerald',
    },
    {
      id: 'response',
      value: fourthValue,
      label: fourthLabel,
      tone: hasOperationalResponseSla ? 'amber' : 'neutral',
    },
  ];
}

/**
 * Formats the hero SOS Dépannage availability suffix without exposing small raw counts
 * (e.g. "2 dispo maintenant") before passing the credible threshold.
 */
export function formatHeroSosAvailabilityLabel(
  onlineCount: number,
  lang: LanguageCode
): string | null {
  const safeCount = Math.max(0, Math.floor(onlineCount));
  if (safeCount <= 0) return null;
  const sos = uiText(lang).sosExpress;
  if (safeCount < CREDIBLE_LIVE_SOS_COUNT_THRESHOLD) {
    return sos.heroSosAvailableQualitative;
  }
  return interpolateCopy(sos.heroSosCountSuffix, { v0: safeCount });
}

export type UnifiedOnboardingStepId = 'card' | 'services' | 'calendar' | 'verification';
export type ProviderVerificationState = 'verified' | 'pending_review' | 'unverified';

export interface UnifiedProviderOnboardingStep {
  id: UnifiedOnboardingStepId;
  done: boolean;
}

export interface UnifiedProviderOnboardingSummary {
  steps: UnifiedProviderOnboardingStep[];
  completedCount: number;
  totalCount: number;
  percent: number;
  isComplete: boolean;
  isCinVerified: boolean;
  verificationState: ProviderVerificationState;
}

/**
 * Single source of truth for Maâlem onboarding completion percentage and verification status
 * across the entire application (Maâlem Dashboard header, 4-step checklist, and Profile header).
 */
export function computeUnifiedProviderOnboarding(params: {
  profile?: UserProfileRecord | null;
  ownProvider: VettedProvider | null;
  activeServiceCount: number;
  hasAvailabilityConfigured: boolean;
  hasKycSubmission: boolean;
}): UnifiedProviderOnboardingSummary {
  const {
    profile,
    ownProvider,
    activeServiceCount,
    hasAvailabilityConfigured,
    hasKycSubmission,
  } = params;

  const isCinVerified = Boolean(ownProvider?.verifiedBadge || profile?.verifiedBadge);
  const verificationState: ProviderVerificationState = isCinVerified
    ? 'verified'
    : hasKycSubmission
    ? 'pending_review'
    : 'unverified';

  const steps: UnifiedProviderOnboardingStep[] = [
    { id: 'card', done: Boolean(ownProvider) },
    { id: 'services', done: activeServiceCount > 0 },
    { id: 'calendar', done: hasAvailabilityConfigured },
    { id: 'verification', done: isCinVerified || hasKycSubmission },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return {
    steps,
    completedCount,
    totalCount,
    percent,
    isComplete: completedCount === totalCount,
    isCinVerified,
    verificationState,
  };
}

export type ProviderCoreTab = 'offers' | 'calendar' | 'card' | 'earnings';

export type ProviderLegacyTab =
  | 'jobs'
  | 'missions'
  | 'card'
  | 'services'
  | 'calendar'
  | 'verification'
  | 'earnings';

/**
 * Maps any granular provider workspace route tab to one of the 4 consolidated core tabs:
 * - Offres (jobs + missions)
 * - Agenda (availability toggle + weekly schedule)
 * - Ma Fiche (card profile/pricing + services + CIN verification)
 * - Revenus (earnings & payouts)
 */
export function resolveProviderCoreTab(tab: ProviderLegacyTab): ProviderCoreTab {
  if (tab === 'jobs' || tab === 'missions') return 'offers';
  if (tab === 'calendar') return 'calendar';
  if (tab === 'earnings') return 'earnings';
  return 'card';
}

export interface ProviderLeadFilterState {
  searchQuery: string;
  category: ServiceCategory | 'ALL';
  city: MoroccanCity | 'ALL';
  quartier: string;
  urgency: JobUrgency | 'ALL';
  zoneOnly?: boolean;
}

/**
 * Smart default filters for Maâlems: automatically pre-filters open job leads
 * using the artisan's registered trade, city, and configured neighborhood service zones.
 */
export function createDefaultProviderLeadFilters(
  ownProvider: Pick<VettedProvider, 'category' | 'location' | 'serviceNeighborhoods' | 'serviceRadiusKm'>
): ProviderLeadFilterState {
  return {
    searchQuery: '',
    category: ownProvider.category,
    city: ownProvider.location.city,
    quartier: '',
    urgency: 'ALL',
    zoneOnly: hasConfiguredServiceZones(ownProvider),
  };
}

/**
 * Counts active advanced filters stored behind the "Filtres" drawer
 * (excluding the inline quick-toggle chips: Mon métier, Ma zone / Ma ville, Urgent 24h).
 */
export function countAdvancedProviderLeadFilters(
  filters: ProviderLeadFilterState,
  ownProvider: Pick<VettedProvider, 'category' | 'location'>
): number {
  let count = 0;
  if (filters.searchQuery.trim() !== '') count += 1;
  if (filters.quartier.trim() !== '') count += 1;
  // Non-default category (another trade selected via drawer)
  if (filters.category !== 'ALL' && filters.category !== ownProvider.category) count += 1;
  // Non-default city (another city selected via drawer)
  if (filters.city !== 'ALL' && filters.city !== ownProvider.location.city) count += 1;
  // Non-urgent specific urgency selected via drawer
  if (filters.urgency === 'this_week' || filters.urgency === 'flexible') count += 1;
  return count;
}

export type PostJobWizardStep = 1 | 2 | 3;

export interface PostJobWizardValidationInput {
  category: string;
  title: string;
  description: string;
  urgency: JobUrgency;
  city: string;
  neighborhood: string;
  budgetMad: number;
  preferredDate: string;
  todayIso: string;
  preferredTimeSlot: string;
  clientName: string;
  clientPhone: string;
}

export interface PostJobWizardStepValidation {
  valid: boolean;
  errors: Record<string, string>;
  normalizedPhone: string;
}

/**
 * Validates only the fields belonging to a specific step of the 3-step
 * "Post a Need" guided wizard:
 * - Step 1: Trade category + title + problem description
 * - Step 2: Urgency + city/neighborhood + budget + preferred date/slot
 * - Step 3: Client name + Moroccan +212 phone for WhatsApp/SMS alerts
 */
export function validatePostJobStep(
  step: PostJobWizardStep,
  input: PostJobWizardValidationInput,
  lang: LanguageCode
): PostJobWizardStepValidation {
  const full = validateJobPostInput(
    {
      clientName: input.clientName,
      clientPhone: input.clientPhone,
      title: input.title,
      category: input.category,
      city: input.city,
      neighborhood: input.neighborhood,
      description: input.description,
      budgetMad: input.budgetMad,
      preferredDate: input.preferredDate,
      preferredTimeSlot: input.preferredTimeSlot,
    },
    lang
  );

  const errors: Record<string, string> = {};

  if (step === 1) {
    if (full.errors.category) errors.category = full.errors.category;
    if (full.errors.title) errors.title = full.errors.title;
    if (full.errors.description) errors.description = full.errors.description;
  } else if (step === 2) {
    if (full.errors.city) errors.city = full.errors.city;
    if (full.errors.neighborhood) errors.neighborhood = full.errors.neighborhood;
    if (full.errors.budgetMad) errors.budgetMad = full.errors.budgetMad;
    if (full.errors.preferredDate) {
      errors.preferredDate = full.errors.preferredDate;
    } else if (input.preferredDate < input.todayIso) {
      errors.preferredDate = uiText(lang).booking.veuillezChoisirUneDateEgaleOu;
    }
    if (full.errors.preferredTimeSlot) errors.preferredTimeSlot = full.errors.preferredTimeSlot;
  } else {
    if (full.errors.clientName) errors.clientName = full.errors.clientName;
    if (full.errors.clientPhone) errors.clientPhone = full.errors.clientPhone;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone: full.normalizedPhone,
  };
}

/**
 * Formats the transparent call-out fee signal on Maâlem cards:
 * - > 0 MAD: "Déplacement dès 50 DH" / "التنقل ابتداءً من 50 د.م."
 * - 0 MAD: "Devis gratuit" / "معاينة وعرض ثمن مجاني"
 */
export function formatProviderCalloutSignal(
  fixedVisitFeeMAD: number,
  lang: LanguageCode
): string {
  const ux = uiText(lang).ux;
  const safeFee = Number.isFinite(fixedVisitFeeMAD) ? Math.max(0, Math.round(fixedVisitFeeMAD)) : 0;
  if (safeFee <= 0) {
    return ux.calloutFreeQuote;
  }
  return interpolateCopy(ux.calloutFromFee, {
    v0: formatMadCurrency(safeFee, lang),
  });
}

/**
 * Normalizes 1-3 attached problem photos from a JobPostRecord, merging legacy
 * `problemPhotoUrl` with `problemPhotoUrls`, deduplicating and enforcing safe URLs.
 */
export function getJobPostPhotos(
  job: Pick<JobPostRecord, 'problemPhotoUrl' | 'problemPhotoUrls'>
): string[] {
  const combined: string[] = [];
  if (Array.isArray(job.problemPhotoUrls)) {
    for (const url of job.problemPhotoUrls) {
      if (typeof url === 'string' && isSafeImageUrl(url) && !combined.includes(url)) {
        combined.push(url);
      }
    }
  }
  if (
    typeof job.problemPhotoUrl === 'string' &&
    isSafeImageUrl(job.problemPhotoUrl) &&
    !combined.includes(job.problemPhotoUrl)
  ) {
    combined.unshift(job.problemPhotoUrl);
  }
  return combined.slice(0, 3);
}



