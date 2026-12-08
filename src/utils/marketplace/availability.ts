import {
  TIME_SLOTS,
  WEEKDAY_KEYS,
  type BookingRecord,
  type OperatingHoursRange,
  type ProviderWeeklySchedule,
  type TimeSlot,
  type WeekdayKey,
} from './types.ts';

export function createDefaultWeeklySchedule(uid = ''): ProviderWeeklySchedule {
  return {
    uid,
    operatingHours: { startHour: 8, endHour: 19 },
    days: {
      mon: { enabled: true, slots: ['09:00 - 12:00', '14:00 - 17:00'] },
      tue: { enabled: true, slots: ['09:00 - 12:00', '14:00 - 17:00'] },
      wed: { enabled: true, slots: ['09:00 - 12:00', '14:00 - 17:00'] },
      thu: { enabled: true, slots: ['09:00 - 12:00', '14:00 - 17:00'] },
      fri: { enabled: true, slots: ['09:00 - 12:00', '14:00 - 17:00'] },
      sat: { enabled: true, slots: ['09:00 - 12:00', '14:00 - 17:00'] },
      sun: { enabled: false, slots: [] },
    },
    blockedDates: [],
    acceptsUrgentSameDay: true,
  };
}

export const createDefaultAvailabilitySchedule = createDefaultWeeklySchedule;

export function getWeekdayKeyForIsoDate(dateIso: string): WeekdayKey | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso);
  if (!match) return null;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const keys: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return keys[dt.getUTCDay()] ?? null;
}

/**
 * Deterministic lock ID preventing double-booking a Maâlem on the exact same date & time slot.
 */
export function buildScheduleLockId(
  providerId: string,
  dateIso: string,
  timeSlot: TimeSlot
): string {
  const safeDate = dateIso.replace(/[^0-9]/g, '').slice(0, 8);
  const safeSlot = timeSlot.replace(/[^0-9]/g, '');
  return `${providerId}_${safeDate}_${safeSlot}`;
}

/**
 * Checks whether an active (non-cancelled, non-completed) booking already occupies a provider's slot.
 */
export function hasScheduleConflict(
  existingBookings: Pick<BookingRecord, 'providerId' | 'preferredDate' | 'preferredTimeSlot' | 'status'>[],
  candidate: { providerId: string; preferredDate: string; preferredTimeSlot: TimeSlot }
): boolean {
  return existingBookings.some(
    (b) =>
      b.providerId === candidate.providerId &&
      b.preferredDate === candidate.preferredDate &&
      b.preferredTimeSlot === candidate.preferredTimeSlot &&
      (b.status === 'pending' || b.status === 'accepted' || b.status === 'in_progress')
  );
}

const JS_DAY_TO_WEEKDAY: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * Parses a raw Firestore `/providerAvailability/{uid}` document snapshot into a typed `ProviderWeeklySchedule`.
 */
export function parseProviderAvailabilitySnapshot(
  uid: string,
  data: Record<string, unknown> | null | undefined
): ProviderWeeklySchedule | null {
  if (!data || typeof data !== 'object') return null;
  const defaults = createDefaultWeeklySchedule(uid);
  const days = { ...defaults.days };
  if (data.days && typeof data.days === 'object') {
    for (const key of WEEKDAY_KEYS) {
      const rawDay = (data.days as Record<string, { enabled?: boolean; slots?: unknown[] }>)[key];
      if (rawDay && typeof rawDay === 'object') {
        const validSlots = Array.isArray(rawDay.slots)
          ? rawDay.slots.filter((s): s is TimeSlot => TIME_SLOTS.includes(s as TimeSlot))
          : [];
        days[key as WeekdayKey] = {
          enabled: Boolean(rawDay.enabled),
          slots: validSlots,
        };
      }
    }
  }
  const blockedDates = Array.isArray(data.blockedDates)
    ? data.blockedDates
        .map(String)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .slice(0, 60)
    : [];

  let operatingHours: OperatingHoursRange | undefined;
  if (data.operatingHours && typeof data.operatingHours === 'object') {
    const rawHours = data.operatingHours as { startHour?: unknown; endHour?: unknown };
    const startHour = Number(rawHours.startHour);
    const endHour = Number(rawHours.endHour);
    if (
      Number.isInteger(startHour) &&
      Number.isInteger(endHour) &&
      startHour >= 0 &&
      startHour <= 22 &&
      endHour > startHour &&
      endHour <= 23
    ) {
      operatingHours = { startHour, endHour };
    }
  }

  return {
    uid,
    days,
    ...(operatingHours ? { operatingHours } : {}),
    blockedDates,
    acceptsUrgentSameDay: Boolean(data.acceptsUrgentSameDay ?? true),
  };
}

/**
 * Evaluates whether a provider's weekly calendar allows booking a specific date & time slot.
 * Intentional business behavior: if a provider has not yet saved a custom `/providerAvailability/{uid}`
 * document (`schedule == null`), all valid dates and standard `TIME_SLOTS` default to available.
 */
export function isProviderSlotAvailable(
  schedule: ProviderWeeklySchedule | null | undefined,
  dateIso: string,
  timeSlot: TimeSlot
): boolean {
  const cleanDate = dateIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false;
  const parsed = new Date(`${cleanDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (!TIME_SLOTS.includes(timeSlot)) return false;
  if (!schedule) return true;
  if (schedule.blockedDates.includes(cleanDate)) return false;
  const dayKey = JS_DAY_TO_WEEKDAY[parsed.getUTCDay()];
  const dayCfg = schedule.days[dayKey];
  if (!dayCfg || !dayCfg.enabled) return false;
  return dayCfg.slots.includes(timeSlot);
}
