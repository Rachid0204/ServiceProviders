import React, { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Circle, Clock } from 'lucide-react';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type { LanguageCode, UserProfileRecord, VettedProvider } from '../../utils/marketplace.ts';
import { useProviderServices } from '../../hooks/useProviderServices.ts';
import { useProviderAvailability } from '../../hooks/useProviderAvailability.ts';
import { useProviderVerification } from '../../hooks/useProviderVerification.ts';
import {
  computeUnifiedProviderOnboarding,
  type UnifiedOnboardingStepId,
  type UnifiedProviderOnboardingSummary,
} from '../../utils/uxHelpers.ts';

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
      kycDoc,
    });
  }, [providedOnboarding, services, userProfile, ownProvider, schedule.updatedAtIso, kycDoc]);

  const verificationState = computedOnboarding.verificationState;

  const stepLabels: Record<UnifiedOnboardingStepId, string> = useMemo(() => {
    const provCopy = uiText(isAr).provider;
    const verificationLabel =
      verificationState === 'verified'
        ? provCopy.identiteVerifieeBadgeCinActif
        : verificationState === 'pending_review'
        ? provCopy.cinEnCoursDeVerification
        : verificationState === 'rejected'
        ? provCopy.resoumettreMaCin
        : provCopy.activationStepKyc;
    return {
      card: provCopy.activationStepCard,
      services: provCopy.activationStepServices,
      calendar: provCopy.activationStepAvailability,
      verification: verificationLabel,
    };
  }, [isAr, verificationState]);

  // Never hide checklist unless truly complete AND CIN is verified (never auto-hide rejected providers)
  if (computedOnboarding.isComplete && verificationState === 'verified') return null;

  return (
    <section
      data-testid="provider-onboarding-checklist"
      data-cin-state={verificationState}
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

      {verificationState === 'rejected' && (
        <div
          role="alert"
          data-testid="checklist-cin-rejected-banner"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-rose-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">{uiText(isAr).provider.dossierRefuseResoumissionRequise}</span>
              {computedOnboarding.cinRejectionReason && (
                <p className="text-rose-800 mt-0.5">{computedOnboarding.cinRejectionReason}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            data-testid="checklist-resubmit-cin-cta"
            onClick={() => onSelectTab('verification')}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {uiText(isAr).provider.resoumettreMaCin}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {computedOnboarding.steps.map((step) => {
          const isVerificationPending =
            step.id === 'verification' && verificationState === 'pending_review';
          const isVerificationRejected =
            step.id === 'verification' && verificationState === 'rejected';

          const toneClass = step.done
            ? 'bg-emerald-50/50 border-emerald-200 text-emerald-900'
            : isVerificationRejected
            ? 'bg-rose-50/70 border-rose-300 text-rose-900 hover:border-rose-400 hover:bg-rose-50'
            : isVerificationPending
            ? 'bg-amber-50/60 border-amber-200 text-amber-900 hover:border-amber-300'
            : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400 hover:bg-slate-50';

          return (
            <button
              key={step.id}
              type="button"
              data-testid={`onboarding-step-${step.id}`}
              onClick={() => onSelectTab(step.id)}
              className={`min-h-[44px] p-3 rounded-xl border text-start flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${toneClass}`}
            >
              {step.done ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : isVerificationRejected ? (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              ) : isVerificationPending ? (
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <Circle className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span>{stepLabels[step.id]}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
