import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { createDefaultWeeklySchedule, type ProviderWeeklySchedule } from '../utils/marketplace.ts';
import { ProviderAvailabilityCalendar } from '../components/dashboards/ProviderAvailabilityCalendar.tsx';

const mockSaveAvailability = vi.fn<(_: ProviderWeeklySchedule) => Promise<boolean>>();
let mockCurrentSchedule: ProviderWeeklySchedule = createDefaultWeeklySchedule('prov-hours-1');

vi.mock('../hooks/useProviderAvailability.ts', () => ({
  useProviderAvailability: () => ({
    schedule: mockCurrentSchedule,
    loading: false,
    saving: false,
    error: null,
    saveAvailability: mockSaveAvailability,
  }),
}));

describe('Simple Working Hours + Blocked Vacation Days UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentSchedule = createDefaultWeeklySchedule('prov-hours-1');
    mockSaveAvailability.mockResolvedValue(true);
  });

  it('replaces granular slot checkboxes with simple operating hours (Lun–Sam · 8h–19h), presets, and day toggles', async () => {
    render(
      <ProviderAvailabilityCalendar
        uid="prov-hours-1"
        lang="fr"
        t={TRANSLATIONS.fr}
      />
    );

    // No clinic-style granular time-slot checkboxes rendered
    expect(screen.queryByText('09:00 - 12:00')).toBeNull();
    expect(screen.queryByText('14:00 - 17:00')).toBeNull();
    expect(screen.queryByText('18:00 - 20:00')).toBeNull();

    // Default summary displays Lun–Sam · 8h–19h
    expect(screen.getByTestId('working-hours-summary').textContent).toBe('Lun–Sam · 8h–19h');

    // One-tap preset switches to 7j/7 · 8h–20h
    fireEvent.click(screen.getByTestId('working-hours-preset-all_week'));
    expect(screen.getByTestId('working-hours-summary').textContent).toBe('7j/7 · 8h–20h');
    expect(screen.getByTestId('working-day-sun').getAttribute('aria-pressed')).toBe('true');

    // Toggle Sunday off and change start/end hours
    fireEvent.click(screen.getByTestId('working-day-sun'));
    fireEvent.change(screen.getByTestId('working-start-hour'), { target: { value: '9' } });
    fireEvent.change(screen.getByTestId('working-end-hour'), { target: { value: '18' } });
    expect(screen.getByTestId('working-hours-summary').textContent).toBe('Lun–Sam · 9h–18h');

    // Save persists normalized operatingHours and synced weekday slots
    fireEvent.click(screen.getByTestId('working-hours-save-btn'));
    await waitFor(() => {
      expect(mockSaveAvailability).toHaveBeenCalledTimes(1);
    });
    const savedPayload = mockSaveAvailability.mock.calls[0][0];
    expect(savedPayload.operatingHours).toEqual({ startHour: 9, endHour: 18 });
    expect(savedPayload.days.sun.enabled).toBe(false);
    expect(savedPayload.days.mon.enabled).toBe(true);
    expect(screen.getByTestId('working-hours-saved-notice')).toBeTruthy();
  });

  it('supports blocking a multi-day vacation range and removing individual blocked dates', async () => {
    render(
      <ProviderAvailabilityCalendar
        uid="prov-hours-1"
        lang="fr"
        t={TRANSLATIONS.fr}
      />
    );

    fireEvent.change(screen.getByTestId('vacation-start-date'), {
      target: { value: '2026-12-20' },
    });
    fireEvent.change(screen.getByTestId('vacation-end-date'), {
      target: { value: '2026-12-22' },
    });
    fireEvent.click(screen.getByTestId('vacation-add-btn'));

    expect(screen.getByTestId('blocked-dates-list').textContent).toContain('2026-12-20');
    expect(screen.getByTestId('blocked-dates-list').textContent).toContain('2026-12-21');
    expect(screen.getByTestId('blocked-dates-list').textContent).toContain('2026-12-22');

    // Remove middle day
    fireEvent.click(screen.getByTestId('remove-blocked-date-2026-12-21'));
    expect(screen.getByTestId('blocked-dates-list').textContent).not.toContain('2026-12-21');

    fireEvent.click(screen.getByTestId('working-hours-save-btn'));
    await waitFor(() => {
      expect(mockSaveAvailability).toHaveBeenCalledTimes(1);
    });
    expect(mockSaveAvailability.mock.calls[0][0].blockedDates).toEqual([
      '2026-12-20',
      '2026-12-22',
    ]);
  });

  it('renders natural Moroccan Arabic labels with full RTL layout mirroring', () => {
    render(
      <ProviderAvailabilityCalendar
        uid="prov-hours-1"
        lang="ar"
        t={TRANSLATIONS.ar}
      />
    );

    const panel = screen.getByTestId('simple-working-hours-panel');
    expect(panel.getAttribute('dir')).toBe('rtl');
    expect(screen.getByTestId('working-hours-summary').textContent).toBe(
      'الإثنين–السبت · 08:00–19:00'
    );
    expect(screen.getByTestId('working-hours-save-btn').textContent).toContain('حفظ أوقات العمل');
  });
});
