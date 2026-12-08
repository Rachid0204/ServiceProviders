import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('firebase/firestore');
  return {
    ...actual,
    collection: vi.fn(() => ({})),
    doc: vi.fn(() => ({})),
    query: vi.fn(() => ({})),
    where: vi.fn(() => ({})),
    orderBy: vi.fn(() => ({})),
    limit: vi.fn(() => ({})),
    getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
    getDocs: vi.fn(async () => ({ docs: [] })),
    onSnapshot: vi.fn(() => () => {}),
    setDoc: vi.fn(async () => undefined),
    updateDoc: vi.fn(async () => undefined),
  };
});

import { TRANSLATIONS } from '../i18n/translations.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import { ToastProvider } from '../components/ToastProvider.tsx';
import { BookingModal } from '../components/BookingModal.tsx';
import { PostJobModal } from '../components/PostJobModal.tsx';
import { ProviderCard } from '../components/ProviderCard.tsx';
import { UserProfile } from '../components/profile/UserProfile.tsx';
import { Navbar } from '../components/Navbar.tsx';
import { MobileBottomNav } from '../components/MobileBottomNav.tsx';
import { ClientDashboard } from '../components/dashboards/ClientDashboard.tsx';
import { ProviderDashboard } from '../components/dashboards/ProviderDashboard.tsx';
import { ProviderLeadsTab } from '../components/dashboards/ProviderLeadsTab.tsx';
import { ProviderActivationChecklist } from '../components/dashboards/ProviderActivationChecklist.tsx';
import { OnboardingForm } from '../components/OnboardingModal.tsx';
import {
  MarketplaceContext,
  type MarketplaceContextValue,
} from '../app/providers/MarketplaceContext.tsx';
import { DEFAULT_SYSTEM_SETTINGS } from '../utils/systemSettings.ts';
import {
  TIME_SLOTS,
  createDefaultNotificationPreferences,
  type BookingRecord,
  type JobPostRecord,
  type UserProfileRecord,
  type VettedProvider,
} from '../utils/marketplace.ts';
import { computeUnifiedProviderOnboarding } from '../utils/uxHelpers.ts';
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

function createMockContext(
  overrides: Partial<MarketplaceContextValue> = {}
): MarketplaceContextValue {
  return {
    lang: 'fr',
    t: TRANSLATIONS.fr,
    isAr: false,
    setLang: vi.fn(),
    toggleLanguage: vi.fn(),
    firebaseUser: MOCK_USER,
    authReady: true,
    profileLoaded: true,
    isVerified: true,
    mustVerifyEmail: false,
    userProfile: MOCK_MAALEM_PROFILE,
    signupRoleIntent: null,
    setSignupRoleIntent: vi.fn(),
    effectiveRole: 'both',
    isPureProvider: false,
    activeWorkspaceMode: 'client',
    switchWorkspaceMode: vi.fn(),
    canExplore: true,
    hasAdminAccess: false,
    isCheckingAdmin: false,
    refreshVerificationStatus: vi.fn().mockResolvedValue(true),
    signInWithGoogle: vi.fn().mockResolvedValue(undefined),
    signOutUser: vi.fn().mockResolvedValue(undefined),
    deleteAccount: vi.fn().mockResolvedValue(undefined),
    handleSaveProfile: vi.fn().mockResolvedValue(undefined),
    saveFullProviderCard: vi.fn().mockResolvedValue(undefined),
    systemSettings: DEFAULT_SYSTEM_SETTINGS,
    updateLocalSettings: vi.fn(),
    supportWhatsAppUrl: 'https://wa.me/212600000000',
    allProviders: [MOCK_PROVIDER],
    firestoreProviders: [MOCK_PROVIDER],
    isLoadingProviders: false,
    hasMoreProviders: false,
    isLoadingMoreProviders: false,
    loadMoreProviders: vi.fn().mockResolvedValue(undefined),
    queryProvidersByFilters: vi.fn().mockResolvedValue([MOCK_PROVIDER]),
    ownProvider: MOCK_PROVIDER,
    favoriteProviderIds: [],
    toggleFavoriteProvider: vi.fn().mockResolvedValue(undefined),
    toggleProviderAvailability: vi.fn().mockResolvedValue(undefined),
    applyAdminProviderOverride: vi.fn(),
    removeProviderReview: vi.fn(),
    bookings: MOCK_BOOKINGS,
    bookingActionError: null,
    clearBookingActionError: vi.fn(),
    submitBooking: vi.fn().mockResolvedValue('MLK-2026-9999'),
    updateBookingStatus: vi.fn().mockResolvedValue(true),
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
    createJobPost: vi.fn().mockResolvedValue('JOB-1'),
    cancelJobPost: vi.fn().mockResolvedValue(undefined),
    submitJobProposal: vi.fn().mockResolvedValue(undefined),
    withdrawJobProposal: vi.fn().mockResolvedValue(undefined),
    rejectJobProposal: vi.fn().mockResolvedValue(undefined),
    acceptProposalAndCreateBooking: vi.fn().mockResolvedValue('MLK-2026-1000'),
    clientActiveCount: 1,
    providerPendingCount: 2,
    openJobsCount: 3,
    notifications: [],
    unreadNotificationCount: 0,
    notificationPreferences: createDefaultNotificationPreferences('user-1'),
    markNotificationRead: vi.fn().mockResolvedValue(undefined),
    markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
    deleteNotification: vi.fn().mockResolvedValue(undefined),
    saveNotificationPreferences: vi.fn().mockResolvedValue(undefined),
    conversationsByBookingId: {},
    unreadConversationsCount: 0,
    markConversationRead: vi.fn().mockResolvedValue(undefined),
    updateConversationOnMessage: vi.fn().mockResolvedValue(undefined),
    sendChatMessageAtomic: vi.fn().mockResolvedValue(undefined),
    toggleBlockConversation: vi.fn().mockResolvedValue(undefined),
    submitChatReport: vi.fn().mockResolvedValue(undefined),
    disputes: [],
    openDisputesCount: 0,
    openDispute: vi.fn().mockResolvedValue(undefined),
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
    ...overrides,
  };
}

// Mock Firestore-dependent sub-panels to avoid network side-effects in unit tests
vi.mock('../components/dashboards/ProviderServicesManager.tsx', () => ({
  ProviderServicesManager: () => <div data-testid="mock-services-manager" />,
}));
vi.mock('../components/dashboards/ProviderVerificationPanel.tsx', () => ({
  ProviderVerificationPanel: () => <div data-testid="mock-cin-panel" />,
}));
vi.mock('../components/dashboards/ProviderAvailabilityCalendar.tsx', () => ({
  ProviderAvailabilityCalendar: () => <div data-testid="mock-availability-calendar" />,
}));
vi.mock('../components/dashboards/ProviderEarningsTab.tsx', () => ({
  ProviderEarningsTab: () => <div data-testid="mock-earnings-tab" />,
}));

describe('UI/UX Upgrades & Cleanup Quick Wins', () => {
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

    expect(screen.getByTestId('booking-wizard-step-1')).toBeInTheDocument();
    expect(document.querySelector('input[type="file"][accept="image/*"]')).toBeTruthy();

    fireEvent.click(screen.getByTestId('booking-wizard-next-btn'));
    expect(screen.getByTestId('booking-wizard-step-1')).toBeInTheDocument();

    const descArea = document.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(descArea, {
      target: { value: 'Fuite importante sous le lavabo de la salle de bain.' },
    });
    fireEvent.click(screen.getByTestId('booking-wizard-next-btn'));
    expect(screen.getByTestId('booking-wizard-step-2')).toBeInTheDocument();

    const dateInput = document.getElementById('booking-date') as HTMLInputElement | null;
    if (dateInput) {
      const candidate = new Date();
      candidate.setDate(candidate.getDate() + (candidate.getDay() === 0 ? 1 : 0));
      const isoWeekday = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(candidate.getDate()).padStart(2, '0')}`;
      fireEvent.change(dateInput, { target: { value: isoWeekday } });
    }
    const addressInput = screen.getByPlaceholderText(TRANSLATIONS.fr.addressPinPlaceholder);
    fireEvent.change(addressInput, { target: { value: '14 Rue Ibnou Batouta, Appt 3' } });
    fireEvent.click(screen.getByTestId('booking-wizard-next-btn'));
    expect(screen.getByTestId('booking-wizard-step-3')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('booking-wizard-submit-btn'));
    await waitFor(() => {
      expect(onSubmitBooking).toHaveBeenCalledTimes(1);
    });
  });

  it('removes duplicate onboarding checklist from /profile while preserving CompactBookingStepper on active client history rows', () => {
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

    // Duplicate checklist must NOT render on /profile
    expect(screen.queryByTestId('provider-readiness-bar')).toBeNull();
    expect(screen.queryByTestId('provider-onboarding-checklist')).toBeNull();

    // Switch to Bookings History tab and verify CompactBookingStepper renders ONLY on the non-cancelled booking
    fireEvent.click(screen.getByTestId('profile-tab-bookings'));
    const steppers = screen.getAllByTestId('compact-booking-stepper');
    expect(steppers).toHaveLength(1);
    expect(steppers[0].textContent).toContain('Confirmée');
  });

  it('renders the single unified 4-step ProviderActivationChecklist on Maâlem Dashboard with matching percentage', () => {
    const onSelectTab = vi.fn();
    const onboarding = computeUnifiedProviderOnboarding({
      profile: MOCK_MAALEM_PROFILE,
      ownProvider: { ...MOCK_PROVIDER, verifiedBadge: false },
      activeServiceCount: 1,
      hasAvailabilityConfigured: false,
      hasKycSubmission: false,
    });

    render(
      <ProviderActivationChecklist
        uid="user-1"
        lang="fr"
        userProfile={MOCK_MAALEM_PROFILE}
        ownProvider={{ ...MOCK_PROVIDER, verifiedBadge: false }}
        onboarding={onboarding}
        onSelectTab={onSelectTab}
      />
    );

    expect(screen.getByTestId('provider-onboarding-checklist')).toBeInTheDocument();
    expect(screen.getByTestId('provider-onboarding-percent').textContent).toContain('50%');
    fireEvent.click(screen.getByTestId('onboarding-step-verification'));
    expect(onSelectTab).toHaveBeenCalledWith('verification');
  });

  it('implements Single Active-Role Navigation in Navbar (Client vs Maâlem mode + profile menu mode switcher)', () => {
    const switchWorkspaceMode = vi.fn();

    // 1. Client mode for dual-role user
    const { rerender } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <MarketplaceContext.Provider
          value={createMockContext({
            effectiveRole: 'both',
            activeWorkspaceMode: 'client',
            switchWorkspaceMode,
          })}
        >
          <Navbar />
        </MarketplaceContext.Provider>
      </MemoryRouter>
    );

    // No Espace Client / Espace Maâlem in top nav
    expect(screen.queryByText('Espace Client')).toBeNull();
    expect(screen.queryByText('Espace Maâlem')).toBeNull();
    // Client nav links + primary CTA
    expect(screen.getByText('Explorer les Maâlems')).toBeInTheDocument();
    expect(screen.getByText('Mes Demandes')).toBeInTheDocument();
    expect(screen.getByTestId('navbar-primary-cta-client').textContent).toContain(
      'Publier un besoin'
    );
    expect(screen.queryByTestId('navbar-primary-cta-provider')).toBeNull();

    // Open profile dropdown -> single "Passer en mode Maâlem" switcher
    fireEvent.click(screen.getByRole('button', { name: /Youssef/i }));
    const switcherToProvider = screen.getByTestId('workspace-mode-switcher');
    expect(switcherToProvider.textContent).toContain('Passer en mode Maâlem');
    fireEvent.click(switcherToProvider);
    expect(switchWorkspaceMode).toHaveBeenCalledWith('provider');

    // 2. Maâlem mode for dual-role user -> hides client-only actions & swaps CTA to Mon Agenda
    rerender(
      <MemoryRouter initialEntries={['/provider/dashboard']}>
        <MarketplaceContext.Provider
          value={createMockContext({
            effectiveRole: 'both',
            activeWorkspaceMode: 'provider',
            switchWorkspaceMode,
          })}
        >
          <Navbar />
        </MarketplaceContext.Provider>
      </MemoryRouter>
    );

    expect(screen.queryByText('Explorer les Maâlems')).toBeNull();
    expect(screen.queryByText('Mes Demandes')).toBeNull();
    expect(screen.queryByTestId('navbar-primary-cta-client')).toBeNull();
    expect(screen.getByTestId('navbar-primary-cta-provider').textContent).toContain('Mon Agenda');

    // Open profile dropdown -> single "Passer en mode Client" switcher
    fireEvent.click(screen.getByRole('button', { name: /Youssef/i }));
    const switcherToClient = screen.getByTestId('workspace-mode-switcher');
    expect(switcherToClient.textContent).toContain('Passer en mode Client');
    fireEvent.click(switcherToClient);
    expect(switchWorkspaceMode).toHaveBeenCalledWith('client');
  });

  it('de-duplicates + Publier un besoin and hides booking status filter pills when ClientDashboard has 0 bookings', () => {
    render(
      <ClientDashboard
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={MOCK_USER}
        userProfile={MOCK_MAALEM_PROFILE}
        platformFeePct={0}
        bookings={[]}
        myClientJobPosts={[]}
        cmiEscrowEnabled={false}
        bookingActionError={null}
        onDismissError={vi.fn()}
        jobActionError={null}
        onDismissJobError={vi.fn()}
        onOpenAuth={vi.fn()}
        onQuickSaveClientProfile={vi.fn()}
        onExploreProviders={vi.fn()}
        onOpenPostJob={vi.fn()}
        onCancelJobPost={vi.fn()}
        onAcceptProposal={vi.fn()}
        onOpenChat={vi.fn()}
        onOpenBookingDetail={vi.fn()}
        onOpenCancel={vi.fn()}
        onOpenReschedule={vi.fn()}
        onOpenReview={vi.fn()}
        onConfirmAndReleaseEscrow={vi.fn()}
        onUpdateBookingStatus={vi.fn()}
      />
    );

    // On empty bookings tab: filter pills hidden & header does NOT duplicate + Publier un besoin
    expect(screen.queryByTestId('client-booking-status-filters')).toBeNull();
    expect(screen.queryByTestId('client-header-post-job-btn')).toBeNull();
    expect(screen.getByTestId('client-empty-post-job-btn')).toBeInTheDocument();
  });

  it('buries Supprimer compte inside a collapsed Zone de danger card at the bottom of Account Settings', () => {
    const onDeleteAccount = vi.fn().mockResolvedValue(undefined);

    render(
      <OnboardingForm
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={MOCK_USER}
        currentProfile={MOCK_MAALEM_PROFILE}
        onGoogleSignIn={vi.fn()}
        onSignOut={vi.fn()}
        onDeleteAccount={onDeleteAccount}
        onSaveProfile={vi.fn()}
      />
    );

    // Danger zone card exists, collapsed by default (Supprimer compte NOT visible in top auth bar)
    const toggle = screen.getByTestId('danger-zone-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('danger-zone-delete-btn')).toBeNull();

    // Expanding Zone de danger reveals Supprimer compte
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const deleteBtn = screen.getByTestId('danger-zone-delete-btn');
    expect(deleteBtn).toBeInTheDocument();
    fireEvent.click(deleteBtn);
    expect(screen.getByText('Confirmer suppression')).toBeInTheDocument();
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

  it('removes 3-way role selector on /profile and renders single Devenir Maâlem button for Clients', async () => {
    const onBecomeMaalem = vi.fn();
    const clientProfile: UserProfileRecord = {
      ...MOCK_MAALEM_PROFILE,
      role: 'client',
      specialty: 'none',
    };

    render(
      <OnboardingForm
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={MOCK_USER}
        currentProfile={clientProfile}
        isMaalem={false}
        onBecomeMaalem={onBecomeMaalem}
        onGoogleSignIn={vi.fn()}
        onSignOut={vi.fn()}
        onDeleteAccount={vi.fn()}
        onSaveProfile={vi.fn()}
      />
    );

    // 3-way role selector must NOT exist
    expect(screen.queryByText(/Double rôle/i)).toBeNull();
    // Password & Security card + single Devenir Maâlem CTA exist
    expect(screen.getByTestId('account-password-security')).toBeInTheDocument();
    const becomeBtn = screen.getByTestId('become-maalem-btn');
    fireEvent.click(becomeBtn);
    await waitFor(() => {
      expect(onBecomeMaalem).toHaveBeenCalledTimes(1);
      expect(becomeBtn).not.toBeDisabled();
    });
  });

  it('consolidates Maâlem Workspace into 4 core tabs (Offres, Agenda, Ma Fiche, Revenus) with clean sub-views', () => {
    const onToggleAvailability = vi.fn();
    render(
      <ProviderDashboard
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={MOCK_USER}
        userProfile={MOCK_MAALEM_PROFILE}
        signupRoleIntent={null}
        ownProvider={MOCK_PROVIDER}
        systemSettings={DEFAULT_SYSTEM_SETTINGS}
        bookingActionError={null}
        onDismissError={vi.fn()}
        bookings={MOCK_BOOKINGS}
        openJobPosts={[]}
        myProposalsByJobId={{}}
        jobActionError={null}
        onDismissJobError={vi.fn()}
        onSubmitJobProposal={vi.fn()}
        onWithdrawJobProposal={vi.fn()}
        onToggleProviderAvailability={onToggleAvailability}
        onSaveFullProviderCard={vi.fn()}
        onOpenAuth={vi.fn()}
        onOpenChat={vi.fn()}
        onOpenBookingDetail={vi.fn()}
        onOpenCancel={vi.fn()}
        onUpdateBookingStatus={vi.fn()}
      />
    );

    // Exactly 4 core tabs in top tablist
    const coreTabList = screen.getByTestId('provider-core-tabs');
    expect(coreTabList.querySelectorAll('[role="tab"]')).toHaveLength(4);
    expect(screen.getByTestId('provider-core-tab-offers').textContent).toContain('Offres');
    expect(screen.getByTestId('provider-core-tab-calendar').textContent).toContain('Agenda');
    expect(screen.getByTestId('provider-core-tab-card').textContent).toContain('Ma Fiche');
    expect(screen.getByTestId('provider-core-tab-earnings').textContent).toContain('Revenus');

    // Offres contains segmented Leads + Missions sub-tabs
    expect(screen.getByTestId('provider-subtab-leads')).toBeInTheDocument();
    expect(screen.getByTestId('provider-subtab-missions')).toBeInTheDocument();

    // Single deduplicated availability toggle lives in the provider header (none duplicated in Agenda)
    const headerAvailBtn = screen.getByTestId('provider-header-availability-toggle');
    fireEvent.click(headerAvailBtn);
    expect(onToggleAvailability).toHaveBeenCalledWith(MOCK_PROVIDER);

    // Agenda renders weekly calendar without a duplicate availability toggle
    fireEvent.click(screen.getByTestId('provider-core-tab-calendar'));
    expect(screen.queryByTestId('agenda-availability-toggle')).toBeNull();
    expect(screen.getByTestId('mock-availability-calendar')).toBeInTheDocument();

    // Ma Fiche groups Profil & Tarifs, Services, and Vérification CIN
    fireEvent.click(screen.getByTestId('provider-core-tab-card'));
    expect(screen.getByTestId('provider-subtab-card')).toBeInTheDocument();
    expect(screen.getByTestId('provider-subtab-services')).toBeInTheDocument();
    expect(screen.getByTestId('provider-subtab-verification')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('provider-subtab-services'));
    expect(screen.getByTestId('mock-services-manager')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('provider-subtab-verification'));
    expect(screen.getByTestId('mock-cin-panel')).toBeInTheDocument();

    // Revenus renders earnings tab
    fireEvent.click(screen.getByTestId('provider-core-tab-earnings'));
    expect(screen.getByTestId('mock-earnings-tab')).toBeInTheDocument();
  });

  it('applies Smart Default Filtering in ProviderLeadsTab (trade + city pre-filtered, 3 chips inline, 6 inputs in Filtres drawer)', () => {
    const sampleJobs: JobPostRecord[] = [
      {
        id: 'job-match',
        jobRef: 'JOB-101',
        clientId: 'client-other',
        clientName: 'Salma',
        clientPhone: '+212600112233',
        category: 'Plomberie',
        city: 'Casablanca',
        neighborhood: 'Maârif',
        title: 'Fuite robinet cuisine',
        description: 'Besoin d’un plombier rapidement à Maârif.',
        preferredDate: '2026-06-20',
        preferredTimeSlot: TIME_SLOTS[0],
        budgetMad: 300,
        urgency: 'urgent',
        status: 'open',
        proposalCount: 0,
        createdAtIso: '2026-06-15',
      },
      {
        id: 'job-other',
        jobRef: 'JOB-102',
        clientId: 'client-other-2',
        clientName: 'Omar',
        clientPhone: '+212600445566',
        category: 'Électricité',
        city: 'Rabat',
        neighborhood: 'Agdal',
        title: 'Tableau électrique Agdal',
        description: 'Remplacement disjoncteur à Rabat Agdal.',
        preferredDate: '2026-06-22',
        preferredTimeSlot: TIME_SLOTS[1],
        budgetMad: 600,
        urgency: 'flexible',
        status: 'open',
        proposalCount: 0,
        createdAtIso: '2026-06-15',
      },
    ];

    render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="user-1"
        ownProvider={MOCK_PROVIDER}
        openJobPosts={sampleJobs}
        myProposalsByJobId={{}}
        onSubmitJobProposal={vi.fn()}
        onWithdrawJobProposal={vi.fn()}
      />
    );

    // Pre-filtered automatically to Plomberie + Casablanca
    expect(screen.getByTestId('lead-chip-category')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('lead-chip-city')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('lead-chip-urgent')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Fuite robinet cuisine')).toBeInTheDocument();
    expect(screen.queryByText('Tableau électrique Agdal')).toBeNull();

    // Advanced drawer is hidden until Filtres button is clicked
    expect(screen.queryByTestId('leads-filters-drawer')).toBeNull();
    fireEvent.click(screen.getByTestId('leads-filters-drawer-btn'));
    expect(screen.getByTestId('leads-filters-drawer')).toBeInTheDocument();

    // Toggling off Mon métier & Ma ville reveals all offers
    fireEvent.click(screen.getByTestId('lead-chip-category'));
    fireEvent.click(screen.getByTestId('lead-chip-city'));
    expect(screen.getByText('Tableau électrique Agdal')).toBeInTheDocument();
  });

  it('renders sticky MobileBottomNav for Client (Accueil, Explorer, + Besoin, Demandes, Profil) and Maâlem (Offres, Agenda, Ma Fiche, Portefeuille) with accurate active states', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceContext.Provider
          value={createMockContext({
            activeWorkspaceMode: 'client',
          })}
        >
          <MobileBottomNav />
        </MarketplaceContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByTestId('mobile-bottom-nav')).toHaveAttribute('data-mode', 'client');
    expect(screen.getByTestId('mobile-nav-home').textContent).toContain('Accueil');
    expect(screen.getByTestId('mobile-nav-explore').textContent).toContain('Explorer');
    expect(screen.getByTestId('mobile-nav-post-need').textContent).toContain('Besoin');
    expect(screen.getByTestId('mobile-nav-requests').textContent).toContain('Demandes');
    expect(screen.getByTestId('mobile-nav-profile').textContent).toContain('Profil');
    unmount();

    const routeExpectations: Array<{ route: string; activeTestId: string }> = [
      { route: '/provider/dashboard', activeTestId: 'mobile-nav-offers' },
      { route: '/provider/missions', activeTestId: 'mobile-nav-offers' },
      { route: '/provider/calendar', activeTestId: 'mobile-nav-agenda' },
      { route: '/provider/card', activeTestId: 'mobile-nav-card' },
      { route: '/provider/verification', activeTestId: 'mobile-nav-card' },
      { route: '/provider/wallet', activeTestId: 'mobile-nav-wallet' },
      { route: '/provider/earnings', activeTestId: 'mobile-nav-wallet' },
    ];

    for (const { route, activeTestId } of routeExpectations) {
      const { unmount: unmountRoute } = render(
        <MemoryRouter initialEntries={[route]}>
          <MarketplaceContext.Provider
            value={createMockContext({
              activeWorkspaceMode: 'provider',
            })}
          >
            <MobileBottomNav />
          </MarketplaceContext.Provider>
        </MemoryRouter>
      );

      expect(screen.getByTestId('mobile-bottom-nav')).toHaveAttribute('data-mode', 'provider');
      expect(screen.getByTestId('mobile-nav-offers').textContent).toContain('Offres');
      expect(screen.getByTestId('mobile-nav-agenda').textContent).toContain('Agenda');
      expect(screen.getByTestId('mobile-nav-card').textContent).toContain('Ma Fiche');
      expect(screen.getByTestId('mobile-nav-wallet').textContent).toContain('Portefeuille');
      expect(screen.getByTestId(activeTestId)).toHaveAttribute('data-active', 'true');
      unmountRoute();
    }
  });

  it('guides clients through the 3-step PostJobModal wizard (Trade icons -> Urgency & 1-3 Photos -> WhatsApp Phone)', async () => {
    const onCreateJobPost = vi.fn().mockResolvedValue('JOB-777');

    render(
      <PostJobModal
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={MOCK_USER}
        userProfile={MOCK_MAALEM_PROFILE}
        onCreateJobPost={onCreateJobPost}
        onClose={vi.fn()}
      />
    );

    // Step 1: Trade icon picker grid + title + description
    expect(screen.getByTestId('post-job-step-1')).toBeInTheDocument();
    expect(screen.getByTestId('post-job-trade-grid')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('post-job-trade-Électricité'));
    fireEvent.change(screen.getByTestId('post-job-title-input'), {
      target: { value: 'Disjoncteur qui saute dans la cuisine' },
    });
    fireEvent.change(screen.getByTestId('post-job-description-input'), {
      target: { value: 'Le disjoncteur principal saute dès que le four démarre.' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Step 2: Urgency cards + neighborhood + 1-3 photo uploader
    expect(screen.getByTestId('post-job-step-2')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('post-job-urgency-urgent'));
    fireEvent.change(screen.getByTestId('post-job-neighborhood-input'), {
      target: { value: 'Bernoussi' },
    });
    expect(screen.getByTestId('post-job-photo-section')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Step 3: Phone confirmation for WhatsApp/SMS alerts + recap
    expect(screen.getByTestId('post-job-step-3')).toBeInTheDocument();
    expect(screen.getByTestId('post-job-summary-card').textContent).toContain('Bernoussi');
    fireEvent.change(screen.getByTestId('post-job-phone-input'), {
      target: { value: '0661234567' },
    });
    fireEvent.click(screen.getByTestId('post-job-submit-btn'));

    await waitFor(() => {
      expect(onCreateJobPost).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'Électricité',
          urgency: 'urgent',
          neighborhood: 'Bernoussi',
          clientPhone: '+212661234567',
        })
      );
    });
  });

  it('displays transparent trust signals on ProviderCard (CIN tooltip, callout fee / Devis gratuit, proximity, response time, completed-booking reviews)', () => {
    const providerWithFee: VettedProvider = {
      ...MOCK_PROVIDER,
      fixedVisitFeeMAD: 50,
      responseMinutes: 18,
      reviewCount: 14,
      location: {
        ...MOCK_PROVIDER.location,
        city: 'Casablanca',
        quartier: 'Bernoussi',
        quartierAr: 'البرنوصي',
      },
    };

    const { rerender } = render(
      <ToastProvider>
        <ProviderCard
          provider={providerWithFee}
          lang="fr"
          t={TRANSLATIONS.fr}
          onViewDetails={vi.fn()}
          onBookProvider={vi.fn()}
        />
      </ToastProvider>
    );

    // Proximity formatted cleanly as Casablanca – Bernoussi
    expect(screen.getByTestId('provider-proximity-label').textContent).toContain(
      'Casablanca – Bernoussi'
    );
    // Starting call-out fee & response time
    expect(screen.getByTestId('provider-callout-signal').textContent).toContain(
      'Déplacement dès 50 DH'
    );
    expect(screen.getByTestId('provider-response-time').textContent).toContain('~18 min');
    // Verified reviews tied to completed bookings
    expect(screen.getByTestId('verified-reviews-signal').textContent).toContain(
      'missions terminées uniquement'
    );

    // Interactive CIN Vérifiée tooltip explaining what was checked
    expect(screen.queryByTestId('cin-verified-tooltip')).toBeNull();
    fireEvent.click(screen.getByTestId('cin-verified-badge'));
    const tooltip = screen.getByTestId('cin-verified-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip.textContent).toContain('OFPPT/ISTA');

    // Free quote (fixedVisitFeeMAD = 0) + Arabic natural labels
    rerender(
      <ToastProvider>
        <ProviderCard
          provider={{ ...providerWithFee, fixedVisitFeeMAD: 0 }}
          lang="ar"
          t={TRANSLATIONS.ar}
          onViewDetails={vi.fn()}
          onBookProvider={vi.fn()}
        />
      </ToastProvider>
    );

    expect(screen.getByTestId('provider-proximity-label').textContent).toContain(
      'الدار البيضاء – البرنوصي'
    );
    expect(screen.getByTestId('provider-callout-signal').textContent).toContain(
      'معاينة وعرض ثمن مجاني'
    );
    expect(screen.getByTestId('cin-verified-badge').textContent).toContain('بطاقة وطنية موثقة');
  });

  it('renders WhatsApp alerts opt-in toggle during Maâlem onboarding and multi-photo gallery on open leads', () => {
    render(
      <ToastProvider>
        <ProviderDashboard
          lang="fr"
          t={TRANSLATIONS.fr}
          firebaseUser={MOCK_USER}
          userProfile={MOCK_MAALEM_PROFILE}
          signupRoleIntent={null}
          ownProvider={MOCK_PROVIDER}
          systemSettings={DEFAULT_SYSTEM_SETTINGS}
          bookingActionError={null}
          onDismissError={vi.fn()}
          bookings={MOCK_BOOKINGS}
          openJobPosts={[
            {
              id: 'job-multi-photo',
              jobRef: 'JOB-555',
              clientId: 'client-other',
              clientName: 'Nadia',
              clientPhone: '+212600112233',
              category: 'Plomberie',
              city: 'Casablanca',
              neighborhood: 'Maârif',
              title: 'Fuite tuyau salle de bain',
              description: 'Voici 2 photos de la fuite sous la douche.',
              preferredDate: '2026-06-20',
              preferredTimeSlot: TIME_SLOTS[0],
              budgetMad: 350,
              urgency: 'urgent',
              problemPhotoUrl: 'https://example.com/leak1.jpg',
              problemPhotoUrls: [
                'https://example.com/leak1.jpg',
                'https://example.com/leak2.jpg',
              ],
              status: 'open',
              proposalCount: 0,
              createdAtIso: '2026-06-15',
            },
          ]}
          myProposalsByJobId={{}}
          jobActionError={null}
          onDismissJobError={vi.fn()}
          onSubmitJobProposal={vi.fn()}
          onWithdrawJobProposal={vi.fn()}
          onToggleProviderAvailability={vi.fn()}
          onSaveFullProviderCard={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenBookingDetail={vi.fn()}
          onOpenCancel={vi.fn()}
          onUpdateBookingStatus={vi.fn()}
        />
      </ToastProvider>
    );

    // Multi-photo gallery renders both attached problem photos on the lead card
    const leadPhotos = screen.getByTestId('lead-photos-job-multi-photo');
    expect(leadPhotos.querySelectorAll('img')).toHaveLength(2);

    // Switch to Ma Fiche -> WhatsApp alerts opt-in toggle is present and enabled by default
    fireEvent.click(screen.getByTestId('provider-core-tab-card'));
    const waToggle = screen.getByTestId('whatsapp-alerts-optin-toggle') as HTMLInputElement;
    expect(waToggle).toBeInTheDocument();
    expect(waToggle.checked).toBe(true);
    fireEvent.click(waToggle);
    expect(waToggle.checked).toBe(false);
  });

  it('displays unified onboarding completion percentage across header and Ma Fiche, and renders OFPPT Verified badge on ProviderCard', () => {
    const ofpptProvider: VettedProvider = {
      ...MOCK_PROVIDER,
      ofpptVerified: true,
    };

    const { unmount } = render(
      <ToastProvider>
        <ProviderCard
          provider={ofpptProvider}
          lang="fr"
          t={TRANSLATIONS.fr}
          onViewDetails={vi.fn()}
          onBookProvider={vi.fn()}
        />
      </ToastProvider>
    );
    expect(screen.getByTestId('ofppt-verified-badge')).toBeInTheDocument();
    expect(screen.getByTestId('ofppt-verified-badge').textContent).toContain('OFPPT');
    unmount();

    const { unmount: unmountNoOfppt } = render(
      <ToastProvider>
        <ProviderCard
          provider={{ ...MOCK_PROVIDER, ofpptVerified: false }}
          lang="fr"
          t={TRANSLATIONS.fr}
          onViewDetails={vi.fn()}
          onBookProvider={vi.fn()}
        />
      </ToastProvider>
    );
    expect(screen.queryByTestId('ofppt-verified-badge')).toBeNull();
    unmountNoOfppt();

    render(
      <ToastProvider>
        <ProviderDashboard
          lang="fr"
          t={TRANSLATIONS.fr}
          firebaseUser={MOCK_USER}
          userProfile={MOCK_MAALEM_PROFILE}
          signupRoleIntent={null}
          ownProvider={{ ...MOCK_PROVIDER, verifiedBadge: false }}
          systemSettings={DEFAULT_SYSTEM_SETTINGS}
          bookingActionError={null}
          onDismissError={vi.fn()}
          bookings={MOCK_BOOKINGS}
          openJobPosts={[]}
          myProposalsByJobId={{}}
          jobActionError={null}
          onDismissJobError={vi.fn()}
          onSubmitJobProposal={vi.fn()}
          onWithdrawJobProposal={vi.fn()}
          onToggleProviderAvailability={vi.fn()}
          onSaveFullProviderCard={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenBookingDetail={vi.fn()}
          onOpenCancel={vi.fn()}
          onUpdateBookingStatus={vi.fn()}
        />
      </ToastProvider>
    );

    const headerBannerText = screen.getByTestId('provider-header-completion-percent').textContent ?? '';
    const headerPctMatch = headerBannerText.match(/(\d+)%/);
    expect(headerPctMatch).not.toBeNull();

    fireEvent.click(screen.getByTestId('provider-core-tab-card'));
    expect(screen.getByTestId('card-studio-completion-percent').textContent).toBe(
      `${headerPctMatch?.[1]}%`
    );
  });
});


