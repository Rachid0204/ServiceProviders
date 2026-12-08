import React, { useCallback, useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LocaleProvider } from '../app/providers/LocaleContext.tsx';
import {
  AuthSessionContext,
  INITIAL_AUTH_SESSION_VALUE,
  type AuthSessionContextValue,
} from '../app/providers/AuthSessionContext.tsx';
import {
  ProvidersContext,
  INITIAL_PROVIDERS_VALUE,
  type ProvidersContextValue,
} from '../app/providers/ProvidersContext.tsx';
import {
  EMPTY_BOOKINGS_CONTEXT_VALUE,
  type BookingsContextValue,
} from '../app/providers/BookingsContext.tsx';
import { EMPTY_JOBS_CONTEXT_VALUE, type JobsContextValue } from '../app/providers/JobsContext.tsx';
import {
  EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE,
  type InboxNotificationsContextValue,
} from '../app/providers/InboxNotificationsContext.tsx';
import { DEFAULT_SYSTEM_SETTINGS } from '../utils/systemSettings.ts';
import { createDefaultNotificationPreferences } from '../utils/marketplace.ts';
import { AdminLayout, useAdminLayoutBridge } from '../layouts/AdminLayout.tsx';

const mockSignOut = vi.fn().mockResolvedValue(undefined);
const mockToggleAvail = vi.fn().mockResolvedValue(undefined);
const mockSubmitBooking = vi.fn().mockResolvedValue('booking-1');

const mockAuthState: {
  firebaseUser: { uid: string; email: string; emailVerified: boolean } | null;
  userProfile: { uid: string; role: 'both' | 'client' | 'provider'; fullName: string } | null;
  hasAdminAccess: boolean;
} = {
  firebaseUser: null,
  userProfile: null,
  hasAdminAccess: false,
};

// Deliberately return fresh, non-memoized callback functions on every render to verify
// LiveFirebaseBridge + AuthenticatedDomainsBridge cannot enter a Maximum update depth exceeded loop.
vi.mock('../hooks/useMarketplaceAuth.ts', () => ({
  useMarketplaceAuth: () => ({
    firebaseUser: mockAuthState.firebaseUser,
    authReady: true,
    profileLoaded: true,
    isAuthenticated: Boolean(mockAuthState.firebaseUser),
    isVerified: Boolean(mockAuthState.firebaseUser?.emailVerified),
    needsOnboarding: false,
    signupRoleIntent: null,
    setSignupRoleIntent: () => {},
    refreshVerificationStatus: async () => true,
    authRedirectError: null,
    userProfile: mockAuthState.userProfile,
    hydrateUserProfile: () => {},
    signInWithGoogle: async () => ({} as never),
    signOutUser: () => mockSignOut(),
    deleteAccount: async () => {},
    handleSaveProfile: async () => {},
    saveFullProviderCard: async () => {},
    updateOwnProviderDetails: async () => {},
  }),
}));

vi.mock('../hooks/useAdminAccess.ts', () => ({
  useAdminAccess: () => ({
    hasAdminAccess: mockAuthState.hasAdminAccess,
    isCheckingAdmin: false,
  }),
}));

vi.mock('../hooks/useSystemSettings.ts', () => ({
  useSystemSettings: () => ({
    systemSettings: DEFAULT_SYSTEM_SETTINGS,
    updateLocalSettings: () => {},
  }),
}));

const STABLE_EMPTY_PROVIDERS: never[] = [];
vi.mock('../hooks/useProviders.ts', () => ({
  useProviders: () => ({
    allProviders: STABLE_EMPTY_PROVIDERS,
    firestoreProviders: STABLE_EMPTY_PROVIDERS,
    isLoadingProviders: false,
    hasMoreProviders: false,
    isLoadingMoreProviders: false,
    loadMoreProviders: async () => {},
    queryProvidersByFilters: async () => {},
    toggleProviderAvailability: (p: unknown) => mockToggleAvail(p),
    applyLocalReviewOverride: () => {},
    applyAdminProviderOverride: () => {},
    removeProviderReview: () => {},
  }),
}));

const STABLE_EMPTY_FAVS: string[] = [];
vi.mock('../hooks/useFavorites.ts', () => ({
  useFavorites: () => ({
    favoriteProviderIds: STABLE_EMPTY_FAVS,
    toggleFavoriteProvider: async () => {},
  }),
}));

const STABLE_EMPTY_BOOKINGS: never[] = [];
vi.mock('../hooks/useBookings.ts', () => ({
  useBookings: () => ({
    bookings: STABLE_EMPTY_BOOKINGS,
    bookingActionError: null,
    clearBookingActionError: () => {},
    submitBooking: (payload: unknown) => mockSubmitBooking(payload),
    updateBookingStatus: async () => true,
    submitRevisedQuote: async () => {},
    respondToRevisedQuote: async () => {},
    clientConfirmAndReleaseEscrow: async () => {},
    cancelBookingWithReason: async () => {},
    rescheduleBooking: async () => {},
    submitClientReview: async () => {},
    applyAdminBookingPatch: () => {},
  }),
}));

const STABLE_EMPTY_JOBS: never[] = [];
const STABLE_EMPTY_PROPOSALS: Record<string, never> = {};
vi.mock('../hooks/useJobPosts.ts', () => ({
  useJobPosts: () => ({
    openJobPosts: STABLE_EMPTY_JOBS,
    myClientJobPosts: STABLE_EMPTY_JOBS,
    myProposalsByJobId: STABLE_EMPTY_PROPOSALS,
    jobActionError: null,
    clearJobActionError: () => {},
    createJobPost: async () => 'job-1',
    cancelJobPost: async () => {},
    submitJobProposal: async () => {},
    withdrawJobProposal: async () => {},
    rejectJobProposal: async () => {},
    acceptProposalAndCreateBooking: async () => 'booking-1',
  }),
}));

const STABLE_EMPTY_ALERTS: never[] = [];
vi.mock('../hooks/useLeadAlerts.ts', () => ({
  useLeadAlerts: () => ({
    providerLeadAlerts: STABLE_EMPTY_ALERTS,
    lastLeadAlertDispatch: null,
    clearLastLeadAlertDispatch: () => {},
    dispatchLeadAlertsForJob: async () => ({} as never),
    markLeadAlertStatus: async () => {},
    toggleProviderWhatsappAlerts: async () => {},
    sendTestWhatsAppAlert: async () => ({} as never),
  }),
}));

const STABLE_EMPTY_NOTIFS: never[] = [];
const STABLE_PREFS = createDefaultNotificationPreferences('u-1');
vi.mock('../hooks/useNotifications.ts', () => ({
  useNotifications: () => ({
    notifications: STABLE_EMPTY_NOTIFS,
    unreadNotificationCount: 0,
    notificationPreferences: STABLE_PREFS,
    markNotificationRead: async () => {},
    markAllNotificationsRead: async () => {},
    deleteNotification: async () => {},
    saveNotificationPreferences: async () => {},
  }),
}));

const STABLE_EMPTY_CONVOS: Record<string, never> = {};
vi.mock('../hooks/useConversations.ts', () => ({
  useConversations: () => ({
    conversationsByBookingId: STABLE_EMPTY_CONVOS,
    unreadConversationsCount: 0,
    markConversationRead: async () => {},
    updateConversationOnMessage: async () => {},
    toggleBlockConversation: async () => {},
    submitChatReport: async () => {},
  }),
}));

const STABLE_EMPTY_DISPUTES: never[] = [];
vi.mock('../hooks/useDisputes.ts', () => ({
  useDisputes: () => ({
    disputes: STABLE_EMPTY_DISPUTES,
    openDisputesCount: 0,
    openDispute: async () => 'disp-1',
  }),
}));

import { LiveFirebaseBridge } from '../app/providers/LiveFirebaseBridge.tsx';

describe('LiveFirebaseBridge & AdminLayout render-loop stability', () => {
  beforeEach(() => {
    mockAuthState.firebaseUser = null;
    mockAuthState.userProfile = null;
    mockAuthState.hasAdminAccess = false;
    mockSignOut.mockClear();
    mockToggleAvail.mockClear();
    mockSubmitBooking.mockClear();
  });

  it('converges without Maximum update depth exceeded for anonymous visitors when hooks return unmemoized callbacks', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let authUpdates = 0;
    let providerUpdates = 0;
    let latestAuth: AuthSessionContextValue = INITIAL_AUTH_SESSION_VALUE;
    let latestProviders: ProvidersContextValue = INITIAL_PROVIDERS_VALUE;

    const ShellHarness: React.FC = () => {
      const [authState, setAuthState] = useState<AuthSessionContextValue>(
        INITIAL_AUTH_SESSION_VALUE
      );
      const [providersState, setProvidersState] =
        useState<ProvidersContextValue>(INITIAL_PROVIDERS_VALUE);
      const [, setBookingsState] = useState<BookingsContextValue>(EMPTY_BOOKINGS_CONTEXT_VALUE);
      const [, setJobsState] = useState<JobsContextValue>(EMPTY_JOBS_CONTEXT_VALUE);
      const [, setInboxState] = useState<InboxNotificationsContextValue>(
        EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE
      );

      const handleAuthChange = useCallback((next: AuthSessionContextValue) => {
        authUpdates += 1;
        setAuthState(next);
      }, []);

      const handleProvidersChange = useCallback((next: ProvidersContextValue) => {
        providerUpdates += 1;
        setProvidersState(next);
      }, []);

      latestAuth = authState;
      latestProviders = providersState;

      return (
        <LocaleProvider>
          <AuthSessionContext.Provider value={authState}>
            <ProvidersContext.Provider value={providersState}>
              <div data-testid="ready">{String(authState.authReady)}</div>
              <LiveFirebaseBridge
                onAuthChange={handleAuthChange}
                onProvidersChange={handleProvidersChange}
                onBookingsChange={setBookingsState}
                onJobsChange={setJobsState}
                onInboxChange={setInboxState}
              />
            </ProvidersContext.Provider>
          </AuthSessionContext.Provider>
        </LocaleProvider>
      );
    };

    render(<ShellHarness />);

    await waitFor(() => {
      expect(latestAuth.authReady).toBe(true);
      expect(latestProviders.isLoadingProviders).toBe(false);
    });

    expect(authUpdates).toBeLessThanOrEqual(3);
    expect(providerUpdates).toBeLessThanOrEqual(3);
    expect(
      errorSpy.mock.calls.some((args) =>
        args.some((a) => String(a).includes('Maximum update depth exceeded'))
      )
    ).toBe(false);

    await latestAuth.signOutUser();
    expect(mockSignOut).toHaveBeenCalledTimes(1);

    await latestProviders.toggleProviderAvailability({ id: 'p-1' } as never);
    expect(mockToggleAvail).toHaveBeenCalledTimes(1);

    errorSpy.mockRestore();
  });

  it('converges without Maximum update depth exceeded for authenticated verified admin+provider users (AuthenticatedDomainsBridge)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockAuthState.firebaseUser = {
      uid: 'u-admin-1',
      email: 'wahbi.rachid@gmail.com',
      emailVerified: true,
    };
    mockAuthState.userProfile = {
      uid: 'u-admin-1',
      role: 'both',
      fullName: 'Rachid Wahbi',
    };
    mockAuthState.hasAdminAccess = true;

    let bookingsUpdates = 0;
    let jobsUpdates = 0;
    let inboxUpdates = 0;
    let latestBookings: BookingsContextValue = EMPTY_BOOKINGS_CONTEXT_VALUE;

    const AuthShellHarness: React.FC = () => {
      const [authState, setAuthState] = useState<AuthSessionContextValue>(
        INITIAL_AUTH_SESSION_VALUE
      );
      const [providersState, setProvidersState] =
        useState<ProvidersContextValue>(INITIAL_PROVIDERS_VALUE);
      const [bookingsState, setBookingsState] = useState<BookingsContextValue>(
        EMPTY_BOOKINGS_CONTEXT_VALUE
      );
      const [, setJobsState] = useState<JobsContextValue>(EMPTY_JOBS_CONTEXT_VALUE);
      const [, setInboxState] = useState<InboxNotificationsContextValue>(
        EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE
      );

      const handleBookingsChange = useCallback((next: BookingsContextValue) => {
        bookingsUpdates += 1;
        setBookingsState(next);
      }, []);

      const handleJobsChange = useCallback((next: JobsContextValue) => {
        jobsUpdates += 1;
        setJobsState(next);
      }, []);

      const handleInboxChange = useCallback((next: InboxNotificationsContextValue) => {
        inboxUpdates += 1;
        setInboxState(next);
      }, []);

      latestBookings = bookingsState;

      return (
        <LocaleProvider>
          <AuthSessionContext.Provider value={authState}>
            <ProvidersContext.Provider value={providersState}>
              <LiveFirebaseBridge
                onAuthChange={setAuthState}
                onProvidersChange={setProvidersState}
                onBookingsChange={handleBookingsChange}
                onJobsChange={handleJobsChange}
                onInboxChange={handleInboxChange}
              />
            </ProvidersContext.Provider>
          </AuthSessionContext.Provider>
        </LocaleProvider>
      );
    };

    render(<AuthShellHarness />);

    await waitFor(() => {
      expect(bookingsUpdates).toBeGreaterThanOrEqual(1);
      expect(jobsUpdates).toBeGreaterThanOrEqual(1);
      expect(inboxUpdates).toBeGreaterThanOrEqual(1);
    });

    expect(bookingsUpdates).toBeLessThanOrEqual(4);
    expect(jobsUpdates).toBeLessThanOrEqual(4);
    expect(inboxUpdates).toBeLessThanOrEqual(4);
    expect(
      errorSpy.mock.calls.some((args) =>
        args.some((a) => String(a).includes('Maximum update depth exceeded'))
      )
    ).toBe(false);

    await latestBookings.submitBooking({} as never);
    expect(mockSubmitBooking).toHaveBeenCalledTimes(1);

    errorSpy.mockRestore();
  });

  it('prevents AdminLayout syncBridgeState from looping when child emits fresh objects with identical values', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let childRenderCount = 0;

    const ChattyAdminChild: React.FC = () => {
      childRenderCount += 1;
      const bridge = useAdminLayoutBridge();

      // Deliberately emit fresh badges & searchResults object literals on every render
      // to verify AdminLayout's shallow-equality bailout breaks any potential loop.
      useEffect(() => {
        bridge.syncBridgeState({
          adminRole: 'super_admin',
          badges: { cin: 2, topups: 1, leads: 0, support: 3 },
          toast: null,
          searchResults: [],
        });
      });

      return <div data-testid="admin-child">ok</div>;
    };

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminLayout>
          <ChattyAdminChild />
        </AdminLayout>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(childRenderCount).toBeGreaterThanOrEqual(1);
    });

    // Initial mount + single bridge hydration render = 2 (never hits update depth limit)
    expect(childRenderCount).toBeLessThanOrEqual(3);
    expect(
      errorSpy.mock.calls.some((args) =>
        args.some((a) => String(a).includes('Maximum update depth exceeded'))
      )
    ).toBe(false);

    errorSpy.mockRestore();
  });
});
