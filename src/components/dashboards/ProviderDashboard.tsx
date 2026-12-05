import { uiText, interpolateCopy } from '../../i18n/uiCopy';
import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  IdCard,
  ShieldCheck,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_CATEGORY_IMAGE,
  computeProviderEarningsBreakdown,
  formatMadCurrency,
  type BookingRecord,
  type BookingStatus,
  type JobPostRecord,
  type JobProposalRecord,
  type LanguageCode,
  type UserProfileRecord,
  type UserRole,
  type VettedProvider,
} from '../../utils/marketplace';
import type { Translations } from '../../i18n/translations';
import type { SystemSettingsRecord } from '../../utils/adminMetrics';
import type { SaveFullProviderCardInput } from '../../hooks/useMarketplaceAuth';
import type { SubmitProposalPayload } from '../../hooks/useJobPosts';
import type { TestWhatsAppAlertResult } from '../../hooks/useLeadAlerts';
import type { LeadAlertRecord } from '../../utils/whatsappLeadAlerts';
import { useProviderCardStudio } from '../../hooks/useProviderCardStudio';
import { useProviderServices } from '../../hooks/useProviderServices';
import { useProviderAvailability } from '../../hooks/useProviderAvailability';
import { useProviderVerification } from '../../hooks/useProviderVerification';
import { useProviderWallet } from '../../hooks/useProviderWallet';
import {
  computeUnifiedProviderOnboarding,
  resolveProviderCoreTab,
} from '../../utils/uxHelpers';
import { ProviderActivationChecklist } from './ProviderActivationChecklist';
import { ProviderLeadsTab } from './ProviderLeadsTab';
import { ProviderMissionsTab } from './ProviderMissionsTab';
import { ProviderCardStudioTab } from './ProviderCardStudioTab';
import { ProviderWalletTab } from '../wallet/ProviderWalletTab';
import { ProviderEarningsTab } from './ProviderEarningsTab';
import { ProviderServicesManager } from './ProviderServicesManager';
import { ProviderVerificationPanel } from './ProviderVerificationPanel';
import { ProviderAvailabilityCalendar } from './ProviderAvailabilityCalendar';
import {
  ProviderUnauthenticatedGate,
  ProviderUpgradeClientGate,
} from './ProviderAccessGates';

export type ProviderTab =
  | 'jobs'
  | 'missions'
  | 'card'
  | 'services'
  | 'calendar'
  | 'verification'
  | 'earnings';

interface ProviderDashboardProps {
  lang: LanguageCode;
  t: Translations;
  firebaseUser: User | null;
  userProfile: UserProfileRecord | null;
  signupRoleIntent: UserRole | null;
  ownProvider: VettedProvider | null;
  systemSettings: SystemSettingsRecord;
  activeTab?: ProviderTab;
  onChangeTab?: (tab: ProviderTab) => void;
  bookingActionError: string | null;
  onDismissError: () => void;
  bookings: BookingRecord[];
  openJobPosts: JobPostRecord[];
  myProposalsByJobId: Record<string, JobProposalRecord>;
  jobActionError: string | null;
  onDismissJobError: () => void;
  onSubmitJobProposal: (job: JobPostRecord, payload: SubmitProposalPayload) => Promise<void>;
  onWithdrawJobProposal: (jobId: string) => Promise<void>;
  highlightedJobId?: string | null;
  autoOpenQuote?: boolean;
  providerLeadAlerts?: LeadAlertRecord[];
  onToggleWhatsappAlerts?: (provider: VettedProvider) => Promise<void> | void;
  onTestWhatsappAlert?: (provider: VettedProvider) => Promise<TestWhatsAppAlertResult>;
  onMarkLeadAlertOpened?: (jobId: string) => void;
  onToggleProviderAvailability: (provider: VettedProvider) => void;
  onSaveFullProviderCard: (input: SaveFullProviderCardInput) => Promise<void>;
  onOpenAuth: () => void;
  onOpenChat: (booking: BookingRecord) => void;
  onOpenBookingDetail: (booking: BookingRecord) => void;
  onOpenCancel: (booking: BookingRecord) => void;
  onUpdateBookingStatus: (
    bookingId: string,
    nextStatus: BookingStatus,
    actorRole: UserRole
  ) => Promise<boolean | void> | void;
}

export const ProviderDashboard: React.FC<ProviderDashboardProps> = ({
  lang,
  t,
  firebaseUser,
  userProfile,
  signupRoleIntent,
  ownProvider,
  systemSettings,
  activeTab: controlledTab,
  onChangeTab,
  bookingActionError,
  onDismissError,
  bookings,
  openJobPosts,
  myProposalsByJobId,
  jobActionError,
  onDismissJobError,
  onSubmitJobProposal,
  onWithdrawJobProposal,
  highlightedJobId,
  autoOpenQuote,
  providerLeadAlerts,
  onToggleWhatsappAlerts,
  onTestWhatsappAlert,
  onMarkLeadAlertOpened,
  onToggleProviderAvailability,
  onSaveFullProviderCard,
  onOpenAuth,
  onOpenChat,
  onOpenBookingDetail,
  onOpenCancel,
  onUpdateBookingStatus,
}) => {
  const isAr = lang === 'ar';
  const [internalTab, setInternalTab] = useState<ProviderTab>(ownProvider ? 'jobs' : 'card');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (next: ProviderTab) => {
    setInternalTab(next);
    onChangeTab?.(next);
  };

  const [upgradingFromClient, setUpgradingFromClient] = useState(false);

  const studio = useProviderCardStudio({
    lang,
    t,
    firebaseUser,
    userProfile,
    signupRoleIntent,
    ownProvider,
    onSaveFullProviderCard,
    onPublished: () => setUpgradingFromClient(false),
  });

  const providerServicesState = useProviderServices(firebaseUser?.uid, lang);
  const providerAvailabilityState = useProviderAvailability(firebaseUser?.uid, lang);
  const providerVerificationState = useProviderVerification(firebaseUser?.uid, lang);
  const providerServices = providerServicesState.services;
  const providerSchedule = providerAvailabilityState.schedule;
  const providerKycDoc = providerVerificationState.kycDoc;
  const {
    wallet: providerWallet,
    ledger: walletLedger,
    topupRequests: walletTopupRequests,
    leadsById,
    unlockedContactsByLeadId,
    unlockLead,
    flagLeadUnreachable,
    submitTopupRequest,
  } = useProviderWallet({
    firebaseUser,
    authReady: Boolean(firebaseUser),
    isVerified: Boolean(firebaseUser?.emailVerified || firebaseUser?.phoneNumber),
    enabled: Boolean(firebaseUser && ownProvider),
  });

  const onboarding = useMemo(
    () =>
      computeUnifiedProviderOnboarding({
        profile: userProfile,
        ownProvider,
        activeServiceCount: providerServices.filter((s) => s.isActive).length,
        hasAvailabilityConfigured: Boolean(providerSchedule.updatedAtIso),
        kycDoc: providerKycDoc,
      }),
    [userProfile, ownProvider, providerServices, providerSchedule.updatedAtIso, providerKycDoc]
  );

  const providerBookings = useMemo(() => {
    if (!firebaseUser) return [];
    return bookings.filter((b) => b.providerId === firebaseUser.uid);
  }, [firebaseUser, bookings]);

  const metrics = useMemo(() => {
    let pendingCount = 0;
    let activeCount = 0;
    let completedCount = 0;

    for (const b of providerBookings) {
      if (b.status === 'pending') pendingCount++;
      if (b.status === 'accepted' || b.status === 'in_progress') activeCount++;
      if (b.status === 'completed' || b.status === 'reviewed') completedCount++;
    }

    const earnings = computeProviderEarningsBreakdown({
      bookings: providerBookings,
      withdrawals: [],
      platformFeePct: systemSettings.platformFeePct,
      minWithdrawalMad: systemSettings.minWithdrawalMad,
      cmiEscrowEnabled: systemSettings.cmiEscrowEnabled,
    });

    return {
      pendingCount,
      activeCount,
      completedCount,
      cashCollectedDirectlyMad: earnings.cashCollectedDirectlyMad,
    };
  }, [
    providerBookings,
    systemSettings.platformFeePct,
    systemSettings.minWithdrawalMad,
    systemSettings.cmiEscrowEnabled,
  ]);

  if (!firebaseUser) {
    return <ProviderUnauthenticatedGate isAr={isAr} onOpenAuth={onOpenAuth} />;
  }

  const isExistingClientOnly =
    userProfile?.role === 'client' && !ownProvider && !upgradingFromClient;

  if (isExistingClientOnly) {
    return (
      <ProviderUpgradeClientGate
        isAr={isAr}
        onActivateProvider={() => {
          setUpgradingFromClient(true);
          setActiveTab('card');
        }}
      />
    );
  }

  const effectiveTab: ProviderTab =
    !ownProvider &&
    activeTab !== 'services' &&
    activeTab !== 'calendar' &&
    activeTab !== 'verification'
      ? 'card'
      : activeTab;

  const activeCoreTab = resolveProviderCoreTab(effectiveTab);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 lg:py-9 space-y-6">
      {/* Compact Maâlem Workspace Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-start gap-4">
          <img
            src={
              ownProvider?.portfolioImages[0] ||
              studio.cardPhotos[0] ||
              DEFAULT_CATEGORY_IMAGE[studio.cardCategory]
            }
            alt={studio.cardFullName || 'Maâlem'}
            className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
          />
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900">
              {ownProvider
                ? isAr
                  ? ownProvider.fullNameAr
                  : ownProvider.fullNameFr
                : uiText(isAr).provider.configurationDeVotreFicheMaalem}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {onboarding.verificationState === 'verified' ? (
                <span
                  data-testid="provider-header-cin-status"
                  data-cin-state="verified"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.verifiedCinLabel}</span>
                </span>
              ) : onboarding.verificationState === 'pending_review' ? (
                <span
                  data-testid="provider-header-cin-status"
                  data-cin-state="pending_review"
                  className="inline-flex items-center gap-1 font-semibold text-amber-800"
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{uiText(isAr).provider.cinEnCoursDeVerification}</span>
                </span>
              ) : onboarding.verificationState === 'rejected' ? (
                <span
                  data-testid="provider-header-cin-status"
                  data-cin-state="rejected"
                  className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-rose-700"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{uiText(isAr).provider.cinRejetee}</span>
                  {onboarding.cinRejectionReason && (
                    <span className="font-normal text-rose-600">
                      — {onboarding.cinRejectionReason}
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="provider-header-resubmit-cin-btn"
                    onClick={() => setActiveTab('verification')}
                    className="ms-1 px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    {uiText(isAr).provider.resoumettreMaCin}
                  </button>
                </span>
              ) : (
                <span
                  data-testid="provider-header-cin-status"
                  data-cin-state="not_submitted"
                  className="inline-flex items-center gap-1 font-semibold text-slate-600"
                >
                  <IdCard className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                  <span>
                    {ownProvider
                      ? uiText(isAr).provider.cinNonSoumise
                      : uiText(isAr).provider.completezVotreFichePourCommencer}
                  </span>
                </span>
              )}
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span
                data-testid="provider-header-completion-percent"
                className="font-medium text-slate-600 tabular-nums"
              >
                {interpolateCopy(uiText(isAr).provider.ficheA, { v0: onboarding.percent })}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              {ownProvider ? (
                <>
                  {t.categories[ownProvider.category]} · {t.cities[ownProvider.location.city]} (
                  {ownProvider.location.quartier}) ·{' '}
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatMadCurrency(ownProvider.hourlyRateMAD, lang)}/h
                  </span>
                </>
              ) : (
                uiText(isAr).provider.activationChecklistSubtitle
              )}
            </p>
          </div>
        </div>

        {ownProvider && (
          <div className="flex flex-col items-start sm:items-end gap-1">
            <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-1.5">
              <span className="text-xs font-medium text-slate-700">
                {t.providerAvailabilityLabel}:
              </span>
              <button
                type="button"
                data-testid="provider-header-availability-toggle"
                onClick={() => onToggleProviderAvailability(ownProvider)}
                aria-pressed={ownProvider.isAvailableNow}
                className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  ownProvider.isAvailableNow
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {ownProvider.isAvailableNow ? t.availableNowText : t.busyScheduledText}
              </button>
            </div>
            <p
              data-testid="provider-availability-sos-hint"
              className="text-[11px] text-slate-500 flex items-center gap-1"
            >
              <Zap className="w-3 h-3 text-amber-600 shrink-0" />
              <span>{uiText(isAr).sosExpress.providerToggleSosHint}</span>
            </p>
          </div>
        )}
      </div>

      {/* Unified 4-Step Maâlem Onboarding Progress Tracker */}
      <ProviderActivationChecklist
        uid={firebaseUser.uid}
        lang={lang}
        userProfile={userProfile}
        ownProvider={ownProvider}
        onboarding={onboarding}
        onSelectTab={(tab) => setActiveTab(tab)}
      />

      {/* Maâlem Workspace 4 Core Tabs (Offres, Agenda, Ma Fiche, Revenus) */}
      <div
        role="tablist"
        aria-label="Maâlem Dashboard Tabs"
        data-testid="provider-core-tabs"
        className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2 border-b border-slate-200 pb-3"
      >
        {(
          [
            {
              coreId: 'offers' as const,
              targetTab: 'jobs' as ProviderTab,
              icon: Briefcase,
              disabled: !ownProvider,
              badge:
                openJobPosts.filter((j) => j.clientId !== firebaseUser.uid).length +
                metrics.pendingCount,
              label: uiText(isAr).ux.providerTabOffers,
            },
            {
              coreId: 'calendar' as const,
              targetTab: 'calendar' as ProviderTab,
              icon: Calendar,
              disabled: false,
              badge: 0,
              label: uiText(isAr).ux.providerTabAgenda,
            },
            {
              coreId: 'card' as const,
              targetTab: 'card' as ProviderTab,
              icon: IdCard,
              disabled: false,
              badge: !ownProvider || !onboarding.isCinVerified ? 1 : 0,
              label: uiText(isAr).ux.providerTabMyCard,
            },
            {
              coreId: 'earnings' as const,
              targetTab: 'earnings' as ProviderTab,
              icon: Wallet,
              disabled: !ownProvider,
              badge: providerWallet?.balance ?? 0,
              label: uiText(isAr).wallet.tabWalletLabel,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeCoreTab === tab.coreId;
          return (
            <button
              key={tab.coreId}
              type="button"
              role="tab"
              data-testid={`provider-core-tab-${tab.coreId}`}
              disabled={tab.disabled}
              aria-selected={active}
              onClick={() => setActiveTab(tab.targetTab)}
              className={`inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 min-h-[44px] px-2 sm:px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                tab.disabled
                  ? 'opacity-45 cursor-not-allowed bg-slate-100 text-slate-500'
                  : active
                  ? 'bg-emerald-700 text-white cursor-pointer'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {(tab.coreId === 'offers' || tab.coreId === 'earnings') && tab.badge > 0 && (
                <span
                  className={`hidden sm:inline text-[11px] font-bold tabular-nums ${
                    active ? 'text-emerald-100' : 'text-emerald-700'
                  }`}
                >
                  ({tab.badge})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Errors */}
      {(bookingActionError || jobActionError) && (
        <div
          role="alert"
          className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-3 text-xs text-rose-900"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{bookingActionError || jobActionError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onDismissError();
              onDismissJobError();
            }}
            className="text-rose-700 font-semibold hover:underline cursor-pointer shrink-0"
          >
            {t.closeBtn}
          </button>
        </div>
      )}

      {/* Core Tab 1: Offres (Job Leads + Active Missions segmented sub-switch) */}
      {activeCoreTab === 'offers' && ownProvider && (
        <div className="space-y-5">
          <div
            role="tablist"
            aria-label={uiText(isAr).ux.providerTabOffers}
            className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl gap-1"
          >
            <button
              type="button"
              role="tab"
              data-testid="provider-subtab-leads"
              aria-selected={effectiveTab === 'jobs'}
              onClick={() => setActiveTab('jobs')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                effectiveTab === 'jobs'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5 text-emerald-700" />
              <span>{uiText(isAr).ux.providerSubtabLeads}</span>
              <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                ({openJobPosts.filter((j) => j.clientId !== firebaseUser.uid).length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="provider-subtab-missions"
              aria-selected={effectiveTab === 'missions'}
              onClick={() => setActiveTab('missions')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                effectiveTab === 'missions'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-700" />
              <span>{uiText(isAr).ux.providerSubtabMissions}</span>
              <span className="text-[11px] font-bold text-amber-700 tabular-nums">
                ({providerBookings.length})
              </span>
            </button>
          </div>

          {effectiveTab === 'jobs' && (
            <ProviderLeadsTab
              lang={lang}
              t={t}
              currentUid={firebaseUser.uid}
              ownProvider={ownProvider}
              openJobPosts={openJobPosts}
              myProposalsByJobId={myProposalsByJobId}
              highlightedJobId={highlightedJobId}
              autoOpenQuote={autoOpenQuote}
              leadAlerts={providerLeadAlerts}
              walletBalance={providerWallet?.balance ?? 0}
              leadsById={leadsById}
              unlockedContactsByLeadId={unlockedContactsByLeadId}
              onUnlockLead={unlockLead}
              onFlagLeadUnreachable={flagLeadUnreachable}
              onGoToWallet={() => setActiveTab('earnings')}
              onGoToVerification={() => setActiveTab('verification')}
              onToggleProviderAvailability={onToggleProviderAvailability}
              onToggleWhatsappAlerts={onToggleWhatsappAlerts}
              onTestWhatsappAlert={onTestWhatsappAlert}
              onMarkLeadAlertOpened={onMarkLeadAlertOpened}
              onSubmitJobProposal={onSubmitJobProposal}
              onWithdrawJobProposal={onWithdrawJobProposal}
            />
          )}

          {effectiveTab === 'missions' && (
            <ProviderMissionsTab
              lang={lang}
              t={t}
              ownProvider={ownProvider}
              providerBookings={providerBookings}
              pendingCount={metrics.pendingCount}
              activeCount={metrics.activeCount}
              completedCount={metrics.completedCount}
              cashCollectedDirectlyMad={metrics.cashCollectedDirectlyMad}
              onGoToJobs={() => setActiveTab('jobs')}
              onOpenBookingDetail={onOpenBookingDetail}
              onOpenChat={onOpenChat}
              onOpenCancel={onOpenCancel}
              onUpdateBookingStatus={onUpdateBookingStatus}
            />
          )}
        </div>
      )}

      {/* Core Tab 2: Agenda (Availability toggle + weekly schedule) */}
      {activeCoreTab === 'calendar' && (
        <div className="space-y-5">
          {ownProvider && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {uiText(isAr).ux.providerAgendaAvailabilityTitle}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {uiText(isAr).ux.providerAgendaAvailabilityHint}
                </p>
              </div>
              <button
                type="button"
                data-testid="agenda-availability-toggle"
                onClick={() => onToggleProviderAvailability(ownProvider)}
                aria-pressed={ownProvider.isAvailableNow}
                className={`min-h-[44px] px-4 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ownProvider.isAvailableNow
                    ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {ownProvider.isAvailableNow ? t.availableNowText : t.busyScheduledText}
              </button>
            </div>
          )}
          <ProviderAvailabilityCalendar
            uid={firebaseUser.uid}
            lang={lang}
            t={t}
            availabilityState={providerAvailabilityState}
          />
        </div>
      )}

      {/* Core Tab 3: Ma Fiche (Services, MAD pricing & profile card, and CIN verification grouped) */}
      {activeCoreTab === 'card' && (
        <div className="space-y-5">
          <div
            role="tablist"
            aria-label={uiText(isAr).ux.providerTabMyCard}
            className="flex flex-wrap items-center p-1 bg-slate-100 border border-slate-200 rounded-xl gap-1 w-full sm:w-fit"
          >
            <button
              type="button"
              role="tab"
              data-testid="provider-subtab-card"
              aria-selected={effectiveTab === 'card'}
              onClick={() => setActiveTab('card')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                effectiveTab === 'card'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <IdCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>{uiText(isAr).ux.providerSubtabProfilePricing}</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="provider-subtab-services"
              aria-selected={effectiveTab === 'services'}
              onClick={() => setActiveTab('services')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                effectiveTab === 'services'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wrench className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>{uiText(isAr).ux.providerSubtabServices}</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="provider-subtab-verification"
              aria-selected={effectiveTab === 'verification'}
              onClick={() => setActiveTab('verification')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                effectiveTab === 'verification'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck
                className={`w-3.5 h-3.5 shrink-0 ${
                  onboarding.isCinVerified ? 'text-emerald-700' : 'text-amber-600'
                }`}
              />
              <span>{uiText(isAr).ux.providerSubtabCin}</span>
            </button>
          </div>

          {effectiveTab === 'card' && (
            <ProviderCardStudioTab lang={lang} t={t} ownProvider={ownProvider} studio={studio} />
          )}

          {effectiveTab === 'services' && (
            <ProviderServicesManager
              providerId={firebaseUser.uid}
              defaultCategory={ownProvider?.category || 'Plomberie'}
              hasProviderProfile={Boolean(ownProvider)}
              lang={lang}
              t={t}
              onGoToCardSetup={() => setActiveTab('card')}
              servicesState={providerServicesState}
            />
          )}

          {effectiveTab === 'verification' && (
            <ProviderVerificationPanel
              uid={firebaseUser.uid}
              isVerifiedBadge={Boolean(ownProvider?.verifiedBadge || userProfile?.verifiedBadge)}
              lang={lang}
              verificationState={providerVerificationState}
            />
          )}
        </div>
      )}

      {/* Core Tab 4: Crédits & Revenus (Crédits Maâlem, Packs MAD, Historique + Revenus COD directs) */}
      {activeCoreTab === 'earnings' && ownProvider && (
        <div className="space-y-8">
          <ProviderWalletTab
            lang={lang}
            uid={firebaseUser.uid}
            providerName={isAr ? ownProvider.fullNameAr : ownProvider.fullNameFr}
            isCinVerified={Boolean(ownProvider.verifiedBadge || ownProvider.cinVerified)}
            wallet={providerWallet}
            ledger={walletLedger}
            topupRequests={walletTopupRequests}
            supportWhatsAppPhone={systemSettings.supportWhatsAppPhone}
            onGoToVerification={() => setActiveTab('verification')}
            onSubmitTopupRequest={submitTopupRequest}
          />
          <ProviderEarningsTab
            lang={lang}
            firebaseUser={firebaseUser}
            ownProvider={ownProvider}
            providerBookings={providerBookings}
            systemSettings={systemSettings}
          />
        </div>
      )}
    </div>
  );
};
