import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useLocale } from '../app/providers/LocaleContext.tsx';
import { uiText } from '../i18n/uiCopy.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { resolveInstallCtaMode } from '../utils/pwaHelpers.ts';

export const PWAInstallButton: React.FC = () => {
  const { isAr } = useLocale();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const copy = uiText(isAr).pwa;
  const ctaMode = resolveInstallCtaMode({
    isInstalled,
    hasDeferredPrompt: isInstallable,
    isIOS,
  });

  useEffect(() => {
    if (!showIOSGuide) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowIOSGuide(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showIOSGuide]);

  if (ctaMode === 'hidden') {
    return null;
  }

  if (ctaMode === 'native') {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => {
          void install();
        }}
        title={copy.installBtnLabel}
        aria-label={copy.installBtnAria}
        className="inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] sm:min-h-[40px] px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-700 shrink-0" />
        <span className="hidden sm:inline">{copy.installBtnLabel}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        data-testid="pwa-ios-install-btn"
        onClick={() => setShowIOSGuide(true)}
        title={copy.iosInstallBtnLabel}
        aria-label={copy.installBtnAria}
        className="inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] sm:min-h-[40px] px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-700 shrink-0" />
        <span className="hidden sm:inline">{copy.iosInstallBtnLabel}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-guide-title"
            data-testid="pwa-ios-guide-modal"
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 inline-flex items-center justify-center shrink-0">
                  <Smartphone className="w-4.5 h-4.5" />
                </span>
                <h2
                  id="pwa-ios-guide-title"
                  className="text-base font-bold text-slate-900 leading-snug"
                >
                  {copy.iosGuideTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={copy.iosGuideCloseAria}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{copy.iosGuideSubtitle}</p>

            <ol className="space-y-2.5 text-xs text-slate-700">
              <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="w-5 h-5 rounded-md bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="flex-1 leading-relaxed">{copy.iosGuideStep1}</span>
                <Share className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              </li>
              <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="w-5 h-5 rounded-md bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="flex-1 leading-relaxed">{copy.iosGuideStep2}</span>
                <PlusSquare className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              </li>
              <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="w-5 h-5 rounded-md bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="flex-1 leading-relaxed">{copy.iosGuideStep3}</span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {copy.iosGuideCloseBtn}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
