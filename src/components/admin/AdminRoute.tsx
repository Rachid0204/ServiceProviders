import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { Loader2, Lock } from 'lucide-react';
import type { Translations } from '../../i18n/translations.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';
import type {
  BookingRecord,
  LanguageCode,
  VettedProvider,
} from '../../utils/marketplace.ts';
import type { SystemSettingsRecord } from '../../utils/systemSettings.ts';
import type { ProviderOverride } from '../../hooks/useProviders.ts';
import type { AdminBookingPatch } from '../../hooks/useBookings.ts';
import { useAdminData } from '../../hooks/useAdminData.ts';
import { useAdminModeration } from '../../hooks/useAdminModeration.ts';
import { useAdminWallet } from '../../hooks/useAdminWallet.ts';
import { useAdminConsoleData } from '../../hooks/useAdminConsoleData.ts';
import { AdminLayout, useAdminLayoutBridge } from '../../layouts/AdminLayout.tsx';
import {
  getAdminModuleFromPathname,
  getPathForAdminModule,
} from '../../app/routePaths.ts';
import {
  canAccessAdminModule,
  runAdminGlobalQuickSearch,
} from '../../utils/adminDashboardHelpers.ts';
import { getAdminModuleSubscriptionPlan } from '../../utils/adminSubscriptionScope.ts';
import type {
  AdminModuleId,
  AdminQuickSearchResult,
} from '../../types/admin.ts';
import { AdminOverviewModule } from './AdminOverviewModule.tsx';
import { CinVerificationModule } from './CinVerificationModule.tsx';
import { FinanceCreditsModule } from './FinanceCreditsModule.tsx';
import { LeadsDispatchModule } from './LeadsDispatchModule.tsx';
import { UsersCrmModule } from './UsersCrmModule.tsx';
import { SupportTriageModule } from './SupportTriageModule.tsx';
import { PlatformSettingsModule } from './PlatformSettingsModule.tsx';
import { AuditLogsModule } from './AuditLogsModule.tsx';

interface AdminRouteProps {
  lang: LanguageCode;
  t: Translations;
  onToggleLanguage: () => void;
  onExitAdmin: () => void;
  firebaseUser: User | null;
  authReady: boolean;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  allProviders: VettedProvider[];
  firestoreProviders: VettedProvider[];
  bookings: BookingRecord[];
  systemSettings: SystemSettingsRecord;
  onUpdateLocalSettings: (next: SystemSettingsRecord) => void;
  onApplyProviderOverride: (providerId: string, patch: ProviderOverride) => void;
  onRemoveProviderReview: (
    providerId: string,
    reviewId: string,
    nextRating?: { ratingAvg: number; reviewCount: number }
  ) => void;
  onApplyBookingPatch: (bookingId: string, patch: AdminBookingPatch) => void;
}

/**
 * Lazy-loaded Admin route portal hosting the complete 8-module Admin Dashboard
 * with fail-closed RBAC role scoping, global quick search, live pending queue badges, and atomic API actions.
 */
export const AdminRoute: React.FC<AdminRouteProps> = ({
  lang,
  firebaseUser,
  authReady,
  allProviders,
  firestoreProviders,
  bookings,
  systemSettings,
  onUpdateLocalSettings,
  onApplyProviderOverride,
  onRemoveProviderReview,
  onApplyBookingPatch,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const layoutBridge = useAdminLayoutBridge();
  const [standaloneSearchQuery, setStandaloneSearchQuery] = useState<string>('');
  const [focusedLeadId, setFocusedLeadId] = useState<string | null>(null);
  const [focusedUserUid, setFocusedUserUid] = useState<string | null>(null);
  const copy = adminText(lang).layout;

  const searchQuery = layoutBridge.isInsideAdminLayout
    ? layoutBridge.searchQuery
    : standaloneSearchQuery;
  const setSearchQuery = layoutBridge.isInsideAdminLayout
    ? layoutBridge.setSearchQuery
    : setStandaloneSearchQuery;

  const activeModule: AdminModuleId = getAdminModuleFromPathname(location.pathname);
  const hasActiveSearch = searchQuery.trim().length >= 2;

  const subscriptionPlan = useMemo(
    () => getAdminModuleSubscriptionPlan(activeModule, hasActiveSearch),
    [activeModule, hasActiveSearch]
  );

  const {
    isLiveAdmin,
    adminToast,
    adminProviders,
    adminBookings,
    adminUsers,
  } = useAdminData({
    enabled: true,
    firebaseUser,
    authReady,
    allProviders,
    firestoreProviders,
    bookings,
    systemSettings,
    onUpdateLocalSettings,
    onApplyProviderOverride,
    onRemoveProviderReview,
    onApplyBookingPatch,
    subscribeUsers: subscriptionPlan.users.enabled,
    usersLimit: subscriptionPlan.users.limit,
    subscribeBookings: subscriptionPlan.bookings.enabled,
    bookingsLimit: subscriptionPlan.bookings.limit,
  });

  const {
    kycDocuments,
    adminDisputes,
    moderationToast,
    logKycDocumentViewed,
  } = useAdminModeration({
    isLiveAdmin,
    firebaseUser,
    subscribeKyc: subscriptionPlan.providerDocuments.enabled,
    kycLimit: subscriptionPlan.providerDocuments.limit,
    subscribeDisputes: subscriptionPlan.disputes.enabled,
    disputesLimit: subscriptionPlan.disputes.limit,
    subscribeReports: subscriptionPlan.moderationReports.enabled,
  });

  const { topupRequests, walletToast } = useAdminWallet({
    isLiveAdmin,
    firebaseUser,
    subscribeTopups: subscriptionPlan.topupRequests.enabled,
    topupsLimit: subscriptionPlan.topupRequests.limit,
    // Leads are subscribed once in useAdminConsoleData — avoid duplicate listener
    subscribeLeads: false,
  });

  const consoleData = useAdminConsoleData({
    enabled: true,
    isLiveAdmin,
    firebaseUser,
    users: adminUsers,
    providers: adminProviders,
    kycDocuments,
    disputes: adminDisputes,
    topupRequests,
    subscriptionPlan,
  });

  const handleNavigateModule = useCallback(
    (moduleId: AdminModuleId) => {
      navigate(getPathForAdminModule(moduleId));
    },
    [navigate]
  );

  // Live pending queue counts for sidebar & top-header notification badges
  const badges = useMemo(() => {
    const pendingCin = kycDocuments.filter(
      (k) => k.status === 'submitted' || k.status === 'under_review'
    ).length;
    const pendingTopups = topupRequests.filter((r) => r.status === 'pending').length;
    const alertLeads = consoleData.leads.filter(
      (l) =>
        (l.status === 'open' && l.urgency === 'urgent' && l.unlockedCount === 0) ||
        ((l.unreachableFlags?.length ?? 0) > 0 && l.status !== 'refunded')
    ).length;
    const openSupport = consoleData.supportTickets.filter((t) => t.status !== 'resolved').length;
    return {
      cin: pendingCin,
      topups: pendingTopups,
      leads: alertLeads,
      support: openSupport,
    };
  }, [kycDocuments, topupRequests, consoleData.leads, consoleData.supportTickets]);

  const searchResults = useMemo(
    () =>
      runAdminGlobalQuickSearch({
        query: searchQuery,
        providers: consoleData.enrichedProviders,
        users: adminUsers,
        walletsByUid: consoleData.walletsByUid,
        leads: consoleData.leads,
        topups: topupRequests,
        role: consoleData.adminRole,
      }),
    [
      searchQuery,
      consoleData.enrichedProviders,
      adminUsers,
      consoleData.walletsByUid,
      consoleData.leads,
      topupRequests,
      consoleData.adminRole,
    ]
  );

  const selectSearchHandlerRef = React.useRef<(item: AdminQuickSearchResult) => void>(() => {});
  selectSearchHandlerRef.current = (item: AdminQuickSearchResult) => {
    setSearchQuery('');
    if (item.targetModule === 'leads') {
      setFocusedLeadId(item.targetEntityId);
    } else if (item.targetModule === 'users') {
      setFocusedUserUid(item.targetEntityId);
    }
    handleNavigateModule(item.targetModule);
  };

  const handleSelectSearchResult = useCallback((item: AdminQuickSearchResult) => {
    selectSearchHandlerRef.current(item);
  }, []);

  const activeToast = consoleData.consoleToast || walletToast || moderationToast || adminToast;

  const { isInsideAdminLayout, syncBridgeState } = layoutBridge;

  // Hydrate AdminLayout shell with live RBAC role, pending badges, quick-search results, and toast
  useEffect(() => {
    if (!isInsideAdminLayout) return;
    syncBridgeState({
      adminRole: consoleData.adminRole,
      badges,
      toast: activeToast,
      searchResults,
      onSelectSearchResult: handleSelectSearchResult,
    });
  }, [
    isInsideAdminLayout,
    syncBridgeState,
    consoleData.adminRole,
    badges,
    activeToast,
    searchResults,
    handleSelectSearchResult,
  ]);

  const canViewActiveModule = canAccessAdminModule(consoleData.adminRole, activeModule);

  const renderActiveModule = () => {
    if (isLiveAdmin && !consoleData.roleResolved) {
      return (
        <div
          className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2"
          data-testid="admin-role-loading"
        >
          <Loader2 className="w-6 h-6 text-emerald-600 animate-spin mx-auto" />
          <h2 className="text-sm font-bold text-slate-900">{copy.roleLoadingTitle}</h2>
          <p className="text-xs text-slate-500">{copy.roleLoadingBody}</p>
        </div>
      );
    }

    if (!canViewActiveModule) {
      return (
        <div
          className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2"
          data-testid="admin-role-restricted"
        >
          <Lock className="w-6 h-6 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900">{copy.roleRestrictedTitle}</h2>
          <p className="text-xs text-slate-500">
            {interpolateCopy(copy.roleRestrictedBody, {
              v0: consoleData.adminRole ?? copy.roleUnassigned,
              v1: activeModule,
            })}
          </p>
        </div>
      );
    }

    switch (activeModule) {
      case 'verifications':
        return (
          <CinVerificationModule
            lang={lang}
            providers={consoleData.enrichedProviders}
            kycDocuments={kycDocuments}
            walletsByUid={consoleData.walletsByUid}
            isBusy={consoleData.isBusy}
            onApproveCin={consoleData.approveCin}
            onRejectCin={consoleData.rejectCin}
            onToggleOfpptBadge={(uid, nextVal) =>
              consoleData.patchUserStatus(uid, {
                ofpptVerified: nextVal,
                reason: nextVal ? copy.ofpptGrantReason : copy.ofpptRevokeReason,
              })
            }
            onLogDocumentViewed={logKycDocumentViewed}
          />
        );

      case 'finance':
        return (
          <FinanceCreditsModule
            lang={lang}
            topups={topupRequests}
            ledger={consoleData.walletLedger}
            wallets={consoleData.wallets}
            walletsByUid={consoleData.walletsByUid}
            providers={consoleData.enrichedProviders}
            isBusy={consoleData.isBusy}
            onApproveTopup={consoleData.approveTopup}
            onRejectTopup={consoleData.rejectTopup}
            onAdjustWallet={consoleData.adjustWallet}
          />
        );

      case 'leads':
        return (
          <LeadsDispatchModule
            lang={lang}
            leads={consoleData.leads}
            providers={consoleData.enrichedProviders}
            isBusy={consoleData.isBusy}
            initialSelectedLeadId={focusedLeadId}
            onFetchPrivateContact={consoleData.fetchLeadPrivateContact}
            onRefundLead={consoleData.refundLead}
          />
        );

      case 'users':
        return (
          <UsersCrmModule
            lang={lang}
            adminRole={consoleData.adminRole}
            providers={consoleData.enrichedProviders}
            users={adminUsers}
            walletsByUid={consoleData.walletsByUid}
            ledger={consoleData.walletLedger}
            leads={consoleData.leads}
            bookings={adminBookings}
            isBusy={consoleData.isBusy}
            initialSelectedUid={focusedUserUid}
            onPatchUserStatus={consoleData.patchUserStatus}
          />
        );

      case 'support':
        return (
          <SupportTriageModule
            lang={lang}
            tickets={consoleData.supportTickets}
            users={adminUsers}
            providers={consoleData.enrichedProviders}
            leads={consoleData.leads}
            isBusy={consoleData.isBusy}
            onUpdateTicket={consoleData.updateSupportTicketStatus}
            onRefundLead={consoleData.refundLead}
          />
        );

      case 'settings':
        return (
          <PlatformSettingsModule
            lang={lang}
            adminRole={consoleData.adminRole}
            config={consoleData.systemConfig}
            isBusy={consoleData.isBusy}
            onSaveSection={consoleData.saveConfigSection}
          />
        );

      case 'audit-logs':
        return <AuditLogsModule lang={lang} logs={consoleData.auditLogs} />;

      case 'overview':
      default:
        return (
          <AdminOverviewModule
            lang={lang}
            topups={topupRequests}
            ledger={consoleData.walletLedger}
            leads={consoleData.leads}
            providers={consoleData.enrichedProviders}
            wallets={consoleData.wallets}
            kycDocs={kycDocuments}
            onNavigateModule={handleNavigateModule}
          />
        );
    }
  };

  if (layoutBridge.isInsideAdminLayout) {
    return <div data-testid="admin-dashboard-page">{renderActiveModule()}</div>;
  }

  return (
    <AdminLayout adminRole={consoleData.adminRole} initialBadges={badges}>
      <div data-testid="admin-dashboard-page">{renderActiveModule()}</div>
    </AdminLayout>
  );
};
