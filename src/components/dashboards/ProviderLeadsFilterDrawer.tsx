import React from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { uiText } from '../../i18n/uiCopy';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
} from '../../utils/marketplace';
import type { Translations } from '../../i18n/translations';

interface ProviderLeadsFilterDrawerProps {
  lang: LanguageCode;
  t: Translations;
  open: boolean;
  onClose: () => void;
  jobSearch: string;
  setJobSearch: (val: string) => void;
  jobCategoryFilter: ServiceCategory | 'ALL';
  setJobCategoryFilter: (val: ServiceCategory | 'ALL') => void;
  jobCityFilter: MoroccanCity | 'ALL';
  setJobCityFilter: (val: MoroccanCity | 'ALL') => void;
  jobQuartierFilter: string;
  setJobQuartierFilter: (val: string) => void;
  jobUrgencyFilter: JobUrgency | 'ALL';
  setJobUrgencyFilter: (val: JobUrgency | 'ALL') => void;
  jobMinBudget: number;
  setJobMinBudget: (val: number) => void;
  matchingCount: number;
  onResetAll: () => void;
}

export const ProviderLeadsFilterDrawer: React.FC<ProviderLeadsFilterDrawerProps> = ({
  lang,
  t,
  open,
  onClose,
  jobSearch,
  setJobSearch,
  jobCategoryFilter,
  setJobCategoryFilter,
  jobCityFilter,
  setJobCityFilter,
  jobQuartierFilter,
  setJobQuartierFilter,
  jobUrgencyFilter,
  setJobUrgencyFilter,
  jobMinBudget,
  setJobMinBudget,
  matchingCount,
  onResetAll,
}) => {
  if (!open) return null;
  const isAr = lang === 'ar';
  const uxCopy = uiText(isAr).ux;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={uxCopy.leadsFiltersDrawerTitle}
    >
      <div
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-2xs"
        onClick={onClose}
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
            onClick={onClose}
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
            onClick={onResetAll}
            className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            {t.resetFilters}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            {uxCopy.applyFiltersBtn} ({matchingCount})
          </button>
        </div>
      </div>
    </div>
  );
};
