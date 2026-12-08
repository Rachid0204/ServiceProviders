import React from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ProviderDashboard,
  type ProviderTab,
} from '../../components/dashboards/ProviderDashboard.tsx';
import {
  useAuthSession,
  useBookingsDomain,
  useJobsDomain,
  useLocale,
  useModalsState,
  useProvidersDomain,
} from '../../app/providers/MarketplaceContext.tsx';
import {
  ROUTE_PATHS,
  buildMessageThreadPath,
  getPathForProviderTab,
  getProviderTabFromPathname,
} from '../../app/routePaths.ts';

export const ProviderDashboardPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { lang, t } = useLocale();
  const { firebaseUser, userProfile, signupRoleIntent, saveFullProviderCard } = useAuthSession();
  const { ownProvider, systemSettings, toggleProviderAvailability } = useProvidersDomain();
  const { bookings, bookingActionError, clearBookingActionError, updateBookingStatus } =
    useBookingsDomain();
  const {
    openJobPosts,
    myProposalsByJobId,
    jobActionError,
    clearJobActionError,
    submitJobProposal,
    withdrawJobProposal,
    providerLeadAlerts,
    markLeadAlertStatus,
    toggleProviderWhatsappAlerts,
    sendTestWhatsAppAlert,
  } = useJobsDomain();
  const { setAuthModalIntent, setDetailBooking, setCancellingBooking } = useModalsState();

  const isUpgradeRoute = location.pathname === ROUTE_PATHS.BECOME_PROVIDER;
  const isClientUpgradeOnly = isUpgradeRoute && userProfile?.role === 'client';
  const [upgradeTab, setUpgradeTab] = React.useState<ProviderTab>('card');

  const activeTab = isClientUpgradeOnly
    ? upgradeTab
    : isUpgradeRoute
    ? 'card'
    : getProviderTabFromPathname(location.pathname);
  const highlightedJobId = searchParams.get('jobId');
  const autoOpenQuote = searchParams.get('quote') === '1';

  const handleChangeTab = (nextTab: ProviderTab) => {
    if (isClientUpgradeOnly) {
      setUpgradeTab(nextTab);
      return;
    }
    navigate(getPathForProviderTab(nextTab));
  };

  const handleMarkLeadAlertOpened = React.useCallback(
    (jobId: string) => {
      void markLeadAlertStatus?.(jobId, 'opened');
    },
    [markLeadAlertStatus]
  );

  return (
    <ProviderDashboard
      lang={lang}
      t={t}
      firebaseUser={firebaseUser}
      userProfile={userProfile}
      signupRoleIntent={signupRoleIntent}
      ownProvider={ownProvider}
      systemSettings={systemSettings}
      activeTab={activeTab}
      onChangeTab={handleChangeTab}
      bookingActionError={bookingActionError}
      onDismissError={clearBookingActionError}
      bookings={bookings}
      openJobPosts={openJobPosts}
      myProposalsByJobId={myProposalsByJobId}
      jobActionError={jobActionError}
      onDismissJobError={clearJobActionError}
      onSubmitJobProposal={submitJobProposal}
      onWithdrawJobProposal={withdrawJobProposal}
      highlightedJobId={highlightedJobId}
      autoOpenQuote={autoOpenQuote}
      providerLeadAlerts={providerLeadAlerts}
      onToggleWhatsappAlerts={toggleProviderWhatsappAlerts}
      onTestWhatsappAlert={sendTestWhatsAppAlert}
      onMarkLeadAlertOpened={handleMarkLeadAlertOpened}
      onToggleProviderAvailability={toggleProviderAvailability}
      onSaveFullProviderCard={saveFullProviderCard}
      onOpenAuth={() => setAuthModalIntent('provider')}
      onOpenChat={(b) => navigate(buildMessageThreadPath(b.id))}
      onOpenBookingDetail={setDetailBooking}
      onOpenCancel={setCancellingBooking}
      onUpdateBookingStatus={updateBookingStatus}
    />
  );
};
