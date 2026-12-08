import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { OfflineIndicator } from '../components/OfflineIndicator.tsx';
import { TRANSLATIONS } from '../i18n/translations.ts';

const mockLocaleState = {
  lang: 'fr' as 'fr' | 'ar',
  t: TRANSLATIONS.fr,
  isAr: false,
  toggleLanguage: vi.fn(),
  setLanguage: vi.fn(),
};

vi.mock('../app/providers/LocaleContext.tsx', () => ({
  useLocale: () => mockLocaleState,
}));

const originalUserAgentDescriptor = Object.getOwnPropertyDescriptor(
  window.navigator,
  'userAgent'
);
const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(
  window.navigator,
  'onLine'
);
const originalMatchMedia = window.matchMedia;

function setMockUserAgent(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', {
    configurable: true,
    value: ua,
  });
}

function setMockOnLine(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online,
  });
}

function setMockStandalone(standalone: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === '(display-mode: standalone)' ? standalone : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('PWA Install Prompt & Offline Connectivity Indicator', () => {
  beforeEach(() => {
    mockLocaleState.lang = 'fr';
    mockLocaleState.t = TRANSLATIONS.fr;
    mockLocaleState.isAr = false;
    setMockUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36'
    );
    setMockOnLine(true);
    setMockStandalone(false);
  });

  afterEach(() => {
    if (originalUserAgentDescriptor) {
      Object.defineProperty(window.navigator, 'userAgent', originalUserAgentDescriptor);
    }
    if (originalOnLineDescriptor) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLineDescriptor);
    }
    window.matchMedia = originalMatchMedia;
  });

  it('captures beforeinstallprompt, prompts installation on click, and hides after acceptance', async () => {
    render(<PWAInstallButton />);
    expect(screen.queryByTestId('pwa-install-btn')).not.toBeInTheDocument();

    const promptMock = vi.fn(async () => undefined);
    const installEvent = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    };
    installEvent.prompt = promptMock;
    installEvent.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    const installBtn = await screen.findByTestId('pwa-install-btn');
    expect(installBtn).toBeInTheDocument();
    expect(installBtn.textContent).toContain('Installer');

    fireEvent.click(installBtn);

    await waitFor(() => {
      expect(promptMock).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('pwa-install-btn')).not.toBeInTheDocument();
    });
  });

  it('suppresses install UI when already running in standalone mode', () => {
    setMockStandalone(true);
    setMockUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    );

    render(<PWAInstallButton />);
    expect(screen.queryByTestId('pwa-install-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pwa-ios-install-btn')).not.toBeInTheDocument();
  });

  it('opens and closes bilingual iOS Safari install instructions in Arabic and French', () => {
    setMockUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    );
    mockLocaleState.lang = 'ar';
    mockLocaleState.t = TRANSLATIONS.ar;
    mockLocaleState.isAr = true;

    render(<PWAInstallButton />);
    const iosBtn = screen.getByTestId('pwa-ios-install-btn');
    expect(iosBtn.textContent).toContain('تثبيت');

    fireEvent.click(iosBtn);
    const modal = screen.getByTestId('pwa-ios-guide-modal');
    expect(modal).toBeInTheDocument();
    expect(modal.textContent).toContain('Safari');
    expect(modal.textContent).toContain('إضافة إلى الشاشة الرئيسية');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('pwa-ios-guide-modal')).not.toBeInTheDocument();
  });

  it('shows OfflineIndicator when browser goes offline and hides it when back online', () => {
    render(<OfflineIndicator />);
    expect(screen.queryByTestId('pwa-offline-indicator')).not.toBeInTheDocument();

    act(() => {
      setMockOnLine(false);
      window.dispatchEvent(new Event('offline'));
    });

    const banner = screen.getByTestId('pwa-offline-indicator');
    expect(banner).toBeInTheDocument();
    expect(banner.textContent).toContain('Mode hors ligne');

    act(() => {
      setMockOnLine(true);
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.queryByTestId('pwa-offline-indicator')).not.toBeInTheDocument();
  });
});
