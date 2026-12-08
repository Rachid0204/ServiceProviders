import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Columns2,
  MapPin,
  Maximize2,
  X,
} from 'lucide-react';
import {
  DEFAULT_CATEGORY_IMAGE,
  type LanguageCode,
  type VettedProvider,
} from '../utils/marketplace.ts';
import {
  getPortfolioGalleryStats,
  resolveProviderPortfolioGallery,
  type PortfolioGalleryItem,
} from '../utils/portfolioGallery.ts';
import { interpolateCopy, uiText } from '../i18n/uiCopy.ts';
import { BeforeAfterSlider } from './BeforeAfterSlider.tsx';

interface PortfolioGalleryShowcaseProps {
  provider: VettedProvider;
  lang: LanguageCode;
}

export const PortfolioGalleryShowcase: React.FC<PortfolioGalleryShowcaseProps> = ({
  provider,
  lang,
}) => {
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;
  const gallery = resolveProviderPortfolioGallery(provider);
  const stats = getPortfolioGalleryStats(provider);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const fallbackImg = DEFAULT_CATEGORY_IMAGE[provider.category];
  const providerName = isAr ? provider.fullNameAr : provider.fullNameFr;

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % gallery.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + gallery.length) % gallery.length
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, gallery.length]);

  if (gallery.length === 0) return null;

  const activeItem: PortfolioGalleryItem | null =
    lightboxIndex !== null && gallery[lightboxIndex] ? gallery[lightboxIndex] : null;

  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;

  return (
    <section
      data-testid="portfolio-gallery-showcase"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <Camera className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>{ux.portfolioPublicTitle}</span>
          </h2>
          <p className="text-xs text-slate-500">
            {stats.beforeAfterCount > 0
              ? ux.portfolioPublicSubtitle
              : ux.portfolioPublicSubtitleWorkOnly}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
          <span
            data-testid="portfolio-total-photos-stat"
            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 tabular-nums"
          >
            {stats.totalPhotos === 1
              ? ux.portfolioPhotoSingularLabel
              : interpolateCopy(ux.portfolioPhotosCountLabel, { v0: stats.totalPhotos })}
          </span>
          {stats.beforeAfterCount > 0 && (
            <span
              data-testid="portfolio-ba-count-stat"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 tabular-nums"
            >
              <Columns2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {interpolateCopy(ux.portfolioBeforeAfterCountLabel, {
                  v0: stats.beforeAfterCount,
                })}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Responsive Realizations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {gallery.map((item, idx) => {
          const isBeforeAfter = item.kind === 'before_after' && Boolean(item.beforeImageUrl);
          const itemTitle = item.caption || `${providerName} — #${idx + 1}`;
          return (
            <article
              key={item.id}
              data-testid={isBeforeAfter ? 'portfolio-before-after-card' : 'portfolio-work-card'}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2.5"
            >
              {isBeforeAfter && item.beforeImageUrl ? (
                <BeforeAfterSlider
                  beforeUrl={item.beforeImageUrl}
                  afterUrl={item.imageUrl}
                  alt={itemTitle}
                  lang={lang}
                  fallbackUrl={fallbackImg}
                  testId={`before-after-slider-${item.id}`}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  aria-label={`${ux.portfolioOpenFullscreenLabel} — ${itemTitle}`}
                  className="group relative block w-full h-56 sm:h-64 rounded-xl overflow-hidden bg-slate-200 border border-slate-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <img
                    src={item.imageUrl}
                    alt={itemTitle}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src !== fallbackImg && !target.src.endsWith(fallbackImg)) {
                        target.src = fallbackImg;
                      }
                    }}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <span className="absolute bottom-2.5 end-2.5 p-1.5 rounded-lg bg-slate-900/75 text-white opacity-90 group-hover:bg-emerald-700 transition-colors">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                </button>
              )}

              <div className="flex items-start justify-between gap-2 px-0.5">
                <div className="min-w-0 space-y-0.5">
                  {item.caption && (
                    <p className="text-xs font-semibold text-slate-900 leading-snug">
                      {item.caption}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    {isBeforeAfter && (
                      <span className="font-semibold text-emerald-700">
                        {ux.portfolioBeforeAfterBadge}
                      </span>
                    )}
                    {item.quartier && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{item.quartier}</span>
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  aria-label={ux.portfolioOpenFullscreenLabel}
                  className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Full-Size Lightbox Modal */}
      {activeItem && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ux.portfolioPublicTitle}
          data-testid="portfolio-lightbox-modal"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="w-full max-w-3xl bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {activeItem.caption || providerName}
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {lightboxIndex + 1} / {gallery.length}
                  {activeItem.quartier ? ` · ${activeItem.quartier}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label={ux.portfolioCloseLightboxLabel}
                data-testid="portfolio-lightbox-close"
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-slate-100">
              {activeItem.kind === 'before_after' && activeItem.beforeImageUrl ? (
                <BeforeAfterSlider
                  key={activeItem.id}
                  beforeUrl={activeItem.beforeImageUrl}
                  afterUrl={activeItem.imageUrl}
                  alt={activeItem.caption || providerName}
                  lang={lang}
                  fallbackUrl={fallbackImg}
                  heightClassName="h-72 sm:h-[420px]"
                  testId="portfolio-lightbox-slider"
                />
              ) : (
                <div className="w-full h-72 sm:h-[420px] rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">
                  <img
                    src={activeItem.imageUrl}
                    alt={activeItem.caption || providerName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
            </div>

            {gallery.length > 1 && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((prev) =>
                      prev === null ? 0 : (prev - 1 + gallery.length) % gallery.length
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <PrevIcon className="w-4 h-4" />
                  <span>{ux.portfolioPrevPhotoBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((prev) =>
                      prev === null ? 0 : (prev + 1) % gallery.length
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <span>{ux.portfolioNextPhotoBtn}</span>
                  <NextIcon className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
