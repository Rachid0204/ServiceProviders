import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { UserProfile } from '../../components/profile/UserProfile.tsx';
import {
  useAuthSession,
  useBookingsDomain,
  useLocale,
  useModalsState,
  useProvidersDomain,
} from '../../app/providers/MarketplaceContext.tsx';
import { ROUTE_PATHS, buildMessageThreadPath } from '../../app/routePaths.ts';
import {
  buildMaalemActivationSaveInput,
  canActivateMaalemSpace,
  type UserProfileTabId,
} from '../../utils/profileLogic.ts';

export const ProfileSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { lang, t } = useLocale();
  const {
    firebaseUser,
    userProfile,
    isPureProvider,
    setSignupRoleIntent,
    signInWithGoogle,
    signOutUser,
    deleteAccount,
    handleSaveProfile,
    saveFullProviderCard,
  } = useAuthSession();
  const { ownProvider, allProviders } = useProvidersDomain();
  const { bookings, updateBookingStatus } = useBookingsDomain();
  const {
    setAuthModalIntent,
    setDetailBooking,
    setReschedulingBooking,
    setCancellingBooking,
    setReviewingBooking,
    openBookingModal,
  } = useModalsState();

  const handleTabChange = (nextTab: UserProfileTabId) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'account') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', nextTab);
    }
    setSearchParams(nextParams, { replace: true });
  };

  /**
   * Single "Activer mon espace Maâlem" path:
   * - If the Client already has a saved profile, atomically upgrades role to 'both'
   *   (preserving full Client access) and opens the Maâlem Card Studio (/provider/card).
   * - If the user has not saved a profile yet, records 'both' activation intent so
   *   Maâlem Card Studio opens cleanly and creates both records atomically on publish.
   */
  const handleActivateMaalemSpace = async () => {
    if (canActivateMaalemSpace(userProfile?.role, Boolean(ownProvider))) {
      setSignupRoleIntent('both');
      if (userProfile) {
        await handleSaveProfile(buildMaalemActivationSaveInput(userProfile, lang));
      }
    }
    navigate(ROUTE_PATHS.PROVIDER_CARD);
  };

  return (
    <UserProfile
      lang={lang}
      t={t}
      firebaseUser={firebaseUser}
      currentProfile={userProfile}
      ownProvider={ownProvider}
      allProviders={allProviders}
      bookings={bookings}
      isPureProvider={isPureProvider}
      initialTab={searchParams.get('tab')}
      onTabChange={handleTabChange}
      onGoogleSignIn={async () => {
        await signInWithGoogle();
      }}
      onSignOut={async () => {
        await signOutUser();
        navigate(ROUTE_PATHS.HOME, { replace: true });
      }}
      onDeleteAccount={deleteAccount}
      onSaveProfile={handleSaveProfile}
      onSaveFullProviderCard={saveFullProviderCard}
      onOpenAuth={() => setAuthModalIntent('client')}
      onBack={() =>
        navigate(
          isPureProvider
            ? ROUTE_PATHS.PROVIDER_DASHBOARD
            : firebaseUser
            ? ROUTE_PATHS.CUSTOMER_DASHBOARD
            : ROUTE_PATHS.HOME
        )
      }
      onBecomeMaalem={handleActivateMaalemSpace}
      onGoToProviderWorkspace={() => navigate(ROUTE_PATHS.PROVIDER_DASHBOARD)}
      onGoToClientWorkspace={() => navigate(ROUTE_PATHS.CUSTOMER_DASHBOARD)}
      onExploreServices={() => navigate(ROUTE_PATHS.SERVICES)}
      onOpenBookingDetail={setDetailBooking}
      onOpenBookingChat={(b) => navigate(buildMessageThreadPath(b.id))}
      onOpenBookingReschedule={setReschedulingBooking}
      onOpenBookingCancel={setCancellingBooking}
      onOpenBookingReview={setReviewingBooking}
      onCompleteBooking={(b) => updateBookingStatus(b.id, 'completed', 'client')}
      onRebookProvider={(provider) => openBookingModal(provider)}
    />
  );
};


