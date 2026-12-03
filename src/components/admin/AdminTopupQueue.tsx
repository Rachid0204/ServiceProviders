import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  Wallet,
  XCircle,
} from 'lucide-react';
import { UNREACHABLE_REFUND_THRESHOLD } from '../../config/pricing';
import { interpolateCopy, uiText } from '../../i18n/uiCopy';
import type { LeadRecord, TopupMethod, TopupPackId, TopupRequest } from '../../types/wallet';
import type { LanguageCode } from '../../utils/marketplace';

interface AdminTopupQueueProps {
  lang: LanguageCode;
  topupRequests: TopupRequest[];
  refundableLeads: LeadRecord[];
  onApproveTopup: (req: TopupRequest) => Promise<unknown>;
  onRejectTopup: (req: TopupRequest, reason?: string) => Promise<unknown>;
  onRefundLead: (lead: LeadRecord, reason?: string) => Promise<unknown>;
}

export const AdminTopupQueue: React.FC<AdminTopupQueueProps> = ({
  lang,
  topupRequests,
  refundableLeads,
  onApproveTopup,
  onRejectTopup,
  onRefundLead,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).wallet;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const pendingTopups = topupRequests.filter((r) => r.status === 'pending');
  const pendingVolumeMad = pendingTopups.reduce((sum, r) => sum + r.amountMAD, 0);

  const getPackLabel = (packId: TopupPackId): string => {
    if (packId === 'depart') return copy.packDepartName;
    if (packId === 'artisan') return copy.packArtisanName;
    return copy.packEquipeName;
  };

  const getMethodLabel = (method: TopupMethod): string => {
    if (method === 'cashplus') return copy.methodCashplus;
    if (method === 'wafacash') return copy.methodWafacash;
    return copy.methodVirement;
  };

  const handleApprove = async (req: TopupRequest) => {
    setBusyId(req.id);
    try {
      await onApproveTopup(req);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: TopupRequest) => {
    setBusyId(req.id);
    try {
      await onRejectTopup(req, rejectReason.trim() || undefined);
      setRejectingId(null);
      setRejectReason('');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (lead: LeadRecord) => {
    setBusyId(lead.id);
    try {
      const reason =
        lead.status === 'cancelled'
          ? 'Demande annulée par le client avant intervention'
          : 'Numéro client signalé injoignable par les artisans';
      await onRefundLead(lead, reason);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} data-testid="admin-topup-queue" className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-slate-900">{copy.adminWalletTitle}</h2>
        <p className="text-xs text-slate-600">{copy.adminWalletSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500">{copy.adminKpiPendingTopups}</span>
          <p className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">
            {pendingTopups.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500">{copy.adminKpiPendingVolume}</span>
          <p className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
            {pendingVolumeMad} DH
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500">
            {copy.adminKpiRefundableLeads}
          </span>
          <p className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1">
            {refundableLeads.length}
          </p>
        </div>
      </div>

      {/* Top-Up Requests Queue */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{copy.adminTopupQueueTitle}</span>
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {topupRequests.length}
          </span>
        </div>

        {topupRequests.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">{copy.adminTopupQueueEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-3 font-semibold text-start">{copy.adminColArtisan}</th>
                  <th className="px-4 py-3 font-semibold text-start">{copy.adminColPack}</th>
                  <th className="px-4 py-3 font-semibold text-start">{copy.adminColMethod}</th>
                  <th className="px-4 py-3 font-semibold text-start">{copy.adminColReceipt}</th>
                  <th className="px-4 py-3 font-semibold text-start">{copy.adminColStatus}</th>
                  <th className="px-4 py-3 font-semibold text-end">{copy.adminColActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topupRequests.map((req) => {
                  const isBusy = busyId === req.id;
                  const isRejectOpen = rejectingId === req.id;
                  return (
                    <tr key={req.id} data-testid={`admin-topup-row-${req.id}`}>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-bold text-slate-900">
                          {req.providerName || req.uid.slice(0, 10)}
                        </p>
                        <p
                          dir="ltr"
                          className="font-mono font-extrabold text-amber-800 bg-amber-50 border border-amber-200 inline-block px-1.5 py-0.5 rounded mt-1"
                        >
                          {req.artisanRefCode}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-semibold text-slate-900">{getPackLabel(req.packId)}</p>
                        <p className="text-emerald-700 font-bold tabular-nums mt-0.5">
                          +{req.creditsToGrant} {copy.creditsUnit} · {req.amountMAD} DH
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top text-slate-700">
                        {getMethodLabel(req.method)}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        {req.receiptUrl ? (
                          <a
                            href={req.receiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{copy.adminViewReceiptBtn}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">{copy.adminNoReceiptLabel}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold ${
                            req.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : req.status === 'rejected'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {req.status === 'approved' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : req.status === 'rejected' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Coins className="w-3 h-3" />
                          )}
                          <span>
                            {req.status === 'approved'
                              ? copy.topupStatusApproved
                              : req.status === 'rejected'
                              ? copy.topupStatusRejected
                              : copy.topupStatusPending}
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top text-end">
                        {req.status === 'pending' ? (
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                data-testid={`admin-approve-topup-${req.id}`}
                                onClick={() => void handleApprove(req)}
                                className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>{copy.adminApproveCreditBtn}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                data-testid={`admin-reject-topup-${req.id}`}
                                onClick={() =>
                                  setRejectingId(isRejectOpen ? null : req.id)
                                }
                                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-semibold cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{copy.adminRejectBtn}</span>
                              </button>
                            </div>
                            {isRejectOpen && (
                              <div className="flex items-center gap-1.5 w-full max-w-xs">
                                <input
                                  type="text"
                                  value={rejectReason}
                                  onChange={(e) => setRejectReason(e.target.value)}
                                  placeholder={copy.adminRejectReasonPlaceholder}
                                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  data-testid={`admin-confirm-reject-${req.id}`}
                                  onClick={() => void handleReject(req)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
                                >
                                  OK
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-mono-tabular">
                            {req.reviewedAtIso?.slice(0, 10) || '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Refund Protection Queue */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{copy.adminRefundQueueTitle}</span>
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {refundableLeads.length}
          </span>
        </div>

        {refundableLeads.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">{copy.adminRefundQueueEmpty}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {refundableLeads.map((lead) => {
              const flagCount = lead.unreachableFlags?.length ?? 0;
              const autoEligible = flagCount >= UNREACHABLE_REFUND_THRESHOLD;
              const isBusy = busyId === lead.id;
              return (
                <div
                  key={lead.id}
                  data-testid={`admin-refund-lead-${lead.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">#{lead.jobRef}</span>
                      <span className="font-bold text-slate-900">{lead.title}</span>
                      {flagCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{interpolateCopy(copy.adminRefundFlagsBadge, { v0: flagCount })}</span>
                        </span>
                      )}
                      {autoEligible && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                          {copy.adminRefundAutoEligibleBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600">
                      {lead.city} · {lead.neighborhood} ·{' '}
                      {interpolateCopy(copy.adminRefundSummaryLabel, {
                        v0: lead.unlockedBy.length,
                        v1: lead.creditCost,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    data-testid={`admin-refund-btn-${lead.id}`}
                    onClick={() => void handleRefund(lead)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-bold shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.adminRefundLeadBtn}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
