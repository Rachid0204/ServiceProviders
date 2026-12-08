import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAvailableProfileTabs,
  resolveInitialProfileTab,
  resolveProfileSaveRole,
  resolveMaalemActivationRole,
  canActivateMaalemSpace,
  buildMaalemActivationSaveInput,
  validateProviderRatesInput,
  getBookingHistoryBucket,
  filterAndSortBookingHistory,
  computeClientBookingHistorySummary,
} from './profileLogic.ts';
import type { BookingRecord, UserProfileRecord } from './marketplace.ts';

function makeBooking(overrides: Partial<BookingRecord>): BookingRecord {
  return {
    id: 'bk-1',
    bookingRef: 'MK-1001',
    clientId: 'client-1',
    clientName: 'Salma Bennani',
    clientPhone: '+212661234567',
    providerId: 'prov-1',
    providerName: 'Maâlem Karim',
    providerPhone: '+212661987654',
    category: 'Plomberie',
    serviceType: 'Réparation fuite cuisine',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    addressPin: 'Maârif, Casablanca',
    description: 'Fuite sous évier de cuisine.',
    preferredDate: '2026-11-28',
    preferredTimeSlot: '09:00 - 12:00',
    paymentMethod: 'cash_on_completion',
    paymentStatus: 'unpaid_cod',
    status: 'pending',
    estimatedMad: 250,
    createdAtIso: '2026-11-25',
    ...overrides,
  };
}

test('getAvailableProfileTabs returns consolidated personal tabs for client, provider, and dual-role accounts', () => {
  assert.deepEqual(getAvailableProfileTabs('client'), ['account', 'bookings']);
  assert.deepEqual(getAvailableProfileTabs('provider'), ['account']);
  assert.deepEqual(getAvailableProfileTabs('both'), ['account', 'bookings']);
  assert.deepEqual(getAvailableProfileTabs(null), ['account', 'bookings']);
});

test('every user defaults to Client on /profile while preserving active Maâlem roles without a 3-way picker', () => {
  assert.equal(resolveProfileSaveRole(null, false), 'client');
  assert.equal(resolveProfileSaveRole(undefined, false), 'client');
  assert.equal(resolveProfileSaveRole('client', false), 'client');
  assert.equal(resolveProfileSaveRole('client', true), 'both');
  assert.equal(resolveProfileSaveRole('both', true), 'both');
  assert.equal(resolveProfileSaveRole('provider', true), 'provider');
  assert.equal(resolveProfileSaveRole('provider', false), 'provider');
});

test('single Activer mon espace Maâlem path upgrades Clients to both while preserving Client capabilities', () => {
  assert.equal(canActivateMaalemSpace(null, false), true);
  assert.equal(canActivateMaalemSpace('client', false), true);
  assert.equal(canActivateMaalemSpace('client', true), false);
  assert.equal(canActivateMaalemSpace('both', false), false);
  assert.equal(canActivateMaalemSpace('provider', true), false);

  assert.equal(resolveMaalemActivationRole(null), 'both');
  assert.equal(resolveMaalemActivationRole('client'), 'both');
  assert.equal(resolveMaalemActivationRole('both'), 'both');
  assert.equal(resolveMaalemActivationRole('provider'), 'provider');

  const clientProfile: UserProfileRecord = {
    uid: 'client-1',
    role: 'client',
    fullName: '  Salma Bennani  ',
    phone: '+212661234567',
    city: 'Casablanca',
    neighborhood: ' Maârif ',
    languagePref: 'fr',
    verifiedBadge: false,
    specialty: 'none',
    hourlyRateMad: 0,
    bio: '',
  };

  assert.deepEqual(buildMaalemActivationSaveInput(clientProfile, 'fr'), {
    role: 'both',
    fullName: 'Salma Bennani',
    phone: '+212661234567',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    languagePref: 'fr',
    specialty: 'Plomberie',
    hourlyRateMad: 150,
    bio: '',
  });
});

test('resolveInitialProfileTab respects allowed deep-links and falls back safely for legacy/disallowed tabs', () => {
  const clientTabs = getAvailableProfileTabs('client');
  assert.equal(resolveInitialProfileTab('bookings', clientTabs), 'bookings');
  assert.equal(resolveInitialProfileTab('cin_verification', clientTabs), 'account');
  assert.equal(resolveInitialProfileTab('unknown_tab', clientTabs), 'account');

  const providerTabs = getAvailableProfileTabs('provider');
  assert.equal(resolveInitialProfileTab('services_rates', providerTabs), 'account');
  assert.equal(resolveInitialProfileTab('cin_verification', providerTabs), 'account');
  assert.equal(resolveInitialProfileTab('bookings', providerTabs), 'account');
});

test('validateProviderRatesInput enforces exact firestore.rules numeric and bio boundaries', () => {
  assert.deepEqual(
    validateProviderRatesInput({
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 70,
      experienceYears: 8,
      bio: 'Artisan plombier qualifié à Casablanca depuis 8 ans.',
    }),
    { valid: true }
  );

  assert.deepEqual(
    validateProviderRatesInput({
      hourlyRateMAD: 49,
      fixedVisitFeeMAD: 70,
      experienceYears: 8,
      bio: 'Artisan plombier qualifié à Casablanca depuis 8 ans.',
    }),
    { valid: false, errorField: 'hourlyRateMAD' }
  );

  assert.deepEqual(
    validateProviderRatesInput({
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 12000,
      experienceYears: 8,
      bio: 'Artisan plombier qualifié à Casablanca depuis 8 ans.',
    }),
    { valid: false, errorField: 'fixedVisitFeeMAD' }
  );

  assert.deepEqual(
    validateProviderRatesInput({
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 0,
      experienceYears: 65,
      bio: 'Artisan plombier qualifié à Casablanca depuis 8 ans.',
    }),
    { valid: false, errorField: 'experienceYears' }
  );

  assert.deepEqual(
    validateProviderRatesInput({
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 0,
      experienceYears: 5,
      bio: 'Trop court',
    }),
    { valid: true }
  );

  assert.deepEqual(
    validateProviderRatesInput({
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 0,
      experienceYears: 5,
      bio: 'Court',
    }),
    { valid: false, errorField: 'bio' }
  );
});

test('filterAndSortBookingHistory isolates client bookings, filters buckets, searches, and sorts accurately', () => {
  const sample: BookingRecord[] = [
    makeBooking({
      id: 'b-active',
      bookingRef: 'MK-001',
      status: 'accepted',
      estimatedMad: 220,
      createdAtIso: '2026-11-26',
      providerName: 'Maâlem Karim',
    }),
    makeBooking({
      id: 'b-done',
      bookingRef: 'MK-002',
      status: 'completed',
      estimatedMad: 600,
      createdAtIso: '2026-11-20',
      providerName: 'Maâlem Hassan',
      serviceType: 'Tableau électrique',
      category: 'Électricité',
    }),
    makeBooking({
      id: 'b-cancelled',
      bookingRef: 'MK-003',
      status: 'cancelled',
      estimatedMad: 400,
      createdAtIso: '2026-11-18',
      providerName: 'Maâlem Youssef',
    }),
    makeBooking({
      id: 'b-other-client',
      clientId: 'client-other',
      bookingRef: 'MK-999',
      status: 'completed',
      estimatedMad: 950,
      createdAtIso: '2026-11-27',
    }),
  ];

  assert.equal(getBookingHistoryBucket('pending'), 'active');
  assert.equal(getBookingHistoryBucket('in_progress'), 'active');
  assert.equal(getBookingHistoryBucket('reviewed'), 'completed');
  assert.equal(getBookingHistoryBucket('cancelled'), 'cancelled');

  const allOwn = filterAndSortBookingHistory(sample, 'client-1', {
    statusFilter: 'all',
    searchQuery: '',
    sortBy: 'newest',
  });
  assert.deepEqual(
    allOwn.map((b) => b.id),
    ['b-active', 'b-done', 'b-cancelled']
  );

  const byAmount = filterAndSortBookingHistory(sample, 'client-1', {
    statusFilter: 'all',
    searchQuery: '',
    sortBy: 'amount_desc',
  });
  assert.deepEqual(
    byAmount.map((b) => b.id),
    ['b-done', 'b-cancelled', 'b-active']
  );

  const searchElectric = filterAndSortBookingHistory(sample, 'client-1', {
    statusFilter: 'completed',
    searchQuery: 'électrique',
    sortBy: 'newest',
  });
  assert.deepEqual(
    searchElectric.map((b) => b.id),
    ['b-done']
  );
});

test('computeClientBookingHistorySummary aggregates counts, pending reviews, and completed MAD spend', () => {
  const sample: BookingRecord[] = [
    makeBooking({ id: 'b1', status: 'pending', estimatedMad: 200 }),
    makeBooking({ id: 'b2', status: 'completed', estimatedMad: 350 }),
    makeBooking({ id: 'b3', status: 'reviewed', estimatedMad: 450 }),
    makeBooking({ id: 'b4', status: 'cancelled', estimatedMad: 500 }),
    makeBooking({ id: 'b5', clientId: 'someone-else', status: 'completed', estimatedMad: 900 }),
  ];

  assert.deepEqual(computeClientBookingHistorySummary(sample, 'client-1'), {
    total: 4,
    activeCount: 1,
    completedCount: 2,
    cancelledCount: 1,
    totalSpentMad: 800,
    pendingReviewsCount: 1,
  });
});
