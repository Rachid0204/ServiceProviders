import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ImagePlus,
  Landmark,
  Loader2,
  MessageCircle,
  Wallet,
  X,
} from 'lucide-react';
import {
  DEFAULT_TOPUP_INSTRUCTIONS,
  buildTopupReceiptWhatsAppUrl,
  type TopupInstructionsConfig,
} from '../../config/pricing.ts';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type {
  CreditPackDefinition,
  TopupMethod,
  TopupPackId,
} from '../../types/wallet.ts';
import type { LanguageCode } from '../../utils/marketplace.ts';
import { uploadMarketplacePhoto } from '../../utils/storageUpload.ts';

interface TopupModalProps {
  open: boolean;
  lang: LanguageCode;
  pack: CreditPackDefinition | null;
  artisanRefCode: string;
  userId: string | null;
  firebaseUser?: User | null;
  providerName?: string;
  supportWhatsAppPhone?: string;
  topupInstructions?: TopupInstructionsConfig;
  enableAutomatedCardGateway?: boolean;
  onClose: () => void;
  onSubmitTopupRequest: (payload: {
    packId: TopupPackId;
    method: TopupMethod;
    receiptUrl?: string | null;
    providerName?: string;
  }) => Promise<unknown>;
}

export const TopupModal: React.FC<TopupModalProps> = ({
  open,
  lang,
  pack,
  artisanRefCode,
  userId,
  firebaseUser,
  providerName,
  supportWhatsAppPhone,
  topupInstructions,
  enableAutomatedCardGateway = false,
  onClose,
  onSubmitTopupRequest,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).wallet;
  const common = uiText(isAr).common;

  const [method, setMethod] = useState<TopupMethod>('virement');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'rib' | null>(null);
  const [gatewayEnabled, setGatewayEnabled] = useState<boolean>(false);
  const [isStartingCardCheckout, setIsStartingCardCheckout] = useState<boolean>(false);

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setErrorMsg(null);
    setReceiptUrl(null);
    setIsStartingCardCheckout(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, pack?.id]);

  useEffect(() => {
    if (!open || !enableAutomatedCardGateway) {
      setGatewayEnabled(false);
      return;
    }
    let cancelled = false;
    void fetch('/api/wallet/gateway-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { enabled?: boolean } | null) => {
        if (!cancelled) {
          setGatewayEnabled(Boolean(json?.enabled));
        }
      })
      .catch(() => {
        if (!cancelled) setGatewayEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, enableAutomatedCardGateway]);

  const handleCardCheckout = async () => {
    if (!pack || !firebaseUser || isStartingCardCheckout) return;
    setErrorMsg(null);
    setIsStartingCardCheckout(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/wallet/card-checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          packId: pack.id,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        error?: string;
      };
      if (!res.ok || !payload.checkoutUrl || !payload.checkoutUrl.startsWith('https://')) {
        setErrorMsg(payload.error || copy.cardPaymentUnavailable);
        return;
      }
      window.location.assign(payload.checkoutUrl);
    } catch {
      setErrorMsg(copy.cardPaymentUnavailable);
    } finally {
      setIsStartingCardCheckout(false);
    }
  };

  if (!open || !pack) return null;

  const instructions: TopupInstructionsConfig = {
    bankName: topupInstructions?.bankName?.trim() || DEFAULT_TOPUP_INSTRUCTIONS.bankName,
    beneficiaryName:
      topupInstructions?.beneficiaryName?.trim() || DEFAULT_TOPUP_INSTRUCTIONS.beneficiaryName,
    rib: topupInstructions?.rib?.trim() || DEFAULT_TOPUP_INSTRUCTIONS.rib,
    cashplusBeneficiary:
      topupInstructions?.cashplusBeneficiary?.trim() ||
      DEFAULT_TOPUP_INSTRUCTIONS.cashplusBeneficiary,
    wafacashBeneficiary:
      topupInstructions?.wafacashBeneficiary?.trim() ||
      DEFAULT_TOPUP_INSTRUCTIONS.wafacashBeneficiary,
    supportWhatsAppPhone:
      supportWhatsAppPhone?.trim() ||
      topupInstructions?.supportWhatsAppPhone?.trim() ||
      DEFAULT_TOPUP_INSTRUCTIONS.supportWhatsAppPhone,
  };

  const hasBankInstructions = Boolean(instructions.rib);
  const agencyBeneficiary =
    method === 'cashplus' ? instructions.cashplusBeneficiary : instructions.wafacashBeneficiary;

  const packTitle =
    pack.id === 'depart'
      ? copy.packDepartName
      : pack.id === 'artisan'
      ? copy.packArtisanName
      : copy.packEquipeName;

  const whatsappUrl = buildTopupReceiptWhatsAppUrl({
    supportPhone: instructions.supportWhatsAppPhone,
    artisanRefCode,
    packId: pack.id,
    amountMAD: pack.priceMad,
    creditsToGrant: pack.credits,
    method,
    lang,
  });

  const handleCopy = async (text: string, field: 'code' | 'rib') => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setIsUploadingReceipt(true);
    try {
      const res = await uploadMarketplacePhoto({
        file,
        scope: 'topupReceipts',
        entityId: pack.id,
        userId,
        lang,
      });
      setReceiptUrl(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : common.impossibleDeTeleverserLaPhoto);
    } finally {
      setIsUploadingReceipt(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onSubmitTopupRequest({
        packId: pack.id,
        method,
        receiptUrl: receiptUrl && receiptUrl.startsWith('https://') ? receiptUrl : null,
        providerName,
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : common.impossibleDeTeleverserLaPhoto);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="topup-modal-title"
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="topup-modal"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="topup-modal-title" className="text-base font-bold text-slate-900">
              {copy.topupModalTitle}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {packTitle} · <strong className="text-emerald-700">{pack.credits} {copy.creditsUnit}</strong> ·{' '}
              <strong className="tabular-nums">{pack.priceMad} {common.dhUnit}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={common.annuler}
            className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {submitted ? (
            <div data-testid="topup-submitted-state" className="text-center space-y-4 py-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900">{copy.topupSubmittedTitle}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {interpolateCopy(copy.topupSubmittedDesc, {
                    v0: pack.priceMad,
                    v1: pack.credits,
                  })}
                </p>
              </div>
              <div className="flex flex-col gap-2.5 pt-2">
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="topup-whatsapp-link"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{copy.topupWhatsAppBtn}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  {common.annuler}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              <p className="text-xs text-slate-600 leading-relaxed">{copy.topupModalSubtitle}</p>

              {enableAutomatedCardGateway && (
                <div
                  data-testid="topup-card-gateway-box"
                  className={`p-3.5 rounded-xl border space-y-2.5 ${
                    gatewayEnabled
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <CreditCard className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900">
                        {copy.cardPaymentTitle}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {gatewayEnabled ? copy.cardPaymentSubtitle : copy.cardPaymentUnavailable}
                      </p>
                    </div>
                  </div>
                  {gatewayEnabled && (
                    <button
                      type="button"
                      data-testid="topup-card-pay-btn"
                      disabled={isStartingCardCheckout || !firebaseUser}
                      onClick={() => void handleCardCheckout()}
                      className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      {isStartingCardCheckout ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CreditCard className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isStartingCardCheckout
                          ? copy.cardPaymentRedirecting
                          : interpolateCopy(copy.cardPaymentBtn, { v0: pack.priceMad })}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Step 1: Payment method selector */}
              <div className="space-y-2">
                <span className="block text-xs font-bold text-slate-900">
                  {copy.topupChooseMethodLabel}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'virement' as const, label: copy.methodVirement, icon: Landmark },
                      { id: 'cashplus' as const, label: copy.methodCashplus, icon: Wallet },
                      { id: 'wafacash' as const, label: copy.methodWafacash, icon: Building2 },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = method === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`topup-method-${item.id}`}
                        aria-pressed={active}
                        onClick={() => setMethod(item.id)}
                        className={`flex flex-col items-center justify-center gap-1.5 min-h-[58px] px-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className={`w-4 h-4 ${active ? 'text-emerald-700' : 'text-slate-500'}`} />
                        <span className="text-center leading-tight">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Payment instructions + MK-XXXX code */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                <p className="font-bold text-slate-900">{copy.topupInstructionsTitle}</p>

                {method === 'virement' ? (
                  hasBankInstructions ? (
                    <div className="space-y-2">
                      {instructions.bankName && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">{copy.topupBankLabel}</span>
                          <span className="font-semibold text-slate-900">
                            {instructions.bankName}
                          </span>
                        </div>
                      )}
                      {instructions.beneficiaryName && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">{copy.topupBeneficiaryLabel}</span>
                          <span className="font-semibold text-slate-900">
                            {instructions.beneficiaryName}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500">{copy.topupRibLabel}</span>
                          <span
                            dir="ltr"
                            data-testid="topup-modal-rib"
                            className="font-mono font-bold text-slate-900 select-all"
                          >
                            {instructions.rib}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(instructions.rib, 'rib')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold shrink-0 cursor-pointer"
                        >
                          {copiedField === 'rib' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedField === 'rib' ? copy.copiedBadge : copy.copyCodeBtn}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p
                      data-testid="topup-bank-unconfigured-notice"
                      className="text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 leading-relaxed"
                    >
                      {copy.topupBankPendingConfigNotice}
                    </p>
                  )
                ) : agencyBeneficiary ? (
                  <div className="space-y-2">
                    <p className="text-slate-600 leading-relaxed">{copy.topupAgencyHint}</p>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                      <span className="text-slate-500">{copy.topupBeneficiaryLabel}</span>
                      <span
                        data-testid="topup-modal-agency-beneficiary"
                        className="font-bold text-slate-900"
                      >
                        {agencyBeneficiary}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p
                    data-testid="topup-agency-unconfigured-notice"
                    className="text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 leading-relaxed"
                  >
                    {copy.topupAgencyPendingConfigNotice}
                  </p>
                )}

                {/* Highlighted MK-XXXX reference code */}
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-semibold text-amber-800">
                      {copy.artisanRefCodeLabel}
                    </span>
                    <span
                      dir="ltr"
                      data-testid="topup-modal-ref-code"
                      className="text-base font-mono font-extrabold text-amber-950 tracking-wider"
                    >
                      {artisanRefCode}
                    </span>
                    <p className="text-[11px] text-amber-900 mt-0.5">
                      {interpolateCopy(copy.topupRefMustIncludeHint, { v0: artisanRefCode })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(artisanRefCode, 'code')}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-semibold shrink-0 cursor-pointer"
                  >
                    {copiedField === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === 'code' ? copy.copiedBadge : copy.copyCodeBtn}</span>
                  </button>
                </div>
              </div>

              {/* Step 3: Optional receipt upload */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-900">
                  {copy.topupReceiptLabel}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {isUploadingReceipt ? copy.topupSubmittingBtn : copy.topupReceiptUploadBtn}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingReceipt}
                      onChange={(e) => void handleReceiptChange(e)}
                      className="sr-only"
                    />
                  </label>
                  {receiptUrl && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{copy.topupReceiptUploaded}</span>
                    </span>
                  )}
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"
                >
                  {errorMsg}
                </div>
              )}

              {/* Submit + WhatsApp receipt CTA */}
              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting || isUploadingReceipt}
                  data-testid="topup-submit-btn"
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                >
                  <Wallet className="w-4 h-4 shrink-0" />
                  <span>{isSubmitting ? copy.topupSubmittingBtn : copy.topupSubmitBtn}</span>
                </button>
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="topup-whatsapp-link"
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{copy.topupWhatsAppBtn}</span>
                  </a>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
