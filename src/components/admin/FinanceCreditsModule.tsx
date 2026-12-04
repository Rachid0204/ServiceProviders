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
import type { AdminWalletLedgerRow } from '../../types/admin';
import type {
  ProviderWallet,
  TopupRequest,
  WalletLedgerEntry,
} from '../../types/wallet';
import type { LanguageCode, VettedProvider } from '../../utils/marketplace';
import { generateArtisanRefCode } from '../../config/pricing';
import { formatWalletLedgerCsv, parseIsoMs } from '../../utils/adminDashboardHelpers';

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

const PACK_LABELS: Record<string, string> = {
  depart: 'Départ 100 DH',
  artisan: 'Artisan 250 DH',
  equipe: 'Équipe 500 DH',
};

const METHOD_LABELS: Record<string, string> = {
  virement: 'Virement',
  cashplus: 'CashPlus',
  wafacash: 'Wafacash',
};

export const FinanceCreditsModule: React.FC<FinanceCreditsModuleProps> = ({
  lang,
  topups,
  ledger,
  wallets,
  walletsByUid,
  providers,
  isBusy,
  onApproveTopup,
  onRejectTopup,
  onAdjustWallet,
}) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<FinanceSubTab>('pending_topups');
  const [receiptPreview, setReceiptPreview] = useState<TopupRequest | null>(null);
  const [rejectingReq, setRejectingReq] = useState<TopupRequest | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Reçu bancaire non trouvé ou montant inexact');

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
      setAdjustError('Sélectionnez un Maâlem.');
      return;
    }
    const delta = Math.round(Number(adjustDelta));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1000) {
      setAdjustError('Le montant doit être un entier non nul entre -1000 et +1000.');
      return;
    }
    if (adjustReason.trim().length < 4) {
      setAdjustError('Une justification détaillée (min 4 caractères) est obligatoire pour l’audit.');
      return;
    }
    try {
      await onAdjustWallet(selectedAdjustTarget.uid, delta, adjustReason.trim());
      setAdjustReason('');
      setAdjustDelta('5');
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Échec de l’ajustement.');
    }
  };

  return (
    <div className="space-y-5" data-testid="admin-finance-module">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {isAr ? 'المالية وأرصدة المعلمين' : 'Finances & Crédits Maâlem'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Validation des recharges Virement / CashPlus / Wafacash, grand livre immuable et ajustements.
          </p>
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(
            [
              { id: 'pending_topups', label: `Recharges (${pendingCount})` },
              { id: 'ledger', label: `Grand Livre (${ledger.length})` },
              { id: 'manual_adjust', label: 'Ajustement Manuel' },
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
                  <th className="px-4 py-3 text-start font-semibold">Maâlem & Code</th>
                  <th className="px-4 py-3 text-start font-semibold">Pack & Crédits</th>
                  <th className="px-4 py-3 text-start font-semibold">Canal</th>
                  <th className="px-4 py-3 text-start font-semibold">Date / Délai</th>
                  <th className="px-4 py-3 text-start font-semibold">Reçu</th>
                  <th className="px-4 py-3 text-end font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      Aucune demande de recharge enregistrée.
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
                          <div className="font-mono text-[11px] text-emerald-700">
                            {req.artisanRefCode}
                          </div>
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {PACK_LABELS[req.packId] || `${req.amountMAD} DH`}
                          </div>
                          <div className="text-emerald-700 font-medium">
                            +{req.creditsToGrant} crédits
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 font-medium">
                          {METHOD_LABELS[req.method] || req.method}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="text-slate-700">
                            {req.createdAtIso ? req.createdAtIso.slice(0, 16).replace('T', ' ') : '—'}
                          </div>
                          {req.status === 'pending' && (
                            <div
                              className={`text-[11px] ${
                                slaBreach ? 'text-rose-700 font-semibold' : 'text-slate-500'
                              }`}
                            >
                              {ageMin} min {slaBreach ? '(> 15 min SLA)' : ''}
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
                              <span>Voir reçu</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">WhatsApp</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-end">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void onApproveTopup(req)}
                                data-testid={`approve-topup-${req.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>+ Créditer le compte</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectingReq(req);
                                  setRejectReason('Reçu bancaire non trouvé ou montant inexact');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Rejeter</span>
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                req.status === 'approved' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {req.status === 'approved' ? 'Crédité' : 'Rejeté'}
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
                placeholder="Rechercher MK-XXXX, Maâlem, référence..."
                className="w-full ps-8 pe-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={ledgerTypeFilter}
              onChange={(e) => setLedgerTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">Tous les types</option>
              <option value="welcome_bonus">Bonus Bienvenue</option>
              <option value="topup_all">Toutes les Recharges</option>
              <option value="lead_unlock">Déblocage Lead</option>
              <option value="refund">Remboursement</option>
              <option value="admin_adjustment">Ajustement Admin</option>
            </select>

            <input
              type="date"
              value={ledgerDateFrom}
              onChange={(e) => setLedgerDateFrom(e.target.value)}
              aria-label="Date début"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700"
            />
            <input
              type="date"
              value={ledgerDateTo}
              onChange={(e) => setLedgerDateTo(e.target.value)}
              aria-label="Date fin"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700"
            />

            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="export-ledger-csv-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export CSV</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="px-4 py-2.5 text-start font-semibold">Date</th>
                    <th className="px-4 py-2.5 text-start font-semibold">Maâlem</th>
                    <th className="px-4 py-2.5 text-start font-semibold">Type</th>
                    <th className="px-4 py-2.5 text-end font-semibold">Crédits</th>
                    <th className="px-4 py-2.5 text-start font-semibold">Note / Référence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        Aucune écriture dans le grand livre pour ces filtres.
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
                          <span className="ms-1.5 font-mono text-[11px] text-slate-500">
                            {row.artisanRefCode}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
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
            <h2 className="text-sm font-semibold text-slate-900">
              1. Rechercher un Maâlem (`MK-XXXX` ou `+212`)
            </h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adjustQuery}
                onChange={(e) => setAdjustQuery(e.target.value)}
                placeholder="Ex : MK-4821, +2126..., ou nom du Maâlem"
                className="w-full ps-8 pe-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {matchingProvidersForAdjust.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">Aucun Maâlem trouvé.</div>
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
                        <div className="font-semibold text-slate-900">{provider.fullNameFr}</div>
                        <div className="text-[11px] text-slate-500">
                          {refCode} · {provider.phone || '—'} · {provider.location.city}
                        </div>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {wallet?.balance ?? 0} cr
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
              <h2 className="text-sm font-semibold text-slate-900">
                2. Crédit promotionnel ou correction manuelle
              </h2>
              <Coins className="w-4 h-4 text-emerald-600" />
            </div>

            {selectedAdjustTarget ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{selectedAdjustTarget.name}</div>
                  <div className="text-slate-500 font-mono">{selectedAdjustTarget.refCode}</div>
                </div>
                <div className="text-end tabular-nums">
                  <div className="text-slate-500">Solde actuel</div>
                  <div className="text-base font-bold text-emerald-700">
                    {selectedAdjustTarget.balance} cr
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                Sélectionnez un Maâlem dans la liste de gauche.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Variation de crédits (+/-)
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
              Motif obligatoire (journal d’audit)
              <textarea
                rows={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="Ex : Geste commercial suite à double appel client / Correction erreur de recharge..."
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
              <span>Exécuter l’ajustement atomique</span>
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
                Reçu {receiptPreview.artisanRefCode} — {receiptPreview.amountMAD} DH (+
                {receiptPreview.creditsToGrant} cr)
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
                  alt="Reçu de paiement"
                  className="max-h-[60vh] object-contain rounded"
                />
              ) : (
                <p className="text-xs text-slate-300">Aucun fichier reçu attaché.</p>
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
              Rejeter la recharge {rejectingReq.artisanRefCode} ({rejectingReq.amountMAD} DH)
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
                Annuler
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  await onRejectTopup(rejectingReq, rejectReason);
                  setRejectingReq(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                Confirmer le rejet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
