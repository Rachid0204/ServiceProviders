import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Download,
  Eye,
  PlusCircle,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type { AdminWalletLedgerRow } from '../../types/admin.ts';
import type {
  ProviderWallet,
  TopupRequest,
  WalletLedgerEntry,
} from '../../types/wallet.ts';
import type { LanguageCode, VettedProvider } from '../../utils/marketplace.ts';
import { generateArtisanRefCode } from '../../config/pricing.ts';
import { formatWalletLedgerCsv, parseIsoMs } from '../../utils/adminDashboardHelpers.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface FinanceCreditsModuleProps {
  lang: LanguageCode;
  topups: TopupRequest[];
  ledger: WalletLedgerEntry[];
  wallets: ProviderWallet[];
  walletsByUid: Map<string, ProviderWallet>;
  providers: VettedProvider[];
  isBusy: boolean;
  onApproveTopup: (req: TopupRequest) => Promise<unknown>;
  onRejectTopup: (req: TopupRequest, reason: string) => Promise<unknown>;
  onAdjustWallet: (providerUid: string, delta: number, reason: string) => Promise<unknown>;
}

type FinanceSubTab = 'pending_topups' | 'ledger' | 'manual_adjust';

export const FinanceCreditsModule: React.FC<FinanceCreditsModuleProps> = ({
  lang,
  topups,
  ledger,
  walletsByUid,
  providers,
  isBusy,
  onApproveTopup,
  onRejectTopup,
  onAdjustWallet,
}) => {
  const copy = adminText(lang).finance;
  const [subTab, setSubTab] = useState<FinanceSubTab>('pending_topups');
  const [receiptPreview, setReceiptPreview] = useState<TopupRequest | null>(null);
  const [rejectingReq, setRejectingReq] = useState<TopupRequest | null>(null);
  const [rejectReason, setRejectReason] = useState<string>(copy.defaultRejectReason);

  const packLabels: Record<string, string> = {
    depart: copy.packDepart,
    artisan: copy.packArtisan,
    equipe: copy.packEquipe,
  };

  const methodLabels: Record<string, string> = {
    virement: copy.methodVirement,
    cashplus: copy.methodCashplus,
    wafacash: copy.methodWafacash,
  };

  // Ledger Filters
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<string>('all');
  const [ledgerSearch, setLedgerSearch] = useState<string>('');
  const [ledgerDateFrom, setLedgerDateFrom] = useState<string>('');
  const [ledgerDateTo, setLedgerDateTo] = useState<string>('');

  // Manual Adjustment Form
  const [adjustQuery, setAdjustQuery] = useState<string>('');
  const [selectedAdjustUid, setSelectedAdjustUid] = useState<string>('');
  const [adjustDelta, setAdjustDelta] = useState<string>('5');
  const [adjustReason, setAdjustReason] = useState<string>('');
  const [adjustError, setAdjustError] = useState<string | null>(null);

  const providerByUid = useMemo(
    () => new Map(providers.map((p) => [p.uid, p])),
    [providers]
  );

  const pendingCount = useMemo(
    () => topups.filter((t) => t.status === 'pending').length,
    [topups]
  );

  const nowMs = Date.now();

  const ledgerRows = useMemo<AdminWalletLedgerRow[]>(() => {
    return ledger.map((entry) => {
      const prov = providerByUid.get(entry.uid);
      const wallet = walletsByUid.get(entry.uid);
      return {
        id: entry.id,
        uid: entry.uid,
        artisanRefCode: wallet?.artisanRefCode || generateArtisanRefCode(entry.uid),
        providerName: prov?.fullNameFr || entry.uid.slice(0, 10),
        type: entry.type,
        amount: entry.amount,
        referenceId: entry.referenceId,
        idempotencyKey: entry.idempotencyKey,
        note: entry.note,
        createdAtIso: entry.createdAtIso,
      };
    });
  }, [ledger, providerByUid, walletsByUid]);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return ledgerRows.filter((row) => {
      if (ledgerTypeFilter === 'topup_all') {
        if (!row.type.startsWith('topup_')) return false;
      } else if (ledgerTypeFilter !== 'all' && row.type !== ledgerTypeFilter) {
        return false;
      }
      if (q) {
        const hit =
          row.artisanRefCode.toLowerCase().includes(q) ||
          row.providerName.toLowerCase().includes(q) ||
          row.referenceId.toLowerCase().includes(q) ||
          row.note.toLowerCase().includes(q);
        if (!hit) return false;
      }
      const day = row.createdAtIso.slice(0, 10);
      if (ledgerDateFrom && day && day < ledgerDateFrom) return false;
      if (ledgerDateTo && day && day > ledgerDateTo) return false;
      return true;
    });
  }, [ledgerRows, ledgerTypeFilter, ledgerSearch, ledgerDateFrom, ledgerDateTo]);

  const matchingProvidersForAdjust = useMemo(() => {
    const q = adjustQuery.trim().toLowerCase();
    return providers
      .map((p) => ({
        provider: p,
        wallet: walletsByUid.get(p.uid),
        refCode: walletsByUid.get(p.uid)?.artisanRefCode || generateArtisanRefCode(p.uid),
      }))
      .filter(({ provider, refCode }) => {
        if (!q) return true;
        return (
          refCode.toLowerCase().includes(q) ||
          provider.fullNameFr.toLowerCase().includes(q) ||
          (provider.phone || '').toLowerCase().includes(q) ||
          provider.uid.toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [providers, walletsByUid, adjustQuery]);

  const selectedAdjustTarget = useMemo(() => {
    if (!selectedAdjustUid) return null;
    const prov = providerByUid.get(selectedAdjustUid);
    const wallet = walletsByUid.get(selectedAdjustUid);
    return {
      uid: selectedAdjustUid,
      name: prov?.fullNameFr || selectedAdjustUid,
      phone: prov?.phone || '—',
      refCode: wallet?.artisanRefCode || generateArtisanRefCode(selectedAdjustUid),
      balance: wallet?.balance ?? 0,
    };
  }, [selectedAdjustUid, providerByUid, walletsByUid]);

  const handleExportCsv = () => {
    const csv = formatWalletLedgerCsv(filteredLedger);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `moul-lkhedma-wallet-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustError(null);
    if (!selectedAdjustTarget) {
      setAdjustError(copy.adjustErrSelect);
      return;
    }
    const delta = Math.round(Number(adjustDelta));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1000) {
      setAdjustError(copy.adjustErrDelta);
      return;
    }
    if (adjustReason.trim().length < 4) {
      setAdjustError(copy.adjustErrReason);
      return;
    }
    try {
      await onAdjustWallet(selectedAdjustTarget.uid, delta, adjustReason.trim());
      setAdjustReason('');
      setAdjustDelta('5');
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : copy.adjustErrGeneric);
    }
  };

  return (
    <div className="space-y-5" data-testid="admin-finance-module">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(
            [
              { id: 'pending_topups', label: interpolateCopy(copy.tabTopups, { v0: pendingCount }) },
              { id: 'ledger', label: interpolateCopy(copy.tabLedger, { v0: ledger.length }) },
              { id: 'manual_adjust', label: copy.tabAdjust },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                subTab === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-Tab 1: Top-Up Queue */}
      {subTab === 'pending_topups' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="px-4 py-3 text-start font-semibold">{copy.colMaalemCode}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colPackCredits}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colChannel}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colDateDelay}</th>
                  <th className="px-4 py-3 text-start font-semibold">{copy.colReceipt}</th>
                  <th className="px-4 py-3 text-end font-semibold">{copy.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      {copy.emptyTopups}
                    </td>
                  </tr>
                ) : (
                  topups.map((req) => {
                    const createdMs = parseIsoMs(req.createdAtIso);
                    const ageMin = createdMs > 0 ? Math.max(0, Math.round((nowMs - createdMs) / 60000)) : 0;
                    const slaBreach = req.status === 'pending' && ageMin > 15;
                    const provName =
                      req.providerName || providerByUid.get(req.uid)?.fullNameFr || req.uid.slice(0, 10);
                    return (
                      <tr
                        key={req.id}
                        className={slaBreach ? 'bg-rose-50/40 hover:bg-rose-50/60' : 'hover:bg-slate-50/70'}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{provName}</div>
                          <div className="font-mono text-xs text-emerald-700">
                            {req.artisanRefCode}
                          </div>
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {packLabels[req.packId] || `${req.amountMAD} DH`}
                          </div>
                          <div className="text-emerald-700 font-medium">
                            {interpolateCopy(copy.creditsGrantLabel, { v0: req.creditsToGrant })}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 font-medium">
                          {methodLabels[req.method] || req.method}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="text-slate-700">
                            {req.createdAtIso ? req.createdAtIso.slice(0, 16).replace('T', ' ') : '—'}
                          </div>
                          {req.status === 'pending' && (
                            <div
                              className={`text-xs ${
                                slaBreach ? 'text-rose-700 font-semibold' : 'text-slate-500'
                              }`}
                            >
                              {ageMin} {copy.minUnit} {slaBreach ? copy.slaBreachTag : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {req.receiptUrl ? (
                            <button
                              type="button"
                              onClick={() => setReceiptPreview(req)}
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{copy.viewReceipt}</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">{copy.whatsappFallback}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-end">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  void onApproveTopup(req).catch(() => undefined);
                                }}
                                data-testid={`approve-topup-${req.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{copy.creditAccountBtn}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectingReq(req);
                                  setRejectReason(copy.defaultRejectReason);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>{copy.rejectBtn}</span>
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                req.status === 'approved' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {req.status === 'approved' ? copy.statusCredited : copy.statusRejected}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Immutable Wallet Ledger + CSV Export */}
      {subTab === 'ledger' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder={copy.ledgerSearchPlaceholder}
                className="w-full ps-8 pe-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={ledgerTypeFilter}
              onChange={(e) => setLedgerTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">{copy.ledgerTypeAll}</option>
              <option value="welcome_bonus">{copy.ledgerTypeWelcome}</option>
              <option value="topup_all">{copy.ledgerTypeTopupAll}</option>
              <option value="lead_unlock">{copy.ledgerTypeUnlock}</option>
              <option value="refund">{copy.ledgerTypeRefund}</option>
              <option value="admin_adjustment">{copy.ledgerTypeAdmin}</option>
            </select>

            <input
              type="date"
              value={ledgerDateFrom}
              onChange={(e) => setLedgerDateFrom(e.target.value)}
              aria-label={copy.dateFromAria}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700"
            />
            <input
              type="date"
              value={ledgerDateTo}
              onChange={(e) => setLedgerDateTo(e.target.value)}
              aria-label={copy.dateToAria}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700"
            />

            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="export-ledger-csv-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>{copy.exportCsv}</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="px-4 py-2.5 text-start font-semibold">{copy.colDate}</th>
                    <th className="px-4 py-2.5 text-start font-semibold">{copy.colMaalem}</th>
                    <th className="px-4 py-2.5 text-start font-semibold">{copy.colType}</th>
                    <th className="px-4 py-2.5 text-end font-semibold">{copy.colCredits}</th>
                    <th className="px-4 py-2.5 text-start font-semibold">{copy.colNoteRef}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        {copy.emptyLedger}
                      </td>
                    </tr>
                  ) : (
                    filteredLedger.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                          {row.createdAtIso ? row.createdAtIso.slice(0, 16).replace('T', ' ') : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-medium text-slate-900">{row.providerName}</span>
                          <span className="ms-1.5 font-mono text-xs text-slate-500">
                            {row.artisanRefCode}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                          {row.type}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-end font-bold tabular-nums ${
                            row.amount > 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {row.amount > 0 ? `+${row.amount}` : row.amount}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 max-w-md truncate" title={row.note}>
                          {row.note}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Manual Credit Adjustment */}
      {subTab === 'manual_adjust' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">{copy.adjustStep1}</h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adjustQuery}
                onChange={(e) => setAdjustQuery(e.target.value)}
                placeholder={copy.adjustSearchPlaceholder}
                className="w-full ps-8 pe-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {matchingProvidersForAdjust.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">{copy.noProviderFound}</div>
              ) : (
                matchingProvidersForAdjust.map(({ provider, wallet, refCode }) => {
                  const active = selectedAdjustUid === provider.uid;
                  return (
                    <button
                      key={provider.uid}
                      type="button"
                      onClick={() => setSelectedAdjustUid(provider.uid)}
                      className={`w-full px-3 py-2.5 text-start flex items-center justify-between text-xs cursor-pointer transition-colors ${
                        active ? 'bg-emerald-50 text-emerald-950' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {lang === 'ar' ? provider.fullNameAr : provider.fullNameFr}
                        </div>
                        <div className="text-xs text-slate-500">
                          {refCode} · {provider.phone || '—'} · {provider.location.city}
                        </div>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {wallet?.balance ?? 0} {copy.crUnit}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <form
            onSubmit={handleSubmitAdjust}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{copy.adjustStep2}</h2>
              <Coins className="w-4 h-4 text-emerald-600" />
            </div>

            {selectedAdjustTarget ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{selectedAdjustTarget.name}</div>
                  <div className="text-slate-500 font-mono">{selectedAdjustTarget.refCode}</div>
                </div>
                <div className="text-end tabular-nums">
                  <div className="text-slate-500">{copy.currentBalance}</div>
                  <div className="text-base font-bold text-emerald-700">
                    {selectedAdjustTarget.balance} {copy.crUnit}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                {copy.selectProviderPrompt}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                {copy.deltaLabel}
                <input
                  type="number"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                  required
                />
              </label>
              <div className="flex items-end gap-1.5">
                {[3, 5, 10, -2].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAdjustDelta(String(preset))}
                    className="flex-1 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer tabular-nums"
                  >
                    {preset > 0 ? `+${preset}` : preset}
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              {copy.reasonLabel}
              <textarea
                rows={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder={copy.reasonPlaceholder}
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                required
              />
            </label>

            {adjustError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {adjustError}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy || !selectedAdjustTarget}
              data-testid="submit-wallet-adjust-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{copy.submitAdjustBtn}</span>
            </button>
          </form>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {receiptPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setReceiptPreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-lg w-full overflow-hidden border border-slate-200"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900">
                {interpolateCopy(copy.receiptModalTitle, {
                  v0: receiptPreview.artisanRefCode,
                  v1: receiptPreview.amountMAD,
                  v2: receiptPreview.creditsToGrant,
                })}
              </div>
              <button
                type="button"
                onClick={() => setReceiptPreview(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-900 flex items-center justify-center max-h-[65vh]">
              {receiptPreview.receiptUrl ? (
                <img
                  src={receiptPreview.receiptUrl}
                  alt={copy.receiptAlt}
                  className="max-h-[60vh] object-contain rounded"
                />
              ) : (
                <p className="text-xs text-slate-300">{copy.noReceiptFile}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Topup Reason Modal */}
      {rejectingReq && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setRejectingReq(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200"
          >
            <h3 className="text-sm font-bold text-slate-900">
              {interpolateCopy(copy.rejectModalTitle, {
                v0: rejectingReq.artisanRefCode,
                v1: rejectingReq.amountMAD,
              })}
            </h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingReq(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copy.cancel}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  try {
                    await onRejectTopup(rejectingReq, rejectReason);
                    setRejectingReq(null);
                  } catch {
                    // Error toast is surfaced by useAdminConsoleData
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                {copy.confirmReject}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
