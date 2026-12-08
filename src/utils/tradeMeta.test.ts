import test from 'node:test';
import assert from 'node:assert/strict';
import { SERVICE_CATEGORIES } from './marketplace.ts';
import {
  CREDIBLE_PROVIDER_COUNT_THRESHOLD,
  TRADE_META,
  getTradeShortLabel,
  formatMaalemCount,
  formatProviderResultsLabel,
  shouldShowRawProviderCount,
} from './tradeMeta.ts';

test('TRADE_META covers all 12 service categories with unique icons and non-empty FR/AR labels', () => {
  const icons = new Set();
  for (const cat of SERVICE_CATEGORIES) {
    const meta = TRADE_META[cat];
    assert.ok(meta, `Missing TRADE_META entry for ${cat}`);
    assert.ok(meta.icon, `Missing icon for ${cat}`);
    icons.add(meta.icon);
    assert.ok(getTradeShortLabel(cat, 'fr').length > 0, `Empty FR label for ${cat}`);
    assert.ok(getTradeShortLabel(cat, 'ar').length > 0, `Empty AR label for ${cat}`);
  }
  assert.equal(icons.size, SERVICE_CATEGORIES.length, 'Every service category must have a unique icon');
});

test('shouldShowRawProviderCount enforces minimum credible threshold', () => {
  assert.equal(CREDIBLE_PROVIDER_COUNT_THRESHOLD, 10);
  assert.equal(shouldShowRawProviderCount(0), false);
  assert.equal(shouldShowRawProviderCount(2), false);
  assert.equal(shouldShowRawProviderCount(9), false);
  assert.equal(shouldShowRawProviderCount(10), true);
  assert.equal(shouldShowRawProviderCount(24), true);
  assert.equal(shouldShowRawProviderCount(Number.NaN), false);
});

test('formatMaalemCount formats singular and plural accurately in FR and AR', () => {
  assert.equal(formatMaalemCount(0, 'fr'), '0 Maâlems');
  assert.equal(formatMaalemCount(1, 'fr'), '1 Maâlem');
  assert.equal(formatMaalemCount(8, 'fr'), '8 Maâlems');

  assert.equal(formatMaalemCount(1, 'ar'), 'معلم واحد');
  assert.equal(formatMaalemCount(2, 'ar'), 'معلمان');
  assert.equal(formatMaalemCount(8, 'ar'), '8 معلمين');
  assert.equal(formatMaalemCount(12, 'ar'), '12 معلم');
});

test('formatProviderResultsLabel hides raw counts under 10 and displays exact counts at 10+', () => {
  assert.equal(formatProviderResultsLabel(0, 'fr', false), 'Aucun prestataire disponible');
  assert.equal(formatProviderResultsLabel(0, 'fr', true), 'Aucun prestataire vérifié');
  assert.equal(formatProviderResultsLabel(0, 'ar', false), 'لا يوجد مقدم خدمة متاح');
  assert.equal(formatProviderResultsLabel(0, 'ar', true), 'لا يوجد معلم موثق متاح');

  // Below threshold (1..9): qualitative copy without small raw numbers
  assert.equal(formatProviderResultsLabel(1, 'fr', false), 'Maâlems disponibles');
  assert.equal(formatProviderResultsLabel(2, 'fr', false), 'Maâlems disponibles');
  assert.equal(formatProviderResultsLabel(9, 'fr', true), 'Maâlems vérifiés disponibles');

  assert.equal(formatProviderResultsLabel(1, 'ar', false), 'معلمون متاحون');
  assert.equal(formatProviderResultsLabel(2, 'ar', false), 'معلمون متاحون');
  assert.equal(formatProviderResultsLabel(6, 'ar', true), 'معلمون موثقون متاحون');

  // At or above threshold (>= 10): exact counts
  assert.equal(formatProviderResultsLabel(10, 'fr', false), '10 prestataires disponibles');
  assert.equal(formatProviderResultsLabel(14, 'fr', true), '14 prestataires vérifiés');
  assert.equal(formatProviderResultsLabel(10, 'ar', false), '10 مقدمي خدمة متاحين');
  assert.equal(formatProviderResultsLabel(10, 'ar', true), '10 معلمين موثقين');
  assert.equal(formatProviderResultsLabel(14, 'ar', false), '14 مقدم خدمة متاح');
  assert.equal(formatProviderResultsLabel(14, 'ar', true), '14 معلم موثق');
});
