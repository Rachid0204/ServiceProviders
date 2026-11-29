import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { TRANSLATIONS } from '../i18n/translations';
import { VETTED_PROVIDERS } from '../data/providers';
import {
  createDefaultNotificationPreferences,
  type BookingRecord,
  type UserProfileRecord,
  type VettedProvider,
} from '../utils/marketplace';
import { UserProfile, type UserProfileProps } from '../components/profile/UserProfile';
import { DEFAULT_SYSTEM_SETTINGS } from '../utils/systemSettings';
import {
  MarketplaceContext,
  type MarketplaceContextValue,
} from '../app/providers/MarketplaceContext';
import { ProfileSettingsPage } from '../pages/customer/ProfileSettingsPage';

vi.mock('../firebase', () => ({
  db: {},
  auth: {},
  storage: {},
  appCheckStatus: { configured: false, active: false, siteKeyPresent: false },
  handleFirestoreError: vi.fn((err: unknown) => {
    throw err;
  }),
  reportFirestoreError: vi.fn(),
  OperationType: {
    LIST: 'list',
    GET: 'get',
    CREATE: 'create',
    UPDATE: 'update',
    WRITE: 'write',
    DELETE: 'delete',
  },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  query: vi.fn((...args: unknown[]) => ({ queryArgs: args })),
  where: vi.fn((...args: unknown[]) => ({ whereArgs: args })),
  orderBy: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn((_ref, onNext: (snap: unknown) => void) => {
    if (typeof onNext === 'function') {
      onNext({
        exists: () => true,
        data: () => ({
          uid: 'maalem-1',
          cinStatus: 'pending_review',
          cinFrontFileName: 'cin_recto.jpg',
          cinBackFileName: 'cin_verso.jpg',
          adminNote: 'Vérification en cours par notre équipe.',
        }),
        docs: [],
      });
    }
    return () => {};
  }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  addDoc: vi.fn().mockResolvedValue({ id: 'srv-new' }),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
}));

vi.mock('firebase/storage', () => ({
  ref: vi.fn(),
  uploadBytes: vi.fn().mockResolvedValue({}),
  getDownloadURL: vi.fn().mockResolvedValue('https://example.com/cin.jpg'),
}));

const sampleProvider: VettedProvider = {
  ...VETTED_PROVIDERS[0],
  id: 'maalem-1',
  fullNameFr: 'Hassan Benali',
  fullNameAr: 'حسن بنعلي',
  category: 'Plomberie',
  hourlyRateMAD: 180,
  fixedVisitFeeMAD: 100,
  experienceYears: 9,
  verifiedBadge: false,
  isAvailableNow: true,
  bioFr: 'Maâlem plombier qualifié avec 9 ans d’expérience à Casablanca.',
  bioAr: 'معلم سباك مؤهل بخبرة 9 سنوات في الدار البيضاء.',
};

const sampleBookings: BookingRecord[] = [
  {
    id: 'bk-active-1',
    bookingRef: 'MLK-2026-101',
    clientId: 'client-1',
    clientName: 'Youssef Amine',
    clientPhone: '+212661000111',
    providerId: sampleProvider.id,
    providerName: sampleProvider.fullNameFr,
    providerPhone: sampleProvider.phone,
    category: 'Plomberie',
    serviceType: 'Réparation fuite sous évier cuisine',
    city: 'Casablanca',
    neighborhood: 'Maarif',
    addressPin: 'Rue 14, Appt 3, Maarif',
    description: 'Fuite active sous le siphon de la cuisine.',
    preferredDate: '2026-12-10',
    preferredTimeSlot: '09:00 - 12:00',
    paymentMethod: 'cmi_escrow',
    paymentStatus: 'escrow_held',
    estimatedMad: 280,
    status: 'accepted',
    createdAtIso: '2026-11-20',
  },
  {
    id: 'bk-completed-1',
    bookingRef: 'MLK-2026-102',
    clientId: 'client-1',
    clientName: 'Youssef Amine',
    clientPhone: '+212661000111',
    providerId: VETTED_PROVIDERS[1].id,
    providerName: VETTED_PROVIDERS[1].fullNameFr,
    providerPhone: VETTED_PROVIDERS[1].phone,
    category: 'Électricité',
    serviceType: 'Installation tableau électrique',
    city: 'Casablanca',
    neighborhood: 'Anfa',
    addressPin: 'Bd d’Anfa 42',
    description: 'Remplacement complet du disjoncteur différentiel.',
    preferredDate: '2026-11-05',
    preferredTimeSlot: '14:00 - 17:00',
    paymentMethod: 'cash_on_completion',
    paymentStatus: 'paid',
    estimatedMad: 500,
    status: 'completed',
    createdAtIso: '2026-11-01',
  },
  {
    id: 'bk-cancelled-1',
    bookingRef: 'MLK-2026-103',
    clientId: 'client-1',
    clientName: 'Youssef Amine',
    clientPhone: '+212661000111',
    providerId: VETTED_PROVIDERS[2].id,
    providerName: VETTED_PROVIDERS[2].fullNameFr,
    providerPhone: VETTED_PROVIDERS[2].phone,
    category: 'Climatisation',
    serviceType: 'Entretien climatiseur salon',
    city: 'Casablanca',
    neighborhood: 'Gauthier',
    addressPin: 'Rue Jean Jaurès, Gauthier',
    description: 'Nettoyage filtres et contrôle gaz.',
    preferredDate: '2026-10-15',
    preferredTimeSlot: '09:00 - 12:00',
    paymentMethod: 'cash_on_completion',
    estimatedMad: 320,
    status: 'cancelled',
    cancellationReason: 'Client indisponible',
    createdAtIso: '2026-10-10',
  },
];

function makeBaseProps(overrides: Partial<UserProfileProps> = {}): UserProfileProps {
  return {
    lang: 'fr',
    t: TRANSLATIONS.fr,
    firebaseUser: {
      uid: 'client-1',
      email: 'youssef@example.ma',
      displayName: 'Youssef Amine',
    } as User,
    currentProfile: {
      uid: 'client-1',
      role: 'client',
      fullName: 'Youssef Amine',
      phone: '+212661000111',
      city: 'Casablanca',
      neighborhood: 'Maarif',
      languagePref: 'fr',
    } as UserProfileRecord,
    ownProvider: null,
    allProviders: [sampleProvider, ...VETTED_PROVIDERS.slice(1)],
    bookings: sampleBookings,
    isPureProvider: false,
    onGoogleSignIn: vi.fn().mockResolvedValue(undefined),
    onSignOut: vi.fn().mockResolvedValue(undefined),
    onDeleteAccount: vi.fn().mockResolvedValue(undefined),
    onSaveProfile: vi.fn().mockResolvedValue(undefined),
    onSaveFullProviderCard: vi.fn().mockResolvedValue(undefined),
    onOpenAuth: vi.fn(),
    onBack: vi.fn(),
    onGoToProviderWorkspace: vi.fn(),
    onGoToClientWorkspace: vi.fn(),
    onExploreServices: vi.fn(),
    onOpenBookingDetail: vi.fn(),
    onOpenBookingChat: vi.fn(),
    onOpenBookingReschedule: vi.fn(),
    onOpenBookingCancel: vi.fn(),
    onOpenBookingReview: vi.fn(),
    onRebookProvider: vi.fn(),
    ...overrides,
  };
}

describe('UserProfile component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows a Maâlem to manage services, validate & save rates, and view CIN verification status', async () => {
    const user = userEvent.setup();
    const onSaveFullProviderCard = vi.fn().mockResolvedValue(undefined);

    render(
      <UserProfile
        {...makeBaseProps({
          firebaseUser: {
            uid: 'maalem-1',
            email: 'hassan@maalem.ma',
            displayName: 'Hassan Benali',
          } as User,
          currentProfile: {
            uid: 'maalem-1',
            role: 'provider',
            fullName: 'Hassan Benali',
            phone: '+212661222333',
            city: 'Casablanca',
            neighborhood: 'Maarif',
            languagePref: 'fr',
            specialty: 'Plomberie',
            hourlyRateMad: 180,
          } as UserProfileRecord,
          ownProvider: sampleProvider,
          isPureProvider: true,
          onSaveFullProviderCard,
        })}
      />
    );

    // Pure provider sees Account, Services & Rates, and CIN Verification (not Booking History)
    expect(screen.getByTestId('profile-tab-account')).toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-services_rates')).toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-cin_verification')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-tab-bookings')).not.toBeInTheDocument();

    // Switch to Services & Rates tab
    await user.click(screen.getByTestId('profile-tab-services_rates'));
    const hourlyInput = screen.getByLabelText(/Tarif horaire/i);
    expect(hourlyInput).toHaveValue(180);

    // Trigger rate validation error when hourly rate is below 50 MAD
    await user.clear(hourlyInput);
    await user.type(hourlyInput, '20');
    await user.click(screen.getByRole('button', { name: /Enregistrer mes tarifs/i }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(onSaveFullProviderCard).not.toHaveBeenCalled();

    // Enter valid rate and save
    await user.clear(hourlyInput);
    await user.type(hourlyInput, '240');
    await user.click(screen.getByRole('button', { name: /Enregistrer mes tarifs/i }));

    await waitFor(() => {
      expect(onSaveFullProviderCard).toHaveBeenCalledTimes(1);
    });
    expect(onSaveFullProviderCard.mock.calls[0][0]).toMatchObject({
      hourlyRateMAD: 240,
      fixedVisitFeeMAD: 100,
      category: 'Plomberie',
    });

    // Switch to CIN Verification tab and confirm KYC panel renders live status
    await user.click(screen.getByTestId('profile-tab-cin_verification'));
    expect(
      screen.getByRole('heading', { name: /Vérification d’Identité \(CIN\)/i })
    ).toBeInTheDocument();
  });

  it('allows a Client to filter, search, and trigger actions on booking history', async () => {
    const user = userEvent.setup();
    const onOpenBookingDetail = vi.fn();
    const onOpenBookingChat = vi.fn();
    const onOpenBookingReschedule = vi.fn();
    const onOpenBookingCancel = vi.fn();
    const onOpenBookingReview = vi.fn();
    const onRebookProvider = vi.fn();

    render(
      <UserProfile
        {...makeBaseProps({
          initialTab: 'bookings',
          onOpenBookingDetail,
          onOpenBookingChat,
          onOpenBookingReschedule,
          onOpenBookingCancel,
          onOpenBookingReview,
          onRebookProvider,
        })}
      />
    );

    // Pure client sees Account & Booking History only
    expect(screen.getByTestId('profile-tab-account')).toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-bookings')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-tab-services_rates')).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-tab-cin_verification')).not.toBeInTheDocument();

    // All 3 bookings visible initially
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    // Filter to Completed
    await user.click(screen.getByRole('button', { name: /Terminées/i }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText(/Installation tableau électrique/i)).toBeInTheDocument();

    // Trigger Review & Rebook actions on completed booking
    await user.click(screen.getByRole('button', { name: /Laisser un avis/i }));
    expect(onOpenBookingReview).toHaveBeenCalledWith(sampleBookings[1]);

    await user.click(screen.getByRole('button', { name: /Réserver à nouveau/i }));
    expect(onRebookProvider).toHaveBeenCalledWith(VETTED_PROVIDERS[1]);

    // Filter to Active and test Detail, Chat, Reschedule, Cancel
    await user.click(screen.getByRole('button', { name: /En cours/i }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Détails/i }));
    expect(onOpenBookingDetail).toHaveBeenCalledWith(sampleBookings[0]);

    await user.click(screen.getByRole('button', { name: /Chat/i }));
    expect(onOpenBookingChat).toHaveBeenCalledWith(sampleBookings[0]);

    await user.click(screen.getByRole('button', { name: /Reprogrammer/i }));
    expect(onOpenBookingReschedule).toHaveBeenCalledWith(sampleBookings[0]);

    await user.click(screen.getByRole('button', { name: /Annuler/i }));
    expect(onOpenBookingCancel).toHaveBeenCalledWith(sampleBookings[0]);

    // Search filter with non-matching term renders empty filtered state & reset button
    await user.click(screen.getByRole('button', { name: /Toutes/i }));
    const searchInput = screen.getByRole('searchbox');
    await user.type(searchInput, 'introuvable-xyz');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Réinitialiser les filtres/i }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('supports dual-role (both) accounts in Arabic RTL and syncs URL tab parameter via ProfileSettingsPage', async () => {
    const user = userEvent.setup();
    const dualProfile: UserProfileRecord = {
      uid: 'client-1',
      role: 'both',
      fullName: 'يوسف أمين',
      phone: '+212661000111',
      city: 'Casablanca',
      neighborhood: 'المعاريف',
      languagePref: 'ar',
      specialty: 'Plomberie',
      hourlyRateMad: 200,
      verifiedBadge: false,
    };

    const ctxValue: MarketplaceContextValue = {
      lang: 'ar',
      t: TRANSLATIONS.ar,
      isAr: true,
      setLang: vi.fn(),
      toggleLanguage: vi.fn(),
      firebaseUser: {
        uid: 'client-1',
        email: 'youssef@example.ma',
        displayName: 'يوسف أمين',
      } as User,
      authReady: true,
      profileLoaded: true,
      isVerified: true,
      mustVerifyEmail: false,
      userProfile: dualProfile,
      signupRoleIntent: null,
      setSignupRoleIntent: vi.fn(),
      effectiveRole: 'both',
      isPureProvider: false,
      canExplore: true,
      hasAdminAccess: false,
      isCheckingAdmin: false,
      refreshVerificationStatus: vi.fn().mockResolvedValue(true),
      signInWithGoogle: vi.fn().mockResolvedValue(null),
      signOutUser: vi.fn().mockResolvedValue(undefined),
      deleteAccount: vi.fn().mockResolvedValue(undefined),
      handleSaveProfile: vi.fn().mockResolvedValue(undefined),
      saveFullProviderCard: vi.fn().mockResolvedValue(undefined),
      systemSettings: DEFAULT_SYSTEM_SETTINGS,
      updateLocalSettings: vi.fn(),
      supportWhatsAppUrl: 'https://wa.me/212661428910',
      allProviders: [sampleProvider, ...VETTED_PROVIDERS.slice(1)],
      firestoreProviders: [sampleProvider, ...VETTED_PROVIDERS.slice(1)],
      isLoadingProviders: false,
      hasMoreProviders: false,
      isLoadingMoreProviders: false,
      loadMoreProviders: vi.fn().mockResolvedValue(undefined),
      queryProvidersByFilters: vi.fn().mockResolvedValue(undefined),
      ownProvider: sampleProvider,
      favoriteProviderIds: [],
      toggleFavoriteProvider: vi.fn().mockResolvedValue(undefined),
      toggleProviderAvailability: vi.fn().mockResolvedValue(undefined),
      applyAdminProviderOverride: vi.fn(),
      removeProviderReview: vi.fn().mockResolvedValue(undefined),
      bookings: sampleBookings,
      bookingActionError: null,
      clearBookingActionError: vi.fn(),
      submitBooking: vi.fn().mockResolvedValue(null),
      updateBookingStatus: vi.fn().mockResolvedValue(undefined),
      submitRevisedQuote: vi.fn().mockResolvedValue(undefined),
      respondToRevisedQuote: vi.fn().mockResolvedValue(undefined),
      clientConfirmAndReleaseEscrow: vi.fn().mockResolvedValue(undefined),
      cancelBookingWithReason: vi.fn().mockResolvedValue(undefined),
      rescheduleBooking: vi.fn().mockResolvedValue(undefined),
      submitClientReview: vi.fn().mockResolvedValue(undefined),
      applyAdminBookingPatch: vi.fn(),
      openJobPosts: [],
      myClientJobPosts: [],
      myProposalsByJobId: {},
      jobActionError: null,
      clearJobActionError: vi.fn(),
      createJobPost: vi.fn().mockResolvedValue(null),
      cancelJobPost: vi.fn().mockResolvedValue(undefined),
      submitJobProposal: vi.fn().mockResolvedValue(undefined),
      withdrawJobProposal: vi.fn().mockResolvedValue(undefined),
      rejectJobProposal: vi.fn().mockResolvedValue(undefined),
      acceptProposalAndCreateBooking: vi.fn().mockResolvedValue(null),
      clientActiveCount: 1,
      providerPendingCount: 0,
      openJobsCount: 0,
      notifications: [],
      unreadNotificationCount: 0,
      notificationPreferences: createDefaultNotificationPreferences('client-1'),
      markNotificationRead: vi.fn().mockResolvedValue(undefined),
      markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
      deleteNotification: vi.fn().mockResolvedValue(undefined),
      saveNotificationPreferences: vi.fn().mockResolvedValue(undefined),
      conversationsByBookingId: {},
      unreadConversationsCount: 0,
      markConversationRead: vi.fn().mockResolvedValue(undefined),
      updateConversationOnMessage: vi.fn().mockResolvedValue(undefined),
      toggleBlockConversation: vi.fn().mockResolvedValue(undefined),
      submitChatReport: vi.fn().mockResolvedValue(undefined),
      disputes: [],
      openDisputesCount: 0,
      openDispute: vi.fn().mockResolvedValue(null),
      authModalIntent: null,
      setAuthModalIntent: vi.fn(),
      isPostJobModalOpen: false,
      setIsPostJobModalOpen: vi.fn(),
      bookingProvider: null,
      bookingServiceItem: null,
      setBookingProvider: vi.fn(),
      openBookingModal: vi.fn(),
      detailBooking: null,
      setDetailBooking: vi.fn(),
      cancellingBooking: null,
      setCancellingBooking: vi.fn(),
      reschedulingBooking: null,
      setReschedulingBooking: vi.fn(),
      reviewingBooking: null,
      setReviewingBooking: vi.fn(),
      handleAuthSuccess: vi.fn(),
      handleEmailVerifiedRedirect: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={['/profile?tab=services_rates']}>
        <MarketplaceContext.Provider value={ctxValue}>
          <ProfileSettingsPage />
        </MarketplaceContext.Provider>
      </MemoryRouter>
    );

    // Dual role sees all 4 tabs
    expect(screen.getByTestId('profile-tab-account')).toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-services_rates')).toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-cin_verification')).toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-bookings')).toBeInTheDocument();

    // Starts directly on services_rates from ?tab=services_rates
    expect(screen.getByTestId('profile-tab-services_rates')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('heading', { name: /الأسعار الأساسية والتوفر/i })).toBeInTheDocument();

    // Switch to bookings tab and verify Arabic bookings view loads
    await user.click(screen.getByTestId('profile-tab-bookings'));
    expect(screen.getByTestId('profile-tab-bookings')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
});
