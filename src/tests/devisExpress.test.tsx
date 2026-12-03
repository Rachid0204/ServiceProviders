import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TRANSLATIONS } from '../i18n/translations';
import { ToastProvider } from '../components/ToastProvider';
import { ProviderLeadsTab } from '../components/dashboards/ProviderLeadsTab';
import { ClientJobsTab } from '../components/dashboards/ClientJobsTab';
import { BookingDetailModal } from '../components/BookingLifecycleModals';
import { DisputesPage } from '../pages/disputes/DisputesPage';
import { AdminDisputesModerationSection } from '../components/admin/AdminDisputesModerationSection';
import type {
  BookingRecord,
  DisputeRecord,
  JobPostRecord,
  JobProposalRecord,
  QuoteAgreementRecord,
  VettedProvider,
} from '../utils/marketplace';
import {
  buildDevisExpressSummaryMessage,
  buildQuoteAgreementRecord,
} from '../utils/devisExpress';
import { getTodayIsoDate } from '../utils/marketplace';

const mockProposalList: JobProposalRecord[] = [];

vi.mock('../hooks/useJobPosts', () => ({
  useJobProposalsForClient: () => ({
    proposals: mockProposalList,
    loading: false,
  }),
}));

const mockMarketplaceState = {
  lang: 'fr' as 'fr' | 'ar',
  t: TRANSLATIONS.fr,
  isAr: false,
  firebaseUser: { uid: 'client-1', email: 'salma@example.com' },
  bookings: [] as BookingRecord[],
  disputes: [] as DisputeRecord[],
  openDispute: vi.fn().mockResolvedValue('disp-1'),
};

vi.mock('../app/providers/MarketplaceContext', () => ({
  useMarketplace: () => mockMarketplaceState,
}));

const todayIso = getTodayIsoDate();

const sampleProvider: VettedProvider = {
  uid: 'prov-1',
  id: 'prov-1',
  fullNameFr: 'Maâlem Youssef El Fassi',
  fullNameAr: 'المعلم يوسف الفاسي',
  category: 'Plomberie',
  phone: '+212661112233',
  bioFr: 'Plombier certifié',
  bioAr: 'سباك معتمد',
  skills: ['Plomberie'],
  skillsAr: ['السباكة'],
  portfolioImages: [],
  location: {
    city: 'Casablanca',
    quartier: 'Maârif',
    quartierAr: 'المعاريف',
    lat: 33.58,
    lng: -7.63,
  },
  fixedVisitFeeMAD: 80,
  hourlyRateMAD: 150,
  experienceYears: 9,
  ratingAvg: 4.9,
  reviewCount: 31,
  completedJobs: 48,
  responseMinutes: 15,
  isAvailableNow: true,
  verifiedBadge: true,
  cinVerified: true,
  cinNumberMasked: 'BK••••82',
  diplomaFr: 'OFPPT',
  diplomaAr: 'دبلوم',
  reviews: [],
};

const sampleJob: JobPostRecord = {
  id: 'job-devis-1',
  jobRef: 'JOB-5510',
  clientId: 'client-1',
  clientName: 'Salma Bennani',
  clientPhone: '+212661998877',
  category: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  title: 'Remplacement mitigeur cuisine',
  description: 'Fuite persistante sur le mitigeur sous évier.',
  urgency: 'urgent',
  budgetMad: 450,
  preferredDate: todayIso,
  preferredTimeSlot: '09:00 - 12:00',
  status: 'open',
  proposalCount: 1,
  createdAtIso: '2026-12-03T09:00:00.000Z',
};

const sampleAgreement: QuoteAgreementRecord = buildQuoteAgreementRecord({
  bookingRef: 'MK-7042',
  jobId: 'job-devis-1',
  jobRef: 'JOB-5510',
  proposalId: 'prov-1',
  clientId: 'client-1',
  providerId: 'prov-1',
  laborMad: 280,
  materialsMad: 120,
  totalMad: 400,
  arrivalDate: todayIso,
  arrivalTimeSlot: '14:00 - 17:00',
  acceptedAtIso: '2026-12-03T10:45:00.000Z',
});

const sampleBookingWithAgreement: BookingRecord = {
  id: 'booking-devis-1',
  bookingRef: 'MK-7042',
  clientId: 'client-1',
  clientName: 'Salma Bennani',
  clientPhone: '+212661998877',
  providerId: 'prov-1',
  providerName: 'Maâlem Youssef El Fassi',
  providerPhone: '+212661112233',
  category: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  addressPin: 'Maârif, Rue Al Fourate',
  serviceType: 'Remplacement mitigeur cuisine',
  preferredDate: todayIso,
  preferredTimeSlot: '14:00 - 17:00',
  description: 'Fuite persistante sur le mitigeur sous évier.',
  estimatedMad: 400,
  paymentMethod: 'cash_on_completion',
  paymentStatus: 'unpaid_cod',
  status: 'accepted',
  createdAtIso: '2026-12-03T10:45:00.000Z',
  quoteAgreement: sampleAgreement,
};

const sampleDispute: DisputeRecord = {
  id: 'disp-devis-1',
  bookingId: 'booking-devis-1',
  bookingRef: 'MK-7042',
  clientId: 'client-1',
  providerId: 'prov-1',
  openedByUid: 'client-1',
  openedByRole: 'client',
  reason: 'pricing_mismatch',
  description: 'Le tarif demandé sur place diffère du Devis Express validé.',
  evidenceUrls: [],
  status: 'open',
  createdAtIso: '2026-12-03T16:00:00.000Z',
};

describe('Structured Devis Express End-to-End UI Flow', () => {
  beforeEach(() => {
    mockProposalList.length = 0;
    mockMarketplaceState.lang = 'fr';
    mockMarketplaceState.t = TRANSLATIONS.fr;
    mockMarketplaceState.isAr = false;
    mockMarketplaceState.bookings = [sampleBookingWithAgreement];
    mockMarketplaceState.disputes = [sampleDispute];
  });

  it('Artisan submits a 3-field Devis Express (Labor, Materials, Arrival Slot) without typing free-text chat', async () => {
    const onSubmitJobProposal = vi.fn().mockResolvedValue(undefined);

    render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="prov-1"
        ownProvider={sampleProvider}
        openJobPosts={[sampleJob]}
        myProposalsByJobId={{}}
        walletBalance={10}
        leadsById={{
          'job-devis-1': {
            id: 'job-devis-1',
            jobRef: 'JOB-5510',
            clientId: 'client-1',
            trade: 'Plomberie',
            city: 'Casablanca',
            neighborhood: 'Maârif',
            title: 'Remplacement mitigeur cuisine',
            description: 'Fuite persistante sur le mitigeur sous évier.',
            photos: [],
            urgency: 'urgent',
            budgetMad: 450,
            preferredDate: todayIso,
            preferredTimeSlot: '09:00 - 12:00',
            creditCost: 2,
            unlockedCount: 1,
            maxUnlocks: 3,
            unlockedBy: ['prov-1'],
            status: 'open',
            clientPhoneVerified: true,
            createdAtIso: '2026-12-03T09:00:00.000Z',
            updatedAtIso: '2026-12-03T09:05:00.000Z',
          },
        }}
        unlockedContactsByLeadId={{
          'job-devis-1': {
            clientId: 'client-1',
            clientName: 'Salma Bennani',
            clientPhone: '+212661998877',
            clientWhatsapp: '+212661998877',
            updatedAtIso: '2026-12-03T09:05:00.000Z',
          },
        }}
        onUnlockLead={vi.fn()}
        onFlagLeadUnreachable={vi.fn()}
        onGoToWallet={vi.fn()}
        onSubmitJobProposal={onSubmitJobProposal}
        onWithdrawJobProposal={vi.fn()}
      />
    );

    // Open the 3-field Devis Express composer on the unlocked lead
    fireEvent.click(screen.getByTestId('lead-express-quote-btn-job-devis-1'));
    expect(screen.getByTestId('provider-quote-composer')).toBeTruthy();

    // Optional note input is collapsed by default (no mandatory chat text)
    expect(document.getElementById('provider-quote-optional-note')).toBeNull();

    // Fill strictly the 3 fields: Labor, Materials, and Arrival Slot
    fireEvent.change(screen.getByTestId('devis-express-labor-input'), {
      target: { value: '280' },
    });
    fireEvent.change(screen.getByTestId('devis-express-materials-input'), {
      target: { value: '120' },
    });
    fireEvent.click(screen.getByTestId('devis-express-slot-14:00-17:00'));

    // Live auto-calculated total displays 400 DH
    expect(screen.getByTestId('devis-express-live-total').textContent).toContain('400');

    // Submit with zero free-text typed
    fireEvent.click(screen.getByTestId('devis-express-submit-btn'));

    await waitFor(() => {
      expect(onSubmitJobProposal).toHaveBeenCalledTimes(1);
    });

    const submittedPayload = onSubmitJobProposal.mock.calls[0][1];
    expect(submittedPayload.laborCostMad).toBe(280);
    expect(submittedPayload.materialsCostMad).toBe(120);
    expect(submittedPayload.proposedPriceMad).toBe(400);
    expect(submittedPayload.arrivalDate).toBe(todayIso);
    expect(submittedPayload.arrivalTimeSlot).toBe('14:00 - 17:00');
    expect(submittedPayload.message).toContain('Devis Express');
  });

  it('Client views structured 3-column Devis Express Card without redundant prose and accepts with one tap', async () => {
    const autoSummary = buildDevisExpressSummaryMessage({
      laborCostMad: 280,
      materialsCostMad: 120,
      arrivalDate: todayIso,
      arrivalTimeSlot: '14:00 - 17:00',
      lang: 'fr',
    });

    mockProposalList.push({
      id: 'prov-1',
      jobId: 'job-devis-1',
      clientId: 'client-1',
      providerId: 'prov-1',
      providerName: 'Maâlem Youssef El Fassi',
      providerPhone: '+212661112233',
      providerCity: 'Casablanca',
      providerCategory: 'Plomberie',
      providerRating: 4.9,
      providerVerified: true,
      proposedPriceMad: 400,
      laborCostMad: 280,
      materialsCostMad: 120,
      arrivalDate: todayIso,
      arrivalTimeSlot: '14:00 - 17:00',
      estimatedDuration: `${todayIso} · 14:00 - 17:00`,
      message: autoSummary,
      status: 'pending',
      createdAtIso: '2026-12-03T10:00:00.000Z',
    });

    const onAcceptProposal = vi.fn().mockResolvedValue('MK-7042');
    const onAcceptedBooking = vi.fn();

    render(
      <ClientJobsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        myClientJobPosts={[sampleJob]}
        onOpenPostJob={vi.fn()}
        onCancelJobPost={vi.fn()}
        onAcceptProposal={onAcceptProposal}
        onAcceptedBooking={onAcceptedBooking}
      />
    );

    // Expand proposals panel
    fireEvent.click(screen.getByTestId('job-quote-cap-job-devis-1'));

    const card = screen.getByTestId('devis-express-card-prov-1');
    expect(card.textContent).toContain('280');
    expect(card.textContent).toContain('120');
    expect(card.textContent).toContain('400');
    expect(card.textContent).toContain('14:00 - 17:00');
    // Auto-generated summary prose is NOT redundantly repeated inside the structured card
    expect(card.textContent).not.toContain('Devis Express : Main-d’œuvre');

    // One-tap acceptance CTA
    const acceptBtn = screen.getByTestId('accept-devis-express-btn-prov-1');
    expect(acceptBtn.textContent).toContain('Accepter en 1 clic');
    fireEvent.click(acceptBtn);

    await waitFor(() => {
      expect(onAcceptProposal).toHaveBeenCalledTimes(1);
      expect(onAcceptedBooking).toHaveBeenCalledWith('MK-7042');
    });
  });

  it('BookingDetailModal renders the locked timestamped QuoteAgreementCard with agreement ref and dispute link', () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <BookingDetailModal
            booking={sampleBookingWithAgreement}
            lang="fr"
            t={TRANSLATIONS.fr}
            activeRole="client"
            onClose={vi.fn()}
            onOpenChat={vi.fn()}
            onOpenReschedule={vi.fn()}
            onOpenCancel={vi.fn()}
            onOpenReview={vi.fn()}
            onConfirmAndReleaseEscrow={vi.fn()}
          />
        </ToastProvider>
      </MemoryRouter>
    );

    const agCard = screen.getByTestId('quote-agreement-card-AGR-MK-7042');
    expect(agCard.textContent).toContain('AGR-MK-7042');
    expect(agCard.textContent).toContain('280');
    expect(agCard.textContent).toContain('120');
    expect(agCard.textContent).toContain('400');
    expect(agCard.textContent).toContain('03/12/2026 à 10:45 UTC');
    expect(agCard.textContent).toContain('Litiges & Support');
  });

  it('DisputesPage and AdminDisputesModerationSection automatically surface the timestamped agreement in FR and AR (RTL)', () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={['/disputes?bookingId=booking-devis-1']}>
        <DisputesPage />
      </MemoryRouter>
    );

    // Full agreement evidence in the open-dispute form
    const formAgreement = screen.getByTestId('quote-agreement-card-AGR-MK-7042');
    expect(formAgreement.textContent).toContain('AGR-MK-7042');
    expect(formAgreement.textContent).toContain('Accord Devis Express joint automatiquement');

    // Compact agreement evidence in the user's mediation history
    const historyAgreement = screen.getByTestId('quote-agreement-compact-AGR-MK-7042');
    expect(historyAgreement.textContent).toContain('AGR-MK-7042');
    expect(historyAgreement.textContent).toContain('400');

    // Switch to Arabic (RTL) and verify dir="rtl" + Arabic copy
    mockMarketplaceState.lang = 'ar';
    mockMarketplaceState.t = TRANSLATIONS.ar;
    mockMarketplaceState.isAr = true;

    rerender(
      <MemoryRouter initialEntries={['/disputes?bookingId=booking-devis-1']}>
        <DisputesPage />
      </MemoryRouter>
    );

    const arAgreement = screen.getByTestId('quote-agreement-card-AGR-MK-7042');
    expect(arAgreement.getAttribute('dir')).toBe('rtl');
    expect(arAgreement.textContent).toContain('AGR-MK-7042');

    // Admin Moderation section also displays the timestamped agreement
    render(
      <AdminDisputesModerationSection
        lang="fr"
        disputes={[sampleDispute]}
        bookings={[sampleBookingWithAgreement]}
        reports={[]}
        onUpdateDispute={vi.fn()}
        onModerateReport={vi.fn()}
      />
    );

    const adminMatches = screen.getAllByTestId('quote-agreement-compact-AGR-MK-7042');
    expect(adminMatches.length).toBeGreaterThanOrEqual(2);
  });
});
