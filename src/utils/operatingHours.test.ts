import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultWeeklySchedule,
  isProviderSlotAvailable,
  parseProviderAvailabilitySnapshot,
} from './marketplace.ts';
import {
  WORKING_HOURS_PRESETS,
  applySimpleOperatingHoursToSchedule,
  deriveSlotsFromOperatingHours,
  expandVacationDateRange,
  formatOperatingDaysCompact,
  formatOperatingHoursSummary,
  inferOperatingHoursFromSchedule,
  isPresetActive,
} from './operatingHours.ts';

test('deriveSlotsFromOperatingHours maps tradesperson hour ranges cleanly to booking windows', () => {
  assert.deepEqual(deriveSlotsFromOperatingHours({ startHour: 8, endHour: 19 }), [
    '09:00 - 12:00',
    '14:00 - 17:00',
  ]);
  assert.deepEqual(deriveSlotsFromOperatingHours({ startHour: 8, endHour: 20 }), [
    '09:00 - 12:00',
    '14:00 - 17:00',
    '18:00 - 20:00',
  ]);
  assert.deepEqual(deriveSlotsFromOperatingHours({ startHour: 8, endHour: 13 }), [
    '09:00 - 12:00',
  ]);
  assert.deepEqual(deriveSlotsFromOperatingHours({ startHour: 14, endHour: 20 }), [
    '14:00 - 17:00',
    '18:00 - 20:00',
  ]);
});

test('applySimpleOperatingHoursToSchedule syncs days, operatingHours, and isProviderSlotAvailable', () => {
  const base = createDefaultWeeklySchedule('prov-1');
  assert.equal(isPresetActive(base, WORKING_HOURS_PRESETS[0]), true);

  const updated = applySimpleOperatingHoursToSchedule(base, {
    enabledDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    startHour: 8,
    endHour: 20,
  });

  assert.deepEqual(updated.operatingHours, { startHour: 8, endHour: 20 });
  assert.equal(updated.days.sat.enabled, false);
  assert.equal(updated.days.sun.enabled, false);
  assert.equal(updated.days.mon.enabled, true);
  assert.deepEqual(updated.days.mon.slots, ['09:00 - 12:00', '14:00 - 17:00', '18:00 - 20:00']);

  // 2026-11-23 is Monday, 2026-11-28 is Saturday
  assert.equal(isProviderSlotAvailable(updated, '2026-11-23', '18:00 - 20:00'), true);
  assert.equal(isProviderSlotAvailable(updated, '2026-11-28', '09:00 - 12:00'), false);
});

test('formatOperatingHoursSummary and formatOperatingDaysCompact produce natural FR and AR summaries', () => {
  const defaultSched = createDefaultWeeklySchedule('prov-1');
  assert.equal(formatOperatingHoursSummary(defaultSched, 'fr'), 'Lun–Sam · 8h–19h');
  assert.equal(formatOperatingHoursSummary(defaultSched, 'ar'), 'الإثنين–السبت · 08:00–19:00');

  const allWeek = applySimpleOperatingHoursToSchedule(defaultSched, {
    enabledDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    startHour: 8,
    endHour: 20,
  });
  assert.equal(formatOperatingHoursSummary(allWeek, 'fr'), '7j/7 · 8h–20h');
  assert.equal(formatOperatingHoursSummary(allWeek, 'ar'), 'طوال الأسبوع · 08:00–20:00');

  assert.equal(formatOperatingDaysCompact(['mon', 'wed', 'fri'], 'fr'), 'Lun, Mer, Ven');
  assert.equal(formatOperatingDaysCompact([], 'fr'), 'Aucun jour actif');
  assert.equal(formatOperatingDaysCompact([], 'ar'), 'لا توجد أيام عمل');
});

test('inferOperatingHoursFromSchedule and parseProviderAvailabilitySnapshot preserve legacy and new docs', () => {
  const parsedNew = parseProviderAvailabilitySnapshot('prov-2', {
    operatingHours: { startHour: 9, endHour: 18 },
    blockedDates: ['2026-08-10'],
    acceptsUrgentSameDay: false,
  });
  assert.ok(parsedNew);
  assert.deepEqual(parsedNew.operatingHours, { startHour: 9, endHour: 18 });
  assert.deepEqual(inferOperatingHoursFromSchedule(parsedNew), { startHour: 9, endHour: 18 });

  // Legacy doc without operatingHours infers from active slots
  const legacyDoc = parseProviderAvailabilitySnapshot('prov-3', {
    days: {
      mon: { enabled: true, slots: ['09:00 - 12:00'] },
      tue: { enabled: false, slots: [] },
      wed: { enabled: false, slots: [] },
      thu: { enabled: false, slots: [] },
      fri: { enabled: false, slots: [] },
      sat: { enabled: false, slots: [] },
      sun: { enabled: false, slots: [] },
    },
    blockedDates: [],
    acceptsUrgentSameDay: true,
  });
  assert.deepEqual(inferOperatingHoursFromSchedule(legacyDoc), { startHour: 8, endHour: 13 });
});

test('expandVacationDateRange handles single days, inclusive multi-day ranges, and max cap', () => {
  assert.deepEqual(expandVacationDateRange('2026-08-01'), ['2026-08-01']);
  assert.deepEqual(expandVacationDateRange('2026-08-01', '2026-08-04'), [
    '2026-08-01',
    '2026-08-02',
    '2026-08-03',
    '2026-08-04',
  ]);
  // Reversed end date falls back to single start date
  assert.deepEqual(expandVacationDateRange('2026-08-05', '2026-08-02'), ['2026-08-05']);
  // Max range cap respected
  const capped = expandVacationDateRange('2026-08-01', '2026-10-01', 10);
  assert.equal(capped.length, 10);
});
