import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { uiText } from '../i18n/uiCopy.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import { ToastProvider } from '../components/ToastProvider.tsx';
import { BookingDetailModal } from '../components/BookingLifecycleModals.tsx';
import { ProviderMissionsTab } from '../components/dashboards/ProviderMissionsTab.tsx';
import { ClientDashboard } from '../components/dashboards/ClientDashboard.tsx';
import { ClientBookingHistorySection } from '../components/profile/ClientBookingHistorySection.tsx';
import { ReviewModal } from '../components/ReviewModal.tsx';
import type { BookingRecord, BookingStatus, VettedProvider } from '../utils/marketplace.ts';

const MOCK_PROVIDER: VettedProvider = {
  ...VETTED_PROVIDERS[0],
  id: 'prov-1',
  uid: 'prov-1',
  fullNameFr: 'Maâlem Hassan Benali',
  fullNameAr: 'المعلم حسن بنعلي',
  category: 'Plomberie',
  hourlyRateMAD: 160,
  fixedVisitFeeMAD: 60,
  experienceYears: 9,
  completedJobs: 120,
  verifiedBadge: true,
  isAvailableNow: true,
  phone: '+212612345678',
};

const MOCK_CLIENT_USER = {
  uid: 'client-1',
  email: 'client@example.com',
  displayName: 'Salma Bennani',
  emailVerified: true,
} as unknown as User;

function makeBooking(status: BookingStatus, overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: 'bk-lifecycle-1',
    bookingRef: 'MK-LC01',
    clientId: 'client-1',
    clientName: 'Salma Bennani',
    clientPhone: '+212661234567',
    providerId: 'prov-1',
    providerName: 'Maâlem Hassan Benali',
    providerPhone: '+212612345678',
    category: 'Plomberie',
    serviceType: 'Réparation fuite cuisine',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    addressPin: 'Rue Normandie, Maârif, Casablanca',
    description: 'Fuite importante sous le siphon de la cuisine.',
    preferredDate: '2026-12-10',
    preferredTimeSlot: '09:00 - 12:00',
    paymentMethod: 'cash_on_completion',
    paymentStatus: status === 'completed' || status === 'reviewed' ? 'paid' : 'unpaid_cod',
    estimatedMad: 320,
    status,
    createdAtIso: '2026-12-01',
    ...overrides,
  };
}

describe('Reservation Lifecycle UI Surfaces (En attente -> Évaluée)', () => {
  it('BookingDetailModal lets Provider progress pending -> accepted -> in_progress -> completed', async () => {
    const t = TRANSLATIONS.fr;
    const onUpdateBookingStatus = vi.fn(async () => true);

    const { rerender } = render(
      <ToastProvider>
        <BookingDetailModal
          booking={makeBooking('pending')}
          lang="fr"
          t={t}
          activeRole="provider"
          onClose={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onOpenReview={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn(async () => {})}
          onUpdateBookingStatus={onUpdateBookingStatus}
        />
      </ToastProvider>
    );

    const acceptBtn = screen.getByRole('button', { name: t.providerAcceptBtn });
    fireEvent.click(acceptBtn);
    await waitFor(() => {
      expect(onUpdateBookingStatus).toHaveBeenCalledWith('bk-lifecycle-1', 'accepted', 'provider');
    });

    rerender(
      <ToastProvider>
        <BookingDetailModal
          booking={makeBooking('accepted')}
          lang="fr"
          t={t}
          activeRole="provider"
          onClose={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onOpenReview={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn(async () => {})}
          onUpdateBookingStatus={onUpdateBookingStatus}
        />
      </ToastProvider>
    );

    const startBtn = screen.getByRole('button', { name: t.providerStartJobBtn });
    fireEvent.click(startBtn);
    await waitFor(() => {
      expect(onUpdateBookingStatus).toHaveBeenCalledWith(
        'bk-lifecycle-1',
        'in_progress',
        'provider'
      );
    });

    rerender(
      <ToastProvider>
        <BookingDetailModal
          booking={makeBooking('in_progress')}
          lang="fr"
          t={t}
          activeRole="provider"
          onClose={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onOpenReview={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn(async () => {})}
          onUpdateBookingStatus={onUpdateBookingStatus}
        />
      </ToastProvider>
    );

    const completeBtn = screen.getByRole('button', { name: t.providerCompleteJobBtn });
    fireEvent.click(completeBtn);
    await waitFor(() => {
      expect(onUpdateBookingStatus).toHaveBeenCalledWith(
        'bk-lifecycle-1',
        'completed',
        'provider'
      );
    });
    expect(screen.getByText(uiText(false).ux.toastStatusCompleted)).toBeInTheDocument();
  });

  it('BookingDetailModal shows client in_progress hint, client completion CTA, and inline error alert on failure', async () => {
    const t = TRANSLATIONS.fr;
    const onUpdateBookingStatus = vi.fn(async () => false);

    render(
      <ToastProvider>
        <BookingDetailModal
          booking={makeBooking('in_progress')}
          lang="fr"
          t={t}
          activeRole="client"
          onClose={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onOpenReview={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn(async () => {})}
          onUpdateBookingStatus={onUpdateBookingStatus}
        />
      </ToastProvider>
    );

    expect(screen.getByText(uiText(false).booking.clientInProgressHint)).toBeInTheDocument();
    const clientCompleteBtn = screen.getByRole('button', {
      name: uiText(false).booking.clientConfirmCompletionBtn,
    });
    fireEvent.click(clientCompleteBtn);

    await waitFor(() => {
      expect(onUpdateBookingStatus).toHaveBeenCalledWith('bk-lifecycle-1', 'completed', 'client');
      expect(screen.getByRole('alert')).toHaveTextContent(
        uiText(false).booking.impossibleDeMettreAJourLe
      );
    });
  });

  it('ProviderMissionsTab disables button while updating and displays success toast on completion', async () => {
    const t = TRANSLATIONS.fr;
    let resolveUpdate!: (val: boolean) => void;
    const onUpdateBookingStatus = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveUpdate = resolve;
        })
    );

    render(
      <ToastProvider>
        <ProviderMissionsTab
          lang="fr"
          t={t}
          ownProvider={MOCK_PROVIDER}
          providerBookings={[makeBooking('in_progress')]}
          pendingCount={0}
          activeCount={1}
          completedCount={0}
          cashCollectedDirectlyMad={0}
          onGoToJobs={vi.fn()}
          onOpenBookingDetail={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenCancel={vi.fn()}
          onUpdateBookingStatus={onUpdateBookingStatus}
        />
      </ToastProvider>
    );

    const btn = screen.getByRole('button', { name: t.providerCompleteJobBtn });
    fireEvent.click(btn);

    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent(uiText(false).booking.updatingStatus);

    resolveUpdate(true);
    await waitFor(() => {
      expect(screen.getByText(uiText(false).ux.toastStatusCompleted)).toBeInTheDocument();
    });
  });

  it('ClientDashboard displays in_progress hint and client completion CTA that transitions booking', async () => {
    const t = TRANSLATIONS.fr;
    const onUpdateBookingStatus = vi.fn(async () => true);

    render(
      <ToastProvider>
        <ClientDashboard
          lang="fr"
          t={t}
          firebaseUser={MOCK_CLIENT_USER}
          userProfile={null}
          platformFeePct={0}
          bookingActionError={null}
          onDismissError={vi.fn()}
          bookings={[makeBooking('in_progress')]}
          myClientJobPosts={[]}
          jobActionError={null}
          onDismissJobError={vi.fn()}
          onOpenPostJob={vi.fn()}
          onCancelJobPost={vi.fn(async () => {})}
          onAcceptProposal={vi.fn(async () => 'MK-1')}
          onQuickSaveClientProfile={vi.fn(async () => {})}
          onExploreProviders={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenBookingDetail={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onConfirmAndReleaseEscrow={vi.fn()}
          onOpenReview={vi.fn()}
          onUpdateBookingStatus={onUpdateBookingStatus}
        />
      </ToastProvider>
    );

    expect(screen.getByText(uiText(false).booking.clientInProgressHint)).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', {
      name: uiText(false).booking.clientConfirmCompletionBtn,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onUpdateBookingStatus).toHaveBeenCalledWith('bk-lifecycle-1', 'completed', 'client');
      expect(screen.getByText(uiText(false).ux.toastStatusCompleted)).toBeInTheDocument();
    });
  });

  it('ClientBookingHistorySection renders 5-step CompactBookingStepper (including Évaluée) and client completion button', async () => {
    const t = TRANSLATIONS.fr;
    const onCompleteBooking = vi.fn(async () => true);
    const inProgressBooking = makeBooking('in_progress');

    render(
      <ToastProvider>
        <ClientBookingHistorySection
          clientUid="client-1"
          bookings={[inProgressBooking]}
          allProviders={[MOCK_PROVIDER]}
          lang="fr"
          t={t}
          onExploreServices={vi.fn()}
          onOpenDetail={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenReschedule={vi.fn()}
          onOpenCancel={vi.fn()}
          onOpenReview={vi.fn()}
          onRebookProvider={vi.fn()}
          onCompleteBooking={onCompleteBooking}
        />
      </ToastProvider>
    );

    expect(screen.getByText(uiText(false).ux.stepperStep5)).toBeInTheDocument();
    const btn = screen.getByRole('button', {
      name: uiText(false).booking.clientConfirmCompletionBtn,
    });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(onCompleteBooking).toHaveBeenCalledWith(inProgressBooking);
      expect(screen.getByText(uiText(false).ux.toastStatusCompleted)).toBeInTheDocument();
    });
  });

  it('ReviewModal surfaces inline role="alert" error banner when onSubmitReview rejects instead of silently failing', async () => {
    const t = TRANSLATIONS.fr;
    const onClose = vi.fn();
    const onSubmitReview = vi.fn(async () => {
      throw new Error('permission-denied');
    });

    render(
      <ToastProvider>
        <ReviewModal
          booking={makeBooking('completed')}
          lang="fr"
          t={t}
          userId="client-1"
          onClose={onClose}
          onSubmitReview={onSubmitReview}
        />
      </ToastProvider>
    );

    const textarea = screen.getByPlaceholderText(t.reviewCommentPlaceholder);
    fireEvent.change(textarea, {
      target: { value: 'Travail propre et rapide, je recommande vivement.' },
    });
    const submitBtn = screen.getByRole('button', { name: t.submitReviewBtn });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSubmitReview).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent(uiText(false).booking.reviewSubmitError);
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
