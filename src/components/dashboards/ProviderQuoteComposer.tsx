import React, { useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Clock, ShieldCheck, Wrench } from 'lucide-react';
import { uiText } from '../../i18n/uiCopy.ts';
import {
  TIME_SLOTS,
  computeQuotationTotals,
  formatMadCurrency,
  getTodayIsoDate,
  type LanguageCode,
  type TimeSlot,
} from '../../utils/marketplace.ts';
import type { Translations } from '../../i18n/translations.ts';

interface ProviderQuoteComposerProps {
  lang: LanguageCode;
  t: Translations;
  quoteLaborMad: number;
  setQuoteLaborMad: (v: number) => void;
  quoteMaterialsMad: number;
  setQuoteMaterialsMad: (v: number) => void;
  quoteArrivalDate: string;
  setQuoteArrivalDate: (v: string) => void;
  quoteArrivalSlot: TimeSlot;
  setQuoteArrivalSlot: (v: TimeSlot) => void;
  quoteValidUntil: string;
  setQuoteValidUntil: (v: string) => void;
  quoteWarranty: string;
  setQuoteWarranty: (v: string) => void;
  quoteOptionalNote: string;
  setQuoteOptionalNote: (v: string) => void;
  quoteErrors: Record<string, string>;
  quoteSubmitError: string | null;
  isSendingQuote: boolean;
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

function addDaysIso(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return baseIso;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Structured "Devis Express" 3-field mini-form for Maâlems:
 * 1. Main-d'œuvre en DH
 * 2. Estimation matériel
 * 3. Créneau d'arrivée (date + slot)
 * Zero mandatory free-text prose; optional note/warranty tucked behind a collapsed disclosure.
 */
export const ProviderQuoteComposer: React.FC<ProviderQuoteComposerProps> = ({
  lang,
  t,
  quoteLaborMad,
  setQuoteLaborMad,
  quoteMaterialsMad,
  setQuoteMaterialsMad,
  quoteArrivalDate,
  setQuoteArrivalDate,
  quoteArrivalSlot,
  setQuoteArrivalSlot,
  quoteValidUntil,
  setQuoteValidUntil,
  quoteWarranty,
  setQuoteWarranty,
  quoteOptionalNote,
  setQuoteOptionalNote,
  quoteErrors,
  quoteSubmitError,
  isSendingQuote,
  onCancel,
  onSubmit,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).devisExpress;
  const [showOptional, setShowOptional] = useState(false);

  const todayIso = getTodayIsoDate();
  const tomorrowIso = addDaysIso(todayIso, 1);
  const totals = computeQuotationTotals(quoteLaborMad, quoteMaterialsMad);

  return (
    <form
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="provider-quote-composer"
      onSubmit={onSubmit}
      className="bg-white border border-slate-300 rounded-xl overflow-hidden text-xs"
    >
      {/* Header Strip */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <Wrench className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>{copy.composerTitle}</span>
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">{copy.composerSubtitle}</p>
        </div>
        <div className="text-end shrink-0">
          <div className="text-[11px] text-slate-500">{copy.totalLabel}</div>
          <div
            data-testid="devis-express-live-total"
            className="text-base font-bold tabular-nums text-emerald-800"
          >
            {formatMadCurrency(totals.totalMad, lang)}
          </div>
        </div>
      </div>

      {/* Core 3-Field Mini-Form */}
      <div className="p-4 space-y-4">
        {/* Fields 1 & 2: Main-d'œuvre en DH + Estimation matériel */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="provider-quote-labor-input"
              className="block text-xs font-semibold text-slate-800 mb-1.5"
            >
              1. {copy.fieldLaborLabel}
            </label>
            <div className="relative">
              <input
                id="provider-quote-labor-input"
                data-testid="devis-express-labor-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step={10}
                required
                value={Number.isFinite(quoteLaborMad) ? quoteLaborMad : ''}
                onChange={(e) => setQuoteLaborMad(e.target.value === '' ? 0 : Number(e.target.value))}
                className="w-full min-h-[42px] ps-3 pe-12 py-2 text-sm font-semibold font-mono-tabular text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 end-3 text-[11px] font-semibold text-slate-400">
                {uiText(isAr).common.dhUnit}
              </span>
            </div>
            {quoteErrors.laborCostMad && (
              <p role="alert" className="text-[11px] text-rose-700 mt-1">
                {quoteErrors.laborCostMad}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="provider-quote-materials-input"
              className="block text-xs font-semibold text-slate-800 mb-1.5"
            >
              2. {copy.fieldMaterialsLabel}
            </label>
            <div className="relative">
              <input
                id="provider-quote-materials-input"
                data-testid="devis-express-materials-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step={10}
                value={Number.isFinite(quoteMaterialsMad) ? quoteMaterialsMad : ''}
                onChange={(e) =>
                  setQuoteMaterialsMad(e.target.value === '' ? 0 : Number(e.target.value))
                }
                className="w-full min-h-[42px] ps-3 pe-12 py-2 text-sm font-semibold font-mono-tabular text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 end-3 text-[11px] font-semibold text-slate-400">
                {uiText(isAr).common.dhUnit}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">{copy.fieldMaterialsHint}</p>
            {quoteErrors.materialsCostMad && (
              <p role="alert" className="text-[11px] text-rose-700 mt-1">
                {quoteErrors.materialsCostMad}
              </p>
            )}
          </div>
        </div>

        {quoteErrors.proposedPriceMad && (
          <p role="alert" className="text-[11px] font-medium text-rose-700">
            {quoteErrors.proposedPriceMad}
          </p>
        )}

        {/* Field 3: Créneau d'arrivée (Date + 3-Slot Selector) */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="provider-quote-arrival-date"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>3. {copy.fieldArrivalLabel}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setQuoteArrivalDate(todayIso)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                  quoteArrivalDate === todayIso
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {copy.todayBtn}
              </button>
              <button
                type="button"
                onClick={() => setQuoteArrivalDate(tomorrowIso)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                  quoteArrivalDate === tomorrowIso
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {copy.tomorrowBtn}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
            <div className="sm:col-span-5">
              <input
                id="provider-quote-arrival-date"
                data-testid="devis-express-arrival-date"
                aria-label={copy.fieldArrivalDateLabel}
                type="date"
                min={todayIso}
                required
                value={quoteArrivalDate}
                onChange={(e) => setQuoteArrivalDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-xs font-mono-tabular text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div
              role="group"
              aria-label={copy.fieldArrivalSlotLabel}
              className="sm:col-span-7 grid grid-cols-3 gap-1.5"
            >
              {TIME_SLOTS.map((slot) => {
                const active = quoteArrivalSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    data-testid={`devis-express-slot-${slot.replace(/\s+/g, '')}`}
                    aria-pressed={active}
                    onClick={() => setQuoteArrivalSlot(slot)}
                    className={`min-h-[42px] px-2 py-1.5 text-[11px] font-semibold font-mono-tabular rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          {quoteErrors.arrivalDate && (
            <p role="alert" className="text-[11px] text-rose-700">
              {quoteErrors.arrivalDate}
            </p>
          )}
          {quoteErrors.arrivalTimeSlot && (
            <p role="alert" className="text-[11px] text-rose-700">
              {quoteErrors.arrivalTimeSlot}
            </p>
          )}
        </div>

        {/* Optional Collapsible Details (Collapsed by default so composer stays 3 fields) */}
        <div className="pt-2 border-t border-slate-100">
          <button
            type="button"
            data-testid="devis-express-optional-toggle"
            aria-expanded={showOptional}
            onClick={() => setShowOptional((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {showOptional ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{copy.optionalDetailsToggle}</span>
          </button>

          {showOptional && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="provider-quote-valid-until"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    {t.quoteValidUntilLabel}
                  </label>
                  <input
                    id="provider-quote-valid-until"
                    type="date"
                    min={todayIso}
                    value={quoteValidUntil}
                    onChange={(e) => setQuoteValidUntil(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="provider-quote-warranty"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    {uiText(isAr).provider.garantieOptionnel}
                  </label>
                  <input
                    id="provider-quote-warranty"
                    type="text"
                    maxLength={160}
                    value={quoteWarranty}
                    onChange={(e) => setQuoteWarranty(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="provider-quote-optional-note"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  {copy.optionalNoteLabel}
                </label>
                <input
                  id="provider-quote-optional-note"
                  type="text"
                  maxLength={240}
                  value={quoteOptionalNote}
                  onChange={(e) => setQuoteOptionalNote(e.target.value)}
                  placeholder={copy.optionalNotePlaceholder}
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
                {quoteErrors.optionalNote && (
                  <p role="alert" className="text-[11px] text-rose-700 mt-0.5">
                    {quoteErrors.optionalNote}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Protection Note + Action Bar */}
        <div className="pt-3 border-t border-slate-200 space-y-3">
          <p className="flex items-start gap-1.5 text-[11px] text-slate-600 leading-relaxed">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
            <span>{copy.agreementProtectionHint}</span>
          </p>

          {quoteSubmitError && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {quoteSubmitError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {quoteArrivalDate} · {quoteArrivalSlot}
              </span>
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {uiText(isAr).common.annuler}
              </button>
              <button
                type="submit"
                data-testid="devis-express-submit-btn"
                disabled={isSendingQuote}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {isSendingQuote ? copy.sendingBtn : copy.submitExpressBtn}
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
