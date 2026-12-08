import React from 'react';
import { WifiOff } from 'lucide-react';
import { useLocale } from '../app/providers/LocaleContext.tsx';
import { uiText } from '../i18n/uiCopy.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';

export const OfflineIndicator: React.FC = () => {
  const { isAr } = useLocale();
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  const copy = uiText(isAr).pwa;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-offline-indicator"
      className="fixed bottom-16 md:bottom-4 inset-x-3 sm:inset-x-auto sm:start-4 z-50 sm:max-w-sm flex items-center gap-2.5 rounded-xl bg-amber-600 px-3 py-2 text-white shadow-lg border border-amber-500/40"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 text-xs leading-snug">
        <span className="font-bold">{copy.offlineBannerTitle}</span>
        <span className="text-amber-50"> — {copy.offlineBannerDesc}</span>
      </div>
    </div>
  );
};
