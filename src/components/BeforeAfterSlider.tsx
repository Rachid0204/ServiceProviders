import React, { useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { LanguageCode } from '../utils/marketplace.ts';
import { clampComparisonPercent } from '../utils/portfolioGallery.ts';
import { uiText } from '../i18n/uiCopy.ts';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  alt: string;
  lang: LanguageCode;
  fallbackUrl?: string;
  initialPercent?: number;
  compact?: boolean;
  heightClassName?: string;
  testId?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  alt,
  lang,
  fallbackUrl,
  initialPercent = 50,
  compact = false,
  heightClassName,
  testId = 'before-after-slider',
}) => {
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;
  const [percent, setPercent] = useState<number>(() => clampComparisonPercent(initialPercent));

  const handleImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (!fallbackUrl) return;
    const target = e.currentTarget;
    if (target.src !== fallbackUrl && !target.src.endsWith(fallbackUrl)) {
      target.src = fallbackUrl;
    }
  };

  const containerHeight = heightClassName || (compact ? 'aspect-4/3' : 'h-56 sm:h-64');

  return (
    <div data-testid={testId} className="space-y-2">
      {/* Keep geometric visual comparison in LTR so left=Avant & right=Après match pointer drag in both FR and AR */}
      <div
        dir="ltr"
        className={`relative w-full ${containerHeight} rounded-xl overflow-hidden bg-slate-200 select-none border border-slate-200`}
      >
        {/* Base Layer: After (Completed Job) */}
        <img
          src={afterUrl}
          alt={`${alt} — ${ux.portfolioAfterLabel}`}
          className="absolute inset-0 w-full h-full object-cover"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={handleImgError}
        />

        {/* Clipped Overlay Layer: Before */}
        <div
          data-testid="before-after-overlay"
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={`${alt} — ${ux.portfolioBeforeLabel}`}
            className="w-full h-full object-cover"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={handleImgError}
          />
        </div>

        {/* Vertical Divider Line + Handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(15,23,42,0.45)]"
          style={{ left: `${percent}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white text-slate-900 shadow-md border border-slate-200 flex items-center justify-center">
            <MoveHorizontal className="w-4 h-4" />
          </div>
        </div>

        {/* Corner Labels */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-bold tracking-wide">
          {ux.portfolioBeforeLabel}
        </span>
        <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-emerald-700/90 text-white text-[10px] font-bold tracking-wide">
          {ux.portfolioAfterLabel}
        </span>

        {/* Accessible Full-Area Range Input for Touch & Keyboard Dragging */}
        <input
          type="range"
          min={0}
          max={100}
          value={percent}
          aria-label={ux.portfolioSliderAriaLabel}
          data-testid="before-after-range"
          onChange={(e) => setPercent(clampComparisonPercent(Number(e.target.value)))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10 m-0"
        />
      </div>

      {/* Quick Preset Controls (Helpful on 4G Mobile Touchscreens) */}
      <div className="flex items-center justify-center gap-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => setPercent(100)}
          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
            percent >= 85
              ? 'bg-slate-900 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          {ux.portfolioBeforeLabel}
        </button>
        <button
          type="button"
          onClick={() => setPercent(50)}
          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
            percent > 15 && percent < 85
              ? 'bg-emerald-700 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          {ux.portfolioCompareLabel}
        </button>
        <button
          type="button"
          onClick={() => setPercent(0)}
          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
            percent <= 15
              ? 'bg-emerald-800 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          {ux.portfolioAfterLabel}
        </button>
      </div>
    </div>
  );
};
