import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { Lock } from 'lucide-react';
import type { Translations } from '../../i18n/translations';
import type {
  BookingRecord,
  LanguageCode,
  VettedProvider,
} from '../../utils/marketplace';
import type { SystemSettingsRecord } from '../../utils/systemSettings';
import type { ProviderOverride } from '../../hooks/useProviders';
import type { AdminBookingPatch } from '../../hooks/useBookings';
import { useAdminData } from '../../hooks/useAdminData';
import { useAdminModeration } from '../../hooks/useAdminModeration';
import { useAdminWallet } from '../../hooks/useAdminWallet';
import { useAdminConsoleData } from '../../hooks/useAdminConsoleData';
import { useAdminLayoutBridge } from '../../layouts/AdminLayout';
import {
  getAdminModuleFromPathname,
  getPathForAdminModule,
} from '../../app/routePaths';
import {
  canAccessAdminModule,
  runAdminGlobalQuickSearch,
} from '../../utils/adminDashboardHelpers';
import type {
  AdminAuditLogRecord,
  AdminModuleId,
  AdminQuickSearchResult,
} from '../../types/admin';
import { AdminConsoleShell } from './AdminConsoleShell';
import { AdminOverviewModule } from './AdminOverviewModule';
import { CinVerificationModule } from './CinVerificationModule';
import { FinanceCreditsModule } from './FinanceCreditsModule';
import { LeadsDispatchModule } from './LeadsDispatchModule';
import { UsersCrmModule } from './UsersCrmModule';
import { SupportTriageModule } from './SupportTriageModule';
import { PlatformSettingsModule } from './PlatformSettingsModule';
import { AuditLogsModule } from './AuditLogsModule';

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
 * with RBAC role scoping, global quick search, live pending queue badges, and atomic API actions.
 */
export const AdminRoute: React.FC<AdminRouteProps> = ({
  lang,
  onToggleLanguage,
  onExitAdmin,
  firebaseUser,
  authReady,
  onSignOut,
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

  const searchQuery = layoutBridge.isInsideAdminLayout
    ? layoutBridge.searchQuery
    : standaloneSearchQuery;
  const setSearchQuery = layoutBridge.isInsideAdminLayout
    ? layoutBridge.setSearchQuery
    : setStandaloneSearchQuery;

  const {
    isLiveAdmin,
    adminToast,
    adminProviders,
    adminBookings,
    adminUsers,
    auditLogs: legacyAuditLogs,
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
  });

  const {
    kycDocuments,
    adminDisputes,
    moderationToast,
    logKycDocumentViewed,
  } = useAdminModeration({
    isLiveAdmin,
    firebaseUser,
  });

  const { topupRequests, walletToast } = useAdminWallet({
    isLiveAdmin,
    firebaseUser,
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
  });

  const activeModule: AdminModuleId = getAdminModuleFromPathname(location.pathname);

  const handleNavigateModule = useCallback(
    (moduleId: AdminModuleId) => {
      navigate(getPathForAdminModule(moduleId));
    },
    [navigate]
  );

  // Merge new immutable admin_audit_logs with any legacy adminLogs entries chronologically
  const mergedAuditLogs = useMemo<AdminAuditLogRecord[]>(() => {
    const legacyMapped: AdminAuditLogRecord[] = legacyAuditLogs.map((l) => ({
      id: l.id,
      adminUid: l.adminUid,
      adminEmail: l.adminEmail,
      actionType: l.actionType,
      targetCollection: l.targetCollection,
      targetId: l.targetId,
      beforeState: null,
      afterState: { summary: l.summary },
      reason: l.summary,
      createdAtIso: l.createdAtIso,
    }));
    const seen = new Set<string>();
    const combined: AdminAuditLogRecord[] = [];
    for (const item of [...consoleData.auditLogs, ...legacyMapped]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
    return combined.sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  }, [consoleData.auditLogs, legacyAuditLogs]);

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

  const handleSelectSearchResult = useCallback(
    (item: AdminQuickSearchResult) => {
      setSearchQuery('');
      if (item.targetModule === 'leads') {
        setFocusedLeadId(item.targetEntityId);
      } else if (item.targetModule === 'users') {
        setFocusedUserUid(item.targetEntityId);
      }
      handleNavigateModule(item.targetModule);
    },
    [handleNavigateModule, setSearchQuery]
  );

  const activeToast = consoleData.consoleToast || walletToast || moderationToast || adminToast;

  // Hydrate AdminLayout shell with live RBAC role, pending badges, quick-search results, and toast
  useEffect(() => {
    if (!layoutBridge.isInsideAdminLayout) return;
    layoutBridge.syncBridgeState({
      adminRole: consoleData.adminRole,
      badges,
      toast: activeToast,
      searchResults,
      onSelectSearchResult: handleSelectSearchResult,
    });
  }, [
    layoutBridge.isInsideAdminLayout,
    layoutBridge.syncBridgeState,
    consoleData.adminRole,
    badges,
    activeToast,
    searchResults,
    handleSelectSearchResult,
  ]);

  const canViewActiveModule = canAccessAdminModule(consoleData.adminRole, activeModule);

  const renderActiveModule = () => {
    if (!canViewActiveModule) {
      return (
        <div
          className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2"
          data-testid="admin-role-restricted"
        >
          <Lock className="w-6 h-6 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900">Accès restreint à votre rôle</h2>
          <p className="text-xs text-slate-500">
            Votre rôle ({consoleData.adminRole}) n’a pas l’autorisation d’accéder au module « {activeModule} ».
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
                reason: nextVal
                  ? 'Attribution badge Diplômé OFPPT/ISTA'
                  : 'Retrait badge Diplômé OFPPT/ISTA',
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
        return <AuditLogsModule lang={lang} logs={mergedAuditLogs} />;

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
    <AdminConsoleShell
      lang={lang}
      adminEmail={firebaseUser?.email || 'admin@moul-lkhedma.ma'}
      adminRole={consoleData.adminRole}
      activeModule={activeModule}
      badges={badges}
      toast={activeToast}
      searchQuery={searchQuery}
      searchResults={searchResults}
      onSearchQueryChange={setSearchQuery}
      onSelectSearchResult={handleSelectSearchResult}
      onNavigateModule={handleNavigateModule}
      onToggleLanguage={onToggleLanguage}
      onExitAdmin={onExitAdmin}
      onSignOut={onSignOut}
    >
      {renderActiveModule()}
    </AdminConsoleShell>
  );
};
