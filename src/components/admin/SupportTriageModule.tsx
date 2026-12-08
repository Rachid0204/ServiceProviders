import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  RotateCcw,
} from 'lucide-react';
import type { AdminSupportTicket } from '../../types/admin.ts';
import type { LeadRecord } from '../../types/wallet.ts';
import type {
  LanguageCode,
  UserProfileRecord,
  VettedProvider,
} from '../../utils/marketplace.ts';
import { normalizeWhatsAppDigits } from '../../config/pricing.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface SupportTriageModuleProps {
  lang: LanguageCode;
  tickets: AdminSupportTicket[];
  users: UserProfileRecord[];
  providers: VettedProvider[];
  leads: LeadRecord[];
  isBusy: boolean;
  onUpdateTicket: (
    ticket: AdminSupportTicket,
    nextStatus: 'open' | 'in_progress' | 'resolved',
    adminNotes: string
  ) => Promise<void>;
  onRefundLead: (leadId: string, reason?: string) => Promise<unknown>;
}

export const SupportTriageModule: React.FC<SupportTriageModuleProps> = ({
  lang,
  tickets,
  users,
  providers,
  leads,
  isBusy,
  onUpdateTicket,
  onRefundLead,
}) => {
  const copy = adminText(lang).support;
  const statusLabels: Record<AdminSupportTicket['status'], string> = {
    open: copy.statusOpen,
    in_progress: copy.statusInProgress,
    resolved: copy.statusResolved,
  };
  const [statusFilter, setStatusFilter] = useState<'all' | AdminSupportTicket['status']>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<string>('');
  const [refundLeadIdInput, setRefundLeadIdInput] = useState<string>('');

  const userByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const providerByUid = useMemo(() => new Map(providers.map((p) => [p.uid, p])), [providers]);

  const filtered = useMemo(
    () =>
      tickets.filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter)),
    [tickets, statusFilter]
  );

  const selected = useMemo(() => {
    if (selectedId) {
      const found = filtered.find((t) => t.id === selectedId);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [filtered, selectedId]);

  const clientPhone = selected?.clientId ? userByUid.get(selected.clientId)?.phone || '' : '';
  const providerPhone = selected?.providerId
    ? providerByUid.get(selected.providerId)?.phone || userByUid.get(selected.providerId)?.phone || ''
    : '';

  const matchingLeadForTicket = useMemo(() => {
    if (!selected) return null;
    if (selected.leadId) return leads.find((l) => l.id === selected.leadId) ?? null;
    if (selected.clientId && selected.providerId) {
      return (
        leads.find(
          (l) =>
            l.clientId === selected.clientId &&
            l.unlockedBy.includes(selected.providerId || '') &&
            l.status !== 'refunded'
        ) ?? null
      );
    }
    return null;
  }, [selected, leads]);

  return (
    <div className="space-y-5" data-testid="admin-support-module">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(
            [
              { id: 'all', label: interpolateCopy(copy.filterAll, { v0: tickets.length }) },
              { id: 'open', label: copy.filterOpen },
              { id: 'in_progress', label: copy.filterInProgress },
              { id: 'resolved', label: copy.filterResolved },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Ticket List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700">
            {interpolateCopy(copy.ticketsHeader, { v0: filtered.length })}
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {copy.emptyTickets}
              </div>
            ) : (
              filtered.map((ticket) => {
                const active = selected?.id === ticket.id;
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(ticket.id);
                      setNotesDraft(ticket.adminNotes || '');
                    }}
                    className={`w-full text-start px-4 py-3 transition-colors cursor-pointer ${
                      active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        #{ticket.bookingRef || ticket.id.slice(0, 8)} · {ticket.category}
                      </span>
                      <span
                        className={`font-semibold ${
                          ticket.status === 'open'
                            ? 'text-rose-700'
                            : ticket.status === 'in_progress'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {statusLabels[ticket.status]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{ticket.description}</p>
                    <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
                      {ticket.reporterName} ({ticket.reporterRole}) · {ticket.createdAtIso.slice(0, 16)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Ticket Inspection & Actions */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          {!selected ? (
            <div className="py-12 text-center text-xs text-slate-500">
              {copy.selectTicketPrompt}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {interpolateCopy(copy.ticketPrefix, {
                      v0: selected.bookingRef || selected.id.slice(0, 8),
                    })}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {interpolateCopy(copy.reportedBy, {
                      v0: selected.reporterName,
                      v1: selected.reporterRole,
                      v2: selected.category,
                    })}
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-700">
                  {statusLabels[selected.status]}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 leading-relaxed">
                {selected.description}
              </div>

              {/* Direct WhatsApp buttons to BOTH parties */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {clientPhone ? (
                  <a
                    href={`https://wa.me/${normalizeWhatsAppDigits(clientPhone)}?text=${encodeURIComponent(
                      `Bonjour, l'équipe support Moul L'Khedma vous contacte au sujet du dossier #${selected.bookingRef || selected.id.slice(0, 8)}.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-800 hover:bg-slate-50 rounded-lg"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{copy.whatsappClientBtn}</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 rtl:-scale-x-100" />
                  </a>
                ) : (
                  <div className="px-3 py-2 text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg text-center">
                    {copy.clientPhoneMissing}
                  </div>
                )}

                {providerPhone ? (
                  <a
                    href={`https://wa.me/${normalizeWhatsAppDigits(providerPhone)}?text=${encodeURIComponent(
                      `Salam Maâlem, le support Moul L'Khedma vous contacte concernant le dossier #${selected.bookingRef || selected.id.slice(0, 8)}.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-800 hover:bg-slate-50 rounded-lg"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{copy.whatsappMaalemBtn}</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 rtl:-scale-x-100" />
                  </a>
                ) : (
                  <div className="px-3 py-2 text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg text-center">
                    {copy.maalemPhoneMissing}
                  </div>
                )}
              </div>

              {/* Internal Admin Notes & Status Update */}
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {copy.notesLabel}
                  <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder={copy.notesPlaceholder}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onUpdateTicket(selected, 'in_progress', notesDraft)}
                    className="px-3 py-2 text-xs font-semibold border border-amber-300 text-amber-800 hover:bg-amber-50 rounded-lg cursor-pointer"
                  >
                    {copy.markInProgressBtn}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onUpdateTicket(selected, 'resolved', notesDraft)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{copy.markResolvedBtn}</span>
                  </button>
                </div>
              </div>

              {/* Shortcut to Credit Refund */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <h3 className="text-xs font-semibold text-slate-800">
                  {copy.refundShortcutTitle}
                </h3>
                {matchingLeadForTicket ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void onRefundLead(
                        matchingLeadForTicket.id,
                        interpolateCopy(copy.refundFromTicketReason, {
                          v0: selected.bookingRef || selected.id,
                        })
                      ).catch(() => undefined);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-amber-300 text-amber-800 hover:bg-amber-50 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {interpolateCopy(copy.refundLeadBtn, { v0: matchingLeadForTicket.jobRef })}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={refundLeadIdInput}
                      onChange={(e) => setRefundLeadIdInput(e.target.value)}
                      placeholder={copy.refundLeadPlaceholder}
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={isBusy || !refundLeadIdInput.trim()}
                      onClick={async () => {
                        try {
                          await onRefundLead(
                            refundLeadIdInput.trim(),
                            interpolateCopy(copy.refundFromTicketReason, {
                              v0: selected.bookingRef || selected.id,
                            })
                          );
                          setRefundLeadIdInput('');
                        } catch {
                          // Error toast is surfaced by useAdminConsoleData
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-amber-300 text-amber-800 hover:bg-amber-50 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{copy.refundBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
