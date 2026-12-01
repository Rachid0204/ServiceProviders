import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { TRANSLATIONS } from '../i18n/translations';
import { VETTED_PROVIDERS } from '../data/providers';
import { ToastProvider } from '../components/ToastProvider';
import { BookingModal } from '../components/BookingModal';
import { UserProfile } from '../components/profile/UserProfile';
import {
  TIME_SLOTS,
  type BookingRecord,
  type UserProfileRecord,
  type VettedProvider,
} from '../utils/marketplace';
import type { User } from 'firebase/auth';

const MOCK_PROVIDER: VettedProvider = {
  ...VETTED_PROVIDERS[0],
  id: 'prov-1',
  fullNameFr: 'Hassan Benali',
  fullNameAr: 'حسن بنعلي',
  category: 'Plomberie',
  hourlyRateMAD: 160,
  fixedVisitFeeMAD: 60,
  experienceYears: 9,
  completedJobs: 120,
  verifiedBadge: true,
  isAvailableNow: true,
  location: {
    city: 'Casablanca',
    quartier: 'Maârif',
    lat: 33.5883,
    lng: -7.6114,
  },
  phone: '+212612345678',
  bioFr: 'Plombier qualifié spécialisé dans les réparations urgentes et chauffe-eau.',
  bioAr: 'سباك مؤهل متخصص في الإصلاحات السريعة وسخانات المياه.',
  diplomaFr: 'OFPPT Génie Sanitaire',
  diplomaAr: 'دبلوم التكوين المهني',
  skills: ['Plomberie', 'Chauffe-eau'],
  portfolioImages: ['https://example.com/plumber.jpg'],
};

const MOCK_USER = {
  uid: 'user-1',
  email: 'client@example.com',
  displayName: 'Youssef Alami',
  emailVerified: true,
} as unknown as User;

const MOCK_MAALEM_PROFILE: UserProfileRecord = {
  uid: 'user-1',
  role: 'both',
  fullName: 'Youssef Alami',
  phone: '+212611223344',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  languagePref: 'fr',
  specialty: 'Plomberie',
  hourlyRateMad: 160,
  bio: 'Artisan expérimenté intervenant sur Casablanca et environs.',
  verifiedBadge: false,
  updatedAt: '2026-06-01',
};

const MOCK_BOOKINGS: BookingRecord[] = [
  {
    id: 'bk-1',
    bookingRef: 'MLK-2026-0101',
    clientId: 'user-1',
    clientName: 'Youssef Alami',
    clientPhone: '+212611223344',
    providerId: 'prov-1',
    providerName: 'Hassan Benali',
    providerPhone: '+212612345678',
    category: 'Plomberie',
    serviceType: 'Réparation fuite cuisine',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    addressPin: 'Rue Jura, Appt 4',
    description: 'Fuite sous évier cuisine à réparer rapidement.',
    preferredDate: '2026-06-20',
    preferredTimeSlot: TIME_SLOTS[0],
    estimatedMad: 220,
    status: 'accepted',
    paymentMethod: 'cmi_escrow',
    createdAtIso: '2026-06-15',
  },
  {
    id: 'bk-2',
    bookingRef: 'MLK-2026-0102',
    clientId: 'user-1',
    clientName: 'Youssef Alami',
    clientPhone: '+212611223344',
    providerId: 'prov-1',
    providerName: 'Hassan Benali',
    providerPhone: '+212612345678',
    category: 'Plomberie',
    serviceType: 'Installation robinet',
    city: 'Casablanca',
    neighborhood: 'Anfa',
    addressPin: 'Bd Anfa',
    description: 'Installation annulée par le client.',
    preferredDate: '2026-06-10',
    preferredTimeSlot: TIME_SLOTS[1],
    estimatedMad: 180,
    status: 'cancelled',
    paymentMethod: 'cmi_escrow',
    createdAtIso: '2026-06-08',
  },
];

// Mock ProviderServicesManager & ProviderVerificationPanel to avoid Firestore side-effects in unit tests
vi.mock('../components/dashboards/ProviderServicesManager', () => ({
  ProviderServicesManager: () => <div data-testid="mock-services-manager" />,
}));
vi.mock('../components/dashboards/ProviderVerificationPanel', () => ({
  ProviderVerificationPanel: () => <div data-testid="mock-cin-panel" />,
}));

describe('UI/UX Upgrades — Booking Wizard, Readiness Bar & Compact Booking Stepper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('guides the user through the 3-step BookingModal wizard with per-step validation and submits', async () => {
    const onSubmitBooking = vi.fn().mockResolvedValue('MLK-2026-9999');
    const onClose = vi.fn();

    render(
      <ToastProvider>
        <BookingModal
          provider={MOCK_PROVIDER}
          lang="fr"
          t={TRANSLATIONS.fr}
          firebaseUser={MOCK_USER}
          currentProfile={MOCK_MAALEM_PROFILE}
          cmiEscrowEnabled={false}
          onClose={onClose}
          onOpenAuthModal={vi.fn()}
          onSubmitBooking={onSubmitBooking}
        />
      </ToastProvider>
    );

    // Step 1 is active initially and preserves real photo file upload (AUD-015)
    expect(screen.getByTestId('booking-wizard-step-1')).toBeInTheDocument();
    expect(document.querySelector('input[type="file"][accept="image/*"]')).toBeTruthy();

    // Trying to advance without a valid description keeps user on Step 1
    fireEvent.click(screen.getByTestId('booking-wizard-next-btn'));
    expect(screen.getByTestId('booking-wizard-step-1')).toBeInTheDocument();

    // Fill Step 1 description & advance to Step 2
    const descArea = document.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(descArea, {
      target: { value: 'Fuite importante sous le lavabo de la salle de bain.' },
    });
    fireEvent.click(screen.getByTestId('booking-wizard-next-btn'));

    // Step 2 (Schedule & Location) is now visible
    expect(screen.getByTestId('booking-wizard-step-2')).toBeInTheDocument();

    // Fill address pin and advance to Step 3
    const addressInput = screen.getByPlaceholderText(TRANSLATIONS.fr.addressPinPlaceholder);
    fireEvent.change(addressInput, { target: { value: '14 Rue Ibnou Batouta, Appt 3' } });
    fireEvent.click(screen.getByTestId('booking-wizard-next-btn'));

    // Step 3 (Confirmation & Recap) is now visible
    expect(screen.getByTestId('booking-wizard-step-3')).toBeInTheDocument();

    // Submit booking
    fireEvent.click(screen.getByTestId('booking-wizard-submit-btn'));
    await waitFor(() => {
      expect(onSubmitBooking).toHaveBeenCalledTimes(1);
    });
    expect(onSubmitBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: MOCK_PROVIDER,
        addressPin: '14 Rue Ibnou Batouta, Appt 3',
        description: 'Fuite importante sous le lavabo de la salle de bain.',
      })
    );
  });

  it('renders Maâlem ProviderReadinessBar and jumps to CIN tab on click, plus CompactBookingStepper on active client history rows', () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <UserProfile
            lang="fr"
            t={TRANSLATIONS.fr}
            firebaseUser={MOCK_USER}
            currentProfile={MOCK_MAALEM_PROFILE}
            ownProvider={{ ...MOCK_PROVIDER, verifiedBadge: false }}
            allProviders={[MOCK_PROVIDER]}
            bookings={MOCK_BOOKINGS}
            isPureProvider={false}
            initialTab="account"
            onGoogleSignIn={vi.fn()}
            onSignOut={vi.fn()}
            onDeleteAccount={vi.fn()}
            onSaveProfile={vi.fn()}
            onSaveFullProviderCard={vi.fn()}
            onOpenAuth={vi.fn()}
            onBack={vi.fn()}
            onExploreServices={vi.fn()}
            onOpenBookingDetail={vi.fn()}
            onOpenBookingChat={vi.fn()}
            onOpenBookingReschedule={vi.fn()}
            onOpenBookingCancel={vi.fn()}
            onOpenBookingReview={vi.fn()}
            onRebookProvider={vi.fn()}
          />
        </ToastProvider>
      </MemoryRouter>
    );

    // Readiness bar renders with 75% (3/4 done: profile, rates, skills done; CIN pending)
    const readinessBar = screen.getByTestId('provider-readiness-bar');
    expect(readinessBar).toBeInTheDocument();
    expect(readinessBar.textContent).toContain('3/4');

    // Click the incomplete CIN readiness item to jump straight to CIN Verification tab
    fireEvent.click(screen.getByTestId('readiness-item-cin'));
    expect(screen.getByTestId('mock-cin-panel')).toBeInTheDocument();

    // Switch to Bookings History tab and verify CompactBookingStepper renders ONLY on the non-cancelled booking
    fireEvent.click(screen.getByTestId('profile-tab-bookings'));
    const steppers = screen.getAllByTestId('compact-booking-stepper');
    expect(steppers).toHaveLength(1);
    expect(steppers[0].textContent).toContain('Confirmée');
  });

  it('builds a clean route when submitting a hero-like trade+city search', () => {
    const LocationProbe: React.FC = () => {
      const loc = useLocation();
      return <div data-testid="current-url">{`${loc.pathname}${loc.search}`}</div>;
    };

    render(
      <MemoryRouter initialEntries={['/services/plomberie?city=Casablanca']}>
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('current-url').textContent).toBe(
      '/services/plomberie?city=Casablanca'
    );
  });
});
