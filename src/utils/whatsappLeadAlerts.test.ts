import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeadAlertDocId,
  buildProviderJobQuotePath,
  buildProviderJobQuoteUrl,
  buildWhatsAppLeadAlertDeeplink,
  buildWhatsAppLeadAlertMessage,
  isNeighborhoodMatch,
  matchProvidersForJobAlert,
  normalizeNeighborhoodText,
  sanitizeAppOrigin,
  validateLeadAlertDispatchPayload,
} from './whatsappLeadAlerts.ts';
import type { VettedProvider } from './marketplace.ts';

function makeProvider(overrides: Partial<VettedProvider> & { uid: string }): VettedProvider {
  return {
    id: overrides.uid,
    fullNameFr: 'Maâlem Karim',
    fullNameAr: 'المعلم كريم',
    category: 'Plomberie',
    bioFr: 'Plombier professionnel certifié.',
    bioAr: 'سباك محترف ومعتمد.',
    hourlyRateMAD: 150,
    fixedVisitFeeMAD: 60,
    experienceYears: 8,
    completedJobs: 40,
    skills: ['Plomberie'],
    skillsAr: ['السباكة'],
    portfolioImages: ['https://example.com/p.jpg'],
    ratingAvg: 4.8,
    reviewCount: 12,
    isAvailableNow: true,
    verifiedBadge: true,
    cinVerified: true,
    cinNumberMasked: 'BK ••••89',
    diplomaFr: 'OFPPT Génie Sanitaire',
    diplomaAr: 'دبلوم التكوين المهني',
    whatsappAlertsOptIn: true,
    phone: '+212661234567',
    location: {
      city: 'Casablanca',
      quartier: 'Maârif',
      lat: 33.5883,
      lng: -7.6325,
    },
    reviews: [],
    ...overrides,
  };
}

test('normalizeNeighborhoodText and isNeighborhoodMatch handle French accents, stop-words, and Arabic names', () => {
  assert.equal(normalizeNeighborhoodText('  Maârif-Extension  '), 'maarif extension');
  assert.equal(isNeighborhoodMatch('Maârif', 'maarif'), true);
  assert.equal(isNeighborhoodMatch('Quartier Bernoussi', 'Sidi Bernoussi'), true);
  assert.equal(isNeighborhoodMatch('Hay Riad', 'Riad Rabat'), true);
  assert.equal(isNeighborhoodMatch('المعاريف', 'حي المعاريف'), true);
  assert.equal(isNeighborhoodMatch('Anfa', 'Bernoussi'), false);
  assert.equal(isNeighborhoodMatch('Quartier El', 'Hay El'), false);
});

test('buildLeadAlertDocId, quote path/URL builders, and origin sanitization prevent unsafe URLs', () => {
  assert.equal(buildLeadAlertDocId('job-123', 'prov_99'), 'job-123_prov_99');
  assert.equal(buildProviderJobQuotePath('job_abc'), '/provider/jobs?jobId=job_abc&quote=1');
  assert.equal(buildProviderJobQuotePath('job_abc', false), '/provider/jobs?jobId=job_abc');
  assert.equal(buildProviderJobQuotePath('!!!'), '/provider/jobs');

  assert.equal(sanitizeAppOrigin('https://moul-lkhedma.ma/foo'), 'https://moul-lkhedma.ma');
  assert.equal(sanitizeAppOrigin('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(sanitizeAppOrigin('javascript:alert(1)'), 'https://moul-lkhedma.ma');
  assert.equal(sanitizeAppOrigin('http://evil.example.com'), 'https://moul-lkhedma.ma');

  assert.equal(
    buildProviderJobQuoteUrl('https://app.moul-lkhedma.ma', 'job_77', true),
    'https://app.moul-lkhedma.ma/provider/jobs?jobId=job_77&quote=1'
  );
});

test('matchProvidersForJobAlert filters opted-out/self/wrong-trade pros and prioritizes neighborhood matches', () => {
  const providers: VettedProvider[] = [
    // Self (client posting own job) -> excluded
    makeProvider({ uid: 'client-1', location: { city: 'Casablanca', quartier: 'Bernoussi', lat: 33.6, lng: -7.5 } }),
    // Opted out -> excluded
    makeProvider({
      uid: 'prov-opted-out',
      whatsappAlertsOptIn: false,
      location: { city: 'Casablanca', quartier: 'Bernoussi', lat: 33.6, lng: -7.5 },
    }),
    // Wrong trade -> excluded
    makeProvider({
      uid: 'prov-elec',
      category: 'Électricité',
      location: { city: 'Casablanca', quartier: 'Bernoussi', lat: 33.6, lng: -7.5 },
    }),
    // Wrong city -> excluded
    makeProvider({
      uid: 'prov-rabat',
      location: { city: 'Rabat', quartier: 'Agdal', lat: 34.0, lng: -6.8 },
    }),
    // Same city, different neighborhood (high rating) -> city match
    makeProvider({
      uid: 'prov-city-top',
      fullNameFr: 'Maâlem Omar',
      ratingAvg: 5.0,
      isAvailableNow: true,
      verifiedBadge: true,
      location: { city: 'Casablanca', quartier: 'Anfa', lat: 33.59, lng: -7.65 },
    }),
    // Same neighborhood, busy -> ranks ahead of city match
    makeProvider({
      uid: 'prov-hood-busy',
      fullNameFr: 'Maâlem Hassan',
      ratingAvg: 4.5,
      isAvailableNow: false,
      verifiedBadge: true,
      location: { city: 'Casablanca', quartier: 'Sidi Bernoussi', lat: 33.61, lng: -7.5 },
    }),
    // Same neighborhood, available now -> ranks #1
    makeProvider({
      uid: 'prov-hood-now',
      fullNameFr: 'Maâlem Youssef',
      ratingAvg: 4.9,
      isAvailableNow: true,
      verifiedBadge: true,
      phone: '0661998877',
      location: { city: 'Casablanca', quartier: 'Bernoussi', lat: 33.61, lng: -7.5 },
    }),
  ];

  const matched = matchProvidersForJobAlert({
    job: {
      clientId: 'client-1',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Quartier Bernoussi',
    },
    providers,
  });

  assert.equal(matched.length, 3);
  assert.equal(matched[0].providerId, 'prov-hood-now');
  assert.equal(matched[0].matchScope, 'neighborhood');
  assert.equal(matched[0].phone, '+212661998877');
  assert.equal(matched[1].providerId, 'prov-hood-busy');
  assert.equal(matched[1].matchScope, 'neighborhood');
  assert.equal(matched[2].providerId, 'prov-city-top');
  assert.equal(matched[2].matchScope, 'city');
});

test('buildWhatsAppLeadAlertMessage generates bilingual FR/AR alerts with direct quote URL and wa.me deeplink', () => {
  const quoteUrl = 'https://app.moul-lkhedma.ma/provider/jobs?jobId=job-42&quote=1';

  const frMsg = buildWhatsAppLeadAlertMessage({
    providerName: 'Hassan',
    jobRef: 'JOB-1042',
    title: 'Fuite sous évier cuisine',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Bernoussi',
    budgetMad: 350,
    urgency: 'urgent',
    preferredDate: '2026-12-03',
    preferredTimeSlot: '09:00 - 12:00',
    photoCount: 2,
    quoteUrl,
    matchScope: 'neighborhood',
    lang: 'fr',
  });

  assert.ok(frMsg.includes('Bonjour Maâlem Hassan'));
  assert.ok(frMsg.includes('dans votre quartier : Casablanca – Bernoussi'));
  assert.ok(frMsg.includes('350 DH'));
  assert.ok(frMsg.includes('2 photo(s) jointe(s)'));
  assert.ok(frMsg.includes(quoteUrl));

  const arMsg = buildWhatsAppLeadAlertMessage({
    providerName: 'حسن',
    jobRef: 'JOB-1042',
    title: 'تسرب ماء تحت المغسلة',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'البرنوصي',
    budgetMad: 350,
    urgency: 'urgent',
    preferredDate: '2026-12-03',
    preferredTimeSlot: '09:00 - 12:00',
    photoCount: 1,
    quoteUrl,
    matchScope: 'neighborhood',
    lang: 'ar',
  });

  assert.ok(arMsg.includes('السلام عليكم معلم حسن'));
  assert.ok(arMsg.includes('في حيك: الدار البيضاء – البرنوصي'));
  assert.ok(arMsg.includes('350 د.م.'));
  assert.ok(arMsg.includes('1 صورة مرفقة'));
  assert.ok(arMsg.includes(quoteUrl));

  const waUrl = buildWhatsAppLeadAlertDeeplink('0661234567', frMsg);
  assert.ok(waUrl.startsWith('https://wa.me/212661234567?text='));
  assert.ok(decodeURIComponent(waUrl).includes(quoteUrl));
  assert.equal(buildWhatsAppLeadAlertDeeplink('invalid', frMsg), '');
});

test('validateLeadAlertDispatchPayload enforces strict schema, recipient cap, and Moroccan phone numbers', () => {
  const validPayload = {
    jobId: 'job_2026_abc',
    jobRef: 'JOB-8821',
    title: 'Réparation tableau électrique',
    category: 'Électricité',
    city: 'Rabat',
    neighborhood: 'Agdal',
    budgetMad: 450,
    urgency: 'urgent',
    preferredDate: '2026-12-04',
    preferredTimeSlot: '09:00 - 12:00',
    photoCount: 2,
    lang: 'fr',
    recipients: [
      {
        providerId: 'prov_1',
        providerName: 'Maâlem Youssef',
        phone: '0661112233',
        matchScope: 'neighborhood',
      },
    ],
  };

  const ok = validateLeadAlertDispatchPayload(validPayload);
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.data.recipients[0].phone, '+212661112233');
  }

  // Rejects bad phone
  const badPhone = validateLeadAlertDispatchPayload({
    ...validPayload,
    recipients: [{ ...validPayload.recipients[0], phone: '+33612345678' }],
  });
  assert.equal(badPhone.valid, false);

  // Rejects duplicate recipients
  const dupRecipients = validateLeadAlertDispatchPayload({
    ...validPayload,
    recipients: [validPayload.recipients[0], validPayload.recipients[0]],
  });
  assert.equal(dupRecipients.valid, false);

  // Rejects empty recipients
  const noRecipients = validateLeadAlertDispatchPayload({
    ...validPayload,
    recipients: [],
  });
  assert.equal(noRecipients.valid, false);

  // Rejects invalid jobId (path traversal / injection)
  const badJobId = validateLeadAlertDispatchPayload({
    ...validPayload,
    jobId: '../admin',
  });
  assert.equal(badJobId.valid, false);
});

test('matchProvidersForJobAlert with urgency=urgent prioritizes Disponible maintenant pros across city and tags SOS Express Lane', () => {
  const providers: VettedProvider[] = [
    makeProvider({
      uid: 'prov-maarif-offline',
      fullNameFr: 'Maâlem Offline Maârif',
      isAvailableNow: false,
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.5883, lng: -7.6325 },
      serviceNeighborhoods: ['Maârif'],
    }),
    makeProvider({
      uid: 'prov-anfa-online',
      fullNameFr: 'Maâlem Online Anfa',
      isAvailableNow: true,
      location: { city: 'Casablanca', quartier: 'Anfa', lat: 33.595, lng: -7.66 },
      serviceNeighborhoods: ['Anfa'],
    }),
  ];

  const matched = matchProvidersForJobAlert({
    job: {
      clientId: 'client-sos',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      urgency: 'urgent',
    },
    providers,
  });

  assert.equal(matched.length, 2);
  // Available-now artisan in same city goes strictly first in SOS Express Lane
  assert.equal(matched[0].providerId, 'prov-anfa-online');
  assert.equal(matched[0].isAvailableNow, true);
  assert.equal(matched[0].expressLane, true);
  assert.equal(matched[1].providerId, 'prov-maarif-offline');
  assert.equal(matched[1].expressLane, false);

  const sosFr = buildWhatsAppLeadAlertMessage({
    providerName: 'Anfa',
    jobRef: 'JOB-SOS-1',
    title: 'Fuite eau urgente',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    budgetMad: 300,
    urgency: 'urgent',
    preferredDate: '2026-12-04',
    preferredTimeSlot: '09:00 - 12:00',
    photoCount: 0,
    quoteUrl: 'https://app.moul-lkhedma.ma/provider/jobs?jobId=job-sos&quote=1',
    matchScope: 'city',
    lang: 'fr',
    expressLane: true,
  });
  assert.ok(sosFr.includes('SOS Dépannage (24h) · Priorité Disponible maintenant'));
});

