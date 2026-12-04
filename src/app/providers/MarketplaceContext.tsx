import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { User } from 'firebase/auth';
import type { Translations } from '../../i18n/translations';
import {
  buildWhatsAppUrl,
  type BookingRecord,
  type LanguageCode,
  type ProviderServiceItem,
  type UserProfileRecord,
  type UserRole,
  type VettedProvider,
} from '../../utils/marketplace';
import { resolvePostAuthTargetPath } from '../../utils/authHelpers';
import {
  WORKSPACE_MODE_STORAGE_KEY,
  resolveActiveWorkspaceMode,
  type ActiveWorkspaceMode,
} from '../../utils/uxHelpers';
import { useSystemSettings } from '../../hooks/useSystemSettings';
import { useProviders } from '../../hooks/useProviders';
import { useBookings } from '../../hooks/useBookings';
import { useJobPosts } from '../../hooks/useJobPosts';
import { useLeadAlerts } from '../../hooks/useLeadAlerts';
import { useFavorites } from '../../hooks/useFavorites';
import { useNotifications } from '../../hooks/useNotifications';
import { useConversations } from '../../hooks/useConversations';
import { useDisputes } from '../../hooks/useDisputes';
import { ROUTE_PATHS } from '../routePaths';
import type { SystemSettingsRecord } from '../../utils/systemSettings';
import { LocaleProvider, useLocale } from './LocaleContext';
import { AuthSessionProvider, useAuthSession } from './AuthSessionContext';
import {
  ModalsStateProvider,
  useModalsState,
  type PostJobModalDefaults,
} from './ModalsStateContext';

export { useLocale } from './LocaleContext';
export { useAuthSession } from './AuthSessionContext';
export { useModalsState } from './ModalsStateContext';

export interface MarketplaceContextValue {
  // Localization
  lang: LanguageCode;
  t: Translations;
  isAr: boolean;
  setLang: (next: LanguageCode) => void;
  toggleLanguage: () => void;

  // Auth & Role State
  firebaseUser: User | null;
  authReady: boolean;
  profileLoaded: boolean;
  isVerified: boolean;
  mustVerifyEmail: boolean;
  userProfile: UserProfileRecord | null;
  signupRoleIntent: UserRole | null;
  setSignupRoleIntent: (role: UserRole | null) => void;
  effectiveRole: UserRole | null;
  isPureProvider: boolean;
  activeWorkspaceMode?: ActiveWorkspaceMode;
  switchWorkspaceMode?: (mode: ActiveWorkspaceMode) => void;
  canExplore: boolean;
  hasAdminAccess: boolean;
  isCheckingAdmin: boolean;
  refreshVerificationStatus: () => Promise<boolean>;
  signInWithGoogle: () => Promise<unknown>;
  signOutUser: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  handleSaveProfile: ReturnType<typeof useAuthSession>['handleSaveProfile'];
  saveFullProviderCard: ReturnType<typeof useAuthSession>['saveFullProviderCard'];

  // System & Marketplace Data
  systemSettings: SystemSettingsRecord;
  updateLocalSettings: (next: SystemSettingsRecord) => void;
  supportWhatsAppUrl: string;
  allProviders: VettedProvider[];
  firestoreProviders: VettedProvider[];
  isLoadingProviders: boolean;
  hasMoreProviders: boolean;
  isLoadingMoreProviders: boolean;
  loadMoreProviders: () => Promise<void>;
  queryProvidersByFilters: ReturnType<typeof useProviders>['queryProvidersByFilters'];
  ownProvider: VettedProvider | null;
  favoriteProviderIds: string[];
  toggleFavoriteProvider: (providerId: string) => Promise<void>;
  toggleProviderAvailability: ReturnType<typeof useProviders>['toggleProviderAvailability'];
  applyAdminProviderOverride: ReturnType<typeof useProviders>['applyAdminProviderOverride'];
  removeProviderReview: ReturnType<typeof useProviders>['removeProviderReview'];

  // Bookings
  bookings: BookingRecord[];
  bookingActionError: string | null;
  clearBookingActionError: () => void;
  submitBooking: ReturnType<typeof useBookings>['submitBooking'];
  updateBookingStatus: ReturnType<typeof useBookings>['updateBookingStatus'];
  submitRevisedQuote: ReturnType<typeof useBookings>['submitRevisedQuote'];
  respondToRevisedQuote: ReturnType<typeof useBookings>['respondToRevisedQuote'];
  clientConfirmAndReleaseEscrow: ReturnType<typeof useBookings>['clientConfirmAndReleaseEscrow'];
  cancelBookingWithReason: ReturnType<typeof useBookings>['cancelBookingWithReason'];
  rescheduleBooking: ReturnType<typeof useBookings>['rescheduleBooking'];
  submitClientReview: ReturnType<typeof useBookings>['submitClientReview'];
  applyAdminBookingPatch: ReturnType<typeof useBookings>['applyAdminBookingPatch'];

  // Open Client Job Board & Proposals
  openJobPosts: ReturnType<typeof useJobPosts>['openJobPosts'];
  myClientJobPosts: ReturnType<typeof useJobPosts>['myClientJobPosts'];
  myProposalsByJobId: ReturnType<typeof useJobPosts>['myProposalsByJobId'];
  jobActionError: string | null;
  clearJobActionError: () => void;
  createJobPost: ReturnType<typeof useJobPosts>['createJobPost'];
  cancelJobPost: ReturnType<typeof useJobPosts>['cancelJobPost'];
  submitJobProposal: ReturnType<typeof useJobPosts>['submitJobProposal'];
  withdrawJobProposal: ReturnType<typeof useJobPosts>['withdrawJobProposal'];
  rejectJobProposal: ReturnType<typeof useJobPosts>['rejectJobProposal'];
  acceptProposalAndCreateBooking: ReturnType<typeof useJobPosts>['acceptProposalAndCreateBooking'];

  // WhatsApp Neighborhood Lead Alerts
  providerLeadAlerts?: ReturnType<typeof useLeadAlerts>['providerLeadAlerts'];
  lastLeadAlertDispatch?: ReturnType<typeof useLeadAlerts>['lastLeadAlertDispatch'];
  clearLastLeadAlertDispatch?: ReturnType<typeof useLeadAlerts>['clearLastLeadAlertDispatch'];
  markLeadAlertStatus?: ReturnType<typeof useLeadAlerts>['markLeadAlertStatus'];
  toggleProviderWhatsappAlerts?: ReturnType<typeof useLeadAlerts>['toggleProviderWhatsappAlerts'];
  sendTestWhatsAppAlert?: ReturnType<typeof useLeadAlerts>['sendTestWhatsAppAlert'];

  // Badge Counts
  clientActiveCount: number;
  providerPendingCount: number;
  openJobsCount: number;

  // Notifications & Messaging Inbox
  notifications: ReturnType<typeof useNotifications>['notifications'];
  unreadNotificationCount: number;
  notificationPreferences: ReturnType<typeof useNotifications>['notificationPreferences'];
  markNotificationRead: ReturnType<typeof useNotifications>['markNotificationRead'];
  markAllNotificationsRead: ReturnType<typeof useNotifications>['markAllNotificationsRead'];
  deleteNotification: ReturnType<typeof useNotifications>['deleteNotification'];
  saveNotificationPreferences: ReturnType<typeof useNotifications>['saveNotificationPreferences'];
  conversationsByBookingId: ReturnType<typeof useConversations>['conversationsByBookingId'];
  unreadConversationsCount: number;
  markConversationRead: ReturnType<typeof useConversations>['markConversationRead'];
  updateConversationOnMessage: ReturnType<typeof useConversations>['updateConversationOnMessage'];
  toggleBlockConversation: ReturnType<typeof useConversations>['toggleBlockConversation'];
  submitChatReport: ReturnType<typeof useConversations>['submitChatReport'];

  // Structured Disputes
  disputes: ReturnType<typeof useDisputes>['disputes'];
  openDisputesCount: number;
  openDispute: ReturnType<typeof useDisputes>['openDispute'];

  // Global Modal Controls
  authModalIntent: UserRole | null;
  setAuthModalIntent: (intent: UserRole | null) => void;
  isPostJobModalOpen: boolean;
  postJobModalDefaults?: PostJobModalDefaults | null;
  setIsPostJobModalOpen: (open: boolean) => void;
  openPostJobModal?: (defaults?: PostJobModalDefaults | null) => void;
  bookingProvider: VettedProvider | null;
  bookingServiceItem: ProviderServiceItem | null;
  setBookingProvider: (p: VettedProvider | null) => void;
  openBookingModal: (provider: VettedProvider, service?: ProviderServiceItem | null) => void;
  detailBooking: BookingRecord | null;
  setDetailBooking: (b: BookingRecord | null) => void;
  cancellingBooking: BookingRecord | null;
  setCancellingBooking: (b: BookingRecord | null) => void;
  reschedulingBooking: BookingRecord | null;
  setReschedulingBooking: (b: BookingRecord | null) => void;
  reviewingBooking: BookingRecord | null;
  setReviewingBooking: (b: BookingRecord | null) => void;

  // Shared auth completion handlers
  handleAuthSuccess: (role: UserRole, isNewEmailSignup?: boolean, redirectTo?: string) => void;
  handleEmailVerifiedRedirect: () => void;
}

export const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace must be used inside MarketplaceProvider');
  }
  return ctx;
}

const MarketplaceFacadeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang, t, isAr, setLang, toggleLanguage } = useLocale();
  const {
    firebaseUser,
    authReady,
    profileLoaded,
    isVerified,
    mustVerifyEmail,
    userProfile,
    signupRoleIntent,
    setSignupRoleIntent,
    effectiveRole,
    isPureProvider,
    canExplore,
    hasAdminAccess,
    isCheckingAdmin,
    hydrateUserProfile,
    refreshVerificationStatus,
    signInWithGoogle,
    signOutUser,
    deleteAccount,
    handleSaveProfile,
    saveFullProviderCard,
  } = useAuthSession();

  const modals = useModalsState();
  const { systemSettings, updateLocalSettings } = useSystemSettings(firebaseUser, authReady);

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
      setPreferredWorkspaceMode('provider');
      try {
        window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, 'provider');
      } catch {
        // ignore storage errors
      }
    } else if (
      location.pathname === ROUTE_PATHS.CUSTOMER_DASHBOARD ||
      location.pathname === ROUTE_PATHS.CUSTOMER_REQUESTS
    ) {
      setPreferredWorkspaceMode('client');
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

  const {
    allProviders,
    firestoreProviders,
    isLoadingProviders,
    hasMoreProviders,
    isLoadingMoreProviders,
    loadMoreProviders,
    queryProvidersByFilters,
    toggleProviderAvailability,
    applyLocalReviewOverride,
    applyAdminProviderOverride,
    removeProviderReview,
  } = useProviders(firebaseUser, userProfile, t);

  const {
    bookings,
    bookingActionError,
    clearBookingActionError,
    submitBooking,
    updateBookingStatus,
    submitRevisedQuote,
    respondToRevisedQuote,
    clientConfirmAndReleaseEscrow,
    cancelBookingWithReason,
    rescheduleBooking,
    submitClientReview,
    applyAdminBookingPatch,
  } = useBookings({
    firebaseUser,
    authReady,
    userProfile,
    onBootstrapUserProfile: hydrateUserProfile,
    lang,
    allProviders,
    platformFeePct: systemSettings.platformFeePct,
    autoRefundOnProviderCancel: systemSettings.autoRefundOnProviderCancel,
    onApplyReviewOverride: applyLocalReviewOverride,
  });

  const ownProvider = useMemo(
    () => (firebaseUser ? allProviders.find((p) => p.uid === firebaseUser.uid) ?? null : null),
    [firebaseUser, allProviders]
  );

  const {
    providerLeadAlerts,
    lastLeadAlertDispatch,
    clearLastLeadAlertDispatch,
    dispatchLeadAlertsForJob,
    markLeadAlertStatus,
    toggleProviderWhatsappAlerts,
    sendTestWhatsAppAlert,
  } = useLeadAlerts({
    firebaseUser,
    authReady,
    isVerified,
    ownProvider,
    allProviders,
    lang,
  });

  const handleProposalSubmittedForAlerts = useCallback(
    (jobId: string) => {
      void markLeadAlertStatus(jobId, 'quoted');
    },
    [markLeadAlertStatus]
  );

  const {
    openJobPosts,
    myClientJobPosts,
    myProposalsByJobId,
    jobActionError,
    clearJobActionError,
    createJobPost,
    cancelJobPost,
    submitJobProposal,
    withdrawJobProposal,
    rejectJobProposal,
    acceptProposalAndCreateBooking,
  } = useJobPosts({
    firebaseUser,
    authReady,
    isVerified,
    userProfile,
    ownProvider,
    lang,
    onBootstrapUserProfile: hydrateUserProfile,
    onJobPostCreated: dispatchLeadAlertsForJob,
    onProposalSubmitted: handleProposalSubmittedForAlerts,
  });

  const { favoriteProviderIds, toggleFavoriteProvider } = useFavorites(
    firebaseUser,
    authReady,
    isVerified
  );

  const {
    notifications,
    unreadNotificationCount,
    notificationPreferences,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    saveNotificationPreferences,
  } = useNotifications(firebaseUser, authReady, isVerified);

  const {
    conversationsByBookingId,
    unreadConversationsCount,
    markConversationRead,
    updateConversationOnMessage,
    toggleBlockConversation,
    submitChatReport,
  } = useConversations(firebaseUser, authReady, isVerified);

  const { disputes, openDisputesCount, openDispute } = useDisputes(
    firebaseUser,
    authReady,
    isVerified,
    lang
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
      navigate(targetPath, { replace: true });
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
      // If admin status is still resolving on a fresh sign-in, let the effect above route
      // once `isCheckingAdmin` finishes so Super Admins land on `/admin` instead of `/dashboard`.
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

  const clientActiveCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return bookings.filter(
      (b) =>
        b.clientId === firebaseUser.uid &&
        (b.status === 'pending' || b.status === 'accepted' || b.status === 'in_progress')
    ).length;
  }, [firebaseUser, bookings]);

  const providerPendingCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return bookings.filter(
      (b) => b.providerId === firebaseUser.uid && b.status === 'pending'
    ).length;
  }, [firebaseUser, bookings]);

  const openJobsCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return openJobPosts.filter((j) => j.clientId !== firebaseUser.uid).length;
  }, [firebaseUser, openJobPosts]);

  const supportWhatsAppUrl = useMemo(
    () =>
      buildWhatsAppUrl({
        phone: systemSettings.supportWhatsAppPhone || '',
        lang,
        providerName: isAr ? 'مول الخدمة' : "Moul L'Khedma",
        category: isAr ? 'خدمة منزلية' : 'Service à domicile',
      }),
    [systemSettings.supportWhatsAppPhone, lang, isAr]
  );

  const value = useMemo<MarketplaceContextValue>(
    () => ({
      lang,
      t,
      isAr,
      setLang,
      toggleLanguage,
      firebaseUser,
      authReady,
      profileLoaded,
      isVerified,
      mustVerifyEmail,
      userProfile,
      signupRoleIntent,
      setSignupRoleIntent,
      effectiveRole,
      isPureProvider,
      activeWorkspaceMode,
      switchWorkspaceMode,
      canExplore,
      hasAdminAccess,
      isCheckingAdmin,
      refreshVerificationStatus,
      signInWithGoogle,
      signOutUser,
      deleteAccount,
      handleSaveProfile,
      saveFullProviderCard,
      systemSettings,
      updateLocalSettings,
      supportWhatsAppUrl,
      allProviders,
      firestoreProviders,
      isLoadingProviders,
      hasMoreProviders,
      isLoadingMoreProviders,
      loadMoreProviders,
      queryProvidersByFilters,
      ownProvider,
      favoriteProviderIds,
      toggleFavoriteProvider,
      toggleProviderAvailability,
      applyAdminProviderOverride,
      removeProviderReview,
      bookings,
      bookingActionError,
      clearBookingActionError,
      submitBooking,
      updateBookingStatus,
      submitRevisedQuote,
      respondToRevisedQuote,
      clientConfirmAndReleaseEscrow,
      cancelBookingWithReason,
      rescheduleBooking,
      submitClientReview,
      applyAdminBookingPatch,
      openJobPosts,
      myClientJobPosts,
      myProposalsByJobId,
      jobActionError,
      clearJobActionError,
      createJobPost,
      cancelJobPost,
      submitJobProposal,
      withdrawJobProposal,
      rejectJobProposal,
      acceptProposalAndCreateBooking,
      providerLeadAlerts,
      lastLeadAlertDispatch,
      clearLastLeadAlertDispatch,
      markLeadAlertStatus,
      toggleProviderWhatsappAlerts,
      sendTestWhatsAppAlert,
      clientActiveCount,
      providerPendingCount,
      openJobsCount,
      notifications,
      unreadNotificationCount,
      notificationPreferences,
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      saveNotificationPreferences,
      conversationsByBookingId,
      unreadConversationsCount,
      markConversationRead,
      updateConversationOnMessage,
      toggleBlockConversation,
      submitChatReport,
      disputes,
      openDisputesCount,
      openDispute,
      ...modals,
      handleAuthSuccess,
      handleEmailVerifiedRedirect,
    }),
    [
      lang,
      t,
      isAr,
      setLang,
      toggleLanguage,
      firebaseUser,
      authReady,
      profileLoaded,
      isVerified,
      mustVerifyEmail,
      userProfile,
      signupRoleIntent,
      setSignupRoleIntent,
      effectiveRole,
      isPureProvider,
      activeWorkspaceMode,
      switchWorkspaceMode,
      canExplore,
      hasAdminAccess,
      isCheckingAdmin,
      refreshVerificationStatus,
      signInWithGoogle,
      signOutUser,
      deleteAccount,
      handleSaveProfile,
      saveFullProviderCard,
      systemSettings,
      updateLocalSettings,
      supportWhatsAppUrl,
      allProviders,
      firestoreProviders,
      isLoadingProviders,
      hasMoreProviders,
      isLoadingMoreProviders,
      loadMoreProviders,
      queryProvidersByFilters,
      ownProvider,
      favoriteProviderIds,
      toggleFavoriteProvider,
      toggleProviderAvailability,
      applyAdminProviderOverride,
      removeProviderReview,
      bookings,
      bookingActionError,
      clearBookingActionError,
      submitBooking,
      updateBookingStatus,
      submitRevisedQuote,
      respondToRevisedQuote,
      clientConfirmAndReleaseEscrow,
      cancelBookingWithReason,
      rescheduleBooking,
      submitClientReview,
      applyAdminBookingPatch,
      openJobPosts,
      myClientJobPosts,
      myProposalsByJobId,
      jobActionError,
      clearJobActionError,
      createJobPost,
      cancelJobPost,
      submitJobProposal,
      withdrawJobProposal,
      rejectJobProposal,
      acceptProposalAndCreateBooking,
      providerLeadAlerts,
      lastLeadAlertDispatch,
      clearLastLeadAlertDispatch,
      markLeadAlertStatus,
      toggleProviderWhatsappAlerts,
      sendTestWhatsAppAlert,
      clientActiveCount,
      providerPendingCount,
      openJobsCount,
      notifications,
      unreadNotificationCount,
      notificationPreferences,
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      saveNotificationPreferences,
      conversationsByBookingId,
      unreadConversationsCount,
      markConversationRead,
      updateConversationOnMessage,
      toggleBlockConversation,
      submitChatReport,
      disputes,
      openDisputesCount,
      openDispute,
      modals,
      handleAuthSuccess,
      handleEmailVerifiedRedirect,
    ]
  );

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
};

const AuthModalsBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setLang } = useLocale();
  return (
    <AuthSessionProvider onLanguageSync={setLang}>
      <AuthScopedModals>{children}</AuthScopedModals>
    </AuthSessionProvider>
  );
};

const AuthScopedModals: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { firebaseUser } = useAuthSession();
  return (
    <ModalsStateProvider activeUserUid={firebaseUser?.uid}>
      <MarketplaceFacadeProvider>{children}</MarketplaceFacadeProvider>
    </ModalsStateProvider>
  );
};

export const MarketplaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <LocaleProvider>
    <AuthModalsBridge>{children}</AuthModalsBridge>
  </LocaleProvider>
);
