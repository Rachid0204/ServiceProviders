import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PORTFOLIO_CAPTION_LENGTH,
  MAX_PORTFOLIO_PHOTOS,
  MIN_RECOMMENDED_PORTFOLIO_PHOTOS,
  canAddPortfolioPhotos,
  clampComparisonPercent,
  countPortfolioPhotos,
  deriveCoverPortfolioImages,
  getPortfolioGalleryStats,
  getRemainingPortfolioPhotoSlots,
  reorderCoverPortfolioItem,
  resolveProviderPortfolioGallery,
  sanitizePortfolioGallery,
  type PortfolioGalleryItem,
} from './portfolioGallery.ts';
import { DEFAULT_CATEGORY_IMAGE } from './marketplace.ts';

test('countPortfolioPhotos counts 1 per work photo and 2 per before_after pair', () => {
  const items: PortfolioGalleryItem[] = [
    {
      id: 'ba-1',
      kind: 'before_after',
      imageUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/after1.jpg',
      beforeImageUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/before1.jpg',
      caption: 'Carrelage zellige salon',
    },
    {
      id: 'work-2',
      kind: 'work',
      imageUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/work2.jpg',
    },
    {
      id: 'ba-3',
      kind: 'before_after',
      imageUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/after3.jpg',
      beforeImageUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/before3.jpg',
    },
  ];

  assert.equal(countPortfolioPhotos(items), 5);
  assert.equal(getRemainingPortfolioPhotoSlots(items), 3);
  assert.equal(canAddPortfolioPhotos(items, 3), true);
  assert.equal(canAddPortfolioPhotos(items, 4), false);
});

test('sanitizePortfolioGallery enforces 8-photo cap, strips unsafe URLs, and bounds captions', () => {
  const longCaption = 'A'.repeat(200);
  const raw: Partial<PortfolioGalleryItem>[] = [
    {
      id: 'bad-xss',
      kind: 'work',
      imageUrl: 'javascript:alert(1)',
    },
    {
      id: 'ba-1',
      kind: 'before_after',
      imageUrl: 'https://example.com/1-after.jpg',
      beforeImageUrl: 'https://example.com/1-before.jpg',
      caption: `  ${longCaption}  `,
      quartier: '  Maârif  ',
    },
    {
      id: 'ba-2',
      kind: 'before_after',
      imageUrl: 'https://example.com/2-after.jpg',
      beforeImageUrl: 'https://example.com/2-before.jpg',
    },
    {
      id: 'ba-3',
      kind: 'before_after',
      imageUrl: 'https://example.com/3-after.jpg',
      beforeImageUrl: 'https://example.com/3-before.jpg',
    },
    {
      id: 'work-4',
      kind: 'work',
      imageUrl: 'https://example.com/4-work.jpg',
    },
    // Only 1 photo slot remains (used=7), so a before_after pair downgrades cleanly to work (1 photo -> total=8)
    {
      id: 'ba-5',
      kind: 'before_after',
      imageUrl: 'https://example.com/5-after.jpg',
      beforeImageUrl: 'https://example.com/5-before.jpg',
    },
    // Exceeds 8-photo cap -> dropped
    {
      id: 'work-6',
      kind: 'work',
      imageUrl: 'https://example.com/6-overflow.jpg',
    },
  ];

  const cleaned = sanitizePortfolioGallery(raw);
  assert.equal(countPortfolioPhotos(cleaned), MAX_PORTFOLIO_PHOTOS);
  assert.equal(cleaned.length, 5);
  assert.equal(cleaned[0].caption?.length, MAX_PORTFOLIO_CAPTION_LENGTH);
  assert.equal(cleaned[0].quartier, 'Maârif');
  assert.equal(cleaned[4].id, 'ba-5');
  assert.equal(cleaned[4].kind, 'work');
  assert.equal(cleaned[4].beforeImageUrl, undefined);
});

test('resolveProviderPortfolioGallery upgrades legacy portfolioImages seamlessly', () => {
  const resolved = resolveProviderPortfolioGallery({
    portfolioImages: [
      'https://example.com/job-1.jpg',
      'https://example.com/job-2.jpg',
    ],
    location: {
      lat: 33.58,
      lng: -7.63,
      city: 'Casablanca',
      quartier: 'Bernoussi',
      quartierAr: 'البرنوصي',
    },
  });

  assert.equal(resolved.length, 2);
  assert.equal(resolved[0].kind, 'work');
  assert.equal(resolved[0].quartier, 'Bernoussi');
  assert.equal(resolved[1].imageUrl, 'https://example.com/job-2.jpg');
});

test('deriveCoverPortfolioImages and reorderCoverPortfolioItem keep cover at index 0 with fallback', () => {
  const items: PortfolioGalleryItem[] = [
    { id: 'first', kind: 'work', imageUrl: 'https://example.com/first.jpg' },
    { id: 'second', kind: 'work', imageUrl: 'https://example.com/second.jpg' },
  ];

  const reordered = reorderCoverPortfolioItem(items, 'second');
  assert.equal(reordered[0].id, 'second');
  assert.deepEqual(deriveCoverPortfolioImages(reordered, 'Plomberie'), [
    'https://example.com/second.jpg',
    'https://example.com/first.jpg',
  ]);

  assert.deepEqual(deriveCoverPortfolioImages([], 'Peinture'), [
    DEFAULT_CATEGORY_IMAGE.Peinture,
  ]);
});

test('getPortfolioGalleryStats distinguishes custom 4-8 photo galleries from default stock placeholders', () => {
  const stockOnly = getPortfolioGalleryStats({
    portfolioImages: [DEFAULT_CATEGORY_IMAGE.Plomberie],
    location: {
      lat: 33.58,
      lng: -7.63,
      city: 'Casablanca',
      quartier: 'Maârif',
      quartierAr: 'المعاريف',
    },
  });
  assert.equal(stockOnly.hasCustomPhotos, false);
  assert.equal(stockOnly.meetsRecommendedMin, false);
  assert.equal(stockOnly.beforeAfterCount, 0);

  const richGallery = getPortfolioGalleryStats({
    portfolioImages: ['https://example.com/a1.jpg'],
    portfolioGallery: [
      {
        id: 'ba1',
        kind: 'before_after',
        imageUrl: 'https://example.com/a1.jpg',
        beforeImageUrl: 'https://example.com/b1.jpg',
      },
      {
        id: 'ba2',
        kind: 'before_after',
        imageUrl: 'https://example.com/a2.jpg',
        beforeImageUrl: 'https://example.com/b2.jpg',
      },
    ],
    location: {
      lat: 33.58,
      lng: -7.63,
      city: 'Casablanca',
      quartier: 'Maârif',
      quartierAr: 'المعاريف',
    },
  });
  assert.equal(richGallery.totalPhotos, MIN_RECOMMENDED_PORTFOLIO_PHOTOS);
  assert.equal(richGallery.beforeAfterCount, 2);
  assert.equal(richGallery.hasCustomPhotos, true);
  assert.equal(richGallery.meetsRecommendedMin, true);
});

test('clampComparisonPercent bounds slider values safely between 0 and 100', () => {
  assert.equal(clampComparisonPercent(-25), 0);
  assert.equal(clampComparisonPercent(140), 100);
  assert.equal(clampComparisonPercent(42.6), 43);
  assert.equal(clampComparisonPercent(Number.NaN), 50);
});
