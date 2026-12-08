import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSupportWhatsAppUrl,
  getSupportStatusLabel,
  simplifySupportStatus,
} from './supportHelpers.ts';

test('simplifySupportStatus collapses multi-stage arbitration states into open or resolved', () => {
  assert.equal(simplifySupportStatus('open'), 'open');
  assert.equal(simplifySupportStatus('under_review'), 'open');
  assert.equal(simplifySupportStatus('waiting_for_client'), 'open');
  assert.equal(simplifySupportStatus('waiting_for_provider'), 'open');
  assert.equal(simplifySupportStatus('resolved'), 'resolved');
  assert.equal(simplifySupportStatus('closed'), 'resolved');

  assert.equal(getSupportStatusLabel('waiting_for_client', 'fr'), 'En attente');
  assert.equal(getSupportStatusLabel('resolved', 'fr'), 'Traité');
  assert.equal(getSupportStatusLabel('under_review', 'ar'), 'قيد المتابعة');
  assert.equal(getSupportStatusLabel('closed', 'ar'), 'تمت المعالجة');
});

test('buildSupportWhatsAppUrl generates pre-filled FR and AR wa.me links with booking ID and agreement ref', () => {
  const frUrl = buildSupportWhatsAppUrl({
    supportPhone: '06 61 23 45 67',
    lang: 'fr',
    userName: 'Karim Tazi',
    issueSummary: 'Retard sur rendez-vous',
    booking: {
      id: 'booking-1',
      bookingRef: 'MK-7042',
      serviceType: 'Plomberie',
      preferredDate: '2026-12-06',
      providerName: 'Maâlem Hassan',
      quoteAgreement: {
        agreementRef: 'AGR-MK-7042',
      },
    },
  });

  assert.ok(frUrl.startsWith('https://wa.me/212661234567?text='));
  const decodedFr = decodeURIComponent(frUrl.split('?text=')[1]);
  assert.ok(decodedFr.includes('#MK-7042'));
  assert.ok(decodedFr.includes('Plomberie'));
  assert.ok(decodedFr.includes('#AGR-MK-7042'));
  assert.ok(decodedFr.includes('Karim Tazi'));

  // Empty / unconfigured support phone must return '' (no fake +212600000000 fallback)
  const emptyUrl = buildSupportWhatsAppUrl({
    supportPhone: '',
    lang: 'ar',
    bookingRefFallback: 'MK-9910',
  });
  assert.equal(emptyUrl, '');

  const arUrl = buildSupportWhatsAppUrl({
    supportPhone: '+212661998877',
    lang: 'ar',
    bookingRefFallback: 'MK-9910',
  });
  assert.ok(arUrl.startsWith('https://wa.me/212661998877?text='));
  const decodedAr = decodeURIComponent(arUrl.split('?text=')[1]);
  assert.ok(decodedAr.includes('#MK-9910'));
  assert.ok(decodedAr.includes('فريق دعم مول الخدمة'));
});
