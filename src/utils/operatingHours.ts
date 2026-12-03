import {
  WEEKDAY_KEYS,
  type LanguageCode,
  type OperatingHoursRange,
  type ProviderWeeklySchedule,
  type TimeSlot,
  type WeekdayKey,
} from './marketplace.ts';

export const DEFAULT_OPERATING_HOURS: OperatingHoursRange = {
  startHour: 8,
  endHour: 19,
};

export const OPERATING_START_HOURS = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
] as const;

export const OPERATING_END_HOURS = [
  7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
] as const;

export interface WorkingHoursPreset {
  id: 'standard_morocco' | 'weekdays' | 'all_week';
  days: WeekdayKey[];
  startHour: number;
  endHour: number;
}

export const WORKING_HOURS_PRESETS: readonly WorkingHoursPreset[] = [
  {
    id: 'standard_morocco',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    startHour: 8,
    endHour: 19,
  },
  {
    id: 'weekdays',
    days: ['mon', 'tue', 'wed', 'thu', 'fri'],
    startHour: 9,
    endHour: 18,
  },
  {
    id: 'all_week',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    startHour: 8,
    endHour: 20,
  },
] as const;

export const WEEKDAY_SHORT_LABELS: Record<WeekdayKey, { fr: string; ar: string }> = {
  mon: { fr: 'Lun', ar: 'الإثنين' },
  tue: { fr: 'Mar', ar: 'الثلاثاء' },
  wed: { fr: 'Mer', ar: 'الأربعاء' },
  thu: { fr: 'Jeu', ar: 'الخميس' },
  fri: { fr: 'Ven', ar: 'الجمعة' },
  sat: { fr: 'Sam', ar: 'السبت' },
  sun: { fr: 'Dim', ar: 'الأحد' },
};

export const WEEKDAY_COMPACT_LABELS: Record<WeekdayKey, { fr: string; ar: string }> = {
  mon: { fr: 'Lun', ar: 'إث' },
  tue: { fr: 'Mar', ar: 'ثل' },
  wed: { fr: 'Mer', ar: 'أر' },
  thu: { fr: 'Jeu', ar: 'خم' },
  fri: { fr: 'Ven', ar: 'جم' },
  sat: { fr: 'Sam', ar: 'سب' },
  sun: { fr: 'Dim', ar: 'أح' },
};

export function sanitizeOperatingHours(
  raw: Partial<OperatingHoursRange> | null | undefined
): OperatingHoursRange {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_OPERATING_HOURS };
  }
  const parsedStart = Number(raw.startHour);
  const parsedEnd = Number(raw.endHour);
  const startHour = Number.isFinite(parsedStart)
    ? Math.max(0, Math.min(22, Math.floor(parsedStart)))
    : DEFAULT_OPERATING_HOURS.startHour;
  const candidateEnd = Number.isFinite(parsedEnd)
    ? Math.max(1, Math.min(23, Math.floor(parsedEnd)))
    : DEFAULT_OPERATING_HOURS.endHour;
  const endHour = candidateEnd > startHour ? candidateEnd : Math.min(23, startHour + 1);
  return { startHour, endHour };
}

/**
 * Maps simple tradesperson operating hours (e.g. 8h-19h) into compatible booking time windows
 * so existing client booking & double-booking lock checks remain 100% functional.
 */
export function deriveSlotsFromOperatingHours(hours: OperatingHoursRange): TimeSlot[] {
  const safe = sanitizeOperatingHours(hours);
  const slots: TimeSlot[] = [];

  if (safe.startHour < 12 && safe.endHour > 9) {
    slots.push('09:00 - 12:00');
  }
  if (safe.startHour < 17 && safe.endHour > 14) {
    slots.push('14:00 - 17:00');
  }
  if (safe.startHour < 20 && safe.endHour >= 20) {
    slots.push('18:00 - 20:00');
  }

  return slots.length > 0 ? slots : ['09:00 - 12:00'];
}

export function inferOperatingHoursFromSchedule(
  schedule: ProviderWeeklySchedule | null | undefined
): OperatingHoursRange {
  if (!schedule) return { ...DEFAULT_OPERATING_HOURS };
  if (schedule.operatingHours) {
    return sanitizeOperatingHours(schedule.operatingHours);
  }

  const activeSlots = new Set<TimeSlot>();
  for (const key of WEEKDAY_KEYS) {
    const day = schedule.days[key];
    if (day?.enabled) {
      for (const s of day.slots) activeSlots.add(s);
    }
  }

  if (activeSlots.size === 0) {
    return { ...DEFAULT_OPERATING_HOURS };
  }
  const hasMorning = activeSlots.has('09:00 - 12:00');
  const hasAfternoon = activeSlots.has('14:00 - 17:00');
  const hasEvening = activeSlots.has('18:00 - 20:00');

  if (hasMorning && hasEvening) return { startHour: 8, endHour: 20 };
  if (hasMorning && hasAfternoon) return { startHour: 8, endHour: 19 };
  if (hasAfternoon && hasEvening) return { startHour: 14, endHour: 20 };
  if (hasMorning) return { startHour: 8, endHour: 13 };
  if (hasAfternoon) return { startHour: 14, endHour: 18 };
  return { startHour: 18, endHour: 21 };
}

export function getEnabledWeekdays(schedule: ProviderWeeklySchedule): WeekdayKey[] {
  return WEEKDAY_KEYS.filter((day) => Boolean(schedule.days[day]?.enabled));
}

export function applySimpleOperatingHoursToSchedule(
  schedule: ProviderWeeklySchedule,
  updates: {
    enabledDays?: WeekdayKey[];
    startHour?: number;
    endHour?: number;
  }
): ProviderWeeklySchedule {
  const currentHours = inferOperatingHoursFromSchedule(schedule);
  const nextHours = sanitizeOperatingHours({
    startHour: updates.startHour ?? currentHours.startHour,
    endHour: updates.endHour ?? currentHours.endHour,
  });
  const nextEnabledSet = new Set<WeekdayKey>(
    updates.enabledDays ?? getEnabledWeekdays(schedule)
  );
  const derivedSlots = deriveSlotsFromOperatingHours(nextHours);

  const nextDays = { ...schedule.days };
  for (const day of WEEKDAY_KEYS) {
    const enabled = nextEnabledSet.has(day);
    nextDays[day] = {
      enabled,
      slots: enabled ? [...derivedSlots] : [],
    };
  }

  return {
    ...schedule,
    operatingHours: nextHours,
    days: nextDays,
  };
}

export function formatHourLabel(hour: number, lang: LanguageCode): string {
  const safe = Math.max(0, Math.min(23, Math.floor(hour)));
  if (lang === 'ar') {
    return `${String(safe).padStart(2, '0')}:00`;
  }
  return `${safe}h`;
}

export function formatHourOptionLabel(hour: number): string {
  const safe = Math.max(0, Math.min(23, Math.floor(hour)));
  return `${String(safe).padStart(2, '0')}:00`;
}

export function formatOperatingDaysCompact(
  enabledDays: WeekdayKey[],
  lang: LanguageCode
): string {
  const ordered = WEEKDAY_KEYS.filter((d) => enabledDays.includes(d));
  if (ordered.length === 0) {
    return lang === 'ar' ? 'لا توجد أيام عمل' : 'Aucun jour actif';
  }
  if (ordered.length === 7) {
    return lang === 'ar' ? 'طوال الأسبوع' : '7j/7';
  }

  // Group contiguous runs of days (e.g., Lun–Sam, Lun–Ven)
  const indices = ordered.map((d) => WEEKDAY_KEYS.indexOf(d));
  const runs: Array<[number, number]> = [];
  let runStart = indices[0];
  let prev = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const idx = indices[i];
    if (idx === prev + 1) {
      prev = idx;
    } else {
      runs.push([runStart, prev]);
      runStart = idx;
      prev = idx;
    }
  }
  runs.push([runStart, prev]);

  const labels = WEEKDAY_SHORT_LABELS;
  const separator = lang === 'ar' ? '، ' : ', ';
  return runs
    .map(([startIdx, endIdx]) => {
      const startKey = WEEKDAY_KEYS[startIdx];
      const endKey = WEEKDAY_KEYS[endIdx];
      const startText = lang === 'ar' ? labels[startKey].ar : labels[startKey].fr;
      if (startIdx === endIdx) return startText;
      const endText = lang === 'ar' ? labels[endKey].ar : labels[endKey].fr;
      if (endIdx === startIdx + 1) return `${startText}${separator}${endText}`;
      return `${startText}–${endText}`;
    })
    .join(separator);
}

export function formatOperatingHoursSummary(
  schedule: ProviderWeeklySchedule,
  lang: LanguageCode
): string {
  const enabledDays = getEnabledWeekdays(schedule);
  const daysText = formatOperatingDaysCompact(enabledDays, lang);
  if (enabledDays.length === 0) return daysText;
  const hours = inferOperatingHoursFromSchedule(schedule);
  const rangeText = `${formatHourLabel(hours.startHour, lang)}–${formatHourLabel(hours.endHour, lang)}`;
  return `${daysText} · ${rangeText}`;
}

export function isPresetActive(
  schedule: ProviderWeeklySchedule,
  preset: WorkingHoursPreset
): boolean {
  const enabledDays = getEnabledWeekdays(schedule);
  if (enabledDays.length !== preset.days.length) return false;
  if (!preset.days.every((d) => enabledDays.includes(d))) return false;
  const hours = inferOperatingHoursFromSchedule(schedule);
  return hours.startHour === preset.startHour && hours.endHour === preset.endHour;
}

/**
 * Expands a single ISO date or inclusive vacation range `[startIso..endIso]` into valid sorted `YYYY-MM-DD` strings.
 */
export function expandVacationDateRange(
  startIso: string,
  endIso?: string,
  maxRangeDays = 30
): string[] {
  const isoPattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoPattern.test(startIso)) return [];
  const startMs = Date.parse(`${startIso}T12:00:00Z`);
  if (Number.isNaN(startMs)) return [];

  if (!endIso || !isoPattern.test(endIso) || endIso <= startIso) {
    return [startIso];
  }

  const endMs = Date.parse(`${endIso}T12:00:00Z`);
  if (Number.isNaN(endMs) || endMs < startMs) return [startIso];

  const results: string[] = [];
  const dayMs = 24 * 60 * 60 * 1000;
  const totalDays = Math.min(maxRangeDays, Math.floor((endMs - startMs) / dayMs) + 1);
  for (let i = 0; i < totalDays; i++) {
    results.push(new Date(startMs + i * dayMs).toISOString().slice(0, 10));
  }
  return results;
}
