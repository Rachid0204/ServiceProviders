import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProviderReadiness,
  countAdvancedDiscoveryFilters,
  getCompactBookingStepState,
  validateBookingStep,
  type BookingWizardValidationInput,
} from './uxHelpers';
import type { UserProfileRecord, VettedProvider } from './marketplace';

function makeWizardInput(
  overrides: Partial<BookingWizardValidationInput> = {}
): BookingWizardValidationInput {
  return {
    clientName: 'Karim Tazi',
    clientPhone: '+212661223344',
    serviceType: 'Réparation fuite d’eau',
    neighborhood: 'Maarif',
    addressPin: 'Rue 14, Appt 3, Maarif',
    description: 'Fuite active sous le lavabo de la salle de bain.',
    preferredDate: '2026-12-15',
    todayIso: '2026-12-01',
    preferredTimeSlot: '09:00 - 12:00',
    hasAnyAvailableSlot: true,
    chosenSlotAvailable: true,
    paymentMethod: 'cash_on_completion',
    ...overrides,
  };
}

test('validateBookingStep validates Step 1, Step 2, and Step 3 independently', () => {
  // Step 1 fails if description is too short, ignores Step 3 empty phone
  const s1Bad = validateBookingStep(
    1,
    makeWizardInput({ description: 'Fuite', clientPhone: '' }),
    'fr'
  );
  assert.equal(s1Bad.valid, false);
  assert.ok(s1Bad.errors.description);
  assert.equal(s1Bad.errors.clientPhone, undefined);

  const s1Good = validateBookingStep(1, makeWizardInput({ clientName: '' }), 'fr');
  assert.equal(s1Good.valid, true);

  // Step 2 fails on past date or unavailable slot
  const s2Past = validateBookingStep(
    2,
    makeWizardInput({ preferredDate: '2026-11-20', todayIso: '2026-12-01' }),
    'fr'
  );
  assert.equal(s2Past.valid, false);
  assert.ok(s2Past.errors.preferredDate);

  const s2SlotBlocked = validateBookingStep(
    2,
    makeWizardInput({ chosenSlotAvailable: false }),
    'ar'
  );
  assert.equal(s2SlotBlocked.valid, false);
  assert.ok(s2SlotBlocked.errors.preferredDate);

  // Step 3 fails on invalid Moroccan phone or short name
  const s3Bad = validateBookingStep(
    3,
    makeWizardInput({ clientName: 'A', clientPhone: '1234' }),
    'fr'
  );
  assert.equal(s3Bad.valid, false);
  assert.ok(s3Bad.errors.clientName);
  assert.ok(s3Bad.errors.clientPhone);

  const s3Good = validateBookingStep(3, makeWizardInput(), 'fr');
  assert.equal(s3Good.valid, true);
});

test('computeProviderReadiness calculates accurate completion score and target tabs', () => {
  const incompleteProfile: UserProfileRecord = {
    uid: 'p-1',
    role: 'provider',
    fullName: 'Hassan',
    phone: '+212661112233',
    city: 'Casablanca',
    neighborhood: 'Maarif',
    languagePref: 'fr',
    specialty: 'Plomberie',
    hourlyRateMad: 0,
    bio: '',
    verifiedBadge: false,
  };

  const partial = computeProviderReadiness(incompleteProfile, null);
  assert.equal(partial.completedCount, 1); // skills/trade present
  assert.equal(partial.totalCount, 4);
  assert.equal(partial.percent, 25);
  assert.equal(partial.isComplete, false);
  assert.equal(partial.items.find((i) => i.id === 'cin')?.targetTab, 'cin_verification');

  const completeProvider: VettedProvider = {
    id: 'p-1',
    uid: 'p-1',
    fullNameFr: 'Hassan Benali',
    fullNameAr: 'حسن بنعلي',
    category: 'Plomberie',
    hourlyRateMAD: 180,
    fixedVisitFeeMAD: 80,
    experienceYears: 8,
    verifiedBadge: true,
    cinVerified: true,
    cinNumberMasked: 'BK****12',
    isAvailableNow: true,
    ratingAvg: 4.9,
    reviewCount: 12,
    completedJobs: 40,
    phone: '+212661112233',
    bioFr: 'Plombier certifié avec 8 ans d’expérience à Casablanca.',
    bioAr: 'سباك معتمد بخبرة 8 سنوات في الدار البيضاء.',
    diplomaFr: 'OFPPT',
    diplomaAr: 'OFPPT',
    skills: ['Plomberie', 'Chauffe-eau'],
    skillsAr: ['سباكة'],
    portfolioImages: [],
    reviews: [],
    location: { city: 'Casablanca', quartier: 'Maarif', lat: 33.58, lng: -7.63 },
  };

  const full = computeProviderReadiness(incompleteProfile, completeProvider);
  assert.equal(full.completedCount, 4);
  assert.equal(full.percent, 100);
  assert.equal(full.isComplete, true);
});

test('getCompactBookingStepState maps every booking status cleanly', () => {
  assert.deepEqual(getCompactBookingStepState('pending'), { isCancelled: false, activeIndex: 0 });
  assert.deepEqual(getCompactBookingStepState('accepted'), { isCancelled: false, activeIndex: 1 });
  assert.deepEqual(getCompactBookingStepState('in_progress'), { isCancelled: false, activeIndex: 2 });
  assert.deepEqual(getCompactBookingStepState('completed'), { isCancelled: false, activeIndex: 3 });
  assert.deepEqual(getCompactBookingStepState('reviewed'), { isCancelled: false, activeIndex: 4 });
  assert.deepEqual(getCompactBookingStepState('cancelled'), { isCancelled: true, activeIndex: -1 });
});

test('countAdvancedDiscoveryFilters counts only drawer-scoped active filters', () => {
  assert.equal(
    countAdvancedDiscoveryFilters({
      quartierQuery: '',
      maxHourlyRateMAD: 400,
      sliderMaxHourlyRate: 400,
      verifiedOnly: false,
      availableNowOnly: false,
      favoritesOnly: false,
      nearMeActive: false,
    }),
    0
  );

  assert.equal(
    countAdvancedDiscoveryFilters({
      quartierQuery: 'Maarif',
      maxHourlyRateMAD: 200,
      sliderMaxHourlyRate: 400,
      verifiedOnly: true,
      availableNowOnly: true,
      favoritesOnly: false,
      nearMeActive: true,
    }),
    5
  );
});
