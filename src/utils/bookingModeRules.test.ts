import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_QUOTES_PER_JOB_POST,
  canProviderSubmitQuoteToJob,
  getDirectBookableCatalogServices,
  getJobQuoteCapStatus,
  isServiceDirectBookable,
  resolveProviderServiceCtaMode,
} from './bookingModeRules.ts';
import type { ProviderServiceItem } from './marketplace.ts';

function makeService(overrides: Partial<ProviderServiceItem> = {}): ProviderServiceItem {
  return {
    id: 'srv-1',
    providerId: 'prov-1',
    category: 'Plomberie',
    titleFr: 'Débouchage évier',
    titleAr: 'تسليك الحوض',
    descriptionFr: 'Intervention rapide',
    descriptionAr: 'تدخل سريع',
    pricingModel: 'fixed',
    priceMad: 250,
    calloutFeeMad: 50,
    estimatedDurationMinutes: 60,
    isActive: true,
    createdAtIso: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

test('MAX_QUOTES_PER_JOB_POST is harmonized at 3 quotes per request', () => {
  assert.equal(MAX_QUOTES_PER_JOB_POST, 3);
});

test('isServiceDirectBookable allows fixed and hourly services with positive MAD price and blocks quote_required', () => {
  assert.equal(isServiceDirectBookable({ pricingModel: 'fixed', priceMad: 200 }), true);
  assert.equal(isServiceDirectBookable({ pricingModel: 'hourly', priceMad: 120 }), true);
  assert.equal(isServiceDirectBookable({ pricingModel: 'quote_required', priceMad: 0 }), false);
  assert.equal(isServiceDirectBookable({ pricingModel: 'quote_required', priceMad: 500 }), false);
  assert.equal(isServiceDirectBookable({ pricingModel: 'fixed', priceMad: 0 }), false);
  assert.equal(isServiceDirectBookable({ pricingModel: 'fixed', priceMad: -50 }), false);
  assert.equal(isServiceDirectBookable(null), false);
  assert.equal(isServiceDirectBookable(undefined), false);
});

test('resolveProviderServiceCtaMode routes priced services to direct_booking and quote_required to quote_request', () => {
  assert.equal(
    resolveProviderServiceCtaMode({ pricingModel: 'fixed', priceMad: 180 }),
    'direct_booking'
  );
  assert.equal(
    resolveProviderServiceCtaMode({ pricingModel: 'hourly', priceMad: 90 }),
    'direct_booking'
  );
  assert.equal(
    resolveProviderServiceCtaMode({ pricingModel: 'quote_required', priceMad: 0 }),
    'quote_request'
  );
});

test('getDirectBookableCatalogServices keeps only active fixed/hourly catalog items', () => {
  const list: ProviderServiceItem[] = [
    makeService({ id: 'fixed-active', pricingModel: 'fixed', priceMad: 250, isActive: true }),
    makeService({ id: 'hourly-active', pricingModel: 'hourly', priceMad: 100, isActive: true }),
    makeService({ id: 'quote-active', pricingModel: 'quote_required', priceMad: 0, isActive: true }),
    makeService({ id: 'fixed-inactive', pricingModel: 'fixed', priceMad: 200, isActive: false }),
  ];

  const direct = getDirectBookableCatalogServices(list);
  assert.deepEqual(
    direct.map((s) => s.id),
    ['fixed-active', 'hourly-active']
  );
});

test('getJobQuoteCapStatus computes received count, remaining slots, and full flag accurately', () => {
  assert.deepEqual(getJobQuoteCapStatus(0), {
    receivedCount: 0,
    maxQuotes: 3,
    remainingSlots: 3,
    isFull: false,
  });
  assert.deepEqual(getJobQuoteCapStatus(2), {
    receivedCount: 2,
    maxQuotes: 3,
    remainingSlots: 1,
    isFull: false,
  });
  assert.deepEqual(getJobQuoteCapStatus(3), {
    receivedCount: 3,
    maxQuotes: 3,
    remainingSlots: 0,
    isFull: true,
  });
  // Clamps overflow legacy counts safely
  assert.deepEqual(getJobQuoteCapStatus(5), {
    receivedCount: 5,
    maxQuotes: 3,
    remainingSlots: 0,
    isFull: true,
  });
  assert.deepEqual(getJobQuoteCapStatus(undefined), {
    receivedCount: 0,
    maxQuotes: 3,
    remainingSlots: 3,
    isFull: false,
  });
});

test('canProviderSubmitQuoteToJob caps distinct artisans at 3 while allowing existing proposers to revise', () => {
  assert.deepEqual(
    canProviderSubmitQuoteToJob({
      jobStatus: 'open',
      proposalCount: 2,
      hasExistingProposal: false,
    }),
    { allowed: true }
  );

  // 4th distinct artisan is blocked at cap
  assert.deepEqual(
    canProviderSubmitQuoteToJob({
      jobStatus: 'open',
      proposalCount: 3,
      hasExistingProposal: false,
    }),
    { allowed: false, reason: 'quote_cap_reached' }
  );

  // Existing proposer may revise quote in place even when cap is reached
  assert.deepEqual(
    canProviderSubmitQuoteToJob({
      jobStatus: 'open',
      proposalCount: 3,
      hasExistingProposal: true,
    }),
    { allowed: true }
  );

  // Assigned or cancelled job blocks all quotes
  assert.deepEqual(
    canProviderSubmitQuoteToJob({
      jobStatus: 'assigned',
      proposalCount: 1,
      hasExistingProposal: true,
    }),
    { allowed: false, reason: 'job_closed' }
  );
  assert.deepEqual(
    canProviderSubmitQuoteToJob({
      jobStatus: 'cancelled',
      proposalCount: 0,
      hasExistingProposal: false,
    }),
    { allowed: false, reason: 'job_closed' }
  );
});
