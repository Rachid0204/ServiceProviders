import {
  validateServiceRequestInput,
  type BookingStatus,
  type LanguageCode,
  type PaymentMethod,
  type TimeSlot,
  type UserProfileRecord,
  type VettedProvider,
} from './marketplace';
import type { UserProfileTabId } from './profileLogic';
import { uiText } from '../i18n/uiCopy';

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
    { id: 'rates', completed: ratesComplete, targetTab: 'services_rates' },
    { id: 'skills', completed: skillsComplete, targetTab: 'services_rates' },
    { id: 'cin', completed: cinComplete, targetTab: 'cin_verification' },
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
