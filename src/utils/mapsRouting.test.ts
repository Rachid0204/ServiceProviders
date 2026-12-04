import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRouteRequestKey,
  formatRouteDistance,
  formatRouteDuration,
  isQuotaExceededError,
  resolveRouteOrigin,
  serializeRouteEndpoint,
} from './mapsRouting';

test('serializeRouteEndpoint produces stable primitive strings for coordinates and addresses', () => {
  assert.equal(serializeRouteEndpoint({ lat: 33.5731123, lng: -7.5898456 }), '33.573112,-7.589846');
  assert.equal(serializeRouteEndpoint('  Maârif, Casablanca  '), 'Maârif, Casablanca');
  assert.equal(serializeRouteEndpoint(null), '');
});

test('buildRouteRequestKey generates deterministic cache keys and handles empty endpoints', () => {
  const key = buildRouteRequestKey(
    { lat: 33.5731, lng: -7.5898 },
    { lat: 33.59, lng: -7.62 },
    'DRIVING'
  );
  assert.equal(key, '33.573100,-7.589800->33.590000,-7.620000:DRIVING');
  assert.equal(buildRouteRequestKey(null, { lat: 33.59, lng: -7.62 }, 'WALKING'), '');
});

test('formatRouteDistance formats meters and kilometers in French and Arabic', () => {
  assert.equal(formatRouteDistance(750, 'fr'), '750 m');
  assert.equal(formatRouteDistance(750, 'ar'), '750 م');
  assert.equal(formatRouteDistance(4320, 'fr'), '4,3 km');
  assert.equal(formatRouteDistance(4320, 'ar'), '4.3 كم');
  assert.equal(formatRouteDistance(18400, 'fr'), '18 km');
});

test('formatRouteDuration formats minutes and hours in French and Arabic', () => {
  assert.equal(formatRouteDuration(14 * 60000, 'fr'), '14 min');
  assert.equal(formatRouteDuration(14 * 60000, 'ar'), '14 دقيقة');
  assert.equal(formatRouteDuration(75 * 60000, 'fr'), '1 h 15 min');
  assert.equal(formatRouteDuration(75 * 60000, 'ar'), '1 س 15 د');
});

test('isQuotaExceededError flags quota errors without false positives on zero results', () => {
  assert.equal(isQuotaExceededError(new Error('RESOURCE_EXHAUSTED: daily quota')), true);
  assert.equal(isQuotaExceededError({ status: 'OVER_QUERY_LIMIT' }), true);
  assert.equal(isQuotaExceededError(new Error('HTTP 429 Too Many Requests')), true);
  assert.equal(isQuotaExceededError(new Error('ZERO_RESULTS')), false);
  assert.equal(isQuotaExceededError(new Error('Network offline')), false);
});

test('resolveRouteOrigin prefers live GPS coordinates and falls back to Moroccan city center', () => {
  const gps = resolveRouteOrigin(
    { lat: 33.581, lng: -7.632, label: 'Maârif' },
    'Casablanca',
    'fr'
  );
  assert.equal(gps.isGps, true);
  assert.equal(gps.label, 'Maârif');
  assert.deepEqual(gps.coords, { lat: 33.581, lng: -7.632 });

  const fallback = resolveRouteOrigin(null, 'Rabat', 'fr');
  assert.equal(fallback.isGps, false);
  assert.equal(fallback.label, 'Centre-ville de Rabat');
  assert.equal(fallback.coords.lat, 34.0209);
});
