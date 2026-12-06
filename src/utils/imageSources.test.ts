import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocalWebpUrl } from './imageSources.ts';

test('getLocalWebpUrl resolves .webp paths for local hero and service raster assets', () => {
  assert.equal(
    getLocalWebpUrl('/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg'),
    '/src/assets/images/hero_moroccan_craftsman_1794980476857.webp'
  );
  assert.equal(
    getLocalWebpUrl('/src/assets/images/service_ac_hvac.jpg'),
    '/src/assets/images/service_ac_hvac.webp'
  );
  assert.equal(
    getLocalWebpUrl('/src/assets/images/icons/service_plumbing.png?v=2'),
    '/src/assets/images/icons/service_plumbing.webp?v=2'
  );
  assert.equal(
    getLocalWebpUrl('/src/assets/images/service_painting.JPEG#hero'),
    '/src/assets/images/service_painting.webp#hero'
  );
});

test('getLocalWebpUrl returns null for external URLs, data URIs, SVGs, and already-WebP assets', () => {
  assert.equal(getLocalWebpUrl('https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg'), null);
  assert.equal(getLocalWebpUrl('data:image/jpeg;base64,/9j/4AAQ'), null);
  assert.equal(getLocalWebpUrl('blob:https://example.com/123'), null);
  assert.equal(getLocalWebpUrl('/src/assets/images/icon.svg'), null);
  assert.equal(getLocalWebpUrl('/src/assets/images/service_ac_hvac.webp'), null);
  assert.equal(getLocalWebpUrl(''), null);
  assert.equal(getLocalWebpUrl(undefined), null);
});
