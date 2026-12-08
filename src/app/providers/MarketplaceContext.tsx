import React, {
  createContext,
  lazy,
  Suspense,
  use,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { UserRole } from '../../utils/marketplace.ts';
import { resolvePostAuthTargetPath } from '../../utils/authHelpers.ts';
import {
  WORKSPACE_MODE_STORAGE_KEY,
  resolveActiveWorkspaceMode,
  type ActiveWorkspaceMode,
} from '../../utils/uxHelpers.ts';
import { ROUTE_PATHS } from '../routePaths.ts';
import { LocaleProvider, useLocale } from './LocaleContext.tsx';
import {
  AuthSessionContext,
  INITIAL_AUTH_SESSION_VALUE,
  useAuthSession,
  type AuthSessionContextValue,
} from './AuthSessionContext.tsx';
import { ModalsStateProvider, useModalsState } from './ModalsStateContext.tsx';
import {
  ProvidersContext,
  INITIAL_PROVIDERS_VALUE,
  useProvidersDomain,
  type ProvidersContextValue,
} from './ProvidersContext.tsx';
import {
  BookingsContext,
  EMPTY_BOOKINGS_CONTEXT_VALUE,
  useBookingsDomain,
  type BookingsContextValue,
} from './BookingsContext.tsx';
import {
  JobsContext,
  EMPTY_JOBS_CONTEXT_VALUE,
  useJobsDomain,
  type JobsContextValue,
} from './JobsContext.tsx';
import {
  InboxNotificationsContext,
  EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE,
  useInboxNotifications,
  type InboxNotificationsContextValue,
} from './InboxNotificationsContext.tsx';
import {
  MarketplaceContext,
  type MarketplaceContextValue,
} from './MarketplaceCompatContext.ts';

const LiveFirebaseBridge = lazy(() =>
  import('./LiveFirebaseBridge.tsx').then((m) => ({ default: m.LiveFirebaseBridge }))
);

export { MarketplaceContext, type MarketplaceContextValue } from './MarketplaceCompatContext.ts';
export { useLocale } from './LocaleContext.tsx';
export { useAuthSession } from './AuthSessionContext.tsx';
export { useModalsState } from './ModalsStateContext.tsx';
export { useProvidersDomain } from './ProvidersContext.tsx';
export { useBookingsDomain } from './BookingsContext.tsx';
export { useJobsDomain } from './JobsContext.tsx';
export { useInboxNotifications } from './InboxNotificationsContext.tsx';

export interface WorkspaceNavContextValue {
  activeWorkspaceMode: ActiveWorkspaceMode;
  switchWorkspaceMode: (mode: ActiveWorkspaceMode) => void;
  handleAuthSuccess: (role: UserRole, isNewEmailSignup?: boolean, redirectTo?: string) => void;
  handleEmailVerifiedRedirect: () => void;
}

export const WorkspaceNavContext = createContext<WorkspaceNavContextValue | null>(null);

export function useWorkspaceNav(): WorkspaceNavContextValue {
  const focused = useContext(WorkspaceNavContext);
  if (focused) return focused;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      activeWorkspaceMode:
        legacy.activeWorkspaceMode ??
        resolveActiveWorkspaceMode({
          effectiveRole: legacy.effectiveRole,
          preferredMode: null,
          pathname: '/',
        }),
      switchWorkspaceMode: legacy.switchWorkspaceMode ?? (() => {}),
      handleAuthSuccess: legacy.handleAuthSuccess,
      handleEmailVerifiedRedirect: legacy.handleEmailVerifiedRedirect,
    };
  }
  throw new Error('useWorkspaceNav must be used inside MarketplaceProvider');
}

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace must be used inside MarketplaceProvider');
  }
  return ctx;
}

const WorkspaceNavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    firebaseUser,
    authReady,
    profileLoaded,
    isVerified,
    userProfile,
    signupRoleIntent,
    effectiveRole,
    hasAdminAccess,
    isCheckingAdmin,
  } = useAuthSession();
  const { ownProvider } = useProvidersDomain();

  const [preferredWorkspaceMode, setPreferredWorkspaceMode] = useState<ActiveWorkspaceMode | null>(
    () => {
      if (typeof window === 'undefined') return null;
      try {
        const stored = window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY);
        return stored === 'client' || stored === 'provider' ? stored : null;
      } catch {
        return null;
      }
    }
  );

  const activeWorkspaceMode = useMemo(
    () =>
      resolveActiveWorkspaceMode({
        effectiveRole,
        preferredMode: preferredWorkspaceMode,
        pathname: location.pathname,
      }),
    [effectiveRole, preferredWorkspaceMode, location.pathname]
  );

  useEffect(() => {
    if (effectiveRole !== 'both') return;
    if (location.pathname.startsWith(ROUTE_PATHS.PROVIDER_ROOT)) {
      setPreferredWorkspaceMode((prev) => (prev === 'provider' ? prev : 'provider'));
      try {
        window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, 'provider');
      } catch {
        // ignore storage errors
      }
    } else if (
      location.pathname === ROUTE_PATHS.CUSTOMER_DASHBOARD ||
      location.pathname === ROUTE_PATHS.CUSTOMER_REQUESTS
    ) {
      setPreferredWorkspaceMode((prev) => (prev === 'client' ? prev : 'client'));
      try {
        window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, 'client');
      } catch {
        // ignore storage errors
      }
    }
  }, [effectiveRole, location.pathname]);

  const switchWorkspaceMode = useCallback(
    (nextMode: ActiveWorkspaceMode) => {
      setPreferredWorkspaceMode(nextMode);
      try {
        window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, nextMode);
      } catch {
        // ignore storage errors
      }
      navigate(
        nextMode === 'provider' ? ROUTE_PATHS.PROVIDER_DASHBOARD : ROUTE_PATHS.CUSTOMER_DASHBOARD
      );
    },
    [navigate]
  );

  // Auto-redirect verified users arriving via email verification (?verified=1), login, signup, or landing on '/'
  const redirectedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      redirectedUidRef.current = null;
      return;
    }

    if (!isVerified) {
      if (location.pathname !== ROUTE_PATHS.VERIFY_EMAIL) {
        navigate(ROUTE_PATHS.VERIFY_EMAIL, { replace: true });
      }
      return;
    }

    if (!profileLoaded || isCheckingAdmin) return;

    const targetPath = resolvePostAuthTargetPath({
      hasAdminAccess,
      role: userProfile?.role,
      signupIntent: signupRoleIntent,
      hasOwnProvider: Boolean(ownProvider),
    });

    const returnedFromVerification = location.search.includes('verified=1');
    const isOnAuthOrLanding =
      location.pathname === ROUTE_PATHS.HOME ||
      location.pathname === ROUTE_PATHS.LOGIN ||
      location.pathname === ROUTE_PATHS.REGISTER;
    const isAdminOnDefaultClientDashboard =
      hasAdminAccess && location.pathname === ROUTE_PATHS.CUSTOMER_DASHBOARD;

    if (
      returnedFromVerification ||
      location.pathname === ROUTE_PATHS.VERIFY_EMAIL ||
      (redirectedUidRef.current !== firebaseUser.uid &&
        (isOnAuthOrLanding || isAdminOnDefaultClientDashboard))
    ) {
      redirectedUidRef.current = firebaseUser.uid;
      if (location.pathname !== targetPath || returnedFromVerification) {
        navigate(targetPath, { replace: true });
      }
    }
  }, [
    authReady,
    firebaseUser,
    isVerified,
    profileLoaded,
    isCheckingAdmin,
    hasAdminAccess,
    userProfile?.role,
    signupRoleIntent,
    ownProvider,
    location.pathname,
    location.search,
    navigate,
  ]);

  const handleAuthSuccess = useCallback(
    (role: UserRole, isNewEmailSignup?: boolean, redirectTo?: string) => {
      if (isNewEmailSignup) {
        navigate(ROUTE_PATHS.VERIFY_EMAIL, { replace: true });
        return;
      }
      if (redirectTo) {
        navigate(redirectTo, { replace: true });
        return;
      }
      if (isCheckingAdmin) {
        return;
      }
      const targetPath = resolvePostAuthTargetPath({
        hasAdminAccess,
        role: userProfile?.role,
        signupIntent: role,
        hasOwnProvider: Boolean(ownProvider),
      });
      navigate(targetPath, { replace: true });
    },
    [navigate, isCheckingAdmin, hasAdminAccess, userProfile?.role, ownProvider]
  );

  const handleEmailVerifiedRedirect = useCallback(() => {
    const targetPath = resolvePostAuthTargetPath({
      hasAdminAccess,
      role: userProfile?.role,
      signupIntent: signupRoleIntent,
      hasOwnProvider: Boolean(ownProvider),
    });
    navigate(targetPath, { replace: true });
  }, [navigate, hasAdminAccess, userProfile?.role, signupRoleIntent, ownProvider]);

  const value = useMemo<WorkspaceNavContextValue>(
    () => ({
      activeWorkspaceMode,
      switchWorkspaceMode,
      handleAuthSuccess,
      handleEmailVerifiedRedirect,
    }),
    [activeWorkspaceMode, switchWorkspaceMode, handleAuthSuccess, handleEmailVerifiedRedirect]
  );

  return <WorkspaceNavContext.Provider value={value}>{children}</WorkspaceNavContext.Provider>;
};

/**
 * Thin compatibility facade assembling the focused domain contexts into MarketplaceContext
 * only for legacy consumers/tests. Direct consumers using focused domain hooks
 * (useProvidersDomain, useBookingsDomain, useJobsDomain, useInboxNotifications, useLocale,
 * useAuthSession, useModalsState, useWorkspaceNav) do NOT subscribe to this facade.
 */
const MarketplaceCompatibilityFacade: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const locale = useLocale();
  const authSession = useAuthSession();
  const modals = useModalsState();
  const providersDomain = useProvidersDomain();
  const workspaceNav = useWorkspaceNav();
  const bookingsDomain = useBookingsDomain();
  const jobsDomain = useJobsDomain();
  const inboxDomain = useInboxNotifications();

  const value = useMemo<MarketplaceContextValue>(
    () => ({
      ...locale,
      ...authSession,
      ...workspaceNav,
      ...providersDomain,
      ...bookingsDomain,
      ...jobsDomain,
      ...inboxDomain,
      ...modals,
    }),
    [
      locale,
      authSession,
      workspaceNav,
      providersDomain,
      bookingsDomain,
      jobsDomain,
      inboxDomain,
      modals,
    ]
  );

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
};

function isShallowEqualRecord<T extends object>(prev: T, next: T): boolean {
  if (Object.is(prev, next)) return true;
  const prevKeys = Object.keys(prev) as Array<keyof T>;
  const nextKeys = Object.keys(next) as Array<keyof T>;
  if (prevKeys.length !== nextKeys.length) return false;
  for (const key of prevKeys) {
    if (!Object.is(prev[key], next[key])) {
      return false;
    }
  }
  return true;
}

const DomainProvidersShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authState, setAuthState] = useState<AuthSessionContextValue>(INITIAL_AUTH_SESSION_VALUE);
  const [providersState, setProvidersState] =
    useState<ProvidersContextValue>(INITIAL_PROVIDERS_VALUE);
  const [bookingsState, setBookingsState] = useState<BookingsContextValue>(
    EMPTY_BOOKINGS_CONTEXT_VALUE
  );
  const [jobsState, setJobsState] = useState<JobsContextValue>(EMPTY_JOBS_CONTEXT_VALUE);
  const [inboxState, setInboxState] = useState<InboxNotificationsContextValue>(
    EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE
  );

  const handleAuthChange = useCallback((next: AuthSessionContextValue) => {
    setAuthState((prev) => (isShallowEqualRecord(prev, next) ? prev : next));
  }, []);
  const handleProvidersChange = useCallback((next: ProvidersContextValue) => {
    setProvidersState((prev) => (isShallowEqualRecord(prev, next) ? prev : next));
  }, []);
  const handleBookingsChange = useCallback((next: BookingsContextValue) => {
    setBookingsState((prev) => (isShallowEqualRecord(prev, next) ? prev : next));
  }, []);
  const handleJobsChange = useCallback((next: JobsContextValue) => {
    setJobsState((prev) => (isShallowEqualRecord(prev, next) ? prev : next));
  }, []);
  const handleInboxChange = useCallback((next: InboxNotificationsContextValue) => {
    setInboxState((prev) => (isShallowEqualRecord(prev, next) ? prev : next));
  }, []);

  return (
    <AuthSessionContext.Provider value={authState}>
      <ModalsStateProvider activeUserUid={authState.firebaseUser?.uid}>
        <ProvidersContext.Provider value={providersState}>
          <WorkspaceNavProvider>
            <BookingsContext.Provider value={bookingsState}>
              <JobsContext.Provider value={jobsState}>
                <InboxNotificationsContext.Provider value={inboxState}>
                  <MarketplaceCompatibilityFacade>{children}</MarketplaceCompatibilityFacade>
                </InboxNotificationsContext.Provider>
              </JobsContext.Provider>
            </BookingsContext.Provider>
          </WorkspaceNavProvider>
          <Suspense fallback={null}>
            <LiveFirebaseBridge
              onAuthChange={handleAuthChange}
              onProvidersChange={handleProvidersChange}
              onBookingsChange={handleBookingsChange}
              onJobsChange={handleJobsChange}
              onInboxChange={handleInboxChange}
            />
          </Suspense>
        </ProvidersContext.Provider>
      </ModalsStateProvider>
    </AuthSessionContext.Provider>
  );
};

export const MarketplaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <LocaleProvider>
    <DomainProvidersShell>{children}</DomainProvidersShell>
  </LocaleProvider>
);
