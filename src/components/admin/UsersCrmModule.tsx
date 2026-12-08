import React, { useMemo, useState } from 'react';
import {
  Award,
  Ban,
  Crown,
  ExternalLink,
  MessageCircle,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AdminRole,
  AdminUserStatusPatchPayload,
} from '../../types/admin.ts';
import type {
  LeadRecord,
  ProviderWallet,
  WalletLedgerEntry,
} from '../../types/wallet.ts';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  type BookingRecord,
  type LanguageCode,
  type UserProfileRecord,
} from '../../utils/marketplace.ts';
import type { AdminProviderExtended } from '../../hooks/useAdminConsoleData.ts';
import {
  generateArtisanRefCode,
  isProPassActive,
  normalizeWhatsAppDigits,
} from '../../config/pricing.ts';
import { canPerformAdminAction } from '../../utils/adminDashboardHelpers.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface UsersCrmModuleProps {
  lang: LanguageCode;
  adminRole: AdminRole | null;
  providers: AdminProviderExtended[];
  users: UserProfileRecord[];
  walletsByUid: Map<string, ProviderWallet>;
  ledger: WalletLedgerEntry[];
  leads: LeadRecord[];
  bookings: BookingRecord[];
  isBusy: boolean;
  initialSelectedUid?: string | null;
  onPatchUserStatus: (uid: string, patch: AdminUserStatusPatchPayload) => Promise<unknown>;
}

type CrmTab = 'maalems' | 'clients' | 'suspended';

export const UsersCrmModule: React.FC<UsersCrmModuleProps> = ({
  lang,
  adminRole,
  providers,
  users,
  walletsByUid,
  ledger,
  leads,
  bookings,
  isBusy,
  initialSelectedUid,
  onPatchUserStatus,
}) => {
  const copy = adminText(lang).users;
  const [tab, setTab] = useState<CrmTab>('maalems');
  const [search, setSearch] = useState<string>('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [tradeFilter, setTradeFilter] = useState<string>('all');
  const [cinFilter, setCinFilter] = useState<string>('all');
  const [proPassFilter, setProPassFilter] = useState<string>('all');
  const [availFilter, setAvailFilter] = useState<string>('all');
  const [lowBalanceOnly, setLowBalanceOnly] = useState<boolean>(false);

  const [selectedUid, setSelectedUid] = useState<string | null>(initialSelectedUid || null);
  const [suspendReason, setSuspendReason] = useState<string>('');
  const [proPassDays, setProPassDays] = useState<string>('30');
  const [proPassBonus, setProPassBonus] = useState<string>('15');

  const userByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const providerByUid = useMemo(() => new Map(providers.map((p) => [p.uid, p])), [providers]);

  const canManageUsers = canPerformAdminAction(adminRole, 'manage_users');
  const canManageProPass = canPerformAdminAction(adminRole, 'manage_pro_pass');

  const counts = useMemo(() => {
    const suspendedCount = users.filter((u) => u.accountStatus === 'suspended').length;
    const clientsCount = users.filter((u) => !providerByUid.has(u.uid) && u.accountStatus !== 'suspended').length;
    return {
      maalems: providers.length,
      clients: clientsCount,
      suspended: suspendedCount,
    };
  }, [providers, users, providerByUid]);

  const filteredMaalems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providers.filter((p) => {
      const user = userByUid.get(p.uid);
      const wallet = walletsByUid.get(p.uid);
      const refCode = wallet?.artisanRefCode || generateArtisanRefCode(p.uid);
      const proActive = isProPassActive(wallet?.proPassExpiresAtIso);
      const balance = wallet?.balance ?? 0;

      if (q) {
        const hit =
          p.fullNameFr.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q) ||
          refCode.toLowerCase().includes(q) ||
          p.uid.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (cityFilter !== 'all' && p.location.city !== cityFilter) return false;
      if (tradeFilter !== 'all' && p.category !== tradeFilter) return false;
      if (cinFilter === 'verified' && !p.verifiedBadge) return false;
      if (cinFilter === 'pending' && p.verifiedBadge) return false;
      if (proPassFilter === 'active' && !proActive) return false;
      if (proPassFilter === 'inactive' && proActive) return false;
      if (availFilter === 'now' && !p.isAvailableNow) return false;
      if (lowBalanceOnly && balance > 2) return false;
      if (user?.accountStatus === 'suspended' && tab === 'maalems') return false;
      return true;
    });
  }, [
    providers,
    userByUid,
    walletsByUid,
    search,
    cityFilter,
    tradeFilter,
    cinFilter,
    proPassFilter,
    availFilter,
    lowBalanceOnly,
    tab,
  ]);

  const filteredClientsOrSuspended = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (tab === 'suspended' && u.accountStatus !== 'suspended') return false;
      if (tab === 'clients' && (providerByUid.has(u.uid) || u.accountStatus === 'suspended')) {
        return false;
      }
      if (cityFilter !== 'all' && u.city !== cityFilter) return false;
      if (q) {
        const hit =
          u.fullName.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [users, providerByUid, tab, cityFilter, search]);

  const selectedDetail = useMemo(() => {
    if (!selectedUid) return null;
    const user = userByUid.get(selectedUid);
    const provider = providerByUid.get(selectedUid);
    const wallet = walletsByUid.get(selectedUid);
    if (!user && !provider) return null;

    const recentLedger = ledger.filter((e) => e.uid === selectedUid).slice(0, 6);
    const recentLeads = leads
      .filter((l) => l.clientId === selectedUid || l.unlockedBy.includes(selectedUid))
      .slice(0, 5);
    const recentBookings = bookings
      .filter((b) => b.clientId === selectedUid || b.providerId === selectedUid)
      .slice(0, 5);

    return {
      uid: selectedUid,
      user,
      provider,
      wallet,
      refCode: wallet?.artisanRefCode || generateArtisanRefCode(selectedUid),
      fullName: provider?.fullNameFr || user?.fullName || selectedUid,
      phone: provider?.phone || user?.phone || '',
      city: provider?.location.city || user?.city || 'Casablanca',
      isSuspended: user?.accountStatus === 'suspended',
      proPassActive: isProPassActive(wallet?.proPassExpiresAtIso),
      recentLedger,
      recentLeads,
      recentBookings,
    };
  }, [selectedUid, userByUid, providerByUid, walletsByUid, ledger, leads, bookings]);

  return (
    <div className="space-y-5" data-testid="admin-users-module">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(
            [
              { id: 'maalems', label: interpolateCopy(copy.tabMaalems, { v0: counts.maalems }) },
              { id: 'clients', label: interpolateCopy(copy.tabClients, { v0: counts.clients }) },
              { id: 'suspended', label: interpolateCopy(copy.tabSuspended, { v0: counts.suspended }) },
            ] as const
          ).map((tItem) => (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                tab === tItem.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {tItem.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full ps-8 pe-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allCities}</option>
          {MOROCCAN_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {tab === 'maalems' && (
          <>
            <select
              value={tradeFilter}
              onChange={(e) => setTradeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">{copy.allTrades}</option>
              {SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={cinFilter}
              onChange={(e) => setCinFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">{copy.allCin}</option>
              <option value="verified">{copy.cinVerified}</option>
              <option value="pending">{copy.cinPending}</option>
            </select>

            <select
              value={proPassFilter}
              onChange={(e) => setProPassFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">{copy.allProPass}</option>
              <option value="active">{copy.proPassActive}</option>
              <option value="inactive">{copy.proPassStandard}</option>
            </select>

            <select
              value={availFilter}
              onChange={(e) => setAvailFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">{copy.availabilityFilter}</option>
              <option value="now">{copy.availableNow}</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer ps-1">
              <input
                type="checkbox"
                checked={lowBalanceOnly}
                onChange={(e) => setLowBalanceOnly(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>{copy.lowBalanceOnly}</span>
            </label>
          </>
        )}
      </div>

      {/* CRM Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'maalems' ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="px-4 py-3 text-start font-semibold">{copy.colMaalemCode}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colTradeCity}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colCinBadges}</th>
                  <th className="px-4 py-3 text-end font-semibold">{copy.colBalance}</th>
                  <th className="px-4 py-3 text-end font-semibold">{copy.colProfile}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMaalems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      {copy.emptyMaalems}
                    </td>
                  </tr>
                ) : (
                  filteredMaalems.map((p) => {
                    const wallet = walletsByUid.get(p.uid);
                    const refCode = wallet?.artisanRefCode || generateArtisanRefCode(p.uid);
                    const balance = wallet?.balance ?? 0;
                    const proActive = isProPassActive(wallet?.proPassExpiresAtIso);
                    return (
                      <tr key={p.uid} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{p.fullNameFr}</div>
                          <div className="text-xs text-slate-500 font-mono">
                            {refCode} · {p.phone || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-800 font-medium">{p.category}</div>
                          <div className="text-xs text-slate-500">
                            {p.location.city} ({p.location.quartier})
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`font-semibold ${
                              p.verifiedBadge ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {p.verifiedBadge ? copy.cinVerified : copy.cinPending}
                          </span>
                          {p.ofpptVerified && <span className="text-slate-500"> · OFPPT/ISTA</span>}
                          {proActive && <span className="text-emerald-700 font-semibold"> · Pro Pass</span>}
                          {p.isAvailableNow && (
                            <span className="text-emerald-600"> · {copy.availableTag}</span>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3 text-end font-bold tabular-nums ${
                            balance <= 2 ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {balance} cr
                        </td>
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            onClick={() => setSelectedUid(p.uid)}
                            data-testid={`open-user-drawer-${p.uid}`}
                            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                          >
                            {copy.manageBtn}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="px-4 py-3 text-start font-semibold">{copy.colUser}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colCityNeighborhood}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colStatus}</th>
                  <th className="px-4 py-3 text-end font-semibold">{copy.colProfile}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClientsOrSuspended.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                      {copy.emptyAccounts}
                    </td>
                  </tr>
                ) : (
                  filteredClientsOrSuspended.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-xs text-slate-500 font-mono">{u.phone}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {u.city} · {u.neighborhood}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            u.accountStatus === 'suspended' ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {u.accountStatus === 'suspended' ? copy.statusSuspended : copy.statusActive}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={() => setSelectedUid(u.uid)}
                          className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          {copy.manageBtn}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* User / Maâlem Detail Drawer */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
          onClick={() => setSelectedUid(null)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            data-testid="user-detail-drawer"
            className="w-full max-w-lg bg-white h-full overflow-y-auto border-s border-slate-200 p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-mono text-emerald-700 font-semibold">
                  {selectedDetail.provider ? selectedDetail.refCode : selectedDetail.uid.slice(0, 12)}
                </div>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">
                  {selectedDetail.fullName}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedDetail.provider ? `${selectedDetail.provider.category} · ` : copy.clientPrefix}
                  {selectedDetail.city} · {selectedDetail.phone || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUid(null)}
                aria-label={copy.closeAria}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedDetail.phone && (
              <a
                href={`https://wa.me/${normalizeWhatsAppDigits(selectedDetail.phone)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>{interpolateCopy(copy.contactWhatsapp, { v0: selectedDetail.phone })}</span>
                <ExternalLink className="w-3 h-3 text-slate-400 rtl:-scale-x-100" />
              </a>
            )}

            {/* Wallet Summary for Maâlems */}
            {selectedDetail.provider && (
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">{copy.balanceLabel}</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {selectedDetail.wallet?.balance ?? 0} cr
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">{copy.totalPurchasedLabel}</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {selectedDetail.wallet?.totalPurchasedMAD ?? 0} DH
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">{copy.proPassLabel}</div>
                  <div className="text-xs font-bold text-emerald-700 mt-1.5">
                    {selectedDetail.proPassActive ? copy.activeLabel : copy.inactiveLabel}
                  </div>
                </div>
              </div>
            )}

            {/* Pro Pass Control */}
            {selectedDetail.provider && canManageProPass && (
              <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-emerald-600" />
                    <span>{copy.proPassTitle}</span>
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {selectedDetail.wallet?.proPassExpiresAtIso
                      ? interpolateCopy(copy.expiresLabel, {
                          v0: selectedDetail.wallet.proPassExpiresAtIso.slice(0, 10),
                        })
                      : copy.notSubscribed}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600">
                    {copy.durationDaysLabel}
                    <input
                      type="number"
                      value={proPassDays}
                      onChange={(e) => setProPassDays(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    {copy.bonusCreditsLabel}
                    <input
                      type="number"
                      value={proPassBonus}
                      onChange={(e) => setProPassBonus(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void onPatchUserStatus(selectedDetail.uid, {
                        proPassEnabled: true,
                        proPassDays: Number(proPassDays) || 30,
                        proPassBonusCredits: Number(proPassBonus) || 0,
                        reason: interpolateCopy(copy.proPassActivateReason, {
                          v0: proPassDays,
                          v1: proPassBonus,
                        }),
                      }).catch(() => undefined);
                    }}
                    className="flex-1 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {copy.activateProPassBtn}
                  </button>
                  {selectedDetail.proPassActive && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        void onPatchUserStatus(selectedDetail.uid, {
                          proPassEnabled: false,
                          reason: copy.proPassDeactivateReason,
                        }).catch(() => undefined);
                      }}
                      className="px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      {copy.deactivateBtn}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* OFPPT / ISTA Diploma Badge */}
            {selectedDetail.provider && canManageUsers && (
              <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Award className="w-4 h-4 text-emerald-600" />
                  <span>{copy.ofpptBadgeTitle}</span>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    void onPatchUserStatus(selectedDetail.uid, {
                      ofpptVerified: !selectedDetail.provider?.ofpptVerified,
                      reason: selectedDetail.provider?.ofpptVerified
                        ? copy.ofpptRevokeReason
                        : copy.ofpptGrantReason,
                    }).catch(() => undefined);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                    selectedDetail.provider.ofpptVerified
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {selectedDetail.provider.ofpptVerified ? copy.activeLabel : copy.ofpptActivateBtn}
                </button>
              </div>
            )}

            {/* Account Suspension / Reactivation */}
            {canManageUsers && (
              <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/30 space-y-2.5">
                <h3 className="text-xs font-bold text-rose-950">
                  {selectedDetail.isSuspended ? copy.reactivateTitle : copy.suspendTitle}
                </h3>
                <input
                  type="text"
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder={copy.suspendReasonPlaceholder}
                  className="w-full px-3 py-2 text-xs bg-white border border-rose-200 rounded-lg"
                />
                <button
                  type="button"
                  disabled={isBusy || suspendReason.trim().length < 3}
                  onClick={async () => {
                    try {
                      await onPatchUserStatus(selectedDetail.uid, {
                        accountStatus: selectedDetail.isSuspended ? 'active' : 'suspended',
                        suspensionReason: selectedDetail.isSuspended ? undefined : suspendReason.trim(),
                        reason: suspendReason.trim(),
                      });
                      setSuspendReason('');
                    } catch {
                      // Error toast is surfaced by useAdminConsoleData
                    }
                  }}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 ${
                    selectedDetail.isSuspended
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  }`}
                >
                  {selectedDetail.isSuspended ? (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{copy.reactivateBtn}</span>
                    </>
                  ) : (
                    <>
                      <Ban className="w-3.5 h-3.5" />
                      <span>{copy.suspendBtn}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Recent Ledger / Activity */}
            {selectedDetail.recentLedger.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {copy.recentLedgerTitle}
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedDetail.recentLedger.map((entry) => (
                    <div key={entry.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div className="min-w-0 pe-2">
                        <div className="text-slate-800 truncate">{entry.note}</div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {entry.createdAtIso.slice(0, 16).replace('T', ' ')}
                        </div>
                      </div>
                      <span
                        className={`font-bold tabular-nums shrink-0 ${
                          entry.amount > 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {entry.amount > 0 ? `+${entry.amount}` : entry.amount} cr
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedDetail.recentBookings.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {interpolateCopy(copy.recentBookingsTitle, {
                    v0: selectedDetail.recentBookings.length,
                  })}
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedDetail.recentBookings.map((b) => (
                    <div key={b.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">#{b.bookingRef}</span>{' '}
                        <span className="text-slate-600">· {b.serviceType}</span>
                      </div>
                      <span className="text-slate-600 tabular-nums">{b.estimatedMad} DH</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
