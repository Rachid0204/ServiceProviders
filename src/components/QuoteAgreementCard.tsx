import React from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { Clock, FileCheck2, Scale, ShieldCheck } from 'lucide-react';
import { uiText } from '../i18n/uiCopy.ts';
import {
  formatMadCurrency,
  type LanguageCode,
  type QuoteAgreementRecord,
} from '../utils/marketplace.ts';
import { formatAgreementTimestamp } from '../utils/devisExpress.ts';

interface QuoteAgreementCardProps {
  agreement: QuoteAgreementRecord;
  lang: LanguageCode;
  variant?: 'compact' | 'full';
  disputeHref?: string;
  onDisputeClick?: () => void;
  showDisputeEvidenceBanner?: boolean;
  className?: string;
}

/**
 * Clean, single-elevation timestamped Devis Express agreement card.
 * Displays the locked 3-part breakdown (Labor, Materials, Arrival Window),
 * Agreement Reference, and UTC acceptance timestamp for both client & Maâlem protection.
 */
export const QuoteAgreementCard: React.FC<QuoteAgreementCardProps> = ({
  agreement,
  lang,
  variant = 'full',
  disputeHref,
  onDisputeClick,
  showDisputeEvidenceBanner = false,
  className = '',
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).devisExpress;
  const formattedTs = formatAgreementTimestamp(agreement.acceptedAtIso, lang);
  const inRouter = useInRouterContext();

  const renderDisputeLink = (iconClass: string) => {
    if (!disputeHref) return null;
    const linkClass =
      'inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline whitespace-nowrap shrink-0';
    const content = (
      <>
        <Scale className={iconClass} />
        <span>{copy.agreementDisputeLink}</span>
      </>
    );
    if (inRouter) {
      return (
        <Link to={disputeHref} onClick={onDisputeClick} className={linkClass}>
          {content}
        </Link>
      );
    }
    return (
      <a href={disputeHref} onClick={onDisputeClick} className={linkClass}>
        {content}
      </a>
    );
  };

  if (variant === 'compact') {
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        data-testid={`quote-agreement-compact-${agreement.agreementRef}`}
        className={`rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2.5 text-xs space-y-1.5 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-950 min-w-0">
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span className="truncate">
              {showDisputeEvidenceBanner ? copy.agreementAttachedToDispute : copy.agreementTitle}
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-emerald-800 tabular-nums shrink-0">
            {agreement.agreementRef}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-700">
          <span>
            {copy.cardLaborCol}:{' '}
            <strong className="tabular-nums text-slate-900">
              {formatMadCurrency(agreement.laborMad, lang)}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            {copy.cardMaterialsCol}:{' '}
            <strong className="tabular-nums text-slate-900">
              {agreement.materialsMad === 0
                ? copy.cardMaterialsZero
                : formatMadCurrency(agreement.materialsMad, lang)}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-mono-tabular text-slate-800">{agreement.arrivalWindowLabel}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            {copy.cardTotalCol}:{' '}
            <strong className="tabular-nums text-emerald-800">
              {formatMadCurrency(agreement.totalMad, lang)}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="w-3 h-3 text-emerald-700 shrink-0" />
            <span>
              {copy.agreementAcceptedAtLabel} {formattedTs}
            </span>
          </span>
          {renderDisputeLink('w-3 h-3 shrink-0')}
        </div>
      </div>
    );
  }

  return (
    <section
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid={`quote-agreement-card-${agreement.agreementRef}`}
      aria-label={copy.agreementTitle}
      className={`rounded-xl border border-emerald-200 bg-white overflow-hidden text-xs ${className}`}
    >
      {/* Top Header */}
      <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <div className="min-w-0">
            <h4 className="font-bold text-slate-900 truncate">
              {showDisputeEvidenceBanner ? copy.agreementAttachedToDispute : copy.agreementTitle}
            </h4>
            <p className="text-[11px] text-slate-600 tabular-nums">
              {copy.agreementRefLabel}:{' '}
              <span className="font-mono font-semibold text-emerald-900">
                {agreement.agreementRef}
              </span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                ·
              </span>
              <span>
                {copy.agreementAcceptedAtLabel} {formattedTs}
              </span>
            </p>
          </div>
        </div>

        <div className="text-end shrink-0">
          <div className="text-[11px] text-slate-500">{copy.cardTotalCol}</div>
          <div className="text-sm font-bold tabular-nums text-emerald-800">
            {formatMadCurrency(agreement.totalMad, lang)}
          </div>
        </div>
      </div>

      {/* 3-Column Locked Breakdown (Hairline dividers, no nested cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200">
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] text-slate-500">{copy.cardLaborCol}</div>
          <div className="text-sm font-bold tabular-nums text-slate-900">
            {formatMadCurrency(agreement.laborMad, lang)}
          </div>
        </div>
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] text-slate-500">{copy.cardMaterialsCol}</div>
          <div className="text-sm font-bold tabular-nums text-slate-900">
            {agreement.materialsMad === 0
              ? copy.cardMaterialsZero
              : formatMadCurrency(agreement.materialsMad, lang)}
          </div>
        </div>
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] text-slate-500">{copy.cardArrivalCol}</div>
          <div className="text-xs font-bold font-mono-tabular text-slate-900 pt-0.5">
            {agreement.arrivalWindowLabel}
          </div>
        </div>
      </div>

      {/* Protection Footer */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span>
          {showDisputeEvidenceBanner ? copy.agreementCompareHint : copy.agreementImmutableNote}
        </span>
        {renderDisputeLink('w-3.5 h-3.5 shrink-0')}
      </div>
    </section>
  );
};
