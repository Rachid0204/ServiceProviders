import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { uiText } from '../../i18n/uiCopy.ts';
import type { LanguageCode, JobPostRecord } from '../../utils/marketplace.ts';
import type { LeadCompletionReviewResult, LeadRecord } from '../../types/wallet.ts';

export interface UnlockedLeadProviderSummary {
  uid: string;
  name: string;
  avatarUrl?: string;
  city?: string;
  category?: string;
  verifiedBadge?: boolean;
  ratingAvg?: number;
  reviewCount?: number;
}

interface UnlockedLeadProvidersStripProps {
  job: JobPostRecord;
  lead?: LeadRecord;
  unlockedProviders: UnlockedLeadProviderSummary[];
  lang: LanguageCode;
  onConfirmCompletion?: (params: {
    leadId: string;
    providerUid: string;
    rating: number;
    comment?: string;
    finalPriceMad?: number;
  }) => Promise<LeadCompletionReviewResult>;
}

export const UnlockedLeadProvidersStrip: React.FC<UnlockedLeadProvidersStripProps> = ({
  job,
  lead,
  unlockedProviders,
  lang,
  onConfirmCompletion,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).client;
  const commonCopy = uiText(isAr).common;

  const [selectedProvider, setSelectedProvider] = useState<UnlockedLeadProviderSummary | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [finalPriceInput, setFinalPriceInput] = useState<string>(
    job.budgetMad && job.budgetMad >= 50 ? String(Math.round(job.budgetMad)) : ''
  );
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<LeadCompletionReviewResult | null>(null);

  const refundedSet = new Set(lead?.refundedUids ?? []);
  const eligibleProviders = unlockedProviders.filter((p) => !refundedSet.has(p.uid));

  const canConfirm =
    Boolean(onConfirmCompletion) &&
    job.status === 'open' &&
    (!lead || lead.status === 'open' || lead.status === 'closed_to_quotes') &&
    !completedResult;

  if (eligibleProviders.length === 0 && !lead?.unlockedCount) {
    return null;
  }

  const handleOpenModal = (provider: UnlockedLeadProviderSummary) => {
    setSelectedProvider(provider);
    setRating(5);
    setFinalPriceInput(job.budgetMad && job.budgetMad >= 50 ? String(Math.round(job.budgetMad)) : '');
    setComment('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider || !onConfirmCompletion) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const parsedPrice = finalPriceInput.trim() ? Number(finalPriceInput.trim()) : undefined;
      const finalPriceMad =
        typeof parsedPrice === 'number' && Number.isFinite(parsedPrice) && parsedPrice >= 50
          ? Math.round(parsedPrice)
          : undefined;
      const res = await onConfirmCompletion({
        leadId: lead?.id || job.id,
        providerUid: selectedProvider.uid,
        rating,
        comment: comment.trim() || undefined,
        finalPriceMad,
      });
      setCompletedResult(res);
      setSelectedProvider(null);
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : copy.hireReviewErrorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-3 border-t border-slate-100 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>{copy.unlockedProvidersHeading}</span>
          </h5>
          <p className="text-xs text-slate-500 mt-0.5">{copy.unlockedProvidersSubtitle}</p>
        </div>
      </div>

      {completedResult && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="font-semibold">{copy.hireReviewSuccessMsg}</span>
        </div>
      )}

      {eligibleProviders.length === 0 ? (
        <p className="text-xs text-slate-500">{copy.unlockedProvidersEmpty}</p>
      ) : (
        <div className="space-y-2">
          {eligibleProviders.map((provider) => {
            const isHired =
              lead?.hiredProviderId === provider.uid ||
              completedResult?.providerUid === provider.uid ||
              job.assignedProviderId === provider.uid;

            return (
              <div
                key={provider.uid}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0">
                    {(provider.name || 'M').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {provider.name}
                      </span>
                      {provider.verifiedBadge && (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                    </div>
                    {typeof provider.ratingAvg === 'number' && provider.ratingAvg > 0 && (
                      <div className="flex items-center gap-1 text-xs text-slate-600">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        <span className="font-semibold tabular-nums">
                          {provider.ratingAvg.toFixed(1)}
                        </span>
                        {typeof provider.reviewCount === 'number' && (
                          <span className="text-slate-400 tabular-nums">
                            ({provider.reviewCount})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {canConfirm && !isHired && (
                  <button
                    type="button"
                    onClick={() => handleOpenModal(provider)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                    <span>{copy.confirmHireReviewBtn}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selectedProvider && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.hireReviewModalTitle}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-slate-900">{copy.hireReviewModalTitle}</h4>
                <p className="text-xs text-slate-600 mt-0.5">{selectedProvider.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProvider(null)}
                aria-label={commonCopy.annuler}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {copy.hireReviewRatingLabel}
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((starValue) => (
                    <button
                      key={starValue}
                      type="button"
                      onClick={() => setRating(starValue)}
                      aria-label={`${copy.hireReviewRatingLabel} ${starValue}/5`}
                      className="p-1.5 rounded-lg hover:bg-amber-50 transition-colors cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          starValue <= rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {copy.hireReviewFinalPriceLabel}
                </label>
                <input
                  type="number"
                  min={50}
                  max={200000}
                  value={finalPriceInput}
                  onChange={(e) => setFinalPriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={copy.hireReviewCommentPlaceholder}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setSelectedProvider(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  {commonCopy.annuler}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {submitting ? copy.hireReviewSubmittingBtn : copy.hireReviewSubmitBtn}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

interface PostLeadFollowUpBannerProps {
  staleOpenCount: number;
  lang: LanguageCode;
  onGoToJobs: () => void;
  onDismiss: () => void;
}

export const PostLeadFollowUpBanner: React.FC<PostLeadFollowUpBannerProps> = ({
  staleOpenCount,
  lang,
  onGoToJobs,
  onDismiss,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).client;

  if (staleOpenCount <= 0) return null;

  return (
    <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
          <Clock className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-amber-950">{copy.postLeadFollowUpTitle}</h3>
          <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
            {copy.postLeadFollowUpBody}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 rounded-lg cursor-pointer"
        >
          {copy.postLeadFollowUpDismiss}
        </button>
        <button
          type="button"
          onClick={onGoToJobs}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
        >
          <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
          <span>{copy.postLeadFollowUpCta}</span>
        </button>
      </div>
    </div>
  );
};
