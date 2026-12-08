import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DisputesPage } from '../pages/disputes/DisputesPage.tsx';
import { SupportTriageModule } from '../components/admin/SupportTriageModule.tsx';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { BookingRecord, DisputeRecord } from '../utils/marketplace.ts';

const mockOpenDispute = vi.fn<
  (params: {
    booking: BookingRecord;
    reason: string;
    description: string;
    evidenceUrls: string[];
  }) => Promise<string>
>(async () => 'disp-new-1');

const mockMarketplaceState = {
  lang: 'fr' as 'fr' | 'ar',
  t: TRANSLATIONS.fr,
  isAr: false,
  firebaseUser: { uid: 'client-1', displayName: 'Salma Berrada' },
  userProfile: { fullName: 'Salma Berrada' },
  bookings: [] as BookingRecord[],
  disputes: [] as DisputeRecord[],
  systemSettings: { supportWhatsAppPhone: '+212661234567' },
  openDispute: mockOpenDispute,
};

vi.mock('../app/providers/LocaleContext.tsx', () => ({
  useLocale: () => mockMarketplaceState,
}));
vi.mock('../app/providers/AuthSessionContext.tsx', () => ({
  useAuthSession: () => mockMarketplaceState,
}));
vi.mock('../app/providers/BookingsContext.tsx', () => ({
  useBookingsDomain: () => mockMarketplaceState,
}));
vi.mock('../app/providers/InboxNotificationsContext.tsx', () => ({
  useInboxNotifications: () => mockMarketplaceState,
}));
vi.mock('../app/providers/ProvidersContext.tsx', () => ({
  useProvidersDomain: () => mockMarketplaceState,
}));

const sampleBooking1: BookingRecord = {
  id: 'booking-101',
  bookingRef: 'MK-101',
  clientId: 'client-1',
  clientName: 'Salma Berrada',
  clientPhone: '+212661001122',
  providerId: 'prov-1',
  providerName: 'Maâlem Hassan',
  providerPhone: '+212661998877',
  category: 'Plomberie',
  serviceType: 'Réparation fuite cuisine',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  addressPin: 'Rue 14, Maârif',
  description: 'Fuite sous évier',
  preferredDate: '2026-12-06',
  preferredTimeSlot: '09:00 - 12:00',
  estimatedMad: 300,
  paymentMethod: 'cash_on_completion',
  paymentStatus: 'paid',
  status: 'accepted',
  createdAtIso: '2026-12-04T09:00:00.000Z',
};

const sampleBooking2: BookingRecord = {
  ...sampleBooking1,
  id: 'booking-202',
  bookingRef: 'MK-202',
  serviceType: 'Installation chauffe-eau',
};

const sampleDispute: DisputeRecord = {
  id: 'disp-1',
  bookingId: 'booking-101',
  bookingRef: 'MK-101',
  clientId: 'client-1',
  providerId: 'prov-1',
  openedByUid: 'client-1',
  openedByRole: 'client',
  reason: 'no_show',
  description: 'Le Maâlem a eu un retard important sans prévenir.',
  evidenceUrls: [],
  status: 'waiting_for_provider',
  createdAtIso: '2026-12-04T10:00:00.000Z',
};

describe('Lightweight Litiges & Support (WhatsApp Support + Simple Issue Report)', () => {
  beforeEach(() => {
    mockOpenDispute.mockClear();
    mockMarketplaceState.lang = 'fr';
    mockMarketplaceState.t = TRANSLATIONS.fr;
    mockMarketplaceState.isAr = false;
    mockMarketplaceState.bookings = [sampleBooking1, sampleBooking2];
    mockMarketplaceState.disputes = [sampleDispute];
    mockMarketplaceState.systemSettings = { supportWhatsAppPhone: '+212661234567' };
  });

  it('renders a direct WhatsApp Support CTA pre-filled with the selected booking ID and updates dynamically', () => {
    render(
      <MemoryRouter initialEntries={['/disputes?bookingId=booking-101']}>
        <DisputesPage />
      </MemoryRouter>
    );

    const waBtn = screen.getByTestId('disputes-whatsapp-support-btn') as HTMLAnchorElement;
    expect(waBtn.getAttribute('href')).toContain('https://wa.me/212661234567?text=');
    expect(decodeURIComponent(waBtn.getAttribute('href') || '')).toContain('#MK-101');

    // Switch booking in dropdown and verify WhatsApp link updates to #MK-202
    fireEvent.change(screen.getByTestId('disputes-booking-select'), {
      target: { value: 'booking-202' },
    });
    expect(decodeURIComponent(waBtn.getAttribute('href') || '')).toContain('#MK-202');

    // Legacy arbitration status (`waiting_for_provider`) collapses cleanly to lightweight "En attente"
    expect(screen.getByTestId('dispute-status-disp-1').textContent).toBe('En attente');
    expect(document.body.textContent).not.toContain('Centre de médiation');
    expect(document.body.textContent).not.toContain('En attente du Maâlem');
  });

  it('submits a simple issue report linked to the booking ID and renders Arabic RTL cleanly', async () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={['/disputes?bookingId=booking-101']}>
        <DisputesPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('disputes-description-input'), {
      target: { value: 'Le Maâlem n’est pas venu au créneau convenu ce matin.' },
    });
    fireEvent.click(screen.getByTestId('disputes-submit-btn'));

    await waitFor(() => {
      expect(mockOpenDispute).toHaveBeenCalledTimes(1);
    });
    const firstCall = mockOpenDispute.mock.calls[0]?.[0];
    expect(firstCall?.booking.id).toBe('booking-101');

    // Verify Arabic RTL copy and WhatsApp support link
    mockMarketplaceState.lang = 'ar';
    mockMarketplaceState.t = TRANSLATIONS.ar;
    mockMarketplaceState.isAr = true;

    rerender(
      <MemoryRouter initialEntries={['/disputes?bookingId=booking-101']}>
        <DisputesPage />
      </MemoryRouter>
    );

    const waBtnAr = screen.getByTestId('disputes-whatsapp-support-btn') as HTMLAnchorElement;
    expect(waBtnAr.textContent).toContain('التواصل مع الدعم عبر واتساب');
    expect(decodeURIComponent(waBtnAr.getAttribute('href') || '')).toContain('#MK-101');
  });

  it('keeps SupportTriageModule lightweight with direct WhatsApp contact and status triage', () => {
    render(
      <SupportTriageModule
        lang="fr"
        tickets={[
          {
            id: sampleDispute.id,
            source: 'disputes',
            bookingId: sampleDispute.bookingId,
            bookingRef: sampleDispute.bookingRef,
            clientId: sampleBooking1.clientId,
            providerId: sampleBooking1.providerId,
            reporterId: sampleDispute.openedByUid,
            reporterName: 'Salma Berrada',
            reporterRole: 'client',
            category: sampleDispute.reason,
            description: sampleDispute.description,
            status: 'open',
            createdAtIso: sampleDispute.createdAtIso,
          },
        ]}
        users={[]}
        providers={[]}
        leads={[]}
        isBusy={false}
        onUpdateTicket={vi.fn(async () => undefined)}
        onRefundLead={vi.fn(async () => undefined)}
      />
    );

    expect(screen.getByTestId('admin-support-module')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Marquer « En cours »/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Marquer « Résolu »/i })).toBeInTheDocument();
  });
});
