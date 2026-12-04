import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countSosAvailableProviders,
  findSosAvailableProviders,
  isSosExpressJobForProvider,
  prioritizeSosLeadsForProvider,
} from './sosExpressLane.ts';
import type { JobPostRecord, MoroccanCity, VettedProvider } from './marketplace.ts';

function makeLocation(city: MoroccanCity, quartier: string) {
  return { city, quartier, lat: 33.5883, lng: -7.6325 };
}

function makeProvider(overrides: Partial<VettedProvider>): VettedProvider {
  return {
    id: 'prov-1',
    uid: 'prov-1',
    fullNameFr: 'Maâlem Hassan',
    fullNameAr: 'المعلم حسن',
    category: 'Plomberie',
    city: 'Casablanca',
    location: makeLocation('Casablanca', 'Maârif'),
    phone: '+212661234567',
    whatsapp: '+212661234567',
    hourlyRateMAD: 150,
    responseMinutes: 25,
    yearsExperience: 8,
    ratingAvg: 4.8,
    reviewsCount: 14,
    completedJobsCount: 30,
    isAvailableNow: true,
    verifiedBadge: true,
    cinVerified: true,
    bioFr: 'Plombier expérimenté.',
    bioAr: 'سباك محترف.',
    avatarUrl: '',
    galleryUrls: [],
    services: [],
    ...overrides,
  } as VettedProvider;
}

function makeJob(overrides: Partial<JobPostRecord>): JobPostRecord {
  return {
    id: 'job-1',
    jobRef: 'MLK-1001',
    clientId: 'client-1',
    clientName: 'Salma Benali',
    clientPhone: '+212661000111',
    title: 'Fuite sous évier cuisine',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Fuite importante sous le siphon.',
    budgetMad: 300,
    urgency: 'urgent',
    preferredDate: '2026-12-04',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 0,
    createdAtIso: '2026-12-04T08:00:00.000Z',
    ...overrides,
  } as JobPostRecord;
}

test('findSosAvailableProviders filters strictly by isAvailableNow, city, and category and ranks neighborhood + fastest first', () => {
  const providers: VettedProvider[] = [
    makeProvider({
      id: 'offline-maarif',
      uid: 'offline-maarif',
      fullNameFr: 'Offline Maârif',
      isAvailableNow: false,
      location: makeLocation('Casablanca', 'Maârif'),
      responseMinutes: 10,
    }),
    makeProvider({
      id: 'online-anfa-fast',
      uid: 'online-anfa-fast',
      fullNameFr: 'Online Anfa',
      isAvailableNow: true,
      location: makeLocation('Casablanca', 'Anfa'),
      serviceNeighborhoods: ['Anfa'],
      responseMinutes: 15,
      ratingAvg: 4.9,
    }),
    makeProvider({
      id: 'online-maarif-verified',
      uid: 'online-maarif-verified',
      fullNameFr: 'Online Maârif Verified',
      isAvailableNow: true,
      verifiedBadge: true,
      location: makeLocation('Casablanca', 'Maârif'),
      serviceNeighborhoods: ['Maârif', 'Gauthier'],
      responseMinutes: 20,
      ratingAvg: 4.7,
    }),
    makeProvider({
      id: 'online-casa-elec',
      uid: 'online-casa-elec',
      fullNameFr: 'Online Électricien Casa',
      category: 'Électricité',
      isAvailableNow: true,
      location: makeLocation('Casablanca', 'Maârif'),
      responseMinutes: 12,
    }),
    makeProvider({
      id: 'online-rabat-plomb',
      uid: 'online-rabat-plomb',
      fullNameFr: 'Online Plombier Rabat',
      category: 'Plomberie',
      isAvailableNow: true,
      location: makeLocation('Rabat', 'Agdal'),
      responseMinutes: 10,
    }),
  ];

  const result = findSosAvailableProviders({
    providers,
    city: 'Casablanca',
    category: 'Plomberie',
    neighborhood: 'Maârif',
    excludeUid: 'client-self',
  });

  assert.equal(result.availableInCityTrade.length, 2);
  assert.equal(result.availableInCityTrade[0].id, 'online-maarif-verified');
  assert.equal(result.availableInCityTrade[1].id, 'online-anfa-fast');
  assert.equal(result.availableInNeighborhoodCount, 1);
  assert.equal(result.availableInCityAnyTradeCount, 3);
  assert.equal(result.fastestResponseMinutes, 15);
});

test('findSosAvailableProviders excludes current user UID and handles empty city cleanly', () => {
  const providers = [
    makeProvider({
      id: 'self-uid',
      uid: 'self-uid',
      isAvailableNow: true,
      location: makeLocation('Agadir', 'Talborjt'),
    }),
  ];

  const excluded = findSosAvailableProviders({
    providers,
    city: 'Agadir',
    category: 'Plomberie',
    excludeUid: 'self-uid',
  });
  assert.equal(excluded.availableInCityTrade.length, 0);
  assert.equal(excluded.fastestResponseMinutes, null);
  assert.equal(excluded.previewProviders.length, 0);
});

test('findSosAvailableProviders returns null fastestResponseMinutes when online providers have no measured responseMinutes', () => {
  const providers = [
    makeProvider({
      id: 'no-sla-1',
      uid: 'no-sla-1',
      isAvailableNow: true,
      responseMinutes: undefined,
      location: makeLocation('Casablanca', 'Maârif'),
    }),
    makeProvider({
      id: 'no-sla-2',
      uid: 'no-sla-2',
      isAvailableNow: true,
      responseMinutes: 0,
      location: makeLocation('Casablanca', 'Anfa'),
    }),
  ];

  const result = findSosAvailableProviders({
    providers,
    city: 'Casablanca',
    category: 'Plomberie',
  });
  assert.equal(result.availableInCityTrade.length, 2);
  assert.equal(result.fastestResponseMinutes, null);
});

test('countSosAvailableProviders counts online providers by city and trade', () => {
  const providers = [
    makeProvider({ id: 'p1', isAvailableNow: true, category: 'Plomberie', location: makeLocation('Casablanca', 'Maârif') }),
    makeProvider({ id: 'p2', isAvailableNow: false, category: 'Plomberie', location: makeLocation('Casablanca', 'Anfa') }),
    makeProvider({ id: 'p3', isAvailableNow: true, category: 'Électricité', location: makeLocation('Casablanca', 'Anfa') }),
    makeProvider({ id: 'p4', isAvailableNow: true, category: 'Plomberie', location: makeLocation('Rabat', 'Agdal') }),
  ];

  assert.equal(countSosAvailableProviders(providers, 'ALL', 'ALL'), 3);
  assert.equal(countSosAvailableProviders(providers, 'Casablanca', 'ALL'), 2);
  assert.equal(countSosAvailableProviders(providers, 'Casablanca', 'Plomberie'), 1);
  assert.equal(countSosAvailableProviders(providers, 'Fes', 'ALL'), 0);
});

test('prioritizeSosLeadsForProvider pins Urgent 24h same-city leads when Disponible maintenant is ON', () => {
  const onlinePlumber = makeProvider({
    isAvailableNow: true,
    category: 'Plomberie',
    location: makeLocation('Casablanca', 'Maârif'),
  });
  const offlinePlumber = makeProvider({
    isAvailableNow: false,
    category: 'Plomberie',
    location: makeLocation('Casablanca', 'Maârif'),
  });

  const jobs = [
    makeJob({ id: 'planned-casa', urgency: 'flexible', city: 'Casablanca', category: 'Plomberie' }),
    makeJob({ id: 'urgent-rabat', urgency: 'urgent', city: 'Rabat', category: 'Plomberie' }),
    makeJob({ id: 'urgent-casa-elec', urgency: 'urgent', city: 'Casablanca', category: 'Électricité' }),
    makeJob({ id: 'urgent-casa-plomb', urgency: 'urgent', city: 'Casablanca', category: 'Plomberie' }),
  ];

  const prioritizedOnline = prioritizeSosLeadsForProvider(jobs, onlinePlumber);
  assert.deepEqual(
    prioritizedOnline.sortedJobs.map((j) => j.id),
    ['urgent-casa-plomb', 'urgent-casa-elec', 'planned-casa', 'urgent-rabat']
  );
  assert.equal(prioritizedOnline.urgentInCityCount, 2);
  assert.equal(prioritizedOnline.urgentMatchingTradeInCityCount, 1);

  assert.equal(isSosExpressJobForProvider(jobs[3], onlinePlumber), true);
  assert.equal(isSosExpressJobForProvider(jobs[0], onlinePlumber), false);
  assert.equal(isSosExpressJobForProvider(jobs[3], offlinePlumber), false);

  const prioritizedOffline = prioritizeSosLeadsForProvider(jobs, offlinePlumber);
  assert.deepEqual(
    prioritizedOffline.sortedJobs.map((j) => j.id),
    ['planned-casa', 'urgent-rabat', 'urgent-casa-elec', 'urgent-casa-plomb']
  );
  assert.equal(prioritizedOffline.urgentInCityCount, 2);
});
