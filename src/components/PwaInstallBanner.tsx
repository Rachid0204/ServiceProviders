import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import type { LanguageCode } from '../utils/marketplace.ts';
import { uiText } from '../i18n/uiCopy.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallBannerProps {
  lang: LanguageCode;
}

const DISMISS_KEY = 'mk_pwa_banner_dismissed';

export const PwaInstallBanner: React.FC<PwaInstallBannerProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).provider;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return true;
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
        return true;
      }
      return window.localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (dismissed || typeof window === 'undefined') return;
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [dismissed]);

  if (dismissed || !deferredPrompt) {
    return null;
  }

  const handleInstall = async () => {
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setDismissed(true);
      }
    } catch {
      // Ignore user prompt cancellation errors
    } finally {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
    setDismissed(true);
    setDeferredPrompt(null);
  };

  return (
    <div
      data-testid="pwa-install-banner"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/90 text-emerald-950 shadow-2xs"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-emerald-950 truncate">{copy.pwaInstallTitle}</p>
          <p className="text-[11px] text-emerald-800">{copy.pwaInstallSubtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => void handleInstall()}
          data-testid="pwa-install-btn"
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{copy.pwaInstallBtn}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          data-testid="pwa-dismiss-btn"
          aria-label={copy.pwaDismissBtn}
          className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 text-xs font-medium cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>{copy.pwaDismissBtn}</span>
        </button>
      </div>
    </div>
  );
};
