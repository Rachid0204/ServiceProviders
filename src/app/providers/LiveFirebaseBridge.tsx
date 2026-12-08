import React, { lazy, memo, Suspense, useEffect, useMemo, useRef } from 'react';
import { uiText } from '../../i18n/uiCopy.ts';
import { buildWhatsAppUrl, type UserRole } from '../../utils/marketplace.ts';
import { canExploreMarketplace } from '../../utils/authHelpers.ts';
import { useMarketplaceAuth } from '../../hooks/useMarketplaceAuth.ts';
import { useAdminAccess } from '../../hooks/useAdminAccess.ts';
import { useSystemSettings } from '../../hooks/useSystemSettings.ts';
import { useProviders } from '../../hooks/useProviders.ts';
import { useFavorites } from '../../hooks/useFavorites.ts';
import { useLocale } from './LocaleContext.tsx';
import type { AuthSessionContextValue } from './AuthSessionContext.tsx';
import type { ProvidersContextValue } from './ProvidersContext.tsx';
import type { BookingsContextValue } from './BookingsContext.tsx';
import type { JobsContextValue } from './JobsContext.tsx';
import type { InboxNotificationsContextValue } from './InboxNotificationsContext.tsx';

const AuthenticatedDomainsBridge = lazy(() =>
  import('./AuthenticatedDomainsProvider.tsx').then((m) => ({
    default: m.AuthenticatedDomainsBridge,
  }))
);

export interface LiveFirebaseBridgeProps {
  onAuthChange: (next: AuthSessionContextValue) => void;
  onProvidersChange: (next: ProvidersContextValue) => void;
  onBookingsChange: (next: BookingsContextValue) => void;
  onJobsChange: (next: JobsContextValue) => void;
  onInboxChange: (next: InboxNotificationsContextValue) => void;
}

/**
 * Dynamically loaded Firebase SDK bridge (AUD-P2-03).
 * Runs all Firebase Auth + public Firestore hooks in a non-blocking lazy chunk so the
 * initial landing JS bundle stays well below 300 kB gzip and never unmounts children.
 */
export const LiveFirebaseBridge: React.FC<LiveFirebaseBridgeProps> = memo(
  function LiveFirebaseBridge({
    onAuthChange,
    onProvidersChange,
    onBookingsChange,
    onJobsChange,
    onInboxChange,
  }) {
    const { lang, t, isAr, setLang } = useLocale();

    const {
      firebaseUser,
      authReady,
      profileLoaded,
      isVerified,
      signupRoleIntent,
      setSignupRoleIntent,
      refreshVerificationStatus,
      userProfile,
      hydrateUserProfile,
      signInWithGoogle,
      signOutUser,
      deleteAccount,
      handleSaveProfile,
      saveFullProviderCard,
    } = useMarketplaceAuth(setLang);

    const { hasAdminAccess, isCheckingAdmin } = useAdminAccess(firebaseUser, authReady);

    const effectiveRole: UserRole | null = userProfile?.role ?? signupRoleIntent ?? null;
    const isPureProvider = Boolean(firebaseUser && effectiveRole === 'provider');
    const canExplore = !firebaseUser || canExploreMarketplace(effectiveRole);
    const mustVerifyEmail = Boolean(authReady && firebaseUser && !isVerified);

    const authActionsRef = useRef({
      setSignupRoleIntent,
      hydrateUserProfile,
      refreshVerificationStatus,
      signInWithGoogle,
      signOutUser,
      deleteAccount,
      handleSaveProfile,
      saveFullProviderCard,
    });
    authActionsRef.current = {
      setSignupRoleIntent,
      hydrateUserProfile,
      refreshVerificationStatus,
      signInWithGoogle,
      signOutUser,
      deleteAccount,
      handleSaveProfile,
      saveFullProviderCard,
    };

    const stableAuthActions = useMemo(
      () => ({
        setSignupRoleIntent: ((...args) =>
          authActionsRef.current.setSignupRoleIntent(
            ...args
          )) as AuthSessionContextValue['setSignupRoleIntent'],
        hydrateUserProfile: ((...args) =>
          authActionsRef.current.hydrateUserProfile(
            ...args
          )) as AuthSessionContextValue['hydrateUserProfile'],
        refreshVerificationStatus: ((...args) =>
          authActionsRef.current.refreshVerificationStatus(
            ...args
          )) as AuthSessionContextValue['refreshVerificationStatus'],
        signInWithGoogle: ((...args) =>
          authActionsRef.current.signInWithGoogle(
            ...args
          )) as AuthSessionContextValue['signInWithGoogle'],
        signOutUser: ((...args) =>
          authActionsRef.current.signOutUser(...args)) as AuthSessionContextValue['signOutUser'],
        deleteAccount: ((...args) =>
          authActionsRef.current.deleteAccount(
            ...args
          )) as AuthSessionContextValue['deleteAccount'],
        handleSaveProfile: ((...args) =>
          authActionsRef.current.handleSaveProfile(
            ...args
          )) as AuthSessionContextValue['handleSaveProfile'],
        saveFullProviderCard: ((...args) =>
          authActionsRef.current.saveFullProviderCard(
            ...args
          )) as AuthSessionContextValue['saveFullProviderCard'],
      }),
      []
    );

    const authValue = useMemo<AuthSessionContextValue>(
      () => ({
        firebaseUser,
        authReady,
        profileLoaded,
        isVerified,
        mustVerifyEmail,
        userProfile,
        signupRoleIntent,
        effectiveRole,
        isPureProvider,
        canExplore,
        hasAdminAccess,
        isCheckingAdmin,
        ...stableAuthActions,
      }),
      [
        firebaseUser,
        authReady,
        profileLoaded,
        isVerified,
        mustVerifyEmail,
        userProfile,
        signupRoleIntent,
        effectiveRole,
        isPureProvider,
        canExplore,
        hasAdminAccess,
        isCheckingAdmin,
        stableAuthActions,
      ]
    );

    useEffect(() => {
      onAuthChange(authValue);
    }, [authValue, onAuthChange]);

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

    const { favoriteProviderIds, toggleFavoriteProvider } = useFavorites(
      firebaseUser,
      authReady,
      isVerified
    );

    const ownProvider = useMemo(
      () => (firebaseUser ? allProviders.find((p) => p.uid === firebaseUser.uid) ?? null : null),
      [firebaseUser, allProviders]
    );

    // Matches firestore.rules: system_config/topup_instructions requires isVerifiedUser() && (isRegisteredProvider() || isAdmin())
    const canReadTopupInstructions = Boolean(
      isVerified && (hasAdminAccess || ownProvider)
    );

    const { systemSettings, updateLocalSettings } = useSystemSettings(
      firebaseUser,
      authReady,
      canReadTopupInstructions
    );

    const isProviderAccount = useMemo(
      () =>
        Boolean(ownProvider) ||
        userProfile?.role === 'provider' ||
        userProfile?.role === 'both',
      [ownProvider, userProfile?.role]
    );

    const supportWhatsAppUrl = useMemo(() => {
      const commonCopy = uiText(isAr).common;
      return buildWhatsAppUrl({
        phone: systemSettings.supportWhatsAppPhone || '',
        lang,
        providerName: commonCopy.brandName,
        category: commonCopy.homeServiceLabel,
      });
    }, [systemSettings.supportWhatsAppPhone, lang, isAr]);

    const providerActionsRef = useRef({
      updateLocalSettings,
      loadMoreProviders,
      queryProvidersByFilters,
      toggleFavoriteProvider,
      toggleProviderAvailability,
      applyLocalReviewOverride,
      applyAdminProviderOverride,
      removeProviderReview,
    });
    providerActionsRef.current = {
      updateLocalSettings,
      loadMoreProviders,
      queryProvidersByFilters,
      toggleFavoriteProvider,
      toggleProviderAvailability,
      applyLocalReviewOverride,
      applyAdminProviderOverride,
      removeProviderReview,
    };

    const stableProviderActions = useMemo(
      () => ({
        updateLocalSettings: ((...args) =>
          providerActionsRef.current.updateLocalSettings(
            ...args
          )) as ProvidersContextValue['updateLocalSettings'],
        loadMoreProviders: ((...args) =>
          providerActionsRef.current.loadMoreProviders(
            ...args
          )) as ProvidersContextValue['loadMoreProviders'],
        queryProvidersByFilters: ((...args) =>
          providerActionsRef.current.queryProvidersByFilters(
            ...args
          )) as ProvidersContextValue['queryProvidersByFilters'],
        toggleFavoriteProvider: ((...args) =>
          providerActionsRef.current.toggleFavoriteProvider(
            ...args
          )) as ProvidersContextValue['toggleFavoriteProvider'],
        toggleProviderAvailability: ((...args) =>
          providerActionsRef.current.toggleProviderAvailability(
            ...args
          )) as ProvidersContextValue['toggleProviderAvailability'],
        applyLocalReviewOverride: ((...args) =>
          providerActionsRef.current.applyLocalReviewOverride(
            ...args
          )) as ProvidersContextValue['applyLocalReviewOverride'],
        applyAdminProviderOverride: ((...args) =>
          providerActionsRef.current.applyAdminProviderOverride(
            ...args
          )) as ProvidersContextValue['applyAdminProviderOverride'],
        removeProviderReview: ((...args) =>
          providerActionsRef.current.removeProviderReview(
            ...args
          )) as ProvidersContextValue['removeProviderReview'],
      }),
      []
    );

    const providersValue = useMemo<ProvidersContextValue>(
      () => ({
        systemSettings,
        supportWhatsAppUrl,
        allProviders,
        firestoreProviders,
        isLoadingProviders,
        hasMoreProviders,
        isLoadingMoreProviders,
        ownProvider,
        isProviderAccount,
        favoriteProviderIds,
        ...stableProviderActions,
      }),
      [
        systemSettings,
        supportWhatsAppUrl,
        allProviders,
        firestoreProviders,
        isLoadingProviders,
        hasMoreProviders,
        isLoadingMoreProviders,
        ownProvider,
        isProviderAccount,
        favoriteProviderIds,
        stableProviderActions,
      ]
    );

    useEffect(() => {
      onProvidersChange(providersValue);
    }, [providersValue, onProvidersChange]);

    if (!firebaseUser) {
      return null;
    }

    return (
      <Suspense fallback={null}>
        <AuthenticatedDomainsBridge
          onBookingsChange={onBookingsChange}
          onJobsChange={onJobsChange}
          onInboxChange={onInboxChange}
        />
      </Suspense>
    );
  }
);
