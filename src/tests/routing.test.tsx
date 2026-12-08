import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import type { User } from 'firebase/auth';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import type { UserProfileRecord, UserRole } from '../utils/marketplace.ts';
import { DEFAULT_SYSTEM_SETTINGS } from '../utils/systemSettings.ts';
import { isDemoFixturesEnabled } from '../utils/featureFlags.ts';
import {
  MarketplaceContext,
  type MarketplaceContextValue,
} from '../app/providers/MarketplaceContext.tsx';
import { AppRouter } from '../app/router.tsx';
import {
  ROUTE_PATHS,
  resolveCategoryFromSlug,
  buildServiceCategoryPath,
  sanitizeRedirectPath,
} from '../app/routePaths.ts';

// Mock heavy dashboard & Firebase-connected leaf modules so route tests run fast and deterministically
vi.mock('../pages/customer/CustomerDashboardPage.tsx', () => ({
  CustomerDashboardPage: () => <div data-testid="customer-dashboard-page">Customer Dashboard</div>,
}));

vi.mock('../pages/customer/ProfileSettingsPage.tsx', () => ({
  ProfileSettingsPage: () => <div data-testid="profile-settings-page">Profile Settings</div>,
}));

vi.mock('../pages/provider/ProviderDashboardPage.tsx', () => ({
  ProviderDashboardPage: () => <div data-testid="provider-dashboard-page">Provider Dashboard</div>,
}));

vi.mock('../pages/admin/AdminDashboardPage.tsx', () => ({
  AdminDashboardPage: () => <div data-testid="admin-dashboard-page">Admin Dashboard</div>,
}));

vi.mock('../pages/auth/VerifyEmailPage.tsx', () => ({
  VerifyEmailPage: () => <div data-testid="verify-email-page">Verify Email Page</div>,
}));

vi.mock('../firebase.ts', () => ({
  db: {},
  auth: {},
  reportFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', CREATE: 'create', UPDATE: 'update' },
  signInWithEmail: vi.fn(),
  signUpWithEmail: vi.fn(),
  requestPasswordReset: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  collectionGroup: vi.fn(),
  doc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  startAfter: vi.fn(),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => undefined }),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  onSnapshot: vi.fn(() => () => {}),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(),
}));

const LocationObserver: React.FC = () => {
  const location = useLocation();
  return (
    <div data-testid="current-location">
      {location.pathname}
      {location.search}
    </div>
  );
};

function createMockUser(uid: string, email = 'user@moul-lkhedma.ma', emailVerified = true): User {
  return {
    uid,
    email,
    displayName: 'Test User',
    emailVerified,
    phoneNumber: null,
  } as unknown as User;
}

function createMockProfile(uid: string, role: UserRole): UserProfileRecord {
  return {
    uid,
    role,
    fullName: role === 'provider' ? 'Maâlem Karim' : 'Sara Benali',
    phone: '+212661234567',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    languagePref: 'fr',
    verifiedBadge: true,
  };
}

function createMockContext(
  overrides: Partial<MarketplaceContextValue> = {}
): MarketplaceContextValue {
  const firebaseUser = overrides.firebaseUser ?? null;
  const userProfile = overrides.userProfile ?? null;
  const effectiveRole = overrides.effectiveRole ?? userProfile?.role ?? null;
  const isPureProvider =
    overrides.isPureProvider ?? Boolean(firebaseUser && effectiveRole === 'provider');

  return {
    lang: 'fr',
    t: TRANSLATIONS.fr,
    isAr: false,
    setLang: vi.fn(),
    toggleLanguage: vi.fn(),
    firebaseUser,
    authReady: true,
    profileLoaded: true,
    isVerified: Boolean(firebaseUser),
    mustVerifyEmail: false,
    userProfile,
    signupRoleIntent: null,
    setSignupRoleIntent: vi.fn(),
    effectiveRole,
    isPureProvider,
    canExplore: !isPureProvider,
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
    allProviders: VETTED_PROVIDERS,
    firestoreProviders: VETTED_PROVIDERS,
    isLoadingProviders: false,
    hasMoreProviders: false,
    isLoadingMoreProviders: false,
    loadMoreProviders: vi.fn().mockResolvedValue(undefined),
    queryProvidersByFilters: vi.fn().mockResolvedValue(undefined),
    ownProvider: null,
    favoriteProviderIds: [],
    toggleFavoriteProvider: vi.fn().mockResolvedValue(undefined),
    toggleProviderAvailability: vi.fn().mockResolvedValue(undefined),
    applyAdminProviderOverride: vi.fn(),
    removeProviderReview: vi.fn(),
    bookings: [],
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
    submitJobProposal: vi.fn().mockResolvedValue(null),
    withdrawJobProposal: vi.fn().mockResolvedValue(undefined),
    rejectJobProposal: vi.fn().mockResolvedValue(undefined),
    acceptProposalAndCreateBooking: vi.fn().mockResolvedValue(null),
    clientActiveCount: 0,
    providerPendingCount: 0,
    openJobsCount: 0,
    notifications: [],
    unreadNotificationCount: 0,
    notificationPreferences: {
      uid: firebaseUser?.uid ?? '',
      inAppEnabled: true,
      emailEnabled: true,
      smsWhatsAppEnabled: true,
      bookingUpdates: true,
      quotationUpdates: true,
      chatMessages: true,
      marketingUpdates: false,
    },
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
    openDispute: vi.fn().mockResolvedValue('disp-1'),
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

function renderAtRoute(
  initialEntries: string[],
  ctxOverrides: Partial<MarketplaceContextValue> = {}
) {
  const ctx = createMockContext(ctxOverrides);
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <MarketplaceContext.Provider value={ctx}>
        <AppRouter />
        <LocationObserver />
      </MarketplaceContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  window.scrollTo = vi.fn();
});

describe('Route Paths & Slug Helpers', () => {
  it('resolves both English and French category slugs cleanly', () => {
    expect(resolveCategoryFromSlug('plumbing')).toBe('Plomberie');
    expect(resolveCategoryFromSlug('plomberie')).toBe('Plomberie');
    expect(resolveCategoryFromSlug('electricity')).toBe('Électricité');
    expect(resolveCategoryFromSlug('electricite')).toBe('Électricité');
    expect(resolveCategoryFromSlug('hvac')).toBe('Climatisation');
    expect(resolveCategoryFromSlug('unknown-slug')).toBeNull();
    expect(buildServiceCategoryPath('Plomberie')).toBe('/services/plumbing');
  });

  it('sanitizes redirect paths to prevent open-redirect vulnerabilities', () => {
    expect(sanitizeRedirectPath('/provider/dashboard')).toBe('/provider/dashboard');
    expect(sanitizeRedirectPath('https://evil.example')).toBe('/');
    expect(sanitizeRedirectPath('//evil.example')).toBe('/');
    expect(sanitizeRedirectPath('/login')).toBe('/');
  });
});

describe('Phase 1 Routing Acceptance Tests (Spec §2B)', () => {
  it('directly opening /services works and renders the services directory', async () => {
    renderAtRoute(['/services']);
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.servicesCatalogTitle })
    ).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent('/services');
  });

  it('directly opening /services/plumbing works and filters to Plomberie providers', async () => {
    renderAtRoute(['/services/plumbing']);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Plomberie' })
    ).toBeInTheDocument();

    const plumbingProviders = VETTED_PROVIDERS.filter((p) => p.category === 'Plomberie');
    const nonPlumbingProvider = VETTED_PROVIDERS.find((p) => p.category !== 'Plomberie');

    expect(screen.getByText(plumbingProviders[0].fullNameFr)).toBeInTheDocument();
    if (nonPlumbingProvider) {
      expect(screen.queryByText(nonPlumbingProvider.fullNameFr)).not.toBeInTheDocument();
    }
  });

  it('directly opening /providers/:id renders the provider public profile', async () => {
    const firstProvider = VETTED_PROVIDERS[0];
    renderAtRoute([`/providers/${firstProvider.id}`]);
    expect(
      await screen.findByRole('heading', { level: 1, name: firstProvider.fullNameFr })
    ).toBeInTheDocument();
  });

  it('refreshing /provider/dashboard works for an authenticated verified provider', async () => {
    const providerUser = createMockUser('prov-1', 'maalem@example.ma', true);
    renderAtRoute(['/provider/dashboard'], {
      firebaseUser: providerUser,
      userProfile: createMockProfile('prov-1', 'provider'),
      isVerified: true,
    });
    expect(await screen.findByTestId('provider-dashboard-page')).toBeInTheDocument();
    expect(document.querySelector('[data-layout="provider"]')).toBeInTheDocument();
  });

  it('refreshing /admin/dashboard works for an authenticated verified admin', async () => {
    const adminUser = createMockUser('admin-1', 'admin@moul-lkhedma.ma', true);
    renderAtRoute(['/admin/dashboard'], {
      firebaseUser: adminUser,
      userProfile: createMockProfile('admin-1', 'client'),
      isVerified: true,
      hasAdminAccess: true,
      isCheckingAdmin: false,
    });
    expect(await screen.findByTestId('admin-dashboard-page')).toBeInTheDocument();
    expect(document.querySelector('[data-layout="admin"]')).toBeInTheDocument();
  });

  it('waits while admin status is still loading on /admin/dashboard refresh instead of flashing /unauthorized', () => {
    const adminUser = createMockUser('admin-1', 'admin@moul-lkhedma.ma', true);
    renderAtRoute(['/admin/dashboard'], {
      firebaseUser: adminUser,
      isVerified: true,
      hasAdminAccess: false,
      isCheckingAdmin: true,
    });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(TRANSLATIONS.fr.unauthorizedTitle)).not.toBeInTheDocument();
  });

  it('blocks unauthenticated users from protected pages and redirects to /login with redirect query', async () => {
    for (const protectedPath of [
      '/dashboard',
      '/customer/dashboard',
      '/provider/dashboard',
      '/profile',
      '/admin/dashboard',
    ]) {
      const { unmount } = renderAtRoute([protectedPath], { firebaseUser: null });
      expect(
        await screen.findByRole('heading', { name: TRANSLATIONS.fr.loginPageTitle })
      ).toBeInTheDocument();
      expect(screen.getByTestId('current-location').textContent).toBe(
        `/login?redirect=${encodeURIComponent(protectedPath)}`
      );
      unmount();
    }
  });

  it('redirects unverified signed-in users away from protected routes to /verify-email', async () => {
    const unverifiedUser = createMockUser('u-unverified', 'new@example.ma', false);
    renderAtRoute(['/dashboard'], {
      firebaseUser: unverifiedUser,
      isVerified: false,
      mustVerifyEmail: true,
    });
    expect(await screen.findByTestId('verify-email-page')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.VERIFY_EMAIL);
  });

  it('prevents Customer accounts from accessing Provider workspace or Admin routes', async () => {
    const clientUser = createMockUser('client-1', 'client@example.ma', true);
    const clientProfile = createMockProfile('client-1', 'client');

    for (const forbiddenPath of ['/provider/dashboard', '/provider/card', '/admin/dashboard']) {
      const { unmount } = renderAtRoute([forbiddenPath], {
        firebaseUser: clientUser,
        userProfile: clientProfile,
        isVerified: true,
        hasAdminAccess: false,
      });
      expect(
        await screen.findByRole('heading', { name: TRANSLATIONS.fr.unauthorizedTitle })
      ).toBeInTheDocument();
      expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.UNAUTHORIZED);
      unmount();
    }
  });

  it('prevents Provider accounts from accessing Admin routes and Customer dashboard', async () => {
    const providerUser = createMockUser('prov-2', 'prov@example.ma', true);
    const providerProfile = createMockProfile('prov-2', 'provider');

    for (const forbiddenPath of ['/admin/dashboard', '/admin', '/dashboard', '/customer/dashboard']) {
      const { unmount } = renderAtRoute([forbiddenPath], {
        firebaseUser: providerUser,
        userProfile: providerProfile,
        isVerified: true,
        hasAdminAccess: false,
      });
      expect(
        await screen.findByRole('heading', { name: TRANSLATIONS.fr.unauthorizedTitle })
      ).toBeInTheDocument();
      expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.UNAUTHORIZED);
      unmount();
    }
  });

  it('redirects pure Provider accounts away from public directory to /provider/dashboard', async () => {
    const providerUser = createMockUser('prov-3', 'prov3@example.ma', true);
    renderAtRoute(['/services'], {
      firebaseUser: providerUser,
      userProfile: createMockProfile('prov-3', 'provider'),
      isVerified: true,
      hasAdminAccess: false,
    });
    expect(await screen.findByTestId('provider-dashboard-page')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.PROVIDER_DASHBOARD);
  });

  it('allows Double Accounts (both) into Customer & Provider workspaces while blocking Admin', async () => {
    const doubleUser = createMockUser('double-1', 'both@example.ma', true);
    const doubleProfile = createMockProfile('double-1', 'both');

    const { unmount: unmountClient } = renderAtRoute(['/dashboard'], {
      firebaseUser: doubleUser,
      userProfile: doubleProfile,
      isVerified: true,
      hasAdminAccess: false,
    });
    expect(await screen.findByTestId('customer-dashboard-page')).toBeInTheDocument();
    unmountClient();

    const { unmount: unmountSuspendedClient } = renderAtRoute(['/customer/dashboard'], {
      firebaseUser: doubleUser,
      userProfile: { ...doubleProfile, accountStatus: 'suspended' },
      isVerified: true,
      hasAdminAccess: false,
    });
    expect(await screen.findByTestId('suspended-account-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('customer-dashboard-page')).not.toBeInTheDocument();
    unmountSuspendedClient();

    const { unmount: unmountSuspendedProfile } = renderAtRoute(['/profile'], {
      firebaseUser: doubleUser,
      userProfile: { ...doubleProfile, accountStatus: 'suspended' },
      isVerified: true,
      hasAdminAccess: false,
    });
    expect(await screen.findByTestId('suspended-account-screen')).toBeInTheDocument();
    unmountSuspendedProfile();


    const { unmount: unmountProvider } = renderAtRoute(['/provider/dashboard'], {
      firebaseUser: doubleUser,
      userProfile: doubleProfile,
      isVerified: true,
      hasAdminAccess: false,
    });
    expect(await screen.findByTestId('provider-dashboard-page')).toBeInTheDocument();
    unmountProvider();

    renderAtRoute(['/admin/dashboard'], {
      firebaseUser: doubleUser,
      userProfile: doubleProfile,
      isVerified: true,
      hasAdminAccess: false,
    });
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.unauthorizedTitle })
    ).toBeInTheDocument();
  });

  it('renders 404 NotFoundPage for unknown nested URLs and invalid service slugs', async () => {
    const { unmount } = renderAtRoute(['/unknown/nested/route']);
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.notFoundTitle })
    ).toBeInTheDocument();
    unmount();

    renderAtRoute(['/services/does-not-exist']);
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.notFoundTitle })
    ).toBeInTheDocument();
  });

  it('preserves query parameters during internal Link navigation without full-page reload', async () => {
    const user = userEvent.setup();
    renderAtRoute(['/services?city=Casablanca']);

    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.servicesCatalogTitle })
    ).toBeInTheDocument();

    const categoriesGroup = screen.getByRole('group', { name: 'Catégories de services' });
    const plumbingLink = within(categoriesGroup).getByRole('link', { name: 'Plomberie' });
    await user.click(plumbingLink);

    await waitFor(() => {
      expect(screen.getByTestId('current-location')).toHaveTextContent(
        '/services/plumbing?city=Casablanca'
      );
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Plomberie' })).toBeInTheDocument();
  });

  it('keeps demo fixtures disabled by default unless explicitly opted in', () => {
    expect(isDemoFixturesEnabled()).toBe(false);
  });

  it('supports all 12 bilingual service categories including new Phase 2 slugs (/services/carpentry, /services/locksmith)', async () => {
    expect(resolveCategoryFromSlug('carpentry')).toBe('Menuiserie');
    expect(resolveCategoryFromSlug('locksmith')).toBe('Serrurerie');
    expect(resolveCategoryFromSlug('appliance-repair')).toBe('Électroménager');
    expect(resolveCategoryFromSlug('gardening')).toBe('Jardinage');
    expect(resolveCategoryFromSlug('moving')).toBe('Déménagement');
    expect(resolveCategoryFromSlug('masonry')).toBe('Maçonnerie');

    renderAtRoute(['/services/carpentry']);
    expect(
      await screen.findByRole('heading', { level: 1, name: TRANSLATIONS.fr.categories.Menuiserie })
    ).toBeInTheDocument();
  });

  it('renders /terms and /privacy Law 09-08 legal pages and enforces consent checkbox on /register', async () => {
    const user = userEvent.setup();
    const { unmount: unmountTerms } = renderAtRoute(['/terms']);
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.termsPageTitle })
    ).toBeInTheDocument();
    unmountTerms();

    const { unmount: unmountPrivacy } = renderAtRoute(['/privacy']);
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.privacyPageTitle })
    ).toBeInTheDocument();
    unmountPrivacy();

    renderAtRoute(['/register']);
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.registerPageTitle })
    ).toBeInTheDocument();

    // Attempting Google signup without accepting Law 09-08 terms shows consent error
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.fr.googleSignInBtn }));
    expect(screen.getByRole('alert')).toHaveTextContent(TRANSLATIONS.fr.termsConsentRequiredError);
  });

  it('allows authenticated providers to directly open /provider/services, /provider/calendar, and /provider/verification', async () => {
    const providerUser = createMockUser('prov-p2', 'maalem-p2@example.ma', true);
    const providerProfile = createMockProfile('prov-p2', 'provider');

    for (const p of ['/provider/services', '/provider/calendar', '/provider/verification']) {
      const { unmount } = renderAtRoute([p], {
        firebaseUser: providerUser,
        userProfile: providerProfile,
        isVerified: true,
      });
      expect(await screen.findByTestId('provider-dashboard-page')).toBeInTheDocument();
      expect(screen.getByTestId('current-location')).toHaveTextContent(p);
      unmount();
    }
  });

  it('guards /messages, /messages/:bookingId, and /notifications behind verified auth and allows both verified clients and providers', async () => {
    // 1. Unauthenticated redirects to /login?redirect=...
    for (const protectedPath of ['/messages', '/messages/bk-101', '/notifications']) {
      const { unmount } = renderAtRoute([protectedPath], { firebaseUser: null });
      expect(
        await screen.findByRole('heading', { name: TRANSLATIONS.fr.loginPageTitle })
      ).toBeInTheDocument();
      expect(screen.getByTestId('current-location').textContent).toBe(
        `/login?redirect=${encodeURIComponent(protectedPath)}`
      );
      unmount();
    }

    // 2. Verified client accesses /messages and sees top-bar Notification Bell dropdown
    const user = userEvent.setup();
    const clientUser = createMockUser('client-p4', 'client-p4@example.ma', true);
    const clientProfile = createMockProfile('client-p4', 'client');
    const { unmount: unmountClient } = renderAtRoute(['/messages'], {
      firebaseUser: clientUser,
      userProfile: clientProfile,
      isVerified: true,
      unreadNotificationCount: 1,
      notifications: [
        {
          id: 'notif-1',
          userId: 'client-p4',
          actorId: 'prov-1',
          type: 'quote_received',
          titleFr: 'Nouveau devis reçu (350 DH)',
          titleAr: 'عرض ثمن جديد',
          bodyFr: 'Maâlem Karim a envoyé un devis.',
          bodyAr: 'أرسل المعلم عرضاً.',
          linkPath: '/dashboard',
          isRead: false,
          createdAtIso: '2026-11-22T12:00:00.000Z',
        },
      ],
    });
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.messagesInboxTitle })
    ).toBeInTheDocument();

    const bellBtn = screen.getByRole('button', { name: TRANSLATIONS.fr.navNotifications });
    await user.click(bellBtn);
    expect(screen.getByText('Nouveau devis reçu (350 DH)')).toBeInTheDocument();
    unmountClient();

    // 3. Verified provider accesses /notifications directly
    const providerUser = createMockUser('prov-p4', 'maalem-p4@example.ma', true);
    renderAtRoute(['/notifications'], {
      firebaseUser: providerUser,
      userProfile: createMockProfile('prov-p4', 'provider'),
      isVerified: true,
    });
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.notificationsTitle })
    ).toBeInTheDocument();
  });

  it('guards /disputes behind verified auth and renders DisputesPage for verified clients and providers', async () => {
    const { unmount: unmountGuest } = renderAtRoute(['/disputes'], { firebaseUser: null });
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.loginPageTitle })
    ).toBeInTheDocument();
    expect(screen.getByTestId('current-location').textContent).toBe('/login?redirect=%2Fdisputes');
    unmountGuest();

    const clientUser = createMockUser('client-p5', 'client-p5@example.ma', true);
    renderAtRoute(['/disputes'], {
      firebaseUser: clientUser,
      userProfile: createMockProfile('client-p5', 'client'),
      isVerified: true,
    });
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.disputesTitle })
    ).toBeInTheDocument();
  });

  it('supports bookmarkable nested /admin/* sub-routes (/admin/kyc, /admin/disputes, /admin/users) for admins and blocks non-admins', async () => {
    const { getAdminSectionFromPathname, getPathForAdminSection } = await import('../app/routePaths.ts');
    expect(getAdminSectionFromPathname('/admin/kyc')).toBe('kyc');
    expect(getAdminSectionFromPathname('/admin/disputes')).toBe('disputes');
    expect(getAdminSectionFromPathname('/admin/users')).toBe('users');
    expect(getAdminSectionFromPathname('/admin/dashboard')).toBe('overview');
    expect(getPathForAdminSection('kyc')).toBe('/admin/kyc');
    expect(getPathForAdminSection('disputes')).toBe('/admin/disputes');

    const adminUser = createMockUser('admin-p6', 'admin@moul-lkhedma.ma', true);
    for (const adminPath of ['/admin/kyc', '/admin/disputes', '/admin/users']) {
      const { unmount } = renderAtRoute([adminPath], {
        firebaseUser: adminUser,
        userProfile: createMockProfile('admin-p6', 'client'),
        isVerified: true,
        hasAdminAccess: true,
        isCheckingAdmin: false,
      });
      expect(await screen.findByTestId('admin-dashboard-page')).toBeInTheDocument();
      expect(screen.getByTestId('current-location')).toHaveTextContent(adminPath);
      unmount();
    }

    // Non-admin client blocked from /admin/kyc
    const clientUser = createMockUser('client-p6', 'client-p6@example.ma', true);
    renderAtRoute(['/admin/kyc'], {
      firebaseUser: clientUser,
      userProfile: createMockProfile('client-p6', 'client'),
      isVerified: true,
      hasAdminAccess: false,
      isCheckingAdmin: false,
    });
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.fr.unauthorizedTitle })
    ).toBeInTheDocument();
  });

  it('enforces single <BrowserRouter> mount in src/main.tsx and zero manual window.history.pushState in src/', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'tests') walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          files.push(full);
        }
      }
    }
    walk(srcRoot);

    const browserRouterFiles = files
      .filter((f) => /<BrowserRouter\b/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(srcRoot, f));

    expect(browserRouterFiles).toEqual(['main.tsx']);

    const pushStateFiles = files
      .filter((f) => fs.readFileSync(f, 'utf8').includes('history.pushState'))
      .map((f) => path.relative(srcRoot, f));

    expect(pushStateFiles).toEqual([]);
  });

  it('redirects unverified signed-in users clicking SOS or Publier un besoin on HomePage to /verify-email', async () => {
    const unverifiedUser = createMockUser('u-unver-home', 'unver@example.ma', false);
    const { unmount } = renderAtRoute(['/'], {
      firebaseUser: unverifiedUser,
      userProfile: createMockProfile('u-unver-home', 'client'),
      isVerified: false,
      mustVerifyEmail: true,
    });

    const sosBtn = await screen.findByTestId('hero-sos-express-btn');
    fireEvent.click(sosBtn);
    expect(await screen.findByTestId('verify-email-page')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.VERIFY_EMAIL);
    unmount();

    const { unmount: unmountPost } = renderAtRoute(['/'], {
      firebaseUser: unverifiedUser,
      userProfile: createMockProfile('u-unver-home', 'client'),
      isVerified: false,
      mustVerifyEmail: true,
    });

    const postBtn = await screen.findByTestId('home-post-need-cta');
    fireEvent.click(postBtn);
    expect(await screen.findByTestId('verify-email-page')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.VERIFY_EMAIL);
    unmountPost();
  });

  it('routes logged-in verified pure Clients clicking Devenir Maâlem on HomePage to the Maâlem upgrade gate instead of /unauthorized', async () => {
    const clientUser = createMockUser('client-upgrade', 'client-upgrade@example.ma', true);
    renderAtRoute(['/'], {
      firebaseUser: clientUser,
      userProfile: createMockProfile('client-upgrade', 'client'),
      isVerified: true,
      hasAdminAccess: false,
    });

    const becomeBtn = await screen.findByTestId('home-become-maalem-cta');
    fireEvent.click(becomeBtn);

    expect(await screen.findByTestId('provider-dashboard-page')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent(ROUTE_PATHS.BECOME_PROVIDER);
    expect(screen.queryByText(TRANSLATIONS.fr.unauthorizedTitle)).not.toBeInTheDocument();
  });

  it('renders the Skip-to-Content accessibility link uniformly across public, customer, and provider layouts', async () => {
    const { unmount: unmountPublic } = renderAtRoute(['/']);
    expect(await screen.findByTestId('skip-to-content-link')).toBeInTheDocument();
    unmountPublic();

    const clientUser = createMockUser('client-skip', 'client-skip@example.ma', true);
    const { unmount: unmountCustomer } = renderAtRoute(['/dashboard'], {
      firebaseUser: clientUser,
      userProfile: createMockProfile('client-skip', 'client'),
      isVerified: true,
    });
    expect(await screen.findByTestId('skip-to-content-link')).toBeInTheDocument();
    expect(document.querySelector('[data-layout="customer"]')).toBeInTheDocument();
    unmountCustomer();

    const providerUser = createMockUser('prov-skip', 'prov-skip@example.ma', true);
    renderAtRoute(['/provider/dashboard'], {
      firebaseUser: providerUser,
      userProfile: createMockProfile('prov-skip', 'provider'),
      isVerified: true,
    });
    expect(await screen.findByTestId('skip-to-content-link')).toBeInTheDocument();
    expect(document.querySelector('[data-layout="provider"]')).toBeInTheDocument();
  });
});

