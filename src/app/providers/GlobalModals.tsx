import React, { useEffect, useMemo, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthSession,
  useBookingsDomain,
  useJobsDomain,
  useLocale,
  useModalsState,
  useProvidersDomain,
  useWorkspaceNav,
} from './MarketplaceContext.tsx';
import { buildMessageThreadPath, ROUTE_PATHS } from '../routePaths.ts';

const PostJobModal = lazy(() =>
  import('../../components/PostJobModal.tsx').then((m) => ({ default: m.PostJobModal }))
);
const AuthModal = lazy(() =>
  import('../../components/AuthModal.tsx').then((m) => ({ default: m.AuthModal }))
);
const BookingModal = lazy(() =>
  import('../../components/BookingModal.tsx').then((m) => ({ default: m.BookingModal }))
);
const ReviewModal = lazy(() =>
  import('../../components/ReviewModal.tsx').then((m) => ({ default: m.ReviewModal }))
);
const BookingDetailModal = lazy(() =>
  import('../../components/BookingLifecycleModals.tsx').then((m) => ({
    default: m.BookingDetailModal,
  }))
);
const CancellationModal = lazy(() =>
  import('../../components/BookingLifecycleModals.tsx').then((m) => ({
    default: m.CancellationModal,
  }))
);
const RescheduleModal = lazy(() =>
  import('../../components/BookingLifecycleModals.tsx').then((m) => ({ default: m.RescheduleModal }))
);

import { resolveBookingActorRole } from '../../utils/bookingLogic.ts';

export const GlobalModals: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { lang, t } = useLocale();
  const {
    firebaseUser,
    isVerified,
    userProfile,
    setSignupRoleIntent,
    signInWithGoogle,
  } = useAuthSession();
  const { handleAuthSuccess } = useWorkspaceNav();
  const { systemSettings, allProviders } = useProvidersDomain();
  const {
    bookings,
    submitBooking,
    updateBookingStatus,
    submitRevisedQuote,
    respondToRevisedQuote,
    clientConfirmAndReleaseEscrow,
    cancelBookingWithReason,
    rescheduleBooking,
    submitClientReview,
  } = useBookingsDomain();
  const {
    createJobPost,
    lastLeadAlertDispatch,
    clearLastLeadAlertDispatch,
  } = useJobsDomain();
  const {
    authModalIntent,
    setAuthModalIntent,
    isPostJobModalOpen,
    postJobModalDefaults,
    setIsPostJobModalOpen,
    bookingProvider,
    bookingServiceItem,
    setBookingProvider,
    openBookingModal,
    detailBooking,
    setDetailBooking,
    cancellingBooking,
    setCancellingBooking,
    reschedulingBooking,
    setReschedulingBooking,
    reviewingBooking,
    setReviewingBooking,
  } = useModalsState();

  useEffect(() => {
    if (isPostJobModalOpen && firebaseUser && !isVerified) {
      setIsPostJobModalOpen(false);
      navigate(ROUTE_PATHS.VERIFY_EMAIL);
    }
  }, [isPostJobModalOpen, firebaseUser, isVerified, setIsPostJobModalOpen, navigate]);

  const syncedDetailBooking = useMemo(
    () => (detailBooking ? bookings.find((b) => b.id === detailBooking.id) || detailBooking : null),
    [bookings, detailBooking]
  );

  const isProviderRoute = location.pathname.startsWith(ROUTE_PATHS.PROVIDER_ROOT);

  const detailActorRole = syncedDetailBooking
    ? resolveBookingActorRole(syncedDetailBooking, firebaseUser?.uid, isProviderRoute)
    : 'client';

  const cancelActorRole = cancellingBooking
    ? resolveBookingActorRole(cancellingBooking, firebaseUser?.uid, isProviderRoute)
    : 'client';

  const rebookProvider = useMemo(() => {
    if (!syncedDetailBooking) return null;
    return allProviders.find((p) => p.id === syncedDetailBooking.providerId) ?? null;
  }, [syncedDetailBooking, allProviders]);

  return (
    <Suspense fallback={null}>
      {authModalIntent && (
        <AuthModal
          lang={lang}
          t={t}
          intent={authModalIntent}
          onSelectRoleIntent={setSignupRoleIntent}
          onGoogleSignIn={async () => {
            await signInWithGoogle();
          }}
          onAuthSuccess={(role, isNewEmailSignup) => {
            handleAuthSuccess(role, isNewEmailSignup);
          }}
          onClose={() => setAuthModalIntent(null)}
        />
      )}

      {isPostJobModalOpen && firebaseUser && isVerified && (
        <PostJobModal
          lang={lang}
          t={t}
          firebaseUser={firebaseUser}
          userProfile={userProfile}
          providers={allProviders}
          initialCategory={postJobModalDefaults?.category}
          initialCity={postJobModalDefaults?.city}
          initialUrgency={postJobModalDefaults?.urgency}
          requireClientPhoneOtp={systemSettings.requireClientPhoneOtp}
          catalog={systemSettings.catalog}
          onBookSosProviderDirectly={(provider) => {
            setIsPostJobModalOpen(false);
            openBookingModal(provider, null);
          }}
          onCreateJobPost={createJobPost}
          lastLeadAlertDispatch={lastLeadAlertDispatch ?? null}
          onClearLastLeadAlertDispatch={clearLastLeadAlertDispatch}
          onClose={() => setIsPostJobModalOpen(false)}
        />
      )}

      {bookingProvider && (
        <BookingModal
          provider={bookingProvider}
          initialService={bookingServiceItem}
          cmiEscrowEnabled={systemSettings.cmiEscrowEnabled}
          lang={lang}
          t={t}
          firebaseUser={firebaseUser}
          currentProfile={userProfile}
          onGoogleSignIn={async () => {
            await signInWithGoogle();
          }}
          onOpenAuthModal={() => setAuthModalIntent('client')}
          onSwitchToPostJob={() => {
            setBookingProvider(null);
            setIsPostJobModalOpen(true);
          }}
          onClose={() => setBookingProvider(null)}
          onSubmitBooking={submitBooking}
        />
      )}

      {syncedDetailBooking && (
        <BookingDetailModal
          booking={syncedDetailBooking}
          lang={lang}
          t={t}
          activeRole={detailActorRole}
          platformFeePct={systemSettings.platformFeePct}
          onClose={() => setDetailBooking(null)}
          onOpenChat={(b) => {
            setDetailBooking(null);
            navigate(buildMessageThreadPath(b.id));
          }}
          onOpenReschedule={setReschedulingBooking}
          onOpenCancel={setCancellingBooking}
          onOpenReview={setReviewingBooking}
          onOpenDispute={(b) => {
            setDetailBooking(null);
            navigate(`${ROUTE_PATHS.DISPUTES}?bookingId=${encodeURIComponent(b.id)}`);
          }}
          onConfirmAndReleaseEscrow={clientConfirmAndReleaseEscrow}
          onUpdateBookingStatus={updateBookingStatus}
          onSubmitRevisedQuote={submitRevisedQuote}
          onRespondToRevisedQuote={respondToRevisedQuote}
          onRebookProvider={
            rebookProvider && detailActorRole === 'client'
              ? () => {
                  setDetailBooking(null);
                  openBookingModal(rebookProvider, null);
                }
              : undefined
          }
        />
      )}

      {cancellingBooking && (
        <CancellationModal
          booking={cancellingBooking}
          lang={lang}
          t={t}
          actorRole={cancelActorRole}
          onClose={() => setCancellingBooking(null)}
          onConfirmCancel={cancelBookingWithReason}
        />
      )}

      {reschedulingBooking && (
        <RescheduleModal
          booking={reschedulingBooking}
          lang={lang}
          t={t}
          onClose={() => setReschedulingBooking(null)}
          onConfirmReschedule={rescheduleBooking}
        />
      )}

      {reviewingBooking && (
        <ReviewModal
          booking={reviewingBooking}
          lang={lang}
          t={t}
          userId={firebaseUser?.uid ?? null}
          onClose={() => setReviewingBooking(null)}
          onSubmitReview={submitClientReview}
        />
      )}
    </Suspense>
  );
};
