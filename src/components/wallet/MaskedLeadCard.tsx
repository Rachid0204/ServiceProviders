import React, { useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CheckCircle2,
  Coins,
  Flag,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  Unlock,
  Users,
  Zap,
} from 'lucide-react';
import {
  MAX_LEAD_UNLOCKS,
  computeLeadCreditCost,
  isUnreachableFlagWindowOpen,
  normalizeWhatsAppDigits,
} from '../../config/pricing.ts';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type { Translations } from '../../i18n/translations.ts';
import type { LeadPrivateContact, LeadRecord } from '../../types/wallet.ts';
import {
  formatMadCurrency,
  type JobPostRecord,
  type JobProposalRecord,
  type LanguageCode,
} from '../../utils/marketplace.ts';
import { getJobPostPhotos } from '../../utils/uxHelpers.ts';
import type { ServiceZoneMatchResult } from '../../utils/serviceZones.ts';

interface MaskedLeadCardProps {
  lang: LanguageCode;
  t: Translations;
  currentUid: string;
  job: JobPostRecord;
  leadMeta?: LeadRecord;
  unlockedContact?: LeadPrivateContact;
  existingProposal?: JobProposalRecord;
  isDeepLinked: boolean;
  isSosExpress?: boolean;
  hasZonesConfigured: boolean;
  zoneEval: ServiceZoneMatchResult;
  walletBalance: number;
  isCinVerified: boolean;
  isQuoting: boolean;
  onUnlockLead: (leadId: string) => Promise<unknown>;
  onFlagUnreachable: (leadId: string) => Promise<unknown>;
  onGoToWallet?: () => void;
  onGoToVerification?: () => void;
  onOpenQuoteComposer: () => void;
  onWithdrawProposal: () => void;
  quoteComposerNode?: React.ReactNode;
}

export const MaskedLeadCard: React.FC<MaskedLeadCardProps> = ({
  lang,
  t,
  currentUid,
  job,
  leadMeta,
  unlockedContact,
  existingProposal,
  isDeepLinked,
  isSosExpress = false,
  hasZonesConfigured,
  zoneEval,
  walletBalance,
  isCinVerified,
  isQuoting,
  onUnlockLead,
  onFlagUnreachable,
  onGoToWallet,
  onGoToVerification,
  onOpenQuoteComposer,
  onWithdrawProposal,
  quoteComposerNode,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).wallet;
  const uxCopy = uiText(isAr).ux;
  const providerCopy = uiText(isAr).provider;
  const sosCopy = uiText(isAr).sosExpress;
  const common = uiText(isAr).common;

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [isFlagging, setIsFlagging] = useState(false);
  const [flagNotice, setFlagNotice] = useState<string | null>(null);

  const creditCost =
    leadMeta?.creditCost ??
    computeLeadCreditCost({ budgetMad: job.budgetMad, urgency: job.urgency });
  const maxUnlocks = leadMeta?.maxUnlocks ?? MAX_LEAD_UNLOCKS;
  const unlockedBy = leadMeta?.unlockedBy ?? [];
  const unlockedCount = Math.max(
    leadMeta?.unlockedCount ?? unlockedBy.length,
    job.proposalCount ?? 0
  );
  const remainingSlots = Math.max(0, maxUnlocks - unlockedCount);

  // If the artisan already unlocked this lead (or already submitted a legacy proposal), treat as unlocked
  const isUnlocked =
    unlockedBy.includes(currentUid) || Boolean(unlockedContact) || Boolean(existingProposal);
  const isFullOrClosed =
    !isUnlocked &&
    (leadMeta?.status === 'closed_to_quotes' ||
      remainingSlots === 0 ||
      (job.proposalCount ?? 0) >= maxUnlocks);
  const isRefunded = Boolean(leadMeta?.refundedUids?.includes(currentUid));

  const alreadyFlagged = Boolean(leadMeta?.unreachableFlags?.includes(currentUid));
  const unlockedAtIso = leadMeta?.unlockedAtByUid?.[currentUid];
  const canFlagUnreachable =
    isUnlocked &&
    !alreadyFlagged &&
    !isRefunded &&
    (!unlockedAtIso || isUnreachableFlagWindowOpen(unlockedAtIso));

  const hasEnoughCredits = walletBalance >= creditCost;
  const balanceAfterUnlock = Math.max(0, walletBalance - creditCost);
  const photos = getJobPostPhotos(job);

  const revealedName = unlockedContact?.clientName || job.clientName;
  const revealedPhone = unlockedContact?.clientPhone || (isUnlocked ? job.clientPhone : '');
  const revealedWhatsapp = unlockedContact?.clientWhatsapp || revealedPhone;
  const maskedFirstName = `${job.clientName.split(' ')[0]?.slice(0, 1) || 'C'}•••`;

  const handleConfirmUnlock = async () => {
    setUnlockError(null);
    setIsUnlocking(true);
    try {
      await onUnlockLead(job.id);
      setConfirmOpen(false);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : copy.leadInsufficientTitle);
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleFlag = async () => {
    setIsFlagging(true);
    setUnlockError(null);
    try {
      await onFlagUnreachable(job.id);
      setFlagNotice(copy.leadFlagSuccessNotice);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : copy.leadFlagUnreachableBtn);
    } finally {
      setIsFlagging(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid={`lead-card-${job.id}`}
      className={`bg-white rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs transition-shadow ${
        isDeepLinked
          ? 'border-2 border-emerald-600 ring-2 ring-emerald-200/80'
          : isUnlocked
          ? 'border-2 border-emerald-200'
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

        {isSosExpress && !isDeepLinked && (
          <div
            data-testid={`lead-sos-express-${job.id}`}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800"
          >
            <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{sosCopy.providerLeadSosExpressLabel}</span>
          </div>
        )}

        {/* Top Meta Strip: Trade, Urgency, Credit Cost, Remaining Slots */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              {t.categories[job.category]}
            </span>
            {job.urgency === 'urgent' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                <Zap className="w-3 h-3" />
                <span>{providerCopy.urgent24h2}</span>
              </span>
            )}
            <span
              data-testid={`lead-cost-badge-${job.id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-slate-900 text-amber-300 tabular-nums"
            >
              <Coins className="w-3 h-3" />
              <span>{interpolateCopy(copy.leadCostLabel, { v0: creditCost })}</span>
            </span>
            {(() => {
              const seg = job.clientSegment;
              if (!seg || seg === 'household') return null;
              const segLabel =
                seg === 'airbnb_host'
                  ? copy.b2bAirbnbLabel
                  : seg === 'syndic'
                  ? copy.b2bSyndicLabel
                  : copy.b2bBusinessLabel;
              return (
                <span
                  data-testid={`lead-b2b-badge-${job.id}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200"
                >
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span>
                    {copy.b2bProBadge} · {segLabel}
                  </span>
                </span>
              );
            })()}
          </div>

          <span className="text-base font-bold tabular-nums text-emerald-700">
            {formatMadCurrency(job.budgetMad, lang)}
          </span>
        </div>

        {/* Title, Neighborhood, Slot Counter */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">{job.title}</h3>
            <span
              data-testid={`lead-slots-badge-${job.id}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums ${
                isFullOrClosed
                  ? 'bg-slate-100 text-slate-600'
                  : remainingSlots === 1
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              }`}
            >
              <Users className="w-3 h-3 shrink-0" />
              <span>
                {isFullOrClosed
                  ? copy.leadFullBadge
                  : interpolateCopy(copy.leadSlotsRemaining, {
                      v0: remainingSlots,
                      v1: maxUnlocks,
                    })}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                {t.cities[job.city]} · {job.neighborhood}
              </span>
            </span>
            {hasZonesConfigured && zoneEval.reason !== 'wrong_city' && (
              <>
                <span>·</span>
                <span
                  data-testid={`lead-zone-badge-${job.id}`}
                  className={`font-semibold ${
                    zoneEval.matches ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {zoneEval.matches ? uxCopy.leadInYourZoneBadge : uxCopy.leadOutsideZoneBadge}
                  {zoneEval.distanceKm !== null
                    ? ` (${interpolateCopy(uxCopy.leadDistanceApprox, {
                        v0: zoneEval.distanceKm,
                      })})`
                    : ''}
                </span>
              </>
            )}
            <span>·</span>
            <span className="font-mono-tabular">
              {job.preferredDate} ({job.preferredTimeSlot})
            </span>
            <span>·</span>
            <span className="font-mono-tabular text-slate-400">#{job.jobRef}</span>
          </div>
        </div>

        <p className="text-xs text-slate-700 leading-relaxed">{job.description}</p>

        {/* Job Problem Photos (1-3) */}
        {photos.length > 0 && (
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
                  className={`w-full object-cover ${photos.length === 1 ? 'h-40' : 'h-28'}`}
                />
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Contact Gate / Unlocked Actions */}
      <div className="pt-3 border-t border-slate-100 space-y-3">
        {!isUnlocked ? (
          <div className="space-y-3">
            {/* Masked Contact Row */}
            <div
              data-testid={`lead-masked-contact-${job.id}`}
              className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{maskedFirstName}</span>
                    <span dir="ltr" className="font-mono text-slate-500">
                      +212 6•• ••• •••
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{copy.leadContactMaskedHint}</p>
                </div>
              </div>
              {leadMeta?.clientPhoneVerified === true && (
                <span
                  data-testid={`lead-phone-verified-badge-${job.id}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold shrink-0"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{copy.leadPhoneVerifiedBadge}</span>
                </span>
              )}
            </div>

            {unlockError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{unlockError}</span>
              </div>
            )}

            {/* Action Area */}
            {isFullOrClosed ? (
              <button
                type="button"
                disabled
                data-testid={`lead-full-btn-${job.id}`}
                className="w-full min-h-[44px] px-4 py-2.5 text-xs font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded-xl cursor-not-allowed"
              >
                {copy.leadFullBadge}
              </button>
            ) : !isCinVerified ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3">
                <p className="text-xs text-amber-950 font-medium">{copy.leadCinRequiredHint}</p>
                {onGoToVerification && (
                  <button
                    type="button"
                    onClick={onGoToVerification}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shrink-0 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{copy.leadVerifyCinBtn}</span>
                  </button>
                )}
              </div>
            ) : confirmOpen ? (
              <div
                data-testid={`lead-unlock-confirm-${job.id}`}
                className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-3"
              >
                <p className="text-xs font-bold text-emerald-950">{copy.leadUnlockConfirmTitle}</p>
                {hasEnoughCredits ? (
                  <>
                    <p className="text-xs text-emerald-900 tabular-nums">
                      {interpolateCopy(copy.leadUnlockBalanceTransition, {
                        v0: walletBalance,
                        v1: balanceAfterUnlock,
                      })}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isUnlocking}
                        data-testid={`lead-confirm-unlock-btn-${job.id}`}
                        onClick={() => void handleConfirmUnlock()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isUnlocking
                            ? copy.leadUnlockingBtn
                            : interpolateCopy(copy.leadUnlockConfirmBtn, { v0: creditCost })}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isUnlocking}
                        onClick={() => setConfirmOpen(false)}
                        className="min-h-[42px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        {common.annuler}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-rose-800 tabular-nums">
                      {interpolateCopy(copy.leadInsufficientTitle, {
                        v0: walletBalance,
                        v1: creditCost,
                      })}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {onGoToWallet && (
                        <button
                          type="button"
                          data-testid={`lead-recharge-cta-${job.id}`}
                          onClick={onGoToWallet}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                        >
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>{copy.leadInsufficientBtn}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(false)}
                        className="min-h-[42px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        {common.annuler}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                data-testid={`lead-unlock-btn-${job.id}`}
                onClick={() => {
                  setUnlockError(null);
                  setConfirmOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer"
              >
                <Unlock className="w-4 h-4 shrink-0" />
                <span>
                  {creditCost === 1
                    ? copy.leadUnlockBtnSingle
                    : interpolateCopy(copy.leadUnlockBtn, { v0: creditCost })}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div data-testid={`lead-unlocked-panel-${job.id}`} className="space-y-3">
            {/* Revealed Client Contact Box */}
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="font-bold text-emerald-950">{revealedName}</span>
                  {revealedPhone && (
                    <span dir="ltr" className="font-mono font-bold text-emerald-900">
                      {revealedPhone}
                    </span>
                  )}
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900">
                  {isRefunded ? copy.leadRefundedBadge : copy.leadUnlockedBadge}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {revealedPhone && (
                  <a
                    href={`tel:${revealedPhone}`}
                    data-testid={`lead-call-btn-${job.id}`}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-bold text-slate-900 bg-white border border-emerald-200 hover:bg-emerald-100/50 rounded-lg transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{copy.leadCallBtn}</span>
                  </a>
                )}
                {revealedWhatsapp && (
                  <a
                    href={`https://wa.me/${normalizeWhatsAppDigits(revealedWhatsapp)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`lead-whatsapp-btn-${job.id}`}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.leadWhatsAppBtn}</span>
                  </a>
                )}
                {!isQuoting && (!existingProposal || existingProposal.status === 'withdrawn') && (
                  <button
                    type="button"
                    data-testid={`lead-express-quote-btn-${job.id}`}
                    onClick={onOpenQuoteComposer}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0 rtl:-scale-x-100" />
                    <span>{copy.leadExpressQuoteBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Existing Proposal Status Strip */}
            {existingProposal && existingProposal.status !== 'withdrawn' && !isQuoting && (
              <div className="space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {interpolateCopy(providerCopy.devisEnvoye, {
                        v0: formatMadCurrency(existingProposal.proposedPriceMad, lang),
                      })}
                    </span>
                  </span>
                  {existingProposal.status === 'pending' && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={onOpenQuoteComposer}
                        className="text-emerald-700 hover:underline font-medium cursor-pointer"
                      >
                        {providerCopy.modifier}
                      </button>
                      <button
                        type="button"
                        onClick={onWithdrawProposal}
                        className="text-rose-700 hover:underline font-medium cursor-pointer"
                      >
                        {providerCopy.retirer}
                      </button>
                    </div>
                  )}
                </div>
                {(existingProposal.laborCostMad !== undefined ||
                  existingProposal.arrivalDate ||
                  existingProposal.estimatedDuration) && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                    <span>
                      {uiText(isAr).devisExpress.cardLaborCol}:{' '}
                      <strong className="text-slate-900">
                        {formatMadCurrency(
                          existingProposal.laborCostMad ?? existingProposal.proposedPriceMad,
                          lang
                        )}
                      </strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      {uiText(isAr).devisExpress.cardMaterialsCol}:{' '}
                      <strong className="text-slate-900">
                        {formatMadCurrency(existingProposal.materialsCostMad ?? 0, lang)}
                      </strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-mono-tabular text-slate-800">
                      {existingProposal.arrivalDate && existingProposal.arrivalTimeSlot
                        ? `${existingProposal.arrivalDate} · ${existingProposal.arrivalTimeSlot}`
                        : existingProposal.estimatedDuration}
                    </span>
                  </div>
                )}
              </div>
            )}

            {flagNotice && (
              <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {flagNotice}
              </p>
            )}

            {unlockError && (
              <p role="alert" className="text-[11px] text-rose-700">
                {unlockError}
              </p>
            )}

            {/* 12h Unreachable Phone Refund Protection Control */}
            <div className="flex items-center justify-end">
              {alreadyFlagged ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                  <Flag className="w-3 h-3" />
                  <span>{copy.leadFlaggedBadge}</span>
                </span>
              ) : canFlagUnreachable ? (
                <button
                  type="button"
                  disabled={isFlagging}
                  data-testid={`lead-flag-unreachable-btn-${job.id}`}
                  onClick={() => void handleFlag()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <Flag className="w-3 h-3" />
                  <span>{copy.leadFlagUnreachableBtn}</span>
                </button>
              ) : null}
            </div>
          </div>
        )}
        {quoteComposerNode}
      </div>
    </div>
  );
};
