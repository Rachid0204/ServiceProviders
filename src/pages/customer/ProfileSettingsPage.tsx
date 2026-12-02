import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { UserProfile } from '../../components/profile/UserProfile';
import { useMarketplace } from '../../app/providers/MarketplaceContext';
import { ROUTE_PATHS, buildMessageThreadPath } from '../../app/routePaths';
import type { UserProfileTabId } from '../../utils/profileLogic';

export const ProfileSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    lang,
    t,
    firebaseUser,
    userProfile,
    ownProvider,
    allProviders,
    bookings,
    isPureProvider,
    signInWithGoogle,
    signOutUser,
    deleteAccount,
    handleSaveProfile,
    saveFullProviderCard,
    setAuthModalIntent,
    setDetailBooking,
    setReschedulingBooking,
    setCancellingBooking,
    setReviewingBooking,
    updateBookingStatus,
    openBookingModal,
  } = useMarketplace();

  const handleTabChange = (nextTab: UserProfileTabId) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'account') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', nextTab);
    }
    setSearchParams(nextParams, { replace: true });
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
      onBecomeMaalem={() => navigate(ROUTE_PATHS.PROVIDER_CARD)}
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

