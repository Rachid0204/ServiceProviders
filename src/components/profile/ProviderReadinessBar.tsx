import React from 'react';
import { CheckCircle2, Circle, ArrowRight, ArrowLeft } from 'lucide-react';
import type { LanguageCode, UserProfileRecord, VettedProvider } from '../../utils/marketplace';
import type { UserProfileTabId } from '../../utils/profileLogic';
import { computeProviderReadiness } from '../../utils/uxHelpers';
import { uiText } from '../../i18n/uiCopy';

interface ProviderReadinessBarProps {
  lang: LanguageCode;
  currentProfile: UserProfileRecord | null;
  ownProvider: VettedProvider | null;
  onSelectTab: (tab: UserProfileTabId) => void;
}

export const ProviderReadinessBar: React.FC<ProviderReadinessBarProps> = ({
  lang,
  currentProfile,
  ownProvider,
  onSelectTab,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).ux;
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const readiness = computeProviderReadiness(currentProfile, ownProvider);

  const labelMap = {
    profile: copy.readinessStepProfile,
    rates: copy.readinessStepRates,
    skills: copy.readinessStepSkills,
    cin: copy.readinessStepCin,
  } as const;

  return (
    <section
      aria-label={copy.readinessTitle}
      data-testid="provider-readiness-bar"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{copy.readinessTitle}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {readiness.isComplete ? copy.readinessCompleteLabel : copy.readinessIncompleteHint}
          </p>
        </div>
        <span className="text-xs font-bold tabular-nums text-emerald-700">
          {readiness.completedCount}/{readiness.totalCount} · {readiness.percent}%
        </span>
      </div>

      {/* Hairline progress meter */}
      <div
        role="progressbar"
        aria-valuenow={readiness.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={copy.readinessTitle}
        className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"
      >
        <div
          className="h-full bg-emerald-700 transition-all duration-200"
          style={{ width: `${readiness.percent}%` }}
        />
      </div>

      {/* 4 actionable checklist items */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
        {readiness.items.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`readiness-item-${item.id}`}
            onClick={() => onSelectTab(item.targetTab)}
            className={`flex items-center justify-between gap-2 px-3 py-2 min-h-[40px] rounded-lg border text-start text-xs transition-colors cursor-pointer ${
              item.completed
                ? 'bg-emerald-50/50 border-emerald-200/80 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-emerald-300'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              {item.completed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <Circle className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className="truncate font-medium">{labelMap[item.id]}</span>
            </span>
            {!item.completed && <ArrowIcon className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
          </button>
        ))}
      </div>
    </section>
  );
};
