import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { ToastProvider } from '../components/ToastProvider.tsx';
import { ClientDashboard } from '../components/dashboards/ClientDashboard.tsx';
import { ClientJobsTab } from '../components/dashboards/ClientJobsTab.tsx';
import { PostJobModal } from '../components/PostJobModal.tsx';
import { BookingModal } from '../components/BookingModal.tsx';
import type {
  JobPostRecord,
  ProviderServiceItem,
  VettedProvider,
} from '../utils/marketplace.ts';

vi.mock('../hooks/useJobPosts.ts', () => ({
  useJobProposalsForClient: () => ({
    proposals: [],
    loading: false,
  }),
}));

vi.mock('../hooks/useProviderServices.ts', () => ({
  useProviderServices: () => ({
    services: [
      {
        id: 'srv-fixed-1',
        providerId: 'prov-1',
        category: 'Plomberie',
        titleFr: 'Réparation fuite robinet',
        titleAr: 'إصلاح تسرب الصنبور',
        descriptionFr: 'Tarif forfaitaire clair',
        descriptionAr: 'ثمن ثابت وواضح',
        pricingModel: 'fixed',
        priceMad: 220,
        calloutFeeMad: 50,
        estimatedDurationMinutes: 60,
        isActive: true,
        createdAtIso: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'srv-quote-1',
        providerId: 'prov-1',
        category: 'Plomberie',
        titleFr: 'Rénovation salle de bain complète',
        titleAr: 'ترميم الحمام بالكامل',
        descriptionFr: 'Travaux sur mesure',
        descriptionAr: 'أشغال حسب الطلب',
        pricingModel: 'quote_required',
        priceMad: 0,
        calloutFeeMad: 0,
        estimatedDurationMinutes: 240,
        isActive: true,
        createdAtIso: '2026-12-01T10:00:00.000Z',
      },
    ] satisfies ProviderServiceItem[],
    loading: false,
    error: null,
  }),
}));

vi.mock('../hooks/useProviderAvailability.ts', () => ({
  useProviderAvailability: () => ({
    schedule: null,
    loading: false,
    saving: false,
    error: null,
    saveAvailability: vi.fn(),
  }),
}));

const mockUser = {
  uid: 'client-1',
  displayName: 'Salma Bennani',
  email: 'salma@example.com',
  emailVerified: true,
} as unknown as User;

const mockProvider: VettedProvider = {
  uid: 'prov-1',
  id: 'prov-1',
  fullNameFr: 'Maâlem Youssef',
  fullNameAr: 'المعلم يوسف',
  category: 'Plomberie',
  phone: '+212661112233',
  bioFr: 'Plombier certifié',
  bioAr: 'سباك محترف',
  skills: ['Réparation fuite', 'Installation sanitaire'],
  skillsAr: ['إصلاح التسرب', 'تركيب الصنابير'],
  portfolioImages: [],
  location: {
    city: 'Casablanca',
    quartier: 'Bernoussi',
    quartierAr: 'البرنوصي',
    lat: 33.6,
    lng: -7.5,
  },
  fixedVisitFeeMAD: 80,
  hourlyRateMAD: 150,
  experienceYears: 8,
  ratingAvg: 4.8,
  reviewCount: 24,
  completedJobs: 40,
  responseMinutes: 15,
  isAvailableNow: true,
  verifiedBadge: true,
  cinVerified: true,
  cinNumberMasked: 'BK••••82',
  diplomaFr: 'Technicien OFPPT',
  diplomaAr: 'تقني متخصص',
  reviews: [],
};

function makeJob(overrides: Partial<JobPostRecord> = {}): JobPostRecord {
  return {
    id: 'job-1',
    jobRef: 'JOB-1042',
    clientId: 'client-1',
    clientName: 'Salma Bennani',
    clientPhone: '+212661000001',
    title: 'Rénovation tuyauterie cuisine',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Bernoussi',
    description: 'Remplacement complet des conduites sous évier et arrivée eau chaude.',
    budgetMad: 1200,
    urgency: 'this_week',
    preferredDate: '2026-12-10',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 2,
    createdAtIso: '2026-12-03T10:00:00.000Z',
    ...overrides,
  };
}

describe('Direct Booking vs. Quote Requests clarity & 3-quote cap UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the 2-path clarity strip and clarified tab labels in ClientDashboard (FR and AR)', () => {
    const jobs = [makeJob()];
    const { rerender } = render(
      <ToastProvider>
        <ClientDashboard
          lang="fr"
          t={TRANSLATIONS.fr}
          firebaseUser={mockUser}
          userProfile={null}
          platformFeePct={0}
          bookingActionError={null}
          onDismissError={vi.fn()}
          bookings={[]}
          myClientJobPosts={jobs}
          jobActionError={null}
          onDismissJobError={vi.fn()}
          onOpenPostJob={vi.fn()}
          onCancelJobPost={vi.fn()}
          onAcceptProposal={vi.fn()}
          onQuickSaveClientProfile={vi.fn()}
          onExploreProviders={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenBookingDetail={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn()}
          onOpenReview={vi.fn()}
        />
      </ToastProvider>
    );

    const guide = screen.getByTestId('client-path-clarity-guide');
    expect(guide.textContent).toContain('Demande de devis (sur mesure)');
    expect(guide.textContent).toContain('Réservation directe');
    expect(guide.textContent).toContain('3 devis max');
    expect(screen.getByTestId('client-tab-jobs').textContent).toContain('Demandes de devis (1)');
    expect(screen.getByTestId('client-tab-bookings').textContent).toContain('Mes Réservations (0)');

    rerender(
      <ToastProvider>
        <ClientDashboard
          lang="ar"
          t={TRANSLATIONS.ar}
          firebaseUser={mockUser}
          userProfile={null}
          platformFeePct={0}
          bookingActionError={null}
          onDismissError={vi.fn()}
          bookings={[]}
          myClientJobPosts={jobs}
          jobActionError={null}
          onDismissJobError={vi.fn()}
          onOpenPostJob={vi.fn()}
          onCancelJobPost={vi.fn()}
          onAcceptProposal={vi.fn()}
          onQuickSaveClientProfile={vi.fn()}
          onExploreProviders={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenBookingDetail={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn()}
          onOpenReview={vi.fn()}
        />
      </ToastProvider>
    );

    expect(screen.getByTestId('client-path-clarity-guide').textContent).toContain('3 عروض ثمن');
    expect(screen.getByTestId('client-tab-jobs').textContent).toContain('طلبات عروض الثمن (1)');
    expect(screen.getByTestId('client-tab-bookings').textContent).toContain('حجوزاتي المؤكدة (0)');
  });

  it('displays X / 3 quote progress and Complet · 3/3 badge in ClientJobsTab', () => {
    const openJob = makeJob({ id: 'job-open', proposalCount: 2 });
    const fullJob = makeJob({ id: 'job-full', proposalCount: 3 });

    render(
      <ClientJobsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        myClientJobPosts={[openJob, fullJob]}
        onOpenPostJob={vi.fn()}
        onCancelJobPost={vi.fn()}
        onAcceptProposal={vi.fn()}
        onAcceptedBooking={vi.fn()}
      />
    );

    expect(screen.getByTestId('job-quote-cap-job-open').textContent).toContain('2 / 3 devis reçus');
    expect(screen.getByTestId('job-quote-cap-job-full').textContent).toContain(
      'Complet · 3/3 devis reçus'
    );
    expect(screen.getAllByText(/Limité à 3 devis max/i).length).toBeGreaterThanOrEqual(1);
  });

  it('displays the 3-quote cap banner on Step 1 of PostJobModal', () => {
    render(
      <PostJobModal
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={mockUser}
        userProfile={null}
        onCreateJobPost={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const banner = screen.getByTestId('post-job-quote-cap-banner');
    expect(banner.textContent).toContain('3 devis');
  });

  it('shows quote-only guidance and 1-tap switch to PostJobModal when BookingModal receives a quote_required service', () => {
    const onSwitchToPostJob = vi.fn();
    const quoteService: ProviderServiceItem = {
      id: 'srv-quote-1',
      providerId: 'prov-1',
      category: 'Plomberie',
      titleFr: 'Rénovation salle de bain complète',
      titleAr: 'ترميم الحمام بالكامل',
      descriptionFr: 'Travaux sur mesure',
      descriptionAr: 'أشغال حسب الطلب',
      pricingModel: 'quote_required',
      priceMad: 0,
      calloutFeeMad: 0,
      estimatedDurationMinutes: 240,
      isActive: true,
      createdAtIso: '2026-12-01T10:00:00.000Z',
    };

    render(
      <ToastProvider>
        <BookingModal
          provider={mockProvider}
          initialService={quoteService}
          lang="fr"
          t={TRANSLATIONS.fr}
          firebaseUser={mockUser}
          currentProfile={null}
          onSwitchToPostJob={onSwitchToPostJob}
          onClose={vi.fn()}
          onSubmitBooking={vi.fn()}
        />
      </ToastProvider>
    );

    expect(screen.getByTestId('booking-modal-quote-only-notice')).toBeTruthy();
    fireEvent.click(screen.getByTestId('booking-modal-switch-to-quote-btn'));
    expect(onSwitchToPostJob).toHaveBeenCalledTimes(1);
  });
});
