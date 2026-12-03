import { uiText, interpolateCopy } from '../../i18n/uiCopy';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Coins,
  MapPin,
  Radar,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import {
  computeQuotationTotals,
  filterJobPosts,
  getDefaultQuoteValidUntilIso,
  validateJobProposalInput,
  type JobPostRecord,
  type JobProposalRecord,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
  type VettedProvider,
} from '../../utils/marketplace';
import type { Translations } from '../../i18n/translations';
import type { SubmitProposalPayload } from '../../hooks/useJobPosts';
import type { TestWhatsAppAlertResult } from '../../hooks/useLeadAlerts';
import type { LeadAlertRecord } from '../../utils/whatsappLeadAlerts';
import type { LeadPrivateContact, LeadRecord } from '../../types/wallet';
import { mapProfileSaveError } from '../../utils/authHelpers';
import {
  evaluateProviderServiceZoneMatch,
  hasConfiguredServiceZones,
  sanitizeServiceNeighborhoods,
  sanitizeServiceRadiusKm,
} from '../../utils/serviceZones';
import {
  countAdvancedProviderLeadFilters,
  createDefaultProviderLeadFilters,
} from '../../utils/uxHelpers';
import { ProviderLeadsFilterDrawer } from './ProviderLeadsFilterDrawer';
import { ProviderQuoteComposer } from './ProviderQuoteComposer';
import { ProviderWhatsAppAlertBar } from './ProviderWhatsAppAlertBar';
import { MaskedLeadCard } from '../wallet/MaskedLeadCard';

interface ProviderLeadsTabProps {
  lang: LanguageCode;
  t: Translations;
  currentUid: string;
  ownProvider: VettedProvider;
  openJobPosts: JobPostRecord[];
  myProposalsByJobId: Record<string, JobProposalRecord>;
  highlightedJobId?: string | null;
  autoOpenQuote?: boolean;
  leadAlerts?: LeadAlertRecord[];
  walletBalance?: number;
  leadsById?: Record<string, LeadRecord>;
  unlockedContactsByLeadId?: Record<string, LeadPrivateContact>;
  onUnlockLead?: (leadId: string) => Promise<unknown>;
  onFlagLeadUnreachable?: (leadId: string) => Promise<unknown>;
  onGoToWallet?: () => void;
  onGoToVerification?: () => void;
  onToggleWhatsappAlerts?: (provider: VettedProvider) => Promise<void> | void;
  onTestWhatsappAlert?: (provider: VettedProvider) => Promise<TestWhatsAppAlertResult>;
  onMarkLeadAlertOpened?: (jobId: string) => void;
  onSubmitJobProposal: (job: JobPostRecord, payload: SubmitProposalPayload) => Promise<void>;
  onWithdrawJobProposal: (jobId: string) => Promise<void>;
}

export const ProviderLeadsTab: React.FC<ProviderLeadsTabProps> = ({
  lang,
  t,
  currentUid,
  ownProvider,
  openJobPosts,
  myProposalsByJobId,
  highlightedJobId = null,
  autoOpenQuote = false,
  leadAlerts = [],
  walletBalance = 0,
  leadsById = {},
  unlockedContactsByLeadId = {},
  onUnlockLead,
  onFlagLeadUnreachable,
  onGoToWallet,
  onGoToVerification,
  onToggleWhatsappAlerts,
  onTestWhatsappAlert,
  onMarkLeadAlertOpened,
  onSubmitJobProposal,
  onWithdrawJobProposal,
}) => {
  const isAr = lang === 'ar';
  const uxCopy = uiText(isAr).ux;
  const walletCopy = uiText(isAr).wallet;

  // Smart Default Filtering: automatically pre-filter by artisan's registered trade, city, and service zones
  const hasZonesConfigured = useMemo(
    () => hasConfiguredServiceZones(ownProvider),
    [ownProvider.serviceNeighborhoods, ownProvider.serviceRadiusKm]
  );
  const configuredZonesCount = useMemo(
    () => sanitizeServiceNeighborhoods(ownProvider.serviceNeighborhoods).length,
    [ownProvider.serviceNeighborhoods]
  );
  const configuredRadiusKm = useMemo(
    () => sanitizeServiceRadiusKm(ownProvider.serviceRadiusKm),
    [ownProvider.serviceRadiusKm]
  );

  const smartDefaults = useMemo(
    () => createDefaultProviderLeadFilters(ownProvider),
    [
      ownProvider.category,
      ownProvider.location.city,
      ownProvider.serviceNeighborhoods,
      ownProvider.serviceRadiusKm,
    ]
  );

  const [jobSearch, setJobSearch] = useState(smartDefaults.searchQuery);
  const [jobCategoryFilter, setJobCategoryFilter] = useState<ServiceCategory | 'ALL'>(
    smartDefaults.category
  );
  const [jobCityFilter, setJobCityFilter] = useState<MoroccanCity | 'ALL'>(smartDefaults.city);
  const [jobZoneOnly, setJobZoneOnly] = useState<boolean>(Boolean(smartDefaults.zoneOnly));
  const [jobQuartierFilter, setJobQuartierFilter] = useState(smartDefaults.quartier);
  const [jobUrgencyFilter, setJobUrgencyFilter] = useState<JobUrgency | 'ALL'>(
    smartDefaults.urgency
  );
  const [jobMinBudget, setJobMinBudget] = useState<number>(smartDefaults.minBudgetMad);
  const [filtersDrawerOpen, setFiltersDrawerOpen] = useState(false);

  // Close drawer on Escape
  useEffect(() => {
    if (!filtersDrawerOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltersDrawerOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [filtersDrawerOpen]);

  const [quotingJobId, setQuotingJobId] = useState<string | null>(null);
  const [quoteLaborMad, setQuoteLaborMad] = useState<number>(200);
  const [quoteMaterialsMad, setQuoteMaterialsMad] = useState<number>(0);
  const [quoteValidUntil, setQuoteValidUntil] = useState<string>(() =>
    getDefaultQuoteValidUntilIso(7)
  );
  const [quoteWarranty, setQuoteWarranty] = useState('');
  const [quoteDuration, setQuoteDuration] = useState('');
  const [quoteMessage, setQuoteMessage] = useState('');
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});
  const [quoteSubmitError, setQuoteSubmitError] = useState<string | null>(null);
  const [isSendingQuote, setIsSendingQuote] = useState(false);

  const [activeHighlightedJobId, setActiveHighlightedJobId] = useState<string | null>(
    highlightedJobId
  );
  const autoOpenedJobRef = useRef<string | null>(null);
  const markedOpenedJobIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (highlightedJobId) {
      setActiveHighlightedJobId(highlightedJobId);
    }
  }, [highlightedJobId]);

  const allOtherOpenJobs = useMemo(
    () => openJobPosts.filter((j) => j.clientId !== currentUid),
    [currentUid, openJobPosts]
  );

  const openJobIdsSet = useMemo(
    () => new Set(allOtherOpenJobs.map((j) => j.id)),
    [allOtherOpenJobs]
  );

  const availableClientJobs = useMemo(() => {
    const baseFiltered = filterJobPosts(allOtherOpenJobs, {
      category: jobCategoryFilter,
      city: jobCityFilter,
      quartier: jobQuartierFilter,
      urgency: jobUrgencyFilter,
      minBudgetMad: jobMinBudget > 0 ? jobMinBudget : undefined,
      searchQuery: jobSearch,
    });

    const filtered =
      jobZoneOnly && hasZonesConfigured
        ? baseFiltered.filter(
            (j) => evaluateProviderServiceZoneMatch(ownProvider, j.city, j.neighborhood).matches
          )
        : baseFiltered;

    if (!activeHighlightedJobId) return filtered;
    const pinnedJob = allOtherOpenJobs.find((j) => j.id === activeHighlightedJobId);
    if (!pinnedJob) return filtered;
    return [pinnedJob, ...filtered.filter((j) => j.id !== pinnedJob.id)];
  }, [
    allOtherOpenJobs,
    activeHighlightedJobId,
    jobCategoryFilter,
    jobCityFilter,
    jobZoneOnly,
    hasZonesConfigured,
    ownProvider,
    jobQuartierFilter,
    jobUrgencyFilter,
    jobMinBudget,
    jobSearch,
  ]);

  const advancedFilterCount = useMemo(
    () =>
      countAdvancedProviderLeadFilters(
        {
          searchQuery: jobSearch,
          category: jobCategoryFilter,
          city: jobCityFilter,
          quartier: jobQuartierFilter,
          urgency: jobUrgencyFilter,
          minBudgetMad: jobMinBudget,
          zoneOnly: jobZoneOnly,
        },
        ownProvider
      ),
    [
      jobSearch,
      jobCategoryFilter,
      jobCityFilter,
      jobZoneOnly,
      jobQuartierFilter,
      jobUrgencyFilter,
      jobMinBudget,
      ownProvider,
    ]
  );

  const hasAnyFilter = Boolean(
    jobSearch ||
      jobCategoryFilter !== 'ALL' ||
      jobCityFilter !== 'ALL' ||
      (jobZoneOnly && hasZonesConfigured) ||
      jobQuartierFilter ||
      jobUrgencyFilter !== 'ALL' ||
      jobMinBudget > 0
  );

  const clearAllFilters = () => {
    setJobSearch('');
    setJobCategoryFilter('ALL');
    setJobCityFilter('ALL');
    setJobZoneOnly(false);
    setJobQuartierFilter('');
    setJobUrgencyFilter('ALL');
    setJobMinBudget(0);
  };

  const handleOpenQuoteComposer = (job: JobPostRecord, existing?: JobProposalRecord) => {
    setQuotingJobId(job.id);
    if (existing) {
      setQuoteLaborMad(
        typeof existing.laborCostMad === 'number'
          ? existing.laborCostMad
          : existing.proposedPriceMad
      );
      setQuoteMaterialsMad(
        typeof existing.materialsCostMad === 'number' ? existing.materialsCostMad : 0
      );
      setQuoteValidUntil(existing.validUntilIso || getDefaultQuoteValidUntilIso(7));
      setQuoteWarranty(
        existing.warrantyNote ||
          (uiText(isAr).provider.garantie30JoursMainDUvre)
      );
      setQuoteDuration(existing.estimatedDuration);
      setQuoteMessage(existing.message);
    } else {
      setQuoteLaborMad(job.budgetMad);
      setQuoteMaterialsMad(0);
      setQuoteValidUntil(getDefaultQuoteValidUntilIso(7));
      setQuoteWarranty(
        uiText(isAr).provider.garantie30JoursMainDUvre
      );
      setQuoteDuration(uiText(isAr).provider.disponibleSous24h2h);
      setQuoteMessage('');
    }
    setQuoteErrors({});
    setQuoteSubmitError(null);
  };

  // Auto-open quote composer and mark lead alert opened when arriving via WhatsApp direct link (?jobId=...&quote=1)
  useEffect(() => {
    if (!activeHighlightedJobId) return;
    const targetJob = allOtherOpenJobs.find((j) => j.id === activeHighlightedJobId);
    if (!targetJob) return;

    if (!markedOpenedJobIdsRef.current.has(activeHighlightedJobId)) {
      markedOpenedJobIdsRef.current.add(activeHighlightedJobId);
      onMarkLeadAlertOpened?.(activeHighlightedJobId);
    }

    if (autoOpenQuote && autoOpenedJobRef.current !== activeHighlightedJobId) {
      autoOpenedJobRef.current = activeHighlightedJobId;
      handleOpenQuoteComposer(targetJob, myProposalsByJobId[targetJob.id]);
    }
  }, [activeHighlightedJobId, autoOpenQuote, allOtherOpenJobs, myProposalsByJobId, onMarkLeadAlertOpened]);

  const handleJumpToLeadFromAlert = (jobId: string) => {
    setActiveHighlightedJobId(jobId);
    const targetJob = allOtherOpenJobs.find((j) => j.id === jobId);
    if (targetJob) {
      handleOpenQuoteComposer(targetJob, myProposalsByJobId[targetJob.id]);
    }
    if (!markedOpenedJobIdsRef.current.has(jobId)) {
      markedOpenedJobIdsRef.current.add(jobId);
      onMarkLeadAlertOpened?.(jobId);
    }
  };

  const handleSendQuote = async (e: React.FormEvent, job: JobPostRecord) => {
    e.preventDefault();
    setQuoteSubmitError(null);
    const totals = computeQuotationTotals(quoteLaborMad, quoteMaterialsMad);
    const check = validateJobProposalInput(
      {
        proposedPriceMad: totals.totalMad,
        estimatedDuration: quoteDuration,
        message: quoteMessage,
      },
      lang
    );
    if (!check.valid) {
      setQuoteErrors(check.errors as Record<string, string>);
      return;
    }
    setQuoteErrors({});
    setIsSendingQuote(true);
    try {
      await onSubmitJobProposal(job, {
        proposedPriceMad: totals.totalMad,
        laborCostMad: totals.laborCostMad,
        materialsCostMad: totals.materialsCostMad,
        validUntilIso: quoteValidUntil || getDefaultQuoteValidUntilIso(7),
        warrantyNote: quoteWarranty.trim() || undefined,
        estimatedDuration: quoteDuration.trim(),
        message: quoteMessage.trim(),
      });
      setQuotingJobId(null);
      setQuoteMessage('');
    } catch (err) {
      setQuoteSubmitError(mapProfileSaveError(err, lang));
    } finally {
      setIsSendingQuote(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Automated WhatsApp Neighborhood Lead-Alert Loop Control & Inbox */}
      <ProviderWhatsAppAlertBar
        lang={lang}
        t={t}
        ownProvider={ownProvider}
        leadAlerts={leadAlerts}
        openJobIds={openJobIdsSet}
        onToggleWhatsappAlerts={onToggleWhatsappAlerts}
        onTestWhatsappAlert={onTestWhatsappAlert}
        onJumpToLead={handleJumpToLeadFromAlert}
      />

      {/* Compact Smart Default Filter Bar: 3 Quick-Toggle Chips + Single Filtres Drawer Button */}
      <div
        data-testid="leads-smart-filter-bar"
        className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="lead-chip-category"
              aria-pressed={jobCategoryFilter === ownProvider.category}
              onClick={() =>
                setJobCategoryFilter((prev) =>
                  prev === ownProvider.category ? 'ALL' : ownProvider.category
                )
              }
              className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                jobCategoryFilter === ownProvider.category
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {interpolateCopy(uiText(isAr).provider.monMetier, {
                v0: t.categories[ownProvider.category],
              })}
            </button>
            <button
              type="button"
              data-testid="lead-chip-city"
              aria-pressed={jobCityFilter === ownProvider.location.city}
              onClick={() => {
                if (jobCityFilter === ownProvider.location.city) {
                  setJobCityFilter('ALL');
                  setJobZoneOnly(false);
                } else {
                  setJobCityFilter(ownProvider.location.city);
                }
              }}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                jobCityFilter === ownProvider.location.city
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {interpolateCopy(uiText(isAr).provider.maVille, {
                v0: t.cities[ownProvider.location.city],
              })}
            </button>
            {hasZonesConfigured && (
              <button
                type="button"
                data-testid="lead-chip-zone"
                aria-pressed={jobZoneOnly}
                onClick={() => {
                  const nextZoneOnly = !jobZoneOnly;
                  setJobZoneOnly(nextZoneOnly);
                  if (nextZoneOnly) {
                    setJobCityFilter(ownProvider.location.city);
                  }
                }}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                  jobZoneOnly
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                <span>
                  {configuredZonesCount > 0
                    ? interpolateCopy(uxCopy.leadChipMyZone, {
                        v0: interpolateCopy(uxCopy.serviceZonesCounter, {
                          v0: configuredZonesCount,
                          v1: 5,
                        }),
                      })
                    : interpolateCopy(uxCopy.leadChipMyZoneRadius, {
                        v0: configuredRadiusKm ?? 8,
                      })}
                </span>
              </button>
            )}
            <button
              type="button"
              data-testid="lead-chip-urgent"
              aria-pressed={jobUrgencyFilter === 'urgent'}
              onClick={() =>
                setJobUrgencyFilter((prev) => (prev === 'urgent' ? 'ALL' : 'urgent'))
              }
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                jobUrgencyFilter === 'urgent'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50/70 text-rose-700 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{uiText(isAr).provider.urgent24h2}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="leads-filters-drawer-btn"
            aria-expanded={filtersDrawerOpen}
            onClick={() => setFiltersDrawerOpen(true)}
            className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              advancedFilterCount > 0
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{uxCopy.filtersBtn}</span>
            {advancedFilterCount > 0 && (
              <span
                data-testid="leads-advanced-filter-badge"
                className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums"
              >
                {advancedFilterCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              <strong className="text-slate-900 tabular-nums">{availableClientJobs.length}</strong>{' '}
              {uiText(isAr).provider.offreSClientOuverteSAux}
            </span>
            {jobCategoryFilter === ownProvider.category &&
              jobCityFilter === ownProvider.location.city &&
              advancedFilterCount === 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-500">{uxCopy.leadsAutoFilteredHint}</span>
                </>
              )}
          </div>
          <div className="flex items-center gap-3">
            {onGoToWallet && (
              <button
                type="button"
                data-testid="leads-wallet-balance-pill"
                onClick={onGoToWallet}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 font-bold tabular-nums hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span>{interpolateCopy(walletCopy.leadWalletBalancePill, { v0: walletBalance })}</span>
              </button>
            )}
            {hasAnyFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-emerald-700 font-semibold hover:underline cursor-pointer"
              >
                {uxCopy.leadsShowAllOffersBtn}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Advanced Filters Slide-Over Drawer */}
      <ProviderLeadsFilterDrawer
        lang={lang}
        t={t}
        open={filtersDrawerOpen}
        onClose={() => setFiltersDrawerOpen(false)}
        jobSearch={jobSearch}
        setJobSearch={setJobSearch}
        jobCategoryFilter={jobCategoryFilter}
        setJobCategoryFilter={setJobCategoryFilter}
        jobCityFilter={jobCityFilter}
        setJobCityFilter={(nextCity) => {
          setJobCityFilter(nextCity);
          if (nextCity !== ownProvider.location.city) {
            setJobZoneOnly(false);
          }
        }}
        jobQuartierFilter={jobQuartierFilter}
        setJobQuartierFilter={setJobQuartierFilter}
        jobUrgencyFilter={jobUrgencyFilter}
        setJobUrgencyFilter={setJobUrgencyFilter}
        jobMinBudget={jobMinBudget}
        setJobMinBudget={setJobMinBudget}
        matchingCount={availableClientJobs.length}
        onResetAll={clearAllFilters}
      />

      {/* Open Job Cards List */}
      {availableClientJobs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Briefcase className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">
            {uiText(isAr).provider.aucuneOffreClientNeCorrespondA}
          </h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            {uiText(isAr).provider.essayezDElargirVosFiltresToutes}
          </p>
          {hasAnyFilter && allOtherOpenJobs.length > 0 && (
            <button
              type="button"
              data-testid="leads-show-all-btn"
              onClick={clearAllFilters}
              className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
            >
              {uxCopy.leadsShowAllOffersBtn} ({allOtherOpenJobs.length})
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {availableClientJobs.map((job) => {
            const existingProposal = myProposalsByJobId[job.id];
            const isQuoting = quotingJobId === job.id;
            const isDeepLinked = activeHighlightedJobId === job.id;
            const zoneEval = evaluateProviderServiceZoneMatch(ownProvider, job.city, job.neighborhood);

            return (
              <MaskedLeadCard
                key={job.id}
                lang={lang}
                t={t}
                currentUid={currentUid}
                job={job}
                leadMeta={leadsById[job.id]}
                unlockedContact={unlockedContactsByLeadId[job.id]}
                existingProposal={existingProposal}
                isDeepLinked={isDeepLinked}
                hasZonesConfigured={hasZonesConfigured}
                zoneEval={zoneEval}
                walletBalance={walletBalance}
                isCinVerified={Boolean(ownProvider.verifiedBadge || ownProvider.cinVerified)}
                isQuoting={isQuoting}
                onUnlockLead={async (leadId) => {
                  if (onUnlockLead) {
                    await onUnlockLead(leadId);
                  }
                }}
                onFlagUnreachable={async (leadId) => {
                  if (onFlagLeadUnreachable) {
                    await onFlagLeadUnreachable(leadId);
                  }
                }}
                onGoToWallet={onGoToWallet}
                onGoToVerification={onGoToVerification}
                onOpenQuoteComposer={() => handleOpenQuoteComposer(job, existingProposal)}
                onWithdrawProposal={() => {
                  void onWithdrawJobProposal(job.id);
                }}
                quoteComposerNode={
                  isQuoting ? (
                    <ProviderQuoteComposer
                      lang={lang}
                      t={t}
                      quoteLaborMad={quoteLaborMad}
                      setQuoteLaborMad={setQuoteLaborMad}
                      quoteMaterialsMad={quoteMaterialsMad}
                      setQuoteMaterialsMad={setQuoteMaterialsMad}
                      quoteValidUntil={quoteValidUntil}
                      setQuoteValidUntil={setQuoteValidUntil}
                      quoteWarranty={quoteWarranty}
                      setQuoteWarranty={setQuoteWarranty}
                      quoteDuration={quoteDuration}
                      setQuoteDuration={setQuoteDuration}
                      quoteMessage={quoteMessage}
                      setQuoteMessage={setQuoteMessage}
                      quoteErrors={quoteErrors}
                      quoteSubmitError={quoteSubmitError}
                      isSendingQuote={isSendingQuote}
                      onCancel={() => setQuotingJobId(null)}
                      onSubmit={(e) => {
                        void handleSendQuote(e, job);
                      }}
                    />
                  ) : null
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
