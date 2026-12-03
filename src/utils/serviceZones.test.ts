import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProviderServiceZoneMatch,
  formatProviderServiceZonesSummary,
  getLocalizedNeighborhoodName,
  hasConfiguredServiceZones,
  resolveNeighborhoodCoords,
  sanitizeServiceNeighborhoods,
  sanitizeServiceRadiusKm,
} from './serviceZones.ts';
import { filterProviders, type VettedProvider } from './marketplace.ts';
import { matchProvidersForJobAlert } from './whatsappLeadAlerts.ts';

function makeProvider(overrides: Partial<VettedProvider> = {}): VettedProvider {
  return {
    uid: 'maalem-bernoussi',
    id: 'maalem-bernoussi',
    fullNameFr: 'Maâlem Hassan Bernoussi',
    fullNameAr: 'المعلم حسن البرنوصي',
    category: 'Plomberie',
    bioFr: 'Plombier sanitaire basé à Sidi Bernoussi, Casablanca.',
    bioAr: 'معلم سباكة بسيدي البرنوصي الدار البيضاء.',
    hourlyRateMAD: 150,
    fixedVisitFeeMAD: 60,
    experienceYears: 10,
    skills: ['Fuites eau', 'Chauffe-eau'],
    skillsAr: ['إصلاح التسربات'],
    portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
    ratingAvg: 4.9,
    reviewCount: 28,
    isAvailableNow: true,
    verifiedBadge: true,
    cinVerified: true,
    cinNumberMasked: 'BK••••11',
    diplomaFr: 'OFPPT Casablanca',
    diplomaAr: 'التكوين المهني',
    completedJobs: 112,
    responseMinutes: 20,
    phone: '+212661112233',
    whatsappAlertsOptIn: true,
    location: {
      lat: 33.6119,
      lng: -7.4981,
      city: 'Casablanca',
      quartier: 'Bernoussi',
      quartierAr: 'سيدي البرنوصي',
    },
    reviews: [],
    ...overrides,
  };
}

test('Bernoussi plumber with 3 nearby neighborhoods & 6 km radius matches Aïn Sebaâ but excludes cross-town Aïn Diab', () => {
  const plumber = makeProvider({
    serviceNeighborhoods: ['Bernoussi', 'Aïn Sebaâ', 'Sidi Moumen'],
    serviceRadiusKm: 6,
  });

  const nearbyMatch = evaluateProviderServiceZoneMatch(plumber, 'Casablanca', 'Aïn Sebaâ');
  assert.equal(nearbyMatch.matches, true);
  assert.equal(nearbyMatch.reason, 'selected_neighborhood');
  assert.ok(nearbyMatch.distanceKm !== null && nearbyMatch.distanceKm < 5);

  const farCrossTown = evaluateProviderServiceZoneMatch(plumber, 'Casablanca', 'Aïn Diab');
  assert.equal(farCrossTown.matches, false);
  assert.equal(farCrossTown.reason, 'outside_zone');
  assert.ok(farCrossTown.distanceKm !== null && farCrossTown.distanceKm > 12);
});

test('WhatsApp lead-alert matching excludes Bernoussi plumber from Aïn Diab job and alerts local Aïn Diab plumber instead', () => {
  const bernoussiPlumber = makeProvider({
    uid: 'p-bernoussi',
    id: 'p-bernoussi',
    serviceNeighborhoods: ['Bernoussi', 'Aïn Sebaâ', 'Sidi Moumen'],
    serviceRadiusKm: 6,
  });
  const anfaPlumber = makeProvider({
    uid: 'p-anfa',
    id: 'p-anfa',
    fullNameFr: 'Maâlem Karim Anfa',
    phone: '+212661998877',
    serviceNeighborhoods: ['Anfa', 'Aïn Diab', 'Bourgogne'],
    serviceRadiusKm: 8,
    location: {
      lat: 33.5936,
      lng: -7.6584,
      city: 'Casablanca',
      quartier: 'Anfa',
    },
  });

  const ainDiabMatched = matchProvidersForJobAlert({
    job: {
      clientId: 'client-1',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Aïn Diab',
    },
    providers: [bernoussiPlumber, anfaPlumber],
  });

  assert.equal(ainDiabMatched.length, 1);
  assert.equal(ainDiabMatched[0].providerId, 'p-anfa');
  assert.equal(ainDiabMatched[0].matchScope, 'neighborhood');

  const ainSebaaMatched = matchProvidersForJobAlert({
    job: {
      clientId: 'client-2',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Ain Sebaa',
    },
    providers: [bernoussiPlumber, anfaPlumber],
  });

  assert.equal(ainSebaaMatched.length, 1);
  assert.equal(ainSebaaMatched[0].providerId, 'p-bernoussi');
  assert.equal(ainSebaaMatched[0].zoneMatchReason, 'selected_neighborhood');
});

test('km radius matching allows nearby neighborhoods within radius even if not explicitly clicked', () => {
  const maarifPlumber = makeProvider({
    uid: 'p-maarif',
    id: 'p-maarif',
    serviceNeighborhoods: ['Maârif'],
    serviceRadiusKm: 5,
    location: {
      lat: 33.5824,
      lng: -7.6327,
      city: 'Casablanca',
      quartier: 'Maârif',
    },
  });

  const gauthier = evaluateProviderServiceZoneMatch(maarifPlumber, 'Casablanca', 'Gauthier');
  assert.equal(gauthier.matches, true);
  assert.equal(gauthier.reason, 'within_radius');
  assert.ok(gauthier.distanceKm !== null && gauthier.distanceKm <= 2);

  const bernoussi = evaluateProviderServiceZoneMatch(maarifPlumber, 'Casablanca', 'Bernoussi');
  assert.equal(bernoussi.matches, false);
  assert.equal(bernoussi.reason, 'outside_zone');
});

test('legacy provider without configured zones or radius keeps backward-compatible city fallback', () => {
  const legacy = makeProvider({
    serviceNeighborhoods: undefined,
    serviceRadiusKm: undefined,
  });
  assert.equal(hasConfiguredServiceZones(legacy), false);
  const res = evaluateProviderServiceZoneMatch(legacy, 'Casablanca', 'Aïn Diab');
  assert.equal(res.matches, true);
  assert.equal(res.reason, 'city_fallback');
});

test('sanitizeServiceNeighborhoods enforces 5-item cap, trims, and deduplicates accents', () => {
  const cleaned = sanitizeServiceNeighborhoods([
    '  Maârif ',
    'maarif',
    'Gauthier',
    'Racine',
    'Bourgogne',
    'Anfa',
    'Aïn Diab',
    'x',
  ]);
  assert.deepEqual(cleaned, ['Maârif', 'Gauthier', 'Racine', 'Bourgogne', 'Anfa']);
  assert.equal(sanitizeServiceRadiusKm(0), undefined);
  assert.equal(sanitizeServiceRadiusKm(80), undefined);
  assert.equal(sanitizeServiceRadiusKm(8.4), 8);
});

test('filterProviders matches client quartier query against provider.serviceNeighborhoods', () => {
  const plumber = makeProvider({
    serviceNeighborhoods: ['Bernoussi', 'Aïn Sebaâ', 'Sidi Moumen'],
    serviceRadiusKm: 6,
  });

  const found = filterProviders([plumber], {
    searchQuery: '',
    category: 'ALL',
    city: 'Casablanca',
    quartier: 'Ain Sebaa',
    verifiedOnly: false,
  });
  assert.equal(found.length, 1);

  const notFound = filterProviders([plumber], {
    searchQuery: '',
    category: 'ALL',
    city: 'Casablanca',
    quartier: 'Ain Diab',
    verifiedOnly: false,
  });
  assert.equal(notFound.length, 0);
});

test('localized Moroccan neighborhood labels & summary work cleanly in FR and AR', () => {
  assert.ok(resolveNeighborhoodCoords('Casablanca', 'Bernoussi') !== null);
  assert.equal(getLocalizedNeighborhoodName('Casablanca', 'Bernoussi', 'ar'), 'سيدي البرنوصي');

  const plumber = makeProvider({
    serviceNeighborhoods: ['Bernoussi', 'Aïn Sebaâ', 'Sidi Moumen'],
    serviceRadiusKm: 6,
  });
  assert.equal(
    formatProviderServiceZonesSummary(plumber, 'fr', 2),
    'Bernoussi, Aïn Sebaâ +1 · ≤ 6 km'
  );
  assert.equal(
    formatProviderServiceZonesSummary(plumber, 'ar', 2),
    'سيدي البرنوصي، عين السبع +1 · ≤ 6 كلم'
  );
});
