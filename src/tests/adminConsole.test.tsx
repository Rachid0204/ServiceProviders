import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminLayout, ADMIN_MODULE_NAV_ITEMS } from '../layouts/AdminLayout.tsx';
import { AdminOverviewModule } from '../components/admin/AdminOverviewModule.tsx';
import { CinVerificationModule } from '../components/admin/CinVerificationModule.tsx';
import { FinanceCreditsModule } from '../components/admin/FinanceCreditsModule.tsx';
import { LeadsDispatchModule } from '../components/admin/LeadsDispatchModule.tsx';
import { PlatformSettingsModule } from '../components/admin/PlatformSettingsModule.tsx';
import { AuditLogsModule } from '../components/admin/AuditLogsModule.tsx';
import { getDefaultSystemConfigBundle } from '../utils/adminDashboardHelpers.ts';
import type { AdminAuditLogRecord } from '../types/admin.ts';
import type { LeadRecord, ProviderWallet, TopupRequest, WalletLedgerEntry } from '../types/wallet.ts';
import type { ProviderKycDocumentRecord } from '../utils/marketplace.ts';
import type { AdminProviderExtended } from '../hooks/useAdminConsoleData.ts';

const SAMPLE_PROVIDER: AdminProviderExtended = {
  uid: 'prov-1',
  id: 'prov-1',
  fullNameFr: 'Maâlem Hassan Berrada',
  fullNameAr: 'المعلم حسن برادة',
  category: 'Plomberie',
  bioFr: 'Plombier qualifié à Casablanca',
  bioAr: 'سباك مؤهل بالدار البيضاء',
  hourlyRateMAD: 120,
  fixedVisitFeeMAD: 50,
  experienceYears: 7,
  skills: ['Chauffe-eau', 'Fuites'],
  skillsAr: ['سخان الماء'],
  portfolioImages: [],
  ratingAvg: 4.9,
  reviewCount: 12,
  isAvailableNow: true,
  verifiedBadge: false,
  cinVerified: false,
  cinNumberMasked: 'BK***88',
  completedJobs: 15,
  responseMinutes: 25,
  diplomaFr: 'OFPPT Plomberie',
  diplomaAr: 'دبلوم السباكة',
  phone: '+212661234567',
  cinStatus: 'pending',
  ofpptVerified: false,
  location: {
    lat: 33.57,
    lng: -7.58,
    city: 'Casablanca',
    quartier: 'Maârif',
    quartierAr: 'المعاريف',
  },
  reviews: [],
};

const SAMPLE_WALLET: ProviderWallet = {
  uid: 'prov-1',
  balance: 1,
  artisanRefCode: 'MK-4242',
  welcomeBonusClaimed: false,
  totalPurchasedMAD: 100,
  proPassExpiresAtIso: null,
  updatedAtIso: new Date().toISOString(),
};

const SAMPLE_KYC: ProviderKycDocumentRecord = {
  uid: 'prov-1',
  cinNumberMasked: 'BK***88',
  cinFrontUrl: 'https://example.com/cin-front.jpg',
  cinBackUrl: 'https://example.com/cin-back.jpg',
  certificateUrl: 'https://example.com/ofppt.jpg',
  status: 'submitted',
  submittedAtIso: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString(), // >24h ago
};

const SAMPLE_TOPUP: TopupRequest = {
  id: 'top-1',
  uid: 'prov-1',
  artisanRefCode: 'MK-4242',
  providerName: 'Maâlem Hassan Berrada',
  packId: 'artisan',
  amountMAD: 250,
  creditsToGrant: 30,
  method: 'cashplus',
  receiptUrl: 'https://example.com/receipt.jpg',
  status: 'pending',
  createdAtIso: new Date(Date.now() - 25 * 60 * 1000).toISOString(), // >15m ago
  reviewedAtIso: null,
  reviewedBy: null,
};

const SAMPLE_LEAD: LeadRecord = {
  id: 'lead-sos-1',
  clientId: 'client-1',
  jobRef: 'MLK-777',
  title: 'Fuite eau chaude salle de bain',
  trade: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  description: 'Tuyau percé sous lavabo, besoin intervention urgente.',
  photos: [],
  budgetMad: 400,
  urgency: 'urgent',
  preferredDate: '2026-06-15',
  preferredTimeSlot: '09:00 - 12:00',
  creditCost: 2,
  unlockedCount: 0,
  maxUnlocks: 3,
  unlockedBy: [],
  unreachableFlags: [],
  refundedUids: [],
  status: 'open',
  clientPhoneVerified: true,
  createdAtIso: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
  updatedAtIso: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
};

describe('Moul L’Khedma Admin Console Modules & RBAC', () => {
  it('enforces role-scoped sidebar navigation for super_admin, ops, finance, and fail-closed null role', () => {
    const baseProps = {
      lang: 'fr' as const,
      adminEmail: 'ops@moul-lkhedma.ma',
      initialBadges: { cin: 2, topups: 1, leads: 1, support: 0 },
      onToggleLanguage: vi.fn(),
      onSignOut: vi.fn().mockResolvedValue(undefined),
    };

    const { rerender } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminLayout {...baseProps} adminRole="super_admin">
          <div>Body</div>
        </AdminLayout>
      </MemoryRouter>
    );
    expect(screen.getByTestId('admin-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('admin-nav-verifications')).toBeInTheDocument();
    expect(screen.getByTestId('admin-nav-finance')).toBeInTheDocument();
    expect(screen.getByTestId('admin-nav-settings')).toBeInTheDocument();

    // Ops sees CIN & Leads & Support, NOT Finance or Settings
    rerender(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminLayout {...baseProps} adminRole="ops">
          <div>Body</div>
        </AdminLayout>
      </MemoryRouter>
    );
    expect(screen.getByTestId('admin-nav-verifications')).toBeInTheDocument();
    expect(screen.getByTestId('admin-nav-leads')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-finance')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-settings')).not.toBeInTheDocument();

    // Finance sees Finance & Users & Audit Logs, NOT CIN, Leads, Support, or Settings
    rerender(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminLayout {...baseProps} adminRole="finance">
          <div>Body</div>
        </AdminLayout>
      </MemoryRouter>
    );
    expect(screen.getByTestId('admin-nav-finance')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-verifications')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-leads')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-settings')).not.toBeInTheDocument();

    // Fail-closed: unresolved (null) role renders zero navigation modules
    rerender(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminLayout {...baseProps} adminRole={null}>
          <div>Body</div>
        </AdminLayout>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('admin-nav-overview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-finance')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-nav-settings')).not.toBeInTheDocument();
  });

  it('renders Executive Overview KPIs and SLA priority breach cards', () => {
    const onNav = vi.fn();
    render(
      <AdminOverviewModule
        lang="fr"
        topups={[SAMPLE_TOPUP]}
        ledger={[]}
        leads={[SAMPLE_LEAD]}
        providers={[{ ...SAMPLE_PROVIDER, verifiedBadge: true }]}
        wallets={[SAMPLE_WALLET]}
        kycDocs={[SAMPLE_KYC]}
        onNavigateModule={onNav}
      />
    );

    expect(screen.getByTestId('admin-overview-module')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-revenue-mad')).toBeInTheDocument();
    expect(screen.getByTestId('sla-card-topups')).toBeInTheDocument();
    expect(screen.getByTestId('sla-card-cin')).toBeInTheDocument();
    expect(screen.getByTestId('sla-card-sos')).toBeInTheDocument();
  });

  it('handles CIN Verification approval with independent OFPPT/ISTA toggle', async () => {
    const user = userEvent.setup();
    const onApproveCin = vi.fn().mockResolvedValue(undefined);
    const onRejectCin = vi.fn().mockResolvedValue(undefined);
    const onToggleOfpptBadge = vi.fn().mockResolvedValue(undefined);

    render(
      <CinVerificationModule
        lang="fr"
        providers={[SAMPLE_PROVIDER]}
        kycDocuments={[SAMPLE_KYC]}
        walletsByUid={new Map([['prov-1', SAMPLE_WALLET]])}
        isBusy={false}
        onApproveCin={onApproveCin}
        onRejectCin={onRejectCin}
        onToggleOfpptBadge={onToggleOfpptBadge}
        onLogDocumentViewed={vi.fn()}
      />
    );

    expect(screen.getByTestId('admin-verifications-module')).toBeInTheDocument();
    await user.click(screen.getByTestId('approve-cin-btn'));
    expect(onApproveCin).toHaveBeenCalledWith(
      'prov-1',
      expect.objectContaining({ ofpptVerified: false })
    );
  });

  it('handles Finance Top-Up crediting and Manual Credit Adjustment form', async () => {
    const user = userEvent.setup();
    const onApproveTopup = vi.fn().mockResolvedValue(undefined);
    const onRejectTopup = vi.fn().mockResolvedValue(undefined);
    const onAdjustWallet = vi.fn().mockResolvedValue(undefined);
    const ledger: WalletLedgerEntry[] = [
      {
        id: 'led-1',
        uid: 'prov-1',
        type: 'welcome_bonus',
        amount: 3,
        referenceId: 'prov-1',
        idempotencyKey: 'welcome_bonus_prov-1',
        note: 'Pack Découverte',
        createdAtIso: new Date().toISOString(),
      },
    ];

    render(
      <FinanceCreditsModule
        lang="fr"
        topups={[SAMPLE_TOPUP]}
        ledger={ledger}
        wallets={[SAMPLE_WALLET]}
        walletsByUid={new Map([['prov-1', SAMPLE_WALLET]])}
        providers={[SAMPLE_PROVIDER]}
        isBusy={false}
        onApproveTopup={onApproveTopup}
        onRejectTopup={onRejectTopup}
        onAdjustWallet={onAdjustWallet}
      />
    );

    await user.click(screen.getByTestId('approve-topup-top-1'));
    expect(onApproveTopup).toHaveBeenCalledWith(SAMPLE_TOPUP);

    // Switch to manual adjustment tab and submit +5 credits
    await user.click(screen.getByRole('button', { name: /Ajustement Manuel/i }));
    await user.click(screen.getByRole('button', { name: /Maâlem Hassan Berrada/i }));
    await user.click(screen.getByRole('button', { name: '+5' }));
    await user.type(
      screen.getByPlaceholderText(/Geste commercial/i),
      'Geste commercial suite appel support'
    );
    await user.click(screen.getByTestId('submit-wallet-adjust-btn'));
    expect(onAdjustWallet).toHaveBeenCalledWith(
      'prov-1',
      5,
      'Geste commercial suite appel support'
    );
  });

  it('opens Lead Inspection Drawer with SOS Dispatch Helper and Refund Protection action', async () => {
    const user = userEvent.setup();
    const onFetchPrivateContact = vi.fn().mockResolvedValue({
      clientId: 'client-1',
      clientName: 'Salma El Fassi',
      clientPhone: '+212661112233',
      clientWhatsapp: '+212661112233',
      exactAddress: 'Rue Al Fourat, Maârif',
      updatedAtIso: new Date().toISOString(),
    });
    const onRefundLead = vi.fn().mockResolvedValue(undefined);

    const flaggedLead: LeadRecord = {
      ...SAMPLE_LEAD,
      id: 'lead-flagged',
      unlockedCount: 1,
      unlockedBy: ['prov-1'],
      unreachableFlags: ['prov-1'],
    };

    render(
      <LeadsDispatchModule
        lang="fr"
        leads={[SAMPLE_LEAD, flaggedLead]}
        providers={[{ ...SAMPLE_PROVIDER, verifiedBadge: true, isAvailableNow: true }]}
        isBusy={false}
        onFetchPrivateContact={onFetchPrivateContact}
        onRefundLead={onRefundLead}
      />
    );

    // Inspect SOS lead with 0 unlocks -> shows matching Disponible maintenant Maâlem
    await user.click(screen.getByTestId('inspect-lead-lead-sos-1'));
    expect(screen.getByTestId('lead-inspection-drawer')).toBeInTheDocument();
    expect(screen.getByText(/Assistant Dispatch SOS/i)).toBeInTheDocument();
    expect(
      within(screen.getByTestId('lead-inspection-drawer')).getByText(/Maâlem Hassan Berrada/i)
    ).toBeInTheDocument();

    // Inspect flagged lead -> click atomic refund button
    await user.click(screen.getByTestId('inspect-lead-lead-flagged'));
    await user.click(screen.getByTestId('refund-lead-btn'));
    expect(onRefundLead).toHaveBeenCalledWith('lead-flagged', expect.any(String));
  });

  it('restricts Platform Settings to super_admin and allows super_admin to save sections', async () => {
    const user = userEvent.setup();
    const onSaveSection = vi.fn().mockResolvedValue(undefined);
    const config = getDefaultSystemConfigBundle();

    const { rerender } = render(
      <PlatformSettingsModule
        lang="fr"
        adminRole="ops"
        config={config}
        isBusy={false}
        onSaveSection={onSaveSection}
      />
    );
    expect(screen.getByTestId('settings-super-admin-only')).toBeInTheDocument();

    rerender(
      <PlatformSettingsModule
        lang="fr"
        adminRole="super_admin"
        config={config}
        isBusy={false}
        onSaveSection={onSaveSection}
      />
    );
    expect(screen.getByTestId('admin-settings-module')).toBeInTheDocument();
    await user.click(screen.getByTestId('save-pricing-config-btn'));
    expect(onSaveSection).toHaveBeenCalledWith('pricing', expect.any(Object), expect.any(String));
  });

  it('expands immutable Audit Log rows to inspect beforeState and afterState JSON diff', async () => {
    const user = userEvent.setup();
    const logs: AdminAuditLogRecord[] = [
      {
        id: 'audit-1',
        adminUid: 'admin-1',
        adminEmail: 'wahbi.rachid@gmail.com',
        adminRole: 'super_admin',
        actionType: 'cin_approved',
        targetCollection: 'providers',
        targetId: 'prov-1',
        beforeState: { verifiedBadge: false, walletBalance: 0 },
        afterState: { verifiedBadge: true, walletBalance: 3 },
        reason: 'CIN validée',
        createdAtIso: '2026-06-15T10:30:00.000Z',
      },
    ];

    render(<AuditLogsModule lang="fr" logs={logs} />);
    expect(screen.getByTestId('admin-audit-module')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Afficher le diff cin_approved/i }));
    const diffViewer = screen.getByTestId('audit-diff-audit-1');
    expect(diffViewer).toBeInTheDocument();
    expect(within(diffViewer).getByText(/"verifiedBadge": false/)).toBeInTheDocument();
    expect(within(diffViewer).getByText(/"walletBalance": 3/)).toBeInTheDocument();
  });

  it('renders AdminLayout with collapsible sidebar, all 8 active module links for super_admin, and global notification badge popover', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/admin/verifications']}>
        <Routes>
          <Route
            element={
              <AdminLayout
                adminRole="super_admin"
                initialBadges={{ cin: 3, topups: 2, leads: 1, support: 1 }}
              />
            }
          >
            <Route path="/admin" element={<div>Overview Screen</div>} />
            <Route path="/admin/verifications" element={<div>CIN Screen</div>} />
            <Route path="/admin/finance" element={<div>Finance Screen</div>} />
            <Route path="/admin/leads" element={<div>Leads Screen</div>} />
            <Route path="/admin/users" element={<div>Users Screen</div>} />
            <Route path="/admin/support" element={<div>Support Screen</div>} />
            <Route path="/admin/settings" element={<div>Settings Screen</div>} />
            <Route path="/admin/audit-logs" element={<div>Audit Screen</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    // All 8 canonical admin module NavLinks are rendered
    expect(ADMIN_MODULE_NAV_ITEMS).toHaveLength(8);
    for (const item of ADMIN_MODULE_NAV_ITEMS) {
      expect(screen.getByTestId(`admin-nav-${item.id}`)).toHaveAttribute('href', item.to);
    }

    // Active route link has aria-current="page"
    expect(screen.getByTestId('admin-nav-verifications')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('CIN Screen')).toBeInTheDocument();

    // Navigating via another module link updates active route and outlet
    await user.click(screen.getByTestId('admin-nav-finance'));
    expect(screen.getByTestId('admin-nav-finance')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Finance Screen')).toBeInTheDocument();

    // Collapsible sidebar toggles cleanly
    const sidebar = screen.getByTestId('admin-sidebar');
    expect(sidebar).toHaveAttribute('data-collapsed', 'false');
    await user.click(screen.getByTestId('admin-sidebar-toggle'));
    expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    await user.click(screen.getByTestId('admin-sidebar-toggle'));
    expect(sidebar).toHaveAttribute('data-collapsed', 'false');

    // Global notification badge displays provided total (3 + 2 + 1 + 1 = 7) and opens popover
    expect(screen.getByTestId('admin-global-notification-badge')).toHaveTextContent('7');
    await user.click(screen.getByTestId('admin-global-notification-btn'));
    const popover = screen.getByTestId('admin-global-notification-popover');
    expect(popover).toBeInTheDocument();
    expect(within(popover).getByText(/Recharges en attente/i)).toBeInTheDocument();
    expect(within(popover).getByText(/Vérifications CIN en attente/i)).toBeInTheDocument();

    // Top header quick search & back-to-site link exist
    expect(screen.getByTestId('admin-global-search')).toBeInTheDocument();
    expect(screen.getByTestId('admin-back-to-site')).toHaveAttribute('href', '/');
  });
});
