import { uiText, interpolateCopy } from '../../i18n/uiCopy';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Briefcase,
  CheckCircle2,
  MapPin,
  Search,
  Send,
  SlidersHorizontal,
  X,
  Zap,
} from 'lucide-react';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  computeQuotationTotals,
  filterJobPosts,
  formatMadCurrency,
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
import { mapProfileSaveError } from '../../utils/authHelpers';
import {
  countAdvancedProviderLeadFilters,
  createDefaultProviderLeadFilters,
  getJobPostPhotos,
} from '../../utils/uxHelpers';
import { ProviderQuoteComposer } from './ProviderQuoteComposer';
import { ProviderWhatsAppAlertBar } from './ProviderWhatsAppAlertBar';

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
  onToggleWhatsappAlerts,
  onTestWhatsappAlert,
  onMarkLeadAlertOpened,
  onSubmitJobProposal,
  onWithdrawJobProposal,
}) => {
  const isAr = lang === 'ar';
  const uxCopy = uiText(isAr).ux;

  // Smart Default Filtering: automatically pre-filter by artisan's registered trade and city
  const smartDefaults = useMemo(
    () => createDefaultProviderLeadFilters(ownProvider),
    [ownProvider.category, ownProvider.location.city]
  );

  const [jobSearch, setJobSearch] = useState(smartDefaults.searchQuery);
  const [jobCategoryFilter, setJobCategoryFilter] = useState<ServiceCategory | 'ALL'>(
    smartDefaults.category
  );
  const [jobCityFilter, setJobCityFilter] = useState<MoroccanCity | 'ALL'>(smartDefaults.city);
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
    const filtered = filterJobPosts(allOtherOpenJobs, {
      category: jobCategoryFilter,
      city: jobCityFilter,
      quartier: jobQuartierFilter,
      urgency: jobUrgencyFilter,
      minBudgetMad: jobMinBudget > 0 ? jobMinBudget : undefined,
      searchQuery: jobSearch,
    });

    if (!activeHighlightedJobId) return filtered;
    const pinnedJob = allOtherOpenJobs.find((j) => j.id === activeHighlightedJobId);
    if (!pinnedJob) return filtered;
    return [pinnedJob, ...filtered.filter((j) => j.id !== pinnedJob.id)];
  }, [
    allOtherOpenJobs,
    activeHighlightedJobId,
    jobCategoryFilter,
    jobCityFilter,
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
        },
        ownProvider
      ),
    [
      jobSearch,
      jobCategoryFilter,
      jobCityFilter,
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
      jobQuartierFilter ||
      jobUrgencyFilter !== 'ALL' ||
      jobMinBudget > 0
  );

  const clearAllFilters = () => {
    setJobSearch('');
    setJobCategoryFilter('ALL');
    setJobCityFilter('ALL');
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
              onClick={() =>
                setJobCityFilter((prev) =>
                  prev === ownProvider.location.city ? 'ALL' : ownProvider.location.city
                )
              }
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

      {/* Advanced Filters Slide-Over Drawer */}
      {filtersDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={uxCopy.leadsFiltersDrawerTitle}>
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-2xs"
            onClick={() => setFiltersDrawerOpen(false)}
          />
          <div
            data-testid="leads-filters-drawer"
            className="relative z-10 w-full max-w-sm bg-white h-full shadow-xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <SlidersHorizontal className="w-4 h-4 text-emerald-700" />
                <span>{uxCopy.leadsFiltersDrawerTitle}</span>
              </div>
              <button
                type="button"
                aria-label={t.closeBtn}
                onClick={() => setFiltersDrawerOpen(false)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {uxCopy.leadsKeywordLabel}
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                  <input
                    type="search"
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    placeholder={uiText(isAr).provider.motCleTitreRef}
                    className="w-full ps-9 pe-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {uxCopy.leadsCategoryLabel}
                </label>
                <select
                  aria-label={t.filterAllCategories}
                  value={jobCategoryFilter}
                  onChange={(e) => setJobCategoryFilter(e.target.value as ServiceCategory | 'ALL')}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="ALL">{t.filterAllCategories}</option>
                  {SERVICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t.categories[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {uxCopy.leadsCityLabel}
                </label>
                <select
                  aria-label={t.filterAllCities}
                  value={jobCityFilter}
                  onChange={(e) => setJobCityFilter(e.target.value as MoroccanCity | 'ALL')}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="ALL">{t.filterAllCities}</option>
                  {MOROCCAN_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {t.cities[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {uxCopy.leadsQuartierLabel}
                </label>
                <input
                  type="text"
                  value={jobQuartierFilter}
                  onChange={(e) => setJobQuartierFilter(e.target.value)}
                  placeholder={t.quartierFilterPlaceholder}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {uxCopy.leadsUrgencyLabel}
                </label>
                <select
                  aria-label={uiText(isAr).provider.urgence}
                  value={jobUrgencyFilter}
                  onChange={(e) => setJobUrgencyFilter(e.target.value as JobUrgency | 'ALL')}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="ALL">{uiText(isAr).provider.toutesUrgences}</option>
                  <option value="urgent">{uiText(isAr).provider.urgent24h}</option>
                  <option value="this_week">{uiText(isAr).provider.cetteSemaine}</option>
                  <option value="flexible">{uiText(isAr).provider.flexible}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {uxCopy.leadsMinBudgetLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={jobMinBudget || ''}
                  onChange={(e) => setJobMinBudget(Number(e.target.value) || 0)}
                  placeholder={uiText(isAr).provider.minDh}
                  aria-label={uiText(isAr).provider.budgetMinimumDh}
                  className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex items-center gap-2.5 bg-slate-50">
              <button
                type="button"
                onClick={clearAllFilters}
                className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                {t.resetFilters}
              </button>
              <button
                type="button"
                onClick={() => setFiltersDrawerOpen(false)}
                className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {uxCopy.applyFiltersBtn} ({availableClientJobs.length})
              </button>
            </div>
          </div>
        </div>
      )}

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

            return (
              <div
                key={job.id}
                data-testid={`lead-card-${job.id}`}
                className={`bg-white rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs transition-shadow ${
                  isDeepLinked
                    ? 'border-2 border-emerald-600 ring-2 ring-emerald-200/80'
                    : 'border border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  {isDeepLinked && (
                    <div
                      data-testid="whatsapp-deeplink-lead-banner"
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900"
                    >
                      <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>{uxCopy.whatsappAlertsDeepLinkBanner}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                        {t.categories[job.category]}
                      </span>
                      {job.urgency === 'urgent' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          <Zap className="w-3 h-3" />
                          <span>{uiText(isAr).provider.urgent24h2}</span>
                        </span>
                      )}
                      <span className="font-mono-tabular text-slate-400">#{job.jobRef}</span>
                    </div>
                    <span className="text-base font-bold tabular-nums text-emerald-700">
                      {formatMadCurrency(job.budgetMad, lang)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900">{job.title}</h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-amber-600" />
                        <span>
                          {t.cities[job.city]} · {job.neighborhood}
                        </span>
                      </span>
                      <span>·</span>
                      <span className="font-mono-tabular">
                        {job.preferredDate} ({job.preferredTimeSlot})
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{job.description}</p>

                  {(() => {
                    const photos = getJobPostPhotos(job);
                    if (photos.length === 0) return null;
                    return (
                      <div
                        data-testid={`lead-photos-${job.id}`}
                        className={`grid gap-2 ${
                          photos.length === 1
                            ? 'grid-cols-1'
                            : photos.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-3'
                        }`}
                      >
                        {photos.map((photoUrl, idx) => (
                          <a
                            key={`${photoUrl}-${idx}`}
                            href={photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-xl overflow-hidden border border-slate-200 bg-slate-50 hover:opacity-95 transition-opacity"
                          >
                            <img
                              src={photoUrl}
                              alt={`${job.title} (${idx + 1})`}
                              className={`w-full object-cover ${
                                photos.length === 1 ? 'h-40' : 'h-28'
                              }`}
                            />
                          </a>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      {uiText(isAr).provider.client}{' '}
                      <strong className="text-slate-900">{job.clientName.split(' ')[0]}</strong> ·{' '}
                      {job.proposalCount} {uiText(isAr).provider.devisDejaEnvoyes}
                    </span>

                    {existingProposal && existingProposal.status !== 'withdrawn' && !isQuoting ? (
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {interpolateCopy(uiText(isAr).provider.devisEnvoye, { v0: formatMadCurrency(existingProposal.proposedPriceMad, lang) })}
                          </span>
                        </span>
                        {existingProposal.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenQuoteComposer(job, existingProposal)}
                              className="text-emerald-700 hover:underline font-medium cursor-pointer"
                            >
                              {uiText(isAr).provider.modifier}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void onWithdrawJobProposal(job.id);
                              }}
                              className="text-rose-700 hover:underline font-medium cursor-pointer"
                            >
                              {uiText(isAr).provider.retirer}
                            </button>
                          </>
                        )}
                      </div>
                    ) : !isQuoting ? (
                      <button
                        type="button"
                        onClick={() => handleOpenQuoteComposer(job, existingProposal)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {existingProposal?.status === 'withdrawn'
                            ? uiText(isAr).provider.modifierRenvoyerUnDevis
                            : uiText(isAr).provider.proposerUnDevis}
                        </span>
                      </button>
                    ) : null}
                  </div>

                  {isQuoting && (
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
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
