import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  Check,
  Clock,
  Coins,
  Copy,
  Gift,
  History,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  PRO_PASS_CONFIG,
  computePricePerCreditMad,
  generateArtisanRefCode,
  isProPassActive,
  resolveDynamicCreditPacks,
  type DynamicPricingConfigInput,
  type TopupInstructionsConfig,
} from '../../config/pricing.ts';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type {
  CreditPackDefinition,
  ProviderWallet,
  TopupMethod,
  TopupPackId,
  TopupRequest,
  WalletLedgerEntry,
  WalletLedgerType,
} from '../../types/wallet.ts';
import type { User } from 'firebase/auth';
import type { LanguageCode } from '../../utils/marketplace.ts';
import { TopupModal } from './TopupModal.tsx';

interface ProviderWalletTabProps {
  lang: LanguageCode;
  uid: string;
  firebaseUser?: User | null;
  providerName?: string;
  isCinVerified: boolean;
  wallet: ProviderWallet | null;
  ledger: WalletLedgerEntry[];
  topupRequests: TopupRequest[];
  supportWhatsAppPhone?: string;
  topupInstructions?: TopupInstructionsConfig;
  pricingConfig?: DynamicPricingConfigInput;
  proPassEnabled?: boolean;
  enableAutomatedCardGateway?: boolean;
  onGoToVerification?: () => void;
  onSubmitTopupRequest: (payload: {
    packId: TopupPackId;
    method: TopupMethod;
    receiptUrl?: string | null;
    providerName?: string;
  }) => Promise<unknown>;
}

export const ProviderWalletTab: React.FC<ProviderWalletTabProps> = ({
  lang,
  uid,
  firebaseUser,
  providerName,
  isCinVerified,
  wallet,
  ledger,
  topupRequests,
  supportWhatsAppPhone,
  topupInstructions,
  pricingConfig,
  proPassEnabled,
  enableAutomatedCardGateway = false,
  onGoToVerification,
  onSubmitTopupRequest,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).wallet;
  const dhUnit = uiText(isAr).common.dhUnit;

  const [selectedPack, setSelectedPack] = useState<CreditPackDefinition | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const creditPacks = resolveDynamicCreditPacks(pricingConfig);
  const isProPassFeatureEnabled = proPassEnabled ?? PRO_PASS_CONFIG.enabled;
  const effectiveSupportWhatsAppPhone =
    supportWhatsAppPhone || topupInstructions?.supportWhatsAppPhone || '';

  const balance = wallet?.balance ?? 0;
  const artisanRefCode = wallet?.artisanRefCode || generateArtisanRefCode(uid);
  const welcomeBonusClaimed = Boolean(wallet?.welcomeBonusClaimed);
  const totalPurchasedMAD = wallet?.totalPurchasedMAD ?? 0;
  const proActive = isProPassActive(wallet?.proPassExpiresAtIso);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard?.writeText(artisanRefCode);
    } catch {
      // Ignore clipboard failure
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const getPackName = (packId: TopupPackId): string => {
    if (packId === 'depart') return copy.packDepartName;
    if (packId === 'artisan') return copy.packArtisanName;
    return copy.packEquipeName;
  };

  const getMethodLabel = (method: TopupMethod): string => {
    if (method === 'card') return copy.ledgerTypeTopupCard;
    if (method === 'cashplus') return copy.methodCashplus;
    if (method === 'wafacash') return copy.methodWafacash;
    return copy.methodVirement;
  };

  const getLedgerLabel = (type: WalletLedgerType): string => {
    switch (type) {
      case 'welcome_bonus':
        return copy.ledgerTypeWelcomeBonus;
      case 'topup_virement':
        return copy.ledgerTypeTopupVirement;
      case 'topup_cashplus':
        return copy.ledgerTypeTopupCashplus;
      case 'topup_wafacash':
        return copy.ledgerTypeTopupWafacash;
      case 'topup_card':
        return copy.ledgerTypeTopupCard;
      case 'refund':
        return copy.ledgerTypeRefund;
      case 'lead_unlock':
      default:
        return copy.ledgerTypeLeadUnlock;
    }
  };

  const pendingTopups = topupRequests.filter((r) => r.status === 'pending');

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} data-testid="provider-wallet-tab" className="space-y-6">
      {/* Balance Header Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Wallet className="w-4 h-4 shrink-0" />
                <span>{copy.walletTitle}</span>
              </span>
              {proActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-400/20 text-amber-200 border border-amber-300/30">
                  <Award className="w-3 h-3" />
                  <span>{copy.proPassBadge}</span>
                </span>
              )}
              {welcomeBonusClaimed && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                  <Gift className="w-3 h-3" />
                  <span>{copy.welcomeBonusClaimedBadge}</span>
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2.5 pt-1">
              <span
                data-testid="wallet-balance-value"
                className="text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight"
              >
                {balance}
              </span>
              <span className="text-sm font-semibold text-slate-300">
                {balance === 1 ? copy.creditSingular : copy.creditsUnit}
              </span>
            </div>
            <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
              {copy.walletSubtitle}
            </p>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="wallet-header-recharge-btn"
              onClick={() => setSelectedPack(creditPacks[1] ?? creditPacks[0] ?? null)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
            >
              <Coins className="w-4 h-4 shrink-0" />
              <span>{copy.rechargeBtn}</span>
            </button>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {copy.totalPurchasedLabel} : {totalPurchasedMAD} {dhUnit}
            </span>
          </div>
        </div>

        {/* Unique MK-XXXX Code Copy Strip */}
        <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="block text-[11px] text-slate-300">{copy.artisanRefCodeLabel}</span>
            <span
              dir="ltr"
              data-testid="wallet-ref-code"
              className="text-base font-mono font-extrabold text-amber-300 tracking-wider"
            >
              {artisanRefCode}
            </span>
          </div>
          <button
            type="button"
            data-testid="wallet-copy-ref-btn"
            onClick={() => void handleCopyCode()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedCode ? copy.copiedBadge : copy.copyCodeBtn}</span>
          </button>
        </div>
      </div>

      {/* Welcome Bonus Banner for Unverified CIN Maâlems */}
      {!welcomeBonusClaimed && !isCinVerified && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-emerald-950">
                {copy.welcomeBonusPendingTitle}
              </h3>
              <p className="text-xs text-emerald-800 mt-0.5 leading-relaxed">
                {copy.welcomeBonusPendingDesc}
              </p>
            </div>
          </div>
          {onGoToVerification && (
            <button
              type="button"
              onClick={onGoToVerification}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{copy.leadVerifyCinBtn}</span>
            </button>
          )}
        </div>
      )}

      {/* Prepaid Credit Packs Grid */}
      <section className="space-y-3" aria-labelledby="credit-packs-heading">
        <div>
          <h2 id="credit-packs-heading" className="text-base font-bold text-slate-900">
            {copy.packsSectionTitle}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">{copy.packsSectionSubtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {creditPacks.map((pack) => {
            const perCredit = computePricePerCreditMad(pack);
            const isPopular = Boolean(pack.popular);
            return (
              <div
                key={pack.id}
                data-testid={`credit-pack-card-${pack.id}`}
                className={`relative bg-white rounded-2xl p-5 flex flex-col justify-between gap-4 transition-shadow ${
                  isPopular
                    ? 'border-2 border-emerald-600 shadow-md ring-2 ring-emerald-100'
                    : 'border border-slate-200 shadow-2xs'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{getPackName(pack.id)}</h3>
                    {isPopular && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                        <Sparkles className="w-3 h-3" />
                        <span>{copy.packPopularBadge}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                      {pack.priceMad}
                    </span>
                    <span className="text-xs font-bold text-slate-600">{dhUnit}</span>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <span className="font-bold text-emerald-700 tabular-nums">
                      +{pack.credits} {copy.creditsUnit}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {interpolateCopy(copy.packPerCreditLabel, { v0: perCredit })}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`select-pack-${pack.id}`}
                  onClick={() => setSelectedPack(pack)}
                  className={`w-full min-h-[44px] px-4 py-2.5 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                    isPopular
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {copy.packSelectBtn}
                </button>
              </div>
            );
          })}
        </div>

        {!isProPassFeatureEnabled && (
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1">
            <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{copy.proPassComingSoon}</span>
          </p>
        )}
      </section>

      {/* Pending Top-Up Requests */}
      {pendingTopups.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
            <Clock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{copy.pendingTopupsTitle}</span>
          </div>
          <div className="space-y-2">
            {pendingTopups.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-amber-200/80 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{getPackName(req.packId)}</span>
                  <span className="text-slate-500">·</span>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    +{req.creditsToGrant} {copy.creditsUnit}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-600">{getMethodLabel(req.method)}</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900">
                  {copy.topupStatusPending}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Chronological Transaction Ledger */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{copy.ledgerTitle}</span>
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">{ledger.length}</span>
        </div>

        {ledger.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">{copy.ledgerEmpty}</p>
        ) : (
          <ul data-testid="wallet-ledger-list" className="divide-y divide-slate-100">
            {ledger.map((tx) => {
              const isCredit = tx.amount > 0;
              return (
                <li
                  key={tx.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isCredit
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="w-4 h-4 rtl:-scale-x-100" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 rtl:-scale-x-100" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {getLedgerLabel(tx.type)}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{tx.note}</p>
                      <p className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                        {tx.createdAtIso.slice(0, 16).replace('T', ' ')}
                      </p>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className={`text-sm font-extrabold tabular-nums shrink-0 ${
                      isCredit ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {isCredit ? `+${tx.amount}` : tx.amount}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <TopupModal
        open={Boolean(selectedPack)}
        lang={lang}
        pack={selectedPack}
        artisanRefCode={artisanRefCode}
        userId={uid}
        firebaseUser={firebaseUser}
        providerName={providerName}
        supportWhatsAppPhone={effectiveSupportWhatsAppPhone}
        topupInstructions={topupInstructions}
        enableAutomatedCardGateway={enableAutomatedCardGateway}
        onClose={() => setSelectedPack(null)}
        onSubmitTopupRequest={onSubmitTopupRequest}
      />
    </div>
  );
};
