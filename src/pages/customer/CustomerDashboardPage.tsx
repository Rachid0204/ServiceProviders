import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ClientDashboard } from '../../components/dashboards/ClientDashboard.tsx';
import {
  useAuthSession,
  useBookingsDomain,
  useJobsDomain,
  useLocale,
  useModalsState,
  useProvidersDomain,
} from '../../app/providers/MarketplaceContext.tsx';
import { ROUTE_PATHS, buildMessageThreadPath } from '../../app/routePaths.ts';

export const CustomerDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { lang, t } = useLocale();
  const { firebaseUser, userProfile, handleSaveProfile } = useAuthSession();
  const { systemSettings, allProviders } = useProvidersDomain();
  const {
    bookingActionError,
    clearBookingActionError,
    bookings,
    clientConfirmAndReleaseEscrow,
    updateBookingStatus,
  } = useBookingsDomain();
  const {
    myClientJobPosts,
    myClientLeadsById,
    jobActionError,
    clearJobActionError,
    cancelJobPost,
    rejectJobProposal,
    acceptProposalAndCreateBooking,
    confirmLeadCompletionAndReview,
  } = useJobsDomain();
  const {
    setIsPostJobModalOpen,
    setAuthModalIntent,
    setDetailBooking,
    setReschedulingBooking,
    setCancellingBooking,
    setReviewingBooking,
    openBookingModal,
  } = useModalsState();

  return (
    <ClientDashboard
      lang={lang}
      t={t}
      firebaseUser={firebaseUser}
      userProfile={userProfile}
      providers={allProviders}
      platformFeePct={systemSettings.platformFeePct}
      cmiEscrowEnabled={systemSettings.cmiEscrowEnabled}
      bookingActionError={bookingActionError}
      onDismissError={clearBookingActionError}
      bookings={bookings}
      myClientJobPosts={myClientJobPosts}
      myClientLeadsById={myClientLeadsById}
      onConfirmLeadCompletion={confirmLeadCompletionAndReview}
      jobActionError={jobActionError}
      onDismissJobError={clearJobActionError}
      onOpenPostJob={() => setIsPostJobModalOpen(true)}
      onCancelJobPost={cancelJobPost}
      onRejectProposal={rejectJobProposal}
      onAcceptProposal={acceptProposalAndCreateBooking}
      onQuickSaveClientProfile={handleSaveProfile}
      onExploreProviders={() => navigate(ROUTE_PATHS.SERVICES)}
      onOpenAuth={() => setAuthModalIntent('client')}
      onOpenChat={(b) => navigate(buildMessageThreadPath(b.id))}
      onOpenBookingDetail={setDetailBooking}
      onOpenReschedule={setReschedulingBooking}
      onOpenCancel={setCancellingBooking}
      onConfirmAndReleaseEscrow={(id) => {
        void clientConfirmAndReleaseEscrow(id);
      }}
      onOpenReview={setReviewingBooking}
      onUpdateBookingStatus={updateBookingStatus}
      onRebookProvider={(b) => {
        const provider = allProviders.find((p) => p.id === b.providerId || p.uid === b.providerId);
        if (provider) {
          openBookingModal(provider);
        } else {
          navigate(ROUTE_PATHS.SERVICES);
        }
      }}
    />
  );
};
