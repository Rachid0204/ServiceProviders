import type { BookingRecord, BookingStatus, UserRole } from './marketplace';

export type UserProfileTabId =
  | 'account'
  | 'services_rates'
  | 'cin_verification'
  | 'bookings';

export type BookingHistoryFilter = 'all' | 'active' | 'completed' | 'cancelled';
export type BookingHistorySort = 'newest' | 'oldest' | 'amount_desc';

export interface ProviderRatesInput {
  hourlyRateMAD: number;
  fixedVisitFeeMAD: number;
  experienceYears: number;
  bio: string;
}

export interface ProviderRatesValidationResult {
  valid: boolean;
  errorField?: 'hourlyRateMAD' | 'fixedVisitFeeMAD' | 'experienceYears' | 'bio';
}

export interface ClientBookingHistorySummary {
  total: number;
  activeCount: number;
  completedCount: number;
  cancelledCount: number;
  totalSpentMad: number;
  pendingReviewsCount: number;
}

/**
 * Returns the ordered tabs visible inside the unified UserProfile workspace
 * based on the authenticated user's active role.
 */
export function getAvailableProfileTabs(
  role: UserRole | null | undefined
): UserProfileTabId[] {
  if (role === 'provider') {
    return ['account', 'services_rates', 'cin_verification'];
  }
  if (role === 'both') {
    return ['account', 'services_rates', 'cin_verification', 'bookings'];
  }
  // Default ('client' or onboarding before role is persisted)
  return ['account', 'bookings'];
}

/**
 * Safely resolves an initial or deep-linked `?tab=...` query parameter against
 * the user's allowed tabs.
 */
export function resolveInitialProfileTab(
  requested: string | null | undefined,
  available: UserProfileTabId[]
): UserProfileTabId {
  if (
    requested &&
    (available as string[]).includes(requested)
  ) {
    return requested as UserProfileTabId;
  }
  return available[0] ?? 'account';
}

/**
 * Validates Maâlem rate and experience fields strictly within firestore.rules bounds:
 * - hourlyRateMAD: 50..50000
 * - fixedVisitFeeMAD: 0..10000
 * - experienceYears: 0..60
 * - bio: 10..600 chars
 */
export function validateProviderRatesInput(
  input: ProviderRatesInput
): ProviderRatesValidationResult {
  if (
    !Number.isFinite(input.hourlyRateMAD) ||
    input.hourlyRateMAD < 50 ||
    input.hourlyRateMAD > 50000
  ) {
    return { valid: false, errorField: 'hourlyRateMAD' };
  }
  if (
    !Number.isFinite(input.fixedVisitFeeMAD) ||
    input.fixedVisitFeeMAD < 0 ||
    input.fixedVisitFeeMAD > 10000
  ) {
    return { valid: false, errorField: 'fixedVisitFeeMAD' };
  }
  if (
    !Number.isFinite(input.experienceYears) ||
    input.experienceYears < 0 ||
    input.experienceYears > 60
  ) {
    return { valid: false, errorField: 'experienceYears' };
  }
  const trimmedBio = input.bio.trim();
  if (trimmedBio.length < 10 || trimmedBio.length > 600) {
    return { valid: false, errorField: 'bio' };
  }
  return { valid: true };
}

/**
 * Maps a granular booking lifecycle status into one of the three client
 * booking-history buckets.
 */
export function getBookingHistoryBucket(
  status: BookingStatus
): 'active' | 'completed' | 'cancelled' {
  if (status === 'cancelled') return 'cancelled';
  if (status === 'completed' || status === 'reviewed') return 'completed';
  return 'active';
}

/**
 * Filters and sorts a client's own booking history (strictly isolated to `clientUid`).
 */
export function filterAndSortBookingHistory(
  bookings: BookingRecord[],
  clientUid: string,
  options: {
    statusFilter: BookingHistoryFilter;
    searchQuery: string;
    sortBy: BookingHistorySort;
  }
): BookingRecord[] {
  if (!clientUid) return [];
  const normalizedQuery = options.searchQuery.trim().toLowerCase();

  const filtered = bookings.filter((b) => {
    if (b.clientId !== clientUid) return false;
    if (options.statusFilter !== 'all') {
      const bucket = getBookingHistoryBucket(b.status);
      if (bucket !== options.statusFilter) return false;
    }
    if (normalizedQuery) {
      const haystack = [
        b.bookingRef,
        b.providerName,
        b.serviceType,
        b.category,
        b.city,
        b.neighborhood,
        b.preferredDate,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'amount_desc') {
      return b.estimatedMad - a.estimatedMad;
    }
    const dateA = `${a.createdAtIso || ''} ${a.preferredDate || ''}`;
    const dateB = `${b.createdAtIso || ''} ${b.preferredDate || ''}`;
    if (options.sortBy === 'oldest') {
      return dateA.localeCompare(dateB);
    }
    return dateB.localeCompare(dateA);
  });
}

/**
 * Computes summary figures for a client's own booking history.
 * Total spend counts completed/reviewed interventions (excluding cancelled or pending).
 */
export function computeClientBookingHistorySummary(
  bookings: BookingRecord[],
  clientUid: string
): ClientBookingHistorySummary {
  if (!clientUid) {
    return {
      total: 0,
      activeCount: 0,
      completedCount: 0,
      cancelledCount: 0,
      totalSpentMad: 0,
      pendingReviewsCount: 0,
    };
  }

  let total = 0;
  let activeCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let totalSpentMad = 0;
  let pendingReviewsCount = 0;

  for (const b of bookings) {
    if (b.clientId !== clientUid) continue;
    total += 1;
    const bucket = getBookingHistoryBucket(b.status);
    if (bucket === 'active') {
      activeCount += 1;
    } else if (bucket === 'completed') {
      completedCount += 1;
      totalSpentMad += Math.max(0, b.estimatedMad || 0);
      if (b.status === 'completed') {
        pendingReviewsCount += 1;
      }
    } else {
      cancelledCount += 1;
    }
  }

  return {
    total,
    activeCount,
    completedCount,
    cancelledCount,
    totalSpentMad,
    pendingReviewsCount,
  };
}
