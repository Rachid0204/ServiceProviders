import React, { useMemo } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { interpolateCopy, uiText } from '../../i18n/uiCopy';
import type { LanguageCode, UserProfileRecord, VettedProvider } from '../../utils/marketplace';
import { useProviderServices } from '../../hooks/useProviderServices';
import { useProviderAvailability } from '../../hooks/useProviderAvailability';
import { useProviderVerification } from '../../hooks/useProviderVerification';
import {
  computeUnifiedProviderOnboarding,
  type UnifiedOnboardingStepId,
  type UnifiedProviderOnboardingSummary,
} from '../../utils/uxHelpers';

export type ProviderActivationTabTarget = UnifiedOnboardingStepId;

interface ProviderActivationChecklistProps {
  uid: string | undefined;
  lang: LanguageCode;
  userProfile?: UserProfileRecord | null;
  ownProvider: VettedProvider | null;
  /** Optional precomputed summary from ProviderDashboard so header & tracker share 1 source of truth. */
  onboarding?: UnifiedProviderOnboardingSummary;
  onSelectTab: (tab: ProviderActivationTabTarget) => void;
}

export const ProviderActivationChecklist: React.FC<ProviderActivationChecklistProps> = ({
  uid,
  lang,
  userProfile = null,
  ownProvider,
  onboarding: providedOnboarding,
  onSelectTab,
}) => {
  const isAr = lang === 'ar';
  // Only fetch internally when rendered standalone without precomputed summary
  const { services } = useProviderServices(providedOnboarding ? undefined : uid, lang);
  const { schedule } = useProviderAvailability(providedOnboarding ? undefined : uid, lang);
  const { kycDoc } = useProviderVerification(providedOnboarding ? undefined : uid, lang);

  const computedOnboarding = useMemo(() => {
    if (providedOnboarding) return providedOnboarding;
    const activeServiceCount = services.filter((s) => s.isActive).length;
    return computeUnifiedProviderOnboarding({
      profile: userProfile,
      ownProvider,
      activeServiceCount,
      hasAvailabilityConfigured: Boolean(schedule.updatedAtIso),
      hasKycSubmission: Boolean(kycDoc),
    });
  }, [providedOnboarding, services, userProfile, ownProvider, schedule.updatedAtIso, kycDoc]);

  const stepLabels: Record<UnifiedOnboardingStepId, string> = useMemo(
    () => ({
      card: uiText(isAr).provider.activationStepCard,
      services: uiText(isAr).provider.activationStepServices,
      calendar: uiText(isAr).provider.activationStepAvailability,
      verification: uiText(isAr).provider.activationStepKyc,
    }),
    [isAr]
  );

  if (computedOnboarding.isComplete) return null;

  return (
    <section
      data-testid="provider-onboarding-checklist"
      aria-label={uiText(isAr).provider.activationChecklistTitle}
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {uiText(isAr).provider.activationChecklistTitle}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {uiText(isAr).provider.activationChecklistSubtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold tabular-nums text-emerald-800">
          <span>
            {interpolateCopy(uiText(isAr).provider.activationProgress, {
              v0: computedOnboarding.completedCount,
            })}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span data-testid="provider-onboarding-percent">
            {interpolateCopy(uiText(isAr).ux.onboardingPercentLabel, {
              v0: computedOnboarding.percent,
            })}
          </span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuenow={computedOnboarding.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"
      >
        <div
          className="h-full bg-emerald-600 rounded-full transition-all duration-300"
          style={{ width: `${computedOnboarding.percent}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {computedOnboarding.steps.map((step) => (
          <button
            key={step.id}
            type="button"
            data-testid={`onboarding-step-${step.id}`}
            onClick={() => onSelectTab(step.id)}
            className={`min-h-[44px] p-3 rounded-xl border text-start flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              step.done
                ? 'bg-emerald-50/50 border-emerald-200 text-emerald-900'
                : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400 hover:bg-slate-50'
            }`}
          >
            {step.done ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Circle className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <span>{stepLabels[step.id]}</span>
          </button>
        ))}
      </div>
    </section>
  );
};
