import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Clock,
  Plus,
  Save,
  Trash2,
  Zap,
} from 'lucide-react';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type { Translations } from '../../i18n/translations.ts';
import {
  WEEKDAY_KEYS,
  getTodayIsoDate,
  type LanguageCode,
  type ProviderWeeklySchedule,
  type WeekdayKey,
} from '../../utils/marketplace.ts';
import {
  OPERATING_END_HOURS,
  OPERATING_START_HOURS,
  WEEKDAY_COMPACT_LABELS,
  WEEKDAY_SHORT_LABELS,
  WORKING_HOURS_PRESETS,
  applySimpleOperatingHoursToSchedule,
  expandVacationDateRange,
  formatHourOptionLabel,
  formatOperatingHoursSummary,
  getEnabledWeekdays,
  inferOperatingHoursFromSchedule,
  isPresetActive,
  type WorkingHoursPreset,
} from '../../utils/operatingHours.ts';
import { useProviderAvailability } from '../../hooks/useProviderAvailability.ts';

interface ProviderAvailabilityCalendarProps {
  uid: string;
  lang: LanguageCode;
  t: Translations;
  availabilityState?: ReturnType<typeof useProviderAvailability>;
}

export const ProviderAvailabilityCalendar: React.FC<ProviderAvailabilityCalendarProps> = ({
  uid,
  lang,
  t: _t,
  availabilityState,
}) => {
  const isAr = lang === 'ar';
  const uxCopy = uiText(isAr).ux;
  const providerCopy = uiText(isAr).provider;

  const internalAvailability = useProviderAvailability(availabilityState ? null : uid, lang);
  const { schedule, loading, saving, error, saveAvailability } =
    availabilityState ?? internalAvailability;

  const [draft, setDraft] = useState<ProviderWeeklySchedule>(schedule);
  const [vacationStartDate, setVacationStartDate] = useState('');
  const [vacationEndDate, setVacationEndDate] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(schedule);
  }, [schedule]);

  const operatingHours = useMemo(() => inferOperatingHoursFromSchedule(draft), [draft]);
  const enabledDays = useMemo(() => getEnabledWeekdays(draft), [draft]);
  const summaryText = useMemo(() => formatOperatingHoursSummary(draft, lang), [draft, lang]);
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const presetLabels: Record<WorkingHoursPreset['id'], string> = {
    standard_morocco: uxCopy.workingHoursPresetStandard,
    weekdays: uxCopy.workingHoursPresetWeekdays,
    all_week: uxCopy.workingHoursPresetAllWeek,
  };

  const applyPreset = (preset: WorkingHoursPreset) => {
    setSavedNotice(null);
    setDraft((prev) =>
      applySimpleOperatingHoursToSchedule(prev, {
        enabledDays: preset.days,
        startHour: preset.startHour,
        endHour: preset.endHour,
      })
    );
  };

  const toggleDayEnabled = (day: WeekdayKey) => {
    setSavedNotice(null);
    setDraft((prev) => {
      const currentDays = getEnabledWeekdays(prev);
      const nextDays = currentDays.includes(day)
        ? currentDays.filter((d) => d !== day)
        : [...currentDays, day];
      return applySimpleOperatingHoursToSchedule(prev, { enabledDays: nextDays });
    });
  };

  const handleStartHourChange = (nextStart: number) => {
    setSavedNotice(null);
    setDraft((prev) => {
      const current = inferOperatingHoursFromSchedule(prev);
      const nextEnd = current.endHour > nextStart ? current.endHour : Math.min(23, nextStart + 1);
      return applySimpleOperatingHoursToSchedule(prev, {
        startHour: nextStart,
        endHour: nextEnd,
      });
    });
  };

  const handleEndHourChange = (nextEnd: number) => {
    setSavedNotice(null);
    setDraft((prev) => {
      const current = inferOperatingHoursFromSchedule(prev);
      const nextStart = current.startHour < nextEnd ? current.startHour : Math.max(0, nextEnd - 1);
      return applySimpleOperatingHoursToSchedule(prev, {
        startHour: nextStart,
        endHour: nextEnd,
      });
    });
  };

  const addVacationDates = () => {
    const expanded = expandVacationDateRange(vacationStartDate, vacationEndDate || undefined, 30);
    if (expanded.length === 0) return;
    setSavedNotice(null);
    setDraft((prev) => ({
      ...prev,
      blockedDates: Array.from(new Set([...prev.blockedDates, ...expanded]))
        .sort()
        .slice(0, 60),
    }));
    setVacationStartDate('');
    setVacationEndDate('');
  };

  const removeBlockedDate = (dateIso: string) => {
    setSavedNotice(null);
    setDraft((prev) => ({
      ...prev,
      blockedDates: prev.blockedDates.filter((d) => d !== dateIso),
    }));
  };

  const handleSave = async () => {
    setSavedNotice(null);
    const normalizedDraft = applySimpleOperatingHoursToSchedule(draft, {
      enabledDays: getEnabledWeekdays(draft),
      startHour: operatingHours.startHour,
      endHour: operatingHours.endHour,
    });
    const ok = await saveAvailability(normalizedDraft);
    if (ok) {
      setSavedNotice(uxCopy.workingHoursSavedNotice);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="simple-working-hours-panel"
      className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100"
    >
      {/* Header + Live Preview + Save CTA */}
      <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>{uxCopy.workingHoursTitle}</span>
          </h2>
          <p className="text-xs text-slate-600">{uxCopy.workingHoursSubtitle}</p>
          <p className="text-xs text-slate-500 pt-1">
            <span>{uxCopy.workingHoursPreviewLabel}</span>{' '}
            <strong
              data-testid="working-hours-summary"
              className="text-slate-900 font-semibold tabular-nums"
            >
              {summaryText}
            </strong>
          </p>
        </div>
        <button
          type="button"
          data-testid="working-hours-save-btn"
          disabled={saving || loading}
          onClick={() => {
            void handleSave();
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4 shrink-0" />
          <span>{saving ? providerCopy.enregistrement : uxCopy.workingHoursSaveBtn}</span>
        </button>
      </div>

      {/* Feedback Alerts */}
      {(error || savedNotice) && (
        <div className="px-5 sm:px-6 py-3.5">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {savedNotice && (
            <div
              role="status"
              data-testid="working-hours-saved-notice"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>
      )}

      {/* Section 1: One-Tap Presets + Working Days + Opening/Closing Hours */}
      <div className="p-5 sm:p-6 space-y-6">
        {/* Quick Presets */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-700">{uxCopy.workingHoursPresetsLabel}</div>
          <div className="flex flex-wrap gap-2">
            {WORKING_HOURS_PRESETS.map((preset) => {
              const active = isPresetActive(draft, preset);
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`working-hours-preset-${preset.id}`}
                  aria-pressed={active}
                  onClick={() => applyPreset(preset)}
                  className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {presetLabels[preset.id]}
                </button>
              );
            })}
          </div>
        </div>

        {/* 7-Day Toggle Grid */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-700">{uxCopy.workingDaysLabel}</div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {WEEKDAY_KEYS.map((day) => {
              const active = enabledDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  data-testid={`working-day-${day}`}
                  aria-pressed={active}
                  aria-label={WEEKDAY_SHORT_LABELS[day][lang]}
                  onClick={() => toggleDayEnabled(day)}
                  className={`min-h-[44px] px-1 sm:px-2 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer text-center ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="sm:hidden">{WEEKDAY_COMPACT_LABELS[day][lang]}</span>
                  <span className="hidden sm:inline">{WEEKDAY_SHORT_LABELS[day][lang]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Opening & Closing Hour Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-slate-700 block">
              {uxCopy.workingStartHourLabel}
            </span>
            <select
              data-testid="working-start-hour"
              value={operatingHours.startHour}
              onChange={(e) => handleStartHourChange(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {OPERATING_START_HOURS.map((h) => (
                <option key={h} value={h}>
                  {formatHourOptionLabel(h)}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-slate-700 block">
              {uxCopy.workingEndHourLabel}
            </span>
            <select
              data-testid="working-end-hour"
              value={operatingHours.endHour}
              onChange={(e) => handleEndHourChange(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {OPERATING_END_HOURS.filter((h) => h > operatingHours.startHour).map((h) => (
                <option key={h} value={h}>
                  {formatHourOptionLabel(h)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Same-Day Urgent Interventions Toggle */}
        <label className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100 cursor-pointer">
          <div className="flex items-start gap-2.5 text-xs">
            <Zap className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">
                {providerCopy.accepterLesUrgencesLeJourMeme}
              </div>
              <div className="text-slate-600 mt-0.5">
                {providerCopy.indiqueAuxClientsQueVousRepondez}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            data-testid="urgent-same-day-checkbox"
            checked={draft.acceptsUrgentSameDay}
            onChange={(e) => {
              setSavedNotice(null);
              setDraft((prev) => ({ ...prev, acceptsUrgentSameDay: e.target.checked }));
            }}
            className="w-5 h-5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
          />
        </label>
      </div>

      {/* Section 2: Blocked Vacation Days (Single Day or Date Range) */}
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarOff className="w-4 h-4 text-slate-600 shrink-0" />
              <span>{uxCopy.vacationDaysTitle}</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">{uxCopy.vacationDaysHint}</p>
          </div>
          {draft.blockedDates.length > 0 && (
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {interpolateCopy(uxCopy.vacationCountLabel, { v0: draft.blockedDates.length })}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <label className="space-y-1 block">
            <span className="text-xs font-medium text-slate-600 block">
              {uxCopy.vacationStartLabel}
            </span>
            <input
              type="date"
              data-testid="vacation-start-date"
              min={todayIso}
              value={vacationStartDate}
              onChange={(e) => setVacationStartDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-xs font-medium text-slate-600 block">
              {uxCopy.vacationEndLabel}
            </span>
            <input
              type="date"
              data-testid="vacation-end-date"
              min={vacationStartDate || todayIso}
              value={vacationEndDate}
              onChange={(e) => setVacationEndDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>
          <button
            type="button"
            data-testid="vacation-add-btn"
            disabled={!vacationStartDate}
            onClick={addVacationDates}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{uxCopy.vacationAddBtn}</span>
          </button>
        </div>

        {draft.blockedDates.length === 0 ? (
          <p className="text-xs text-slate-500">{uxCopy.vacationEmptyHint}</p>
        ) : (
          <div data-testid="blocked-dates-list" className="flex flex-wrap gap-2 pt-1">
            {draft.blockedDates.map((d) => (
              <div
                key={d}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 tabular-nums"
              >
                <span dir="ltr">{d}</span>
                <button
                  type="button"
                  data-testid={`remove-blocked-date-${d}`}
                  onClick={() => removeBlockedDate(d)}
                  aria-label={`${uiText(isAr).common.supprimer} ${d}`}
                  className="text-slate-400 hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
