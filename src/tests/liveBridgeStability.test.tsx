import React, { useCallback, useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { LocaleProvider } from '../app/providers/LocaleContext';
import {
  INITIAL_AUTH_SESSION_VALUE,
  type AuthSessionContextValue,
} from '../app/providers/AuthSessionContext';
import {
  INITIAL_PROVIDERS_VALUE,
  type ProvidersContextValue,
} from '../app/providers/ProvidersContext';
import {
  EMPTY_BOOKINGS_CONTEXT_VALUE,
  type BookingsContextValue,
} from '../app/providers/BookingsContext';
import { EMPTY_JOBS_CONTEXT_VALUE, type JobsContextValue } from '../app/providers/JobsContext';
import {
  EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE,
  type InboxNotificationsContextValue,
} from '../app/providers/InboxNotificationsContext';
import { DEFAULT_SYSTEM_SETTINGS } from '../utils/systemSettings';

const mockSignOut = vi.fn().mockResolvedValue(undefined);
const mockToggleAvail = vi.fn().mockResolvedValue(undefined);

// Deliberately return fresh, non-memoized callback functions on every render to verify
// LiveFirebaseBridge cannot enter a Maximum update depth exceeded loop with DomainProvidersShell.
vi.mock('../hooks/useMarketplaceAuth', () => ({
  useMarketplaceAuth: () => ({
    firebaseUser: null,
    authReady: true,
    profileLoaded: true,
    isAuthenticated: false,
    isVerified: false,
    needsOnboarding: false,
    signupRoleIntent: null,
    setSignupRoleIntent: () => {},
    refreshVerificationStatus: async () => false,
    authRedirectError: null,
    userProfile: null,
    hydrateUserProfile: () => {},
    signInWithGoogle: async () => ({} as never),
    signOutUser: () => mockSignOut(),
    deleteAccount: async () => {},
    handleSaveProfile: async () => {},
    saveFullProviderCard: async () => {},
    updateOwnProviderDetails: async () => {},
  }),
}));

vi.mock('../hooks/useAdminAccess', () => ({
  useAdminAccess: () => ({ hasAdminAccess: false, isCheckingAdmin: false }),
}));

vi.mock('../hooks/useSystemSettings', () => ({
  useSystemSettings: () => ({
    systemSettings: DEFAULT_SYSTEM_SETTINGS,
    updateLocalSettings: () => {},
  }),
}));

const STABLE_EMPTY_PROVIDERS: never[] = [];
vi.mock('../hooks/useProviders', () => ({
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
vi.mock('../hooks/useFavorites', () => ({
  useFavorites: () => ({
    favoriteProviderIds: STABLE_EMPTY_FAVS,
    toggleFavoriteProvider: async () => {},
  }),
}));

import { LiveFirebaseBridge } from '../app/providers/LiveFirebaseBridge';

describe('LiveFirebaseBridge render-loop stability', () => {
  it('converges without Maximum update depth exceeded even when hooks return unmemoized callbacks', async () => {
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
          <div data-testid="ready">{String(authState.authReady)}</div>
          <LiveFirebaseBridge
            onAuthChange={handleAuthChange}
            onProvidersChange={handleProvidersChange}
            onBookingsChange={setBookingsState}
            onJobsChange={setJobsState}
            onInboxChange={setInboxState}
          />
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

    // Stabilized ref-backed action wrappers still delegate to the latest hook callback
    await latestAuth.signOutUser();
    expect(mockSignOut).toHaveBeenCalledTimes(1);

    await latestProviders.toggleProviderAvailability({ id: 'p-1' } as never);
    expect(mockToggleAvail).toHaveBeenCalledTimes(1);

    errorSpy.mockRestore();
  });
});
