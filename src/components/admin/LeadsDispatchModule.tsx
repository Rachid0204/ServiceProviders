import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  MessageCircle,
  Phone,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import type { LeadPrivateContact, LeadRecord } from '../../types/wallet.ts';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  type LanguageCode,
  type VettedProvider,
} from '../../utils/marketplace.ts';
import { buildAdminSosNudgeWhatsAppUrl } from '../../utils/adminDashboardHelpers.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface LeadsDispatchModuleProps {
  lang: LanguageCode;
  leads: LeadRecord[];
  providers: VettedProvider[];
  isBusy: boolean;
  initialSelectedLeadId?: string | null;
  onFetchPrivateContact: (leadId: string) => Promise<LeadPrivateContact | null>;
  onRefundLead: (leadId: string, reason?: string) => Promise<unknown>;
}

export const LeadsDispatchModule: React.FC<LeadsDispatchModuleProps> = ({
  lang,
  leads,
  providers,
  isBusy,
  initialSelectedLeadId,
  onFetchPrivateContact,
  onRefundLead,
}) => {
  const copy = adminText(lang).leads;
  const urgencyLabels: Record<string, string> = {
    urgent: copy.urgencyUrgent,
    this_week: copy.urgencyThisWeek,
    flexible: copy.urgencyFlexible,
  };
  const statusLabels: Record<string, string> = {
    open: copy.statusOpen,
    closed_to_quotes: copy.statusClosedQuotes,
    cancelled: copy.statusCancelled,
    refunded: copy.statusRefunded,
  };

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [tradeFilter, setTradeFilter] = useState<string>('all');
  const [fillFilter, setFillFilter] = useState<string>('all');

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(initialSelectedLeadId || null);
  const [contactByLeadId, setContactByLeadId] = useState<Record<string, LeadPrivateContact | null>>({});
  const [loadingContact, setLoadingContact] = useState<boolean>(false);
  const [refundReason, setRefundReason] = useState<string>(copy.defaultRefundReason);

  const providerByUid = useMemo(
    () => new Map(providers.map((p) => [p.uid, p])),
    [providers]
  );

  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (statusFilter === 'flagged') {
        if ((lead.unreachableFlags?.length ?? 0) === 0) return false;
      } else if (statusFilter !== 'all' && lead.status !== statusFilter) {
        return false;
      }
      if (urgencyFilter !== 'all' && lead.urgency !== urgencyFilter) return false;
      if (cityFilter !== 'all' && lead.city !== cityFilter) return false;
      if (tradeFilter !== 'all' && lead.trade !== tradeFilter) return false;
      if (fillFilter !== 'all' && String(lead.unlockedCount) !== fillFilter) return false;
      return true;
    });
  }, [leads, statusFilter, urgencyFilter, cityFilter, tradeFilter, fillFilter]);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId]
  );

  const sosCandidateProviders = useMemo(() => {
    if (!selectedLead) return [];
    return providers
      .filter(
        (p) =>
          p.verifiedBadge &&
          p.isAvailableNow &&
          p.location.city === selectedLead.city &&
          p.category === selectedLead.trade &&
          !selectedLead.unlockedBy.includes(p.uid)
      )
      .slice(0, 8);
  }, [selectedLead, providers]);

  const handleInspectLead = async (lead: LeadRecord) => {
    setSelectedLeadId(lead.id);
    if (contactByLeadId[lead.id] === undefined) {
      setLoadingContact(true);
      const contact = await onFetchPrivateContact(lead.id);
      setContactByLeadId((prev) => ({ ...prev, [lead.id]: contact }));
      setLoadingContact(false);
    }
  };

  const selectedContact = selectedLead ? contactByLeadId[selectedLead.id] : null;

  return (
    <div className="space-y-5" data-testid="admin-leads-module">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
        <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2.5">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label={copy.filterStatusAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allStatuses}</option>
          <option value="open">{copy.statusOpen}</option>
          <option value="closed_to_quotes">{copy.statusClosedQuotes}</option>
          <option value="flagged">{copy.statusFlagged}</option>
          <option value="cancelled">{copy.statusCancelled}</option>
          <option value="refunded">{copy.statusRefunded}</option>
        </select>

        <select
          value={urgencyFilter}
          onChange={(e) => setUrgencyFilter(e.target.value)}
          aria-label={copy.filterUrgencyAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allUrgencies}</option>
          <option value="urgent">{copy.urgencyUrgent}</option>
          <option value="this_week">{copy.urgencyThisWeek}</option>
          <option value="flexible">{copy.urgencyFlexible}</option>
        </select>

        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          aria-label={copy.filterCityAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allCities}</option>
          {MOROCCAN_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={tradeFilter}
          onChange={(e) => setTradeFilter(e.target.value)}
          aria-label={copy.filterTradeAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allTrades}</option>
          {SERVICE_CATEGORIES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          value={fillFilter}
          onChange={(e) => setFillFilter(e.target.value)}
          aria-label={copy.filterFillAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allFills}</option>
          <option value="0">{copy.fillZero}</option>
          <option value="1">1/3</option>
          <option value="2">2/3</option>
          <option value="3">{copy.fillFull}</option>
        </select>

        <span className="ms-auto text-xs text-slate-500 tabular-nums">
          {interpolateCopy(copy.requestsCount, { v0: filteredLeads.length })}
        </span>
      </div>

      {/* Leads Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="px-4 py-3 text-start font-semibold">{copy.colRefLead}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colZoneTrade}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colUrgency}</th>
                <th className="px-4 py-3 text-center font-semibold">{copy.colUnlocks}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colStatusAlerts}</th>
                <th className="px-4 py-3 text-end font-semibold">{copy.colInspect}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {copy.emptyLeads}
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => {
                  const flagCount = lead.unreachableFlags?.length ?? 0;
                  const isSosZero =
                    lead.status === 'open' && lead.urgency === 'urgent' && lead.unlockedCount === 0;
                  return (
                    <tr
                      key={lead.id}
                      className={isSosZero || flagCount > 0 ? 'bg-amber-50/35 hover:bg-amber-50/60' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{lead.title}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          #{lead.jobRef} · {lead.creditCost} cr · {lead.createdAtIso.slice(0, 16).replace('T', ' ')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{lead.trade}</div>
                        <div className="text-xs text-slate-500">
                          {lead.city} · {lead.neighborhood}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            lead.urgency === 'urgent' ? 'text-rose-700' : 'text-slate-600'
                          }`}
                        >
                          {lead.urgency === 'urgent' && (
                            <Zap className="w-3 h-3 inline me-1 align-text-bottom" />
                          )}
                          {urgencyLabels[lead.urgency] || lead.urgency}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-bold tabular-nums text-slate-900">
                        {lead.unlockedCount}/{lead.maxUnlocks}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {statusLabels[lead.status] || lead.status}
                        </div>
                        {flagCount > 0 && (
                          <div className="text-xs font-semibold text-amber-700 mt-0.5">
                            <PhoneOff className="w-3 h-3 inline me-1" />
                            {interpolateCopy(copy.unreachableFlagsCount, { v0: flagCount })}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={() => void handleInspectLead(lead)}
                          data-testid={`inspect-lead-${lead.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{copy.openBtn}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lead Inspection Drawer */}
      {selectedLead && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
          onClick={() => setSelectedLeadId(null)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            data-testid="lead-inspection-drawer"
            className="w-full max-w-xl bg-white h-full overflow-y-auto border-s border-slate-200 p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-mono text-emerald-700 font-semibold">
                  #{selectedLead.jobRef} · {selectedLead.trade} · {selectedLead.creditCost} cr
                </div>
                <h2 className="text-base font-bold text-slate-900 mt-1">{selectedLead.title}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedLead.city} ({selectedLead.neighborhood}) ·{' '}
                  {urgencyLabels[selectedLead.urgency] || selectedLead.urgency} · {selectedLead.preferredDate} ({selectedLead.preferredTimeSlot})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLeadId(null)}
                aria-label={copy.closePanelAria}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Description & Photos */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {copy.descPhotosTitle}
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                {selectedLead.description}
              </p>
              {selectedLead.photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {selectedLead.photos.map((url, idx) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block aspect-square rounded-lg overflow-hidden border border-slate-200"
                    >
                      <img
                        src={url}
                        alt={interpolateCopy(copy.clientPhotoAlt, { v0: idx + 1 })}
                        className="w-full h-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Client Contact & OTP Badge (Admin View) */}
            <div className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{copy.clientContactTitle}</span>
                </h3>
                <span
                  className={`text-xs font-semibold flex items-center gap-1 ${
                    selectedLead.clientPhoneVerified ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {selectedLead.clientPhoneVerified ? copy.otpVerified : copy.notVerified}
                </span>
              </div>

              {loadingContact ? (
                <p className="text-xs text-slate-500">{copy.loadingContact}</p>
              ) : selectedContact ? (
                <dl className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div>
                    <dt className="text-slate-500">{copy.nameLabel}</dt>
                    <dd className="font-semibold text-slate-900">{selectedContact.clientName}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{copy.phoneLabel}</dt>
                    <dd className="font-mono font-semibold text-slate-900" dir="ltr">
                      {selectedContact.clientPhone}
                    </dd>
                  </div>
                  {selectedContact.exactAddress && (
                    <div className="col-span-2">
                      <dt className="text-slate-500">{copy.addressLabel}</dt>
                      <dd className="text-slate-800">{selectedContact.exactAddress}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="text-xs text-slate-500">
                  {interpolateCopy(copy.privateContactUnavailable, { v0: selectedLead.id })}
                </p>
              )}
            </div>

            {/* Unlocked Maâlems List */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {interpolateCopy(copy.unlockedMaalemsTitle, {
                  v0: selectedLead.unlockedCount,
                  v1: selectedLead.maxUnlocks,
                })}
              </h3>
              {selectedLead.unlockedBy.length === 0 ? (
                <p className="text-xs text-slate-500">{copy.noUnlocksYet}</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedLead.unlockedBy.map((uid) => {
                    const prov = providerByUid.get(uid);
                    const unlockedAt = selectedLead.unlockedAtByUid?.[uid] || '';
                    const flagged = selectedLead.unreachableFlags?.includes(uid);
                    const refunded = selectedLead.refundedUids?.includes(uid);
                    return (
                      <div key={uid} className="px-3 py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {prov?.fullNameFr || uid}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {unlockedAt ? unlockedAt.slice(0, 16).replace('T', ' ') : copy.timestampUnavailable}
                            {flagged ? copy.flaggedSuffix : ''}
                            {refunded ? copy.refundedSuffix : ''}
                          </div>
                        </div>
                        {refunded ? (
                          <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> {copy.refundedTag}
                          </span>
                        ) : flagged ? (
                          <span className="text-xs font-semibold text-amber-700">{copy.flaggedTag}</span>
                        ) : (
                          <span className="text-xs text-slate-500">{copy.activeTag}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* SOS Dispatch Helper for Urgent 24h with 0 unlocks */}
            {selectedLead.urgency === 'urgent' && selectedLead.unlockedCount === 0 && (
              <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                  <Zap className="w-4 h-4 text-rose-600" />
                  <span>{copy.sosTitle}</span>
                </div>
                {sosCandidateProviders.length === 0 ? (
                  <p className="text-xs text-rose-800">
                    {interpolateCopy(copy.sosEmpty, {
                      v0: selectedLead.trade,
                      v1: selectedLead.city,
                    })}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sosCandidateProviders.map((prov) => {
                      const nudgeUrl = prov.phone
                        ? buildAdminSosNudgeWhatsAppUrl({
                            phone: prov.phone,
                            providerName: prov.fullNameFr,
                            lead: selectedLead,
                          })
                        : null;
                      return (
                        <div
                          key={prov.uid}
                          className="bg-white border border-rose-100 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{prov.fullNameFr}</div>
                            <div className="text-xs text-slate-500">
                              {prov.location.quartier} · {prov.phone || copy.noPhone}
                            </div>
                          </div>
                          {nudgeUrl && (
                            <a
                              href={nudgeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shrink-0"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>{copy.nudgeWhatsappBtn}</span>
                              <ExternalLink className="w-3 h-3 rtl:-scale-x-100" />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Refund Protection Panel */}
            {selectedLead.unlockedBy.length > 0 && selectedLead.status !== 'refunded' && (
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>{copy.refundTitle}</span>
                  </h3>
                  <span className="text-xs font-semibold text-amber-800 tabular-nums">
                    {interpolateCopy(copy.reportsCount, {
                      v0: selectedLead.unreachableFlags?.length ?? 0,
                    })}
                  </span>
                </div>
                <input
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-amber-200 rounded-lg"
                  placeholder={copy.refundReasonPlaceholder}
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    void onRefundLead(selectedLead.id, refundReason).catch(() => undefined);
                  }}
                  data-testid="refund-lead-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{copy.refundBtn}</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
