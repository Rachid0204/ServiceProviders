import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProviderReadiness,
  computeUnifiedProviderOnboarding,
  countAdvancedDiscoveryFilters,
  countAdvancedProviderLeadFilters,
  createDefaultProviderLeadFilters,
  CREDIBLE_LIVE_SOS_COUNT_THRESHOLD,
  CREDIBLE_RESPONSE_SLA_MIN_SAMPLES,
  formatHeroSosAvailabilityLabel,
  formatProviderCalloutSignal,
  getCompactBookingStepState,
  getHomepageTrustMetrics,
  getJobPostPhotos,
  resolveActiveWorkspaceMode,
  resolveProviderCoreTab,
  validateBookingStep,
  validatePostJobStep,
  type BookingWizardValidationInput,
  type PostJobWizardValidationInput,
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
  assert.equal(partial.items.find((i) => i.id === 'cin')?.targetTab, 'account');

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

test('resolveActiveWorkspaceMode enforces single active-role navigation rules', () => {
  // Pure provider is always in provider mode
  assert.equal(
    resolveActiveWorkspaceMode({
      effectiveRole: 'provider',
      preferredMode: 'client',
      pathname: '/services',
    }),
    'provider'
  );
  // Pure client is always in client mode
  assert.equal(
    resolveActiveWorkspaceMode({
      effectiveRole: 'client',
      preferredMode: 'provider',
      pathname: '/provider/dashboard',
    }),
    'client'
  );
  // Dual-role ('both') respects route context & preferred mode
  assert.equal(
    resolveActiveWorkspaceMode({
      effectiveRole: 'both',
      preferredMode: 'client',
      pathname: '/provider/dashboard',
    }),
    'provider'
  );
  assert.equal(
    resolveActiveWorkspaceMode({
      effectiveRole: 'both',
      preferredMode: 'provider',
      pathname: '/dashboard',
    }),
    'client'
  );
  assert.equal(
    resolveActiveWorkspaceMode({
      effectiveRole: 'both',
      preferredMode: 'provider',
      pathname: '/profile',
    }),
    'provider'
  );
  assert.equal(
    resolveActiveWorkspaceMode({
      effectiveRole: 'both',
      preferredMode: null,
      pathname: '/',
    }),
    'client'
  );
});

test('getHomepageTrustMetrics avoids unbacked < 25 min SLA and hides raw supply counts under threshold', () => {
  const coldStartFr = getHomepageTrustMetrics({ verifiedProviderCount: 2, lang: 'fr' });
  assert.equal(coldStartFr.length, 4);
  assert.equal(coldStartFr[0].value, '100% CIN Vérifiée');
  assert.equal(coldStartFr[1].value, '12 Métiers');
  assert.equal(coldStartFr[2].value, 'Devis Gratuit en MAD');
  assert.equal(coldStartFr[3].value, 'Paiement après travaux');
  assert.equal(coldStartFr[3].value.includes('25 min'), false);

  const coldStartAr = getHomepageTrustMetrics({ verifiedProviderCount: 2, lang: 'ar' });
  assert.equal(coldStartAr[3].value, 'الدفع بعد الإنجاز');
  assert.equal(coldStartAr[3].value.includes('25'), false);

  // Below credible sample threshold, do NOT promise a response time
  const smallSampleFr = getHomepageTrustMetrics({
    verifiedProviderCount: 100,
    lang: 'fr',
    measuredMedianResponseMinutes: 18,
    measuredResponseSampleCount: CREDIBLE_RESPONSE_SLA_MIN_SAMPLES - 1,
  });
  assert.equal(smallSampleFr[1].value, '12 Métiers');
  assert.equal(smallSampleFr[3].value, 'Paiement après travaux');

  // Once backed by >= 25 real measured confirmations, show measured median
  const measuredFr = getHomepageTrustMetrics({
    verifiedProviderCount: 145,
    lang: 'fr',
    measuredMedianResponseMinutes: 18,
    measuredResponseSampleCount: CREDIBLE_RESPONSE_SLA_MIN_SAMPLES,
  });
  assert.equal(measuredFr[1].value, '145+ Maâlems');
  assert.equal(measuredFr[3].value, 'Réponse ~18 min');
  assert.equal(measuredFr[3].tone, 'amber');

  const measuredAr = getHomepageTrustMetrics({
    verifiedProviderCount: 145,
    lang: 'ar',
    measuredMedianResponseMinutes: 18,
    measuredResponseSampleCount: CREDIBLE_RESPONSE_SLA_MIN_SAMPLES,
  });
  assert.equal(measuredAr[1].value, '+145 معلم');
  assert.equal(measuredAr[3].value, 'استجابة ~18 د');
});

test('formatHeroSosAvailabilityLabel hides small raw provider counts until credible threshold', () => {
  assert.equal(formatHeroSosAvailabilityLabel(0, 'fr'), null);
  assert.equal(formatHeroSosAvailabilityLabel(0, 'ar'), null);

  // Below threshold (1..9): qualitative label with no raw digit leak
  const lowFr = formatHeroSosAvailabilityLabel(2, 'fr');
  assert.equal(lowFr, 'Maâlems disponibles maintenant');
  assert.equal(lowFr?.includes('2'), false);

  const edgeLowFr = formatHeroSosAvailabilityLabel(CREDIBLE_LIVE_SOS_COUNT_THRESHOLD - 1, 'fr');
  assert.equal(edgeLowFr, 'Maâlems disponibles maintenant');

  const lowAr = formatHeroSosAvailabilityLabel(2, 'ar');
  assert.equal(lowAr, 'معلمون متاحون الآن');
  assert.equal(lowAr?.includes('2'), false);

  // At or above threshold (>= 10): exact live count
  assert.equal(
    formatHeroSosAvailabilityLabel(CREDIBLE_LIVE_SOS_COUNT_THRESHOLD, 'fr'),
    `${CREDIBLE_LIVE_SOS_COUNT_THRESHOLD} dispo maintenant`
  );
  assert.equal(
    formatHeroSosAvailabilityLabel(14, 'ar'),
    '14 متاح الآن'
  );
});

test('computeUnifiedProviderOnboarding provides a single source of truth from 0% to 100%', () => {
  const empty = computeUnifiedProviderOnboarding({
    profile: null,
    ownProvider: null,
    activeServiceCount: 0,
    hasAvailabilityConfigured: false,
    hasKycSubmission: false,
  });
  assert.equal(empty.percent, 0);
  assert.equal(empty.completedCount, 0);
  assert.equal(empty.totalCount, 4);
  assert.equal(empty.isComplete, false);
  assert.equal(empty.verificationState, 'unverified');

  const mockProvider = {
    id: 'p-1',
    uid: 'p-1',
    fullNameFr: 'Hassan',
    fullNameAr: 'حسن',
    category: 'Plomberie',
    hourlyRateMAD: 160,
    fixedVisitFeeMAD: 60,
    experienceYears: 5,
    verifiedBadge: false,
    cinVerified: false,
    cinNumberMasked: '',
    isAvailableNow: true,
    ratingAvg: 4.8,
    reviewCount: 4,
    completedJobs: 10,
    phone: '+212661112233',
    bioFr: 'Plombier qualifié.',
    bioAr: 'سباك مؤهل.',
    diplomaFr: 'OFPPT',
    diplomaAr: 'OFPPT',
    skills: ['Plomberie'],
    skillsAr: ['سباكة'],
    portfolioImages: [],
    reviews: [],
    location: { city: 'Casablanca', quartier: 'Maarif', lat: 33.58, lng: -7.63 },
  } as VettedProvider;

  const halfway = computeUnifiedProviderOnboarding({
    profile: null,
    ownProvider: mockProvider,
    activeServiceCount: 2,
    hasAvailabilityConfigured: false,
    hasKycSubmission: true,
  });
  assert.equal(halfway.completedCount, 3);
  assert.equal(halfway.percent, 75);
  assert.equal(halfway.isComplete, false);
  assert.equal(halfway.isCinVerified, false);
  assert.equal(halfway.verificationState, 'pending_review');

  const done = computeUnifiedProviderOnboarding({
    profile: null,
    ownProvider: { ...mockProvider, verifiedBadge: true },
    activeServiceCount: 1,
    hasAvailabilityConfigured: true,
    hasKycSubmission: false,
  });
  assert.equal(done.completedCount, 4);
  assert.equal(done.percent, 100);
  assert.equal(done.isComplete, true);
  assert.equal(done.isCinVerified, true);
  assert.equal(done.verificationState, 'verified');
});

test('resolveProviderCoreTab collapses all 7 provider workspace routes into 4 core tabs', () => {
  assert.equal(resolveProviderCoreTab('jobs'), 'offers');
  assert.equal(resolveProviderCoreTab('missions'), 'offers');
  assert.equal(resolveProviderCoreTab('calendar'), 'calendar');
  assert.equal(resolveProviderCoreTab('card'), 'card');
  assert.equal(resolveProviderCoreTab('services'), 'card');
  assert.equal(resolveProviderCoreTab('verification'), 'card');
  assert.equal(resolveProviderCoreTab('earnings'), 'earnings');
});

test('createDefaultProviderLeadFilters and countAdvancedProviderLeadFilters support smart default filtering', () => {
  const provider = {
    category: 'Électricité' as const,
    location: { city: 'Rabat' as const, quartier: 'Agdal', lat: 34, lng: -6.8 },
  };

  const defaults = createDefaultProviderLeadFilters(provider);
  assert.equal(defaults.category, 'Électricité');
  assert.equal(defaults.city, 'Rabat');
  assert.equal(defaults.urgency, 'ALL');
  assert.equal(countAdvancedProviderLeadFilters(defaults, provider), 0);

  // Toggling Urgent 24h inline chip does not increment advanced drawer count
  assert.equal(
    countAdvancedProviderLeadFilters({ ...defaults, urgency: 'urgent' }, provider),
    0
  );

  // Selecting keyword, quartier, another trade, another city, or non-urgent urgency counts in drawer badge
  assert.equal(
    countAdvancedProviderLeadFilters(
      {
        searchQuery: 'tableau',
        category: 'Plomberie',
        city: 'Casablanca',
        quartier: 'Maarif',
        urgency: 'this_week',
      },
      provider
    ),
    5
  );
});

function makePostJobInput(
  overrides: Partial<PostJobWizardValidationInput> = {}
): PostJobWizardValidationInput {
  return {
    category: 'Plomberie',
    title: 'Fuite tuyau sous évier cuisine',
    description: 'Fuite importante sous le lavabo de la cuisine depuis ce matin.',
    urgency: 'urgent',
    city: 'Casablanca',
    neighborhood: 'Bernoussi',
    budgetMad: 250,
    preferredDate: '2026-12-20',
    todayIso: '2026-12-01',
    preferredTimeSlot: '09:00 - 12:00',
    clientName: 'Salma Berrada',
    clientPhone: '0661223344',
    ...overrides,
  };
}

test('validatePostJobStep validates Steps 1, 2, and 3 independently and normalizes +212 phone', () => {
  // Step 1 fails if title or description is too short, ignoring Step 3 bad phone
  const s1Bad = validatePostJobStep(
    1,
    makePostJobInput({ title: 'Hi', description: 'Court', clientPhone: 'bad' }),
    'fr'
  );
  assert.equal(s1Bad.valid, false);
  assert.ok(s1Bad.errors.title);
  assert.ok(s1Bad.errors.description);
  assert.equal(s1Bad.errors.clientPhone, undefined);

  // Step 1 succeeds even if Step 2 neighborhood is empty
  const s1Ok = validatePostJobStep(1, makePostJobInput({ neighborhood: '' }), 'fr');
  assert.equal(s1Ok.valid, true);

  // Step 2 catches missing neighborhood or past date
  const s2Bad = validatePostJobStep(
    2,
    makePostJobInput({ neighborhood: '', preferredDate: '2026-11-01' }),
    'ar'
  );
  assert.equal(s2Bad.valid, false);
  assert.ok(s2Bad.errors.neighborhood);
  assert.ok(s2Bad.errors.preferredDate);

  // Step 3 validates and normalizes Moroccan phone to +212
  const s3Ok = validatePostJobStep(3, makePostJobInput({ clientPhone: '0661223344' }), 'fr');
  assert.equal(s3Ok.valid, true);
  assert.equal(s3Ok.normalizedPhone, '+212661223344');

  const s3Bad = validatePostJobStep(3, makePostJobInput({ clientPhone: '12345' }), 'fr');
  assert.equal(s3Bad.valid, false);
  assert.ok(s3Bad.errors.clientPhone);
});

test('formatProviderCalloutSignal formats Déplacement dès X DH vs Devis gratuit in FR and AR', () => {
  assert.equal(formatProviderCalloutSignal(50, 'fr'), 'Déplacement dès 50 DH');
  assert.equal(formatProviderCalloutSignal(0, 'fr'), 'Devis gratuit');
  assert.equal(formatProviderCalloutSignal(-10, 'fr'), 'Devis gratuit');

  assert.equal(formatProviderCalloutSignal(50, 'ar'), 'التنقل ابتداءً من 50 د.م.');
  assert.equal(formatProviderCalloutSignal(0, 'ar'), 'معاينة وعرض ثمن مجاني');
});

test('getJobPostPhotos merges legacy problemPhotoUrl and problemPhotoUrls, dedupes, filters unsafe URLs, and caps at 3', () => {
  const photos = getJobPostPhotos({
    problemPhotoUrl: 'https://example.com/1.jpg',
    problemPhotoUrls: [
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
      'javascript:alert(1)',
      'https://example.com/3.jpg',
      'https://example.com/4.jpg',
    ],
  });
  assert.deepEqual(photos, [
    'https://example.com/1.jpg',
    'https://example.com/2.jpg',
    'https://example.com/3.jpg',
  ]);
});



