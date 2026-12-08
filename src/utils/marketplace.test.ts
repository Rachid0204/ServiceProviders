import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMoroccanPhone,
  isValidMoroccanPhone,
  formatMadCurrency,
  calculateDistanceKm,
  validateUserProfileInput,
  validateServiceRequestInput,
  filterProviders,
  buildWhatsAppUrl,
  recalculateProviderRating,
  canTransitionBookingStatus,
  getNextPaymentStatus,
  calculateEscrowSplit,
  computeCancellationSettlement,
  generateBookingIds,
  getTodayIsoDate,
  isSafeImageUrl,
  generateJobPostIds,
  validateJobPostInput,
  validateJobProposalInput,
  filterJobPosts,
  type JobPostRecord,
} from './marketplace.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';

test('normalizeMoroccanPhone converts local 06/07 numbers to +212 format', () => {
  assert.equal(normalizeMoroccanPhone('06 61 23 45 67'), '+212661234567');
  assert.equal(normalizeMoroccanPhone('0770-112233'), '+212770112233');
  assert.equal(normalizeMoroccanPhone('00212522987654'), '+212522987654');
  assert.equal(normalizeMoroccanPhone('+212 6 61 23 45 67'), '+212661234567');
});

test('isValidMoroccanPhone enforces +212[5-7]XXXXXXXX pattern', () => {
  assert.equal(isValidMoroccanPhone('+212661234567'), true);
  assert.equal(isValidMoroccanPhone('0661234567'), true);
  assert.equal(isValidMoroccanPhone('+212522334455'), true);
  assert.equal(isValidMoroccanPhone('+33612345678'), false);
  assert.equal(isValidMoroccanPhone('+212412345678'), false);
  assert.equal(isValidMoroccanPhone('12345'), false);
});

test('formatMadCurrency formats DH in French and د.م. in Arabic', () => {
  assert.ok(formatMadCurrency(250, 'fr').endsWith('DH'));
  assert.ok(formatMadCurrency(250, 'ar').endsWith('د.م.'));
});

test('calculateDistanceKm computes accurate Haversine distance in km', () => {
  const distCasa = calculateDistanceKm(33.5883, -7.6325, 33.5952, -7.6584);
  assert.ok(distCasa > 1.5 && distCasa < 4.0);
  const distCasaRabat = calculateDistanceKm(33.5883, -7.6325, 33.9985, -6.8479);
  assert.ok(distCasaRabat > 75 && distCasaRabat < 100);
});

test('buildWhatsAppUrl formats Moroccan phone as 212... without + and encodes localized message with booking reference', () => {
  const frUrl = buildWhatsAppUrl({
    phone: '+212661428910',
    lang: 'fr',
    providerName: 'Maâlem Driss Berrada',
    category: 'Plomberie',
    bookingRef: 'MK-101',
    serviceType: 'Détection de fuites',
  });
  assert.ok(frUrl.startsWith('https://wa.me/212661428910?text='));
  assert.ok(decodeURIComponent(frUrl).includes('MK-101'));
  assert.ok(decodeURIComponent(frUrl).includes('Plomberie'));

  const arUrl = buildWhatsAppUrl({
    phone: '06 62 19 84 33',
    lang: 'ar',
    providerName: 'المعلم الكتاني',
    category: 'الكهرباء',
    bookingRef: 'MK-202',
  });
  assert.ok(arUrl.startsWith('https://wa.me/212662198433?text='));
  assert.ok(decodeURIComponent(arUrl).includes('MK-202'));
  assert.ok(decodeURIComponent(arUrl).includes('مول الخدمة'));
});

test('recalculateProviderRating accurately updates ratingAvg and increments reviewCount', () => {
  const updated1 = recalculateProviderRating(4.8, 4, 5);
  assert.equal(updated1.reviewCount, 5);
  assert.equal(updated1.ratingAvg, 4.8);

  const updated2 = recalculateProviderRating(4.0, 1, 5);
  assert.equal(updated2.reviewCount, 2);
  assert.equal(updated2.ratingAvg, 4.5);
});

test('VETTED_PROVIDERS seeds 8 realistic Moroccan providers across Casablanca, Rabat, and Tangier', () => {
  assert.equal(VETTED_PROVIDERS.length, 8);
  const cities = new Set(VETTED_PROVIDERS.map((p) => p.location.city));
  assert.ok(cities.has('Casablanca'));
  assert.ok(cities.has('Rabat'));
  assert.ok(cities.has('Tangier'));
  for (const p of VETTED_PROVIDERS) {
    assert.ok(p.bioFr.length >= 10);
    assert.ok(p.bioAr.length >= 10);
    assert.ok(p.hourlyRateMAD >= 50);
    assert.ok(p.portfolioImages.length >= 1);
    assert.ok(p.skills.length >= 1);
    assert.ok(typeof p.location.lat === 'number');
    assert.ok(typeof p.location.lng === 'number');
  }
});

test('filterProviders filters by city, category, quartier, price range, availableNowOnly, and sorts by Near Me distance', () => {
  const casaOnly = filterProviders(VETTED_PROVIDERS, {
    city: 'Casablanca',
    category: 'ALL',
    searchQuery: '',
    verifiedOnly: false,
  });
  assert.ok(casaOnly.length >= 3);
  assert.ok(casaOnly.every((p) => p.location.city === 'Casablanca'));

  const availableNow = filterProviders(VETTED_PROVIDERS, {
    city: 'ALL',
    category: 'ALL',
    searchQuery: '',
    verifiedOnly: false,
    availableNowOnly: true,
  });
  assert.ok(availableNow.every((p) => p.isAvailableNow === true));

  const budgetFiltered = filterProviders(VETTED_PROVIDERS, {
    city: 'ALL',
    category: 'ALL',
    searchQuery: '',
    verifiedOnly: false,
    maxHourlyRateMAD: 150,
  });
  assert.ok(budgetFiltered.every((p) => p.hourlyRateMAD <= 150));

  const nearRabat = filterProviders(VETTED_PROVIDERS, {
    city: 'ALL',
    category: 'ALL',
    searchQuery: '',
    verifiedOnly: false,
    userCoords: { lat: 33.9985, lng: -6.8479 },
    nearMeActive: true,
  });
  assert.equal(nearRabat[0].location.city, 'Rabat');
  assert.ok((nearRabat[0].distanceKm ?? 999) <= (nearRabat[nearRabat.length - 1].distanceKm ?? 0));
});

test('validateUserProfileInput supports client, provider, and both (dual-role) accounts', () => {
  const validClient = validateUserProfileInput({
    role: 'client',
    fullName: 'Youssef El Amrani',
    phone: '0661234567',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    languagePref: 'fr',
  });
  assert.equal(validClient.valid, true);
  assert.equal(validClient.normalizedPhone, '+212661234567');

  const validBothRole = validateUserProfileInput({
    role: 'both',
    fullName: 'Sanaa El Idrissi',
    phone: '0666148209',
    city: 'Marrakech',
    neighborhood: 'Guéliz',
    languagePref: 'fr',
    specialty: 'Ménage',
    hourlyRateMad: 120,
    bio: 'Consultante et prestataire certifiée à Marrakech.',
  });
  assert.equal(validBothRole.valid, true);
  assert.equal(validBothRole.normalizedPhone, '+212666148209');

  const invalidBothRate = validateUserProfileInput({
    role: 'both',
    fullName: 'Sanaa El Idrissi',
    phone: '0666148209',
    city: 'Marrakech',
    neighborhood: 'Guéliz',
    languagePref: 'fr',
    hourlyRateMad: 10, // Below 50 MAD threshold
  });
  assert.equal(invalidBothRate.valid, false);
  assert.ok(invalidBothRate.errors.hourlyRateMad);

  const resGood = validateServiceRequestInput(
    {
      clientName: 'Salma Bennani',
      clientPhone: '0662334455',
      serviceType: 'Détection de fuites',
      neighborhood: 'Agdal',
      addressPin: 'Rue Oued Ziz, Imm 14, Appt 5 — Agdal',
      description: 'Réparation urgente chauffe-eau électrique qui fuit dans la cuisine.',
      preferredDate: '2026-11-20',
      preferredTimeSlot: '09:00 - 12:00',
      paymentMethod: 'cash_on_completion',
    },
    'fr'
  );
  assert.equal(resGood.valid, true);
});

test('canTransitionBookingStatus enforces strict sequential transitions and terminal state locks', () => {
  // Provider sequential flow: pending -> accepted -> in_progress -> completed
  assert.equal(canTransitionBookingStatus('pending', 'accepted', 'provider'), true);
  assert.equal(canTransitionBookingStatus('pending', 'cancelled', 'provider'), true);
  assert.equal(canTransitionBookingStatus('pending', 'completed', 'provider'), false);
  assert.equal(canTransitionBookingStatus('pending', 'in_progress', 'provider'), false);
  assert.equal(canTransitionBookingStatus('accepted', 'in_progress', 'provider'), true);
  assert.equal(canTransitionBookingStatus('accepted', 'completed', 'provider'), false);
  assert.equal(canTransitionBookingStatus('in_progress', 'completed', 'provider'), true);
  assert.equal(canTransitionBookingStatus('in_progress', 'completed', 'both'), true);

  // Client transitions: pending/accepted -> cancelled; in_progress -> completed; completed -> reviewed
  assert.equal(canTransitionBookingStatus('pending', 'cancelled', 'client'), true);
  assert.equal(canTransitionBookingStatus('accepted', 'cancelled', 'client'), true);
  assert.equal(canTransitionBookingStatus('in_progress', 'cancelled', 'client'), false);
  assert.equal(canTransitionBookingStatus('accepted', 'completed', 'client'), false);
  assert.equal(canTransitionBookingStatus('pending', 'completed', 'client'), false);
  assert.equal(canTransitionBookingStatus('in_progress', 'completed', 'client'), true);
  assert.equal(canTransitionBookingStatus('completed', 'reviewed', 'client'), true);
  assert.equal(canTransitionBookingStatus('pending', 'reviewed', 'client'), false);

  // Terminal states locked
  assert.equal(canTransitionBookingStatus('reviewed', 'cancelled', 'client'), false);
  assert.equal(canTransitionBookingStatus('cancelled', 'accepted', 'provider'), false);
});

test('getNextPaymentStatus settles COD to paid on completion, keeps CMI escrow held on completion, and auto-refunds CMI escrow on cancellation', () => {
  assert.equal(getNextPaymentStatus('cash_on_completion', 'unpaid_cod', 'completed'), 'paid');
  assert.equal(getNextPaymentStatus('cash_on_completion', 'unpaid_cod', 'in_progress'), 'unpaid_cod');
  assert.equal(getNextPaymentStatus('cmi_escrow', 'escrow_held', 'completed'), 'escrow_held');
  assert.equal(getNextPaymentStatus('cmi_escrow', 'escrow_held', 'cancelled'), 'refunded');
});

test('Phase 1 Math: calculateEscrowSplit computes exact 90% provider payout + 10% platform fee and invariant sum === totalMad', () => {
  // Standard 90/10 escrow release on 260 MAD
  const split260 = calculateEscrowSplit(260, 10, 100);
  assert.equal(split260.totalMad, 260);
  assert.equal(split260.platformFeeMad, 26);
  assert.equal(split260.providerPayoutMad, 234);
  assert.equal(split260.refundedClientMad, 0);
  assert.equal(
    split260.providerPayoutMad + split260.platformFeeMad + split260.refundedClientMad,
    260
  );

  // Standard 90/10 escrow release on 400 MAD
  const split400 = calculateEscrowSplit(400, 10, 100);
  assert.equal(split400.platformFeeMad, 40);
  assert.equal(split400.providerPayoutMad, 360);
  assert.equal(split400.refundedClientMad, 0);

  // 50/50 dispute split on 400 MAD (10% platform fee = 40, remaining 360 split 180 provider / 180 client)
  const dispute400 = calculateEscrowSplit(400, 10, 50);
  assert.equal(dispute400.platformFeeMad, 40);
  assert.equal(dispute400.providerPayoutMad, 180);
  assert.equal(dispute400.refundedClientMad, 180);
  assert.equal(
    dispute400.providerPayoutMad + dispute400.platformFeeMad + dispute400.refundedClientMad,
    400
  );

  // Full 100% client refund
  const fullRefund = calculateEscrowSplit(230, 0, 0);
  assert.equal(fullRefund.platformFeeMad, 0);
  assert.equal(fullRefund.providerPayoutMad, 0);
  assert.equal(fullRefund.refundedClientMad, 230);
});

test('Phase 1 Cancellation Auto-Refund: computeCancellationSettlement automatically refunds 100% of CMI escrow on provider or client cancel', () => {
  const escrowCancel = computeCancellationSettlement(
    {
      paymentMethod: 'cmi_escrow',
      paymentStatus: 'escrow_held',
      estimatedMad: 230,
    },
    'provider',
    'Indisponibilité urgente du Maâlem'
  );
  assert.equal(escrowCancel.status, 'cancelled');
  assert.equal(escrowCancel.paymentStatus, 'refunded');
  assert.equal(escrowCancel.refundedClientMad, 230);
  assert.equal(escrowCancel.providerPayoutMad, 0);
  assert.equal(escrowCancel.platformFeeMad, 0);
  assert.equal(escrowCancel.cancelledBy, 'provider');

  const codCancel = computeCancellationSettlement(
    {
      paymentMethod: 'cash_on_completion',
      paymentStatus: 'unpaid_cod',
      estimatedMad: 230,
    },
    'client',
    'Changement de programme'
  );
  assert.equal(codCancel.status, 'cancelled');
  assert.equal(codCancel.paymentStatus, 'unpaid_cod');
  assert.equal(codCancel.refundedClientMad, 0);

  // Respects autoRefundOnProviderCancel=false for provider cancellations
  const manualReviewCancel = computeCancellationSettlement(
    {
      paymentMethod: 'cmi_escrow',
      paymentStatus: 'escrow_held',
      estimatedMad: 300,
    },
    'provider',
    'Urgence familiale',
    false
  );
  assert.equal(manualReviewCancel.status, 'cancelled');
  assert.equal(manualReviewCancel.paymentStatus, 'escrow_held');
  assert.equal(manualReviewCancel.refundedClientMad, 0);
});

test('Security & Utility Helpers: isSafeImageUrl, generateBookingIds, and getTodayIsoDate', () => {
  assert.equal(isSafeImageUrl('https://firebasestorage.googleapis.com/v0/b/app/o/img.jpg'), true);
  assert.equal(isSafeImageUrl('/src/assets/images/plumber.jpg'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeImageUrl('http://insecure.example.com/a.jpg'), false);
  assert.equal(isSafeImageUrl(''), false);

  const idsA = generateBookingIds();
  const idsB = generateBookingIds();
  assert.match(idsA.bookingId, /^booking-[0-9a-f]{16}$/);
  assert.match(idsA.bookingRef, /^MK-[0-9A-F]{6}$/);
  assert.notEqual(idsA.bookingId, idsB.bookingId);

  const today = getTodayIsoDate();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
});

test('Job Board Helpers: generateJobPostIds, validateJobPostInput, validateJobProposalInput, and filterJobPosts', () => {
  const jIds = generateJobPostIds();
  assert.match(jIds.jobId, /^job-[0-9a-f]{16}$/);
  assert.match(jIds.jobRef, /^JOB-[0-9A-F]{6}$/);

  const validPost = validateJobPostInput(
    {
      clientName: 'Amina Tazi',
      clientPhone: '0661998877',
      title: 'Réparation fuite sous évier cuisine',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      description: 'Le siphon sous l’évier fuit depuis ce matin et doit être remplacé.',
      budgetMad: 350,
      preferredDate: '2026-11-25',
      preferredTimeSlot: '09:00 - 12:00',
    },
    'fr'
  );
  assert.equal(validPost.valid, true);
  assert.equal(validPost.normalizedPhone, '+212661998877');

  const invalidPost = validateJobPostInput(
    {
      clientName: 'A',
      clientPhone: '123',
      title: 'Fix',
      category: 'Invalid',
      city: 'Paris',
      neighborhood: '',
      description: 'Court',
      budgetMad: 10,
      preferredDate: '',
      preferredTimeSlot: 'bad',
    },
    'ar'
  );
  assert.equal(invalidPost.valid, false);
  assert.ok(invalidPost.errors.title);
  assert.ok(invalidPost.errors.budgetMad);

  const validProposal = validateJobProposalInput(
    {
      proposedPriceMad: 300,
      estimatedDuration: 'Demain matin · 2h',
      message: 'Je peux intervenir demain matin avec un siphon neuf de qualité.',
    },
    'fr'
  );
  assert.equal(validProposal.valid, true);

  const sampleJobs: JobPostRecord[] = [
    {
      id: 'job-1',
      jobRef: 'JOB-111111',
      clientId: 'c1',
      clientName: 'Amina',
      clientPhone: '+212661111111',
      title: 'Fuite eau cuisine',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      description: 'Remplacement siphon cuisine urgent.',
      budgetMad: 350,
      urgency: 'flexible',
      preferredDate: '2026-11-28',
      preferredTimeSlot: '09:00 - 12:00',
      status: 'open',
      proposalCount: 0,
      createdAtIso: '2026-11-20',
    },
    {
      id: 'job-2',
      jobRef: 'JOB-222222',
      clientId: 'c2',
      clientName: 'Omar',
      clientPhone: '+212662222222',
      title: 'Panne disjoncteur urgent',
      category: 'Électricité',
      city: 'Rabat',
      neighborhood: 'Agdal',
      description: 'Coupure totale tableau électrique salon.',
      budgetMad: 500,
      urgency: 'urgent',
      preferredDate: '2026-11-22',
      preferredTimeSlot: '14:00 - 17:00',
      status: 'open',
      proposalCount: 2,
      createdAtIso: '2026-11-21',
    },
  ];

  // Urgent jobs always sort first
  const allSorted = filterJobPosts(sampleJobs, {
    category: 'ALL',
    city: 'ALL',
    urgency: 'ALL',
    searchQuery: '',
  });
  assert.equal(allSorted[0].id, 'job-2');

  // Filter by category, city, quartier, and search query (never hiding leads by budget)
  const casaPlumbing = filterJobPosts(sampleJobs, {
    category: 'Plomberie',
    city: 'Casablanca',
    quartier: 'maârif',
    urgency: 'ALL',
    searchQuery: 'cuisine',
  });
  assert.equal(casaPlumbing.length, 1);
  assert.equal(casaPlumbing[0].id, 'job-1');
});

test('Phase 2 Catalog & KYC Helpers: 12 categories, sorting/favorites filter, CIN masking, and service pricing model validation', async () => {
  const {
    SERVICE_CATEGORIES,
    CATEGORY_SUGGESTED_SKILLS,
    maskMoroccanCin,
    validateProviderServiceInput,
  } = await import('./marketplace.ts');

  assert.equal(SERVICE_CATEGORIES.length, 12);
  for (const cat of SERVICE_CATEGORIES) {
    assert.ok(
      Array.isArray(CATEGORY_SUGGESTED_SKILLS[cat]) && CATEGORY_SUGGESTED_SKILLS[cat].length >= 3,
      `Missing suggested skills for ${cat}`
    );
  }

  // Price sorting & favorites filtering
  const byPriceAsc = filterProviders(VETTED_PROVIDERS, {
    city: 'ALL',
    category: 'ALL',
    searchQuery: '',
    verifiedOnly: false,
    sortBy: 'price_asc',
  });
  assert.ok(byPriceAsc[0].hourlyRateMAD <= byPriceAsc[byPriceAsc.length - 1].hourlyRateMAD);

  const favOnly = filterProviders(VETTED_PROVIDERS, {
    city: 'ALL',
    category: 'ALL',
    searchQuery: '',
    verifiedOnly: false,
    favoritesOnly: true,
    favoriteIds: [VETTED_PROVIDERS[0].id],
  });
  assert.equal(favOnly.length, 1);
  assert.equal(favOnly[0].id, VETTED_PROVIDERS[0].id);

  // CIN masking never leaves middle digits exposed
  assert.equal(maskMoroccanCin('bk 123456'), 'BK-••••56');

  // Service pricing model validation (quote_required allows 0; fixed rejects < 30 MAD)
  const validQuote = validateProviderServiceInput(
    {
      titleFr: 'Rénovation complète salle de bain',
      descriptionFr: 'Diagnostic sur place et devis détaillé carrelage et sanitaires.',
      category: 'Maçonnerie',
      pricingModel: 'quote_required',
      priceMad: 0,
      calloutFeeMad: 80,
      estimatedDurationMinutes: 120,
    },
    'fr'
  );
  assert.equal(validQuote.valid, true);

  const invalidFixed = validateProviderServiceInput(
    {
      titleFr: 'OK',
      descriptionFr: 'Court',
      category: 'Plomberie',
      pricingModel: 'fixed',
      priceMad: 10,
      calloutFeeMad: 0,
      estimatedDurationMinutes: 5,
    },
    'fr'
  );
  assert.equal(invalidFixed.valid, false);
  assert.ok(invalidFixed.errors.titleFr);
  assert.ok(invalidFixed.errors.priceMad);
  assert.ok(invalidFixed.errors.estimatedDurationMinutes);
});

test('Phase 3 Quotations, Anti-Double-Booking & Weekly Availability Calendar Helpers', async () => {
  const {
    computeQuotationTotals,
    isQuotationExpired,
    buildScheduleLockId,
    hasScheduleConflict,
    createDefaultWeeklySchedule,
    isProviderSlotAvailable,
  } = await import('./marketplace.ts');

  // Itemized quotation math invariant
  const q = computeQuotationTotals(250, 120);
  assert.equal(q.laborCostMad, 250);
  assert.equal(q.materialsCostMad, 120);
  assert.equal(q.totalMad, 370);

  // Expiration boundary
  assert.equal(isQuotationExpired('2026-11-20', '2026-11-22'), true);
  assert.equal(isQuotationExpired('2026-11-22', '2026-11-22'), false);
  assert.equal(isQuotationExpired('2026-11-29', '2026-11-22'), false);
  assert.equal(isQuotationExpired(undefined, '2026-11-22'), false);

  // Deterministic anti-double-booking schedule lock ID
  assert.equal(
    buildScheduleLockId('prov-1', '2026-11-25', '09:00 - 12:00'),
    'prov-1_20261125_09001200'
  );

  // Active conflict detection ignores cancelled/completed bookings
  const existing = [
    {
      providerId: 'prov-1',
      preferredDate: '2026-11-25',
      preferredTimeSlot: '09:00 - 12:00' as const,
      status: 'accepted' as const,
    },
    {
      providerId: 'prov-1',
      preferredDate: '2026-11-25',
      preferredTimeSlot: '14:00 - 17:00' as const,
      status: 'cancelled' as const,
    },
  ];
  assert.equal(
    hasScheduleConflict(existing, {
      providerId: 'prov-1',
      preferredDate: '2026-11-25',
      preferredTimeSlot: '09:00 - 12:00',
    }),
    true
  );
  assert.equal(
    hasScheduleConflict(existing, {
      providerId: 'prov-1',
      preferredDate: '2026-11-25',
      preferredTimeSlot: '14:00 - 17:00',
    }),
    false
  );

  // Weekly availability schedule evaluation (2026-11-22 is Sunday, 2026-11-23 is Monday)
  const schedule = createDefaultWeeklySchedule('prov-1');
  schedule.blockedDates = ['2026-11-24'];
  assert.equal(isProviderSlotAvailable(schedule, '2026-11-23', '09:00 - 12:00'), true);
  assert.equal(isProviderSlotAvailable(schedule, '2026-11-23', '18:00 - 20:00'), false);
  assert.equal(isProviderSlotAvailable(schedule, '2026-11-22', '09:00 - 12:00'), false); // Sunday off
  assert.equal(isProviderSlotAvailable(schedule, '2026-11-24', '09:00 - 12:00'), false); // Blocked date
});

test('Phase 4 Messaging & Notifications Helpers: unread tracking, default preferences, and safe deep-link sanitization', async () => {
  const {
    createDefaultNotificationPreferences,
    isConversationUnreadForUser,
    sanitizeNotificationLinkPath,
  } = await import('./marketplace.ts');

  // Default notification preferences keep marketing opt-out by default (Law 09-08)
  const prefs = createDefaultNotificationPreferences('user-42');
  assert.equal(prefs.uid, 'user-42');
  assert.equal(prefs.inAppEnabled, true);
  assert.equal(prefs.bookingUpdates, true);
  assert.equal(prefs.marketingUpdates, false);

  // Conversation unread logic
  const meta = {
    bookingId: 'bk-1',
    clientId: 'client-1',
    providerId: 'prov-1',
    lastMessageText: 'Bonjour, je suis en route',
    lastSenderId: 'prov-1',
    lastMessageAtMs: 2000,
    clientLastReadAtMs: 1000,
    providerLastReadAtMs: 2000,
  };
  assert.equal(isConversationUnreadForUser(meta, 'client-1'), true);
  assert.equal(isConversationUnreadForUser(meta, 'prov-1'), false);
  assert.equal(isConversationUnreadForUser({ ...meta, clientLastReadAtMs: 2500 }, 'client-1'), false);
  assert.equal(isConversationUnreadForUser(null, 'client-1'), false);

  // Deep-link sanitization prevents external / protocol-relative redirects
  assert.equal(sanitizeNotificationLinkPath('/messages/bk-1'), '/messages/bk-1');
  assert.equal(sanitizeNotificationLinkPath('https://evil.example/phish'), '/dashboard');
  assert.equal(sanitizeNotificationLinkPath('//evil.example'), '/dashboard');
  assert.equal(sanitizeNotificationLinkPath(undefined), '/dashboard');
});

test('Phase 5 Payments Adapter (0% Default Commission), Bilingual Receipts & Structured Disputes Helpers', async () => {
  const { DEFAULT_SYSTEM_SETTINGS } = await import('./systemSettings.ts');
  const {
    getActivePaymentGateways,
    buildPaymentIdempotencyKey,
    computeInvoiceBreakdown,
    buildBookingReceiptHtml,
  } = await import('./paymentsAdapter.ts');
  const { canTransitionDisputeStatus, validateDisputeInput } = await import('./marketplace.ts');

  // 0% default commission at launch (Spec §11)
  assert.equal(DEFAULT_SYSTEM_SETTINGS.platformFeePct, 0);

  // Only Cash on Completion is live in browser; online gateways require server webhooks
  const activeGateways = getActivePaymentGateways();
  assert.equal(activeGateways.length, 1);
  assert.equal(activeGateways[0].id, 'cash_on_completion');

  // Idempotency key & invoice math
  assert.equal(
    buildPaymentIdempotencyKey('bk-900', 'cmi_card', 'capture'),
    'pay_bk-900_cmi_card_capture'
  );
  const zeroFeeInvoice = computeInvoiceBreakdown(
    { bookingRef: 'MK-900', estimatedMad: 450 },
    DEFAULT_SYSTEM_SETTINGS.platformFeePct
  );
  assert.equal(zeroFeeInvoice.platformFeeMad, 0);
  assert.equal(zeroFeeInvoice.providerNetMad, 450);

  const receiptHtml = buildBookingReceiptHtml(
    {
      id: 'bk-900',
      bookingRef: 'MK-900',
      clientId: 'c-1',
      clientName: 'Salma <script>alert(1)</script>',
      clientPhone: '+212661234567',
      providerId: 'p-1',
      providerName: 'Maâlem Driss',
      providerPhone: '+212661428910',
      category: 'Plomberie',
      serviceType: 'Fuite',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      addressPin: 'Rue Normandie',
      description: 'Test receipt',
      preferredDate: '2026-11-23',
      preferredTimeSlot: '09:00 - 12:00',
      paymentMethod: 'cash_on_completion',
      paymentStatus: 'paid',
      estimatedMad: 450,
      status: 'completed',
      createdAtIso: '2026-11-23',
    },
    'ar',
    0
  );
  assert.ok(receiptHtml.includes('dir="rtl"'));
  assert.ok(receiptHtml.includes('INV-MK-900'));
  assert.ok(!receiptHtml.includes('<script>'));

  // Disputes workflow & validation
  assert.equal(canTransitionDisputeStatus('open', 'under_review'), true);
  assert.equal(canTransitionDisputeStatus('closed', 'open'), false);
  assert.equal(
    validateDisputeInput(
      {
        bookingId: 'bk-900',
        reason: 'quality_issue',
        description: 'Fuite non réparée après intervention du plombier.',
      },
      'fr'
    ).valid,
    true
  );
  assert.equal(
    validateDisputeInput({ bookingId: 'bk-900', reason: 'quality_issue', description: 'court' }, 'fr')
      .valid,
    false
  );
});

test('AUD-001: computeProviderEarningsBreakdown excludes COD earnings from platform-held withdrawable balance and prevents duplicate pending withdrawals', async () => {
  const { computeProviderEarningsBreakdown } = await import('./marketplace.ts');

  // Completed COD bookings must increase cashCollectedDirectlyMad and NEVER platformHeldWithdrawableMad
  const codBreakdown = computeProviderEarningsBreakdown({
    bookings: [
      {
        paymentMethod: 'cash_on_completion',
        paymentStatus: 'paid',
        estimatedMad: 1500,
      },
      {
        paymentMethod: 'cash_on_completion',
        paymentStatus: 'unpaid_cod',
        estimatedMad: 800,
      },
    ],
    withdrawals: [],
    platformFeePct: 0,
    minWithdrawalMad: 200,
  });

  assert.equal(codBreakdown.cashCollectedDirectlyMad, 1500);
  assert.equal(codBreakdown.platformHeldWithdrawableMad, 0);
  assert.equal(codBreakdown.canRequestWithdrawal, false);

  // Even if legacy cmi_escrow records exist, while cmiEscrowEnabled is false (default), platformHeldWithdrawableMad stays 0
  const disabledEscrowBreakdown = computeProviderEarningsBreakdown({
    bookings: [
      {
        paymentMethod: 'cmi_escrow',
        paymentStatus: 'paid',
        estimatedMad: 2000,
        providerPayoutMad: 1800,
      },
    ],
    withdrawals: [],
    platformFeePct: 10,
    minWithdrawalMad: 200,
    cmiEscrowEnabled: false,
  });

  assert.equal(disabledEscrowBreakdown.platformHeldWithdrawableMad, 0);
  assert.equal(disabledEscrowBreakdown.canRequestWithdrawal, false);

  // When a pending withdrawal already exists, canRequestWithdrawal is false
  const pendingWithdrawalBreakdown = computeProviderEarningsBreakdown({
    bookings: [
      {
        paymentMethod: 'cmi_escrow',
        paymentStatus: 'paid',
        estimatedMad: 2000,
        providerPayoutMad: 1800,
      },
    ],
    withdrawals: [{ amountMad: 500, status: 'pending' }],
    platformFeePct: 10,
    minWithdrawalMad: 200,
    cmiEscrowEnabled: true,
  });

  assert.equal(pendingWithdrawalBreakdown.hasPendingWithdrawal, true);
  assert.equal(pendingWithdrawalBreakdown.platformHeldWithdrawableMad, 1300);
  assert.equal(pendingWithdrawalBreakdown.canRequestWithdrawal, false);
});

test('AUD-006 & AUD-010: parseProviderAvailabilitySnapshot normalizes provider availability and buildWhatsAppUrl never returns fake fallback phone numbers', async () => {
  const {
    parseProviderAvailabilitySnapshot,
    isProviderSlotAvailable,
    buildWhatsAppUrl,
  } = await import('./marketplace.ts');

  // AUD-006: parseProviderAvailabilitySnapshot falls back to defaults and preserves blockedDates & custom day toggles;
  // missing availability document (null) defaults to available on valid date + standard timeSlot and rejects invalid date/slot.
  assert.equal(parseProviderAvailabilitySnapshot('prov-1', null), null);
  assert.equal(isProviderSlotAvailable(null, '2026-11-23', '09:00 - 12:00'), true);
  assert.equal(isProviderSlotAvailable(null, 'invalid-date', '09:00 - 12:00'), false);
  const parsedSchedule = parseProviderAvailabilitySnapshot('prov-1', {
    blockedDates: ['2026-11-30'],
    acceptsUrgentSameDay: false,
    days: {
      mon: { enabled: false, slots: ['09:00 - 12:00'] },
      tue: { enabled: true, slots: ['14:00 - 17:00'] },
    },
  });
  assert.ok(parsedSchedule);
  assert.equal(parsedSchedule.acceptsUrgentSameDay, false);
  // 2026-11-23 is Monday (disabled in custom schedule)
  assert.equal(isProviderSlotAvailable(parsedSchedule, '2026-11-23', '09:00 - 12:00'), false);
  // 2026-11-24 is Tuesday (only 14:00 - 17:00 enabled)
  assert.equal(isProviderSlotAvailable(parsedSchedule, '2026-11-24', '09:00 - 12:00'), false);
  assert.equal(isProviderSlotAvailable(parsedSchedule, '2026-11-24', '14:00 - 17:00'), true);
  // 2026-11-30 is Monday and also in blockedDates
  assert.equal(isProviderSlotAvailable(parsedSchedule, '2026-11-30', '14:00 - 17:00'), false);

  // AUD-010: buildWhatsAppUrl returns empty string when phone is empty or invalid (never 212661000000)
  assert.equal(
    buildWhatsAppUrl({ phone: '', lang: 'fr', providerName: 'Karim', category: 'Plomberie' }),
    ''
  );
  assert.equal(
    buildWhatsAppUrl({ phone: '   ', lang: 'fr', providerName: 'Karim', category: 'Plomberie' }),
    ''
  );
  assert.equal(
    buildWhatsAppUrl({ phone: '123', lang: 'fr', providerName: 'Karim', category: 'Plomberie' }),
    ''
  );
  const validWa = buildWhatsAppUrl({
    phone: '0661234567',
    lang: 'fr',
    providerName: 'Karim',
    category: 'Plomberie',
  });
  assert.ok(validWa.startsWith('https://wa.me/212661234567?text='));
  assert.ok(!validWa.includes('212661000000'));
});

test('AUD-013 & AUD-016: selectCompetingPendingProposals isolates competing pending quotes and maskMoroccanPhone hides raw middle digits', async () => {
  const { selectCompetingPendingProposals, maskMoroccanPhone } = await import('./marketplace.ts');

  // AUD-013: only competing pending proposals are selected for auto-rejection
  const competing = selectCompetingPendingProposals(
    [
      { id: 'prov-winner', providerId: 'prov-winner', status: 'pending' },
      { id: 'prov-b', providerId: 'prov-b', status: 'pending' },
      { id: 'prov-c', status: 'pending' },
      { id: 'prov-withdrawn', providerId: 'prov-withdrawn', status: 'withdrawn' },
      { id: 'prov-rejected', providerId: 'prov-rejected', status: 'rejected' },
      { id: 'prov-accepted', providerId: 'prov-accepted', status: 'accepted' },
    ],
    'prov-winner'
  );
  assert.deepEqual(
    competing.map((p) => p.id),
    ['prov-b', 'prov-c']
  );

  // AUD-016: maskMoroccanPhone hides middle 6 digits and returns '' for empty/invalid inputs
  assert.equal(maskMoroccanPhone('+212661428910'), '+212 6•• ••• •10');
  assert.equal(maskMoroccanPhone('06 61 42 89 10'), '+212 6•• ••• •10');
  assert.equal(maskMoroccanPhone('+212700112233'), '+212 7•• ••• •33');
  assert.equal(maskMoroccanPhone('+212522987654'), '+212 5•• ••• •54');
  assert.equal(maskMoroccanPhone('+212661428910').includes('614289'), false);
  assert.equal(maskMoroccanPhone(''), '');
  assert.equal(maskMoroccanPhone('   '), '');
  assert.equal(maskMoroccanPhone('+33612345678'), '');
  assert.equal(maskMoroccanPhone('12345'), '');
});

test('Quote acceptance payload builder: buildAcceptedProposalBookingPayload normalizes phones, clamps dates/descriptions, and falls back to multi-photo problemPhotoUrls', async () => {
  const { buildAcceptedProposalBookingPayload } = await import('./marketplace.ts');

  const longDesc = 'A'.repeat(750);
  const bundle = buildAcceptedProposalBookingPayload({
    bookingRef: 'MK-ABC123',
    clientId: 'client-uid-1',
    job: {
      jobRef: 'JOB-123456',
      clientName: '  RM rachid  ',
      clientPhone: '06 61 98 30 45',
      title: 'Fuite sous évier cuisine',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      description: longDesc,
      preferredDate: '2026-12-09T10:30:00.000Z',
      preferredTimeSlot: '09:00 - 12:00',
      problemPhotoUrl: 'javascript:alert(1)',
      problemPhotoUrls: [
        'https://firebasestorage.googleapis.com/v0/b/app/o/photo1.jpg?alt=media',
        'https://firebasestorage.googleapis.com/v0/b/app/o/photo2.jpg?alt=media',
      ],
    },
    proposal: {
      providerId: 'dTv70e5j9BZOeoqgvP3sbrDWUMl1',
      providerName: 'Rachid',
      providerPhone: '0661983045',
      proposedPriceMad: 400.4,
      estimatedDuration: 'Disponible sous 24h · ~2h',
    },
  });

  assert.equal(bundle.bookingFields.clientName, 'RM rachid');
  assert.equal(bundle.bookingFields.clientPhone, '+212661983045');
  assert.equal(bundle.bookingFields.providerPhone, '+212661983045');
  assert.equal(bundle.bookingFields.estimatedMad, 400);
  assert.equal(Number.isInteger(bundle.bookingFields.estimatedMad), true);
  assert.equal(bundle.preferredDate, '2026-12-09');
  assert.equal(bundle.bookingFields.preferredDate, '2026-12-09');
  assert.ok(bundle.preferredDate.length <= 16);
  assert.ok(bundle.bookingFields.description.length <= 600);
  assert.ok(bundle.bookingFields.description.length >= 10);
  assert.equal(
    bundle.bookingFields.problemPhotoUrl,
    'https://firebasestorage.googleapis.com/v0/b/app/o/photo1.jpg?alt=media'
  );
  assert.equal(bundle.bookingFields.paymentMethod, 'cash_on_completion');
  assert.equal(bundle.bookingFields.paymentStatus, 'unpaid_cod');
  assert.equal(bundle.bookingFields.status, 'pending');
  assert.equal(bundle.assignedProviderName, 'Rachid');

  // When all photo URLs are unsafe, problemPhotoUrl is omitted completely
  const noPhotoBundle = buildAcceptedProposalBookingPayload({
    bookingRef: 'MK-DEF456',
    clientId: 'client-uid-1',
    job: {
      jobRef: 'JOB-654321',
      clientName: 'A',
      clientPhone: '+212661234567',
      title: 'Fix',
      category: 'Électricité',
      city: 'Rabat',
      neighborhood: 'X',
      description: 'Short',
      preferredDate: '2026-12-10',
      preferredTimeSlot: '14:00 - 17:00',
      problemPhotoUrl: 'http://insecure.example/x.jpg',
      problemPhotoUrls: ['data:text/html,<svg/>'],
    },
    proposal: {
      providerId: 'prov-2',
      providerName: 'M',
      providerPhone: '+212661111111',
      proposedPriceMad: 25,
      estimatedDuration: '1h',
    },
  });
  assert.equal('problemPhotoUrl' in noPhotoBundle.bookingFields, false);
  assert.equal(noPhotoBundle.bookingFields.clientName, 'Client');
  assert.equal(noPhotoBundle.bookingFields.providerName, 'Maâlem');
  assert.equal(noPhotoBundle.bookingFields.neighborhood, 'Centre');
  assert.equal(noPhotoBundle.bookingFields.estimatedMad, 50);
  assert.ok(noPhotoBundle.bookingFields.description.length >= 10);
});


