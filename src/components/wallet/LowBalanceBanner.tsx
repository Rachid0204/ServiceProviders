import React from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Coins } from 'lucide-react';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type { LanguageCode } from '../../utils/marketplace.ts';

interface LowBalanceBannerProps {
  balance: number;
  lang: LanguageCode;
  onOpenTopup: () => void;
}

export const LowBalanceBanner: React.FC<LowBalanceBannerProps> = ({
  balance,
  lang,
  onOpenTopup,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).wallet;
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  if (balance > 2) return null;

  return (
    <div
      data-testid="provider-low-balance-banner"
      className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
          <AlertCircle className="w-5 h-5" />
        </div>
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{interpolateCopy(copy.lowBalanceTitle, { v0: balance })}</span>
          </h3>
          <p className="text-xs text-amber-900 leading-relaxed">{copy.lowBalanceBody}</p>
        </div>
      </div>

      <button
        type="button"
        data-testid="low-balance-recharge-btn"
        onClick={onOpenTopup}
        className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors shrink-0 cursor-pointer"
      >
        <span>{copy.lowBalanceCta}</span>
        <ArrowIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
