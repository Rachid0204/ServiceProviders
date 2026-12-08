import { interpolateCopy, uiText } from '../i18n/uiCopy.ts';
import React, { useEffect, useState } from 'react';
import {
  MapPin,
  Star,
  ShieldCheck,
  Navigation,
  Eye,
  MessageCircle,
  Phone,
  Clock,
  Lock,
  Heart,
  Info,
  BadgeCheck,
  Camera,
  GraduationCap,
} from 'lucide-react';
import {
  DEFAULT_CATEGORY_IMAGE,
  formatMadCurrency,
  buildWhatsAppUrl,
  maskMoroccanPhone,
  type LanguageCode,
  type VettedProvider,
} from '../utils/marketplace.ts';
import { TRADE_META, getTradeShortLabel } from '../utils/tradeMeta.ts';
import { formatProviderCalloutSignal } from '../utils/uxHelpers.ts';
import {
  formatProviderServiceZonesSummary,
  getLocalizedNeighborhoodName,
  hasConfiguredServiceZones,
} from '../utils/serviceZones.ts';
import { getPortfolioGalleryStats } from '../utils/portfolioGallery.ts';
import type { Translations } from '../i18n/translations.ts';
import { useToast } from './ToastProvider.tsx';
import { OptimizedPicture } from './OptimizedPicture.tsx';

interface ProviderCardProps {
  provider: VettedProvider;
  lang: LanguageCode;
  t: Translations;
  isFavorite?: boolean;
  cmiEscrowEnabled?: boolean;
  onToggleFavorite?: (providerId: string) => void;
  onViewDetails: (provider: VettedProvider) => void;
  onBookProvider: (provider: VettedProvider) => void;
}

export const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  lang,
  t,
  isFavorite = false,
  cmiEscrowEnabled = false,
  onToggleFavorite,
  onViewDetails,
  onBookProvider,
}) => {
  const [contactRevealed, setContactRevealed] = useState(false);
  const [cinTooltipOpen, setCinTooltipOpen] = useState(false);
  const [imgSrc, setImgSrc] = useState(
    provider.portfolioImages[0] || DEFAULT_CATEGORY_IMAGE[provider.category]
  );

  useEffect(() => {
    setContactRevealed(false);
    setCinTooltipOpen(false);
    setImgSrc(provider.portfolioImages[0] || DEFAULT_CATEGORY_IMAGE[provider.category]);
  }, [provider.id, provider.portfolioImages, provider.category]);

  const { showToast } = useToast();
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;
  const displayName = isAr ? provider.fullNameAr : provider.fullNameFr;
  const displayQuartier = isAr
    ? provider.location.quartierAr && provider.location.quartierAr !== provider.location.quartier
      ? provider.location.quartierAr
      : getLocalizedNeighborhoodName(provider.location.city, provider.location.quartier, 'ar')
    : provider.location.quartier;
  const displayBio = isAr ? provider.bioAr : provider.bioFr;
  const displaySkills = isAr ? provider.skillsAr : provider.skills;
  const maskedPhone = provider.phoneMasked || maskMoroccanPhone(provider.phone);
  const hasDirectPhone = Boolean(
    provider.phone && /^\+212[5-7]\d{8}$/.test(provider.phone.replace(/\s+/g, ''))
  );
  const TradeIcon = TRADE_META[provider.category].icon;
  const calloutSignal = formatProviderCalloutSignal(provider.fixedVisitFeeMAD, lang);
  const hasMeasuredResponse =
    typeof provider.responseMinutes === 'number' && provider.responseMinutes > 0;
  const responseLabel = hasMeasuredResponse
    ? interpolateCopy(ux.responseMeasuredLabel, { v0: provider.responseMinutes as number })
    : null;
  const serviceZonesSummary = hasConfiguredServiceZones(provider)
    ? formatProviderServiceZonesSummary(provider, lang, 2)
    : '';
  const portfolioStats = getPortfolioGalleryStats(provider);
  const showPortfolioProof =
    (portfolioStats.hasCustomPhotos || portfolioStats.beforeAfterCount > 0) &&
    portfolioStats.totalPhotos > 0;
  const portfolioProofLabel =
    portfolioStats.beforeAfterCount > 0
      ? interpolateCopy(ux.portfolioCardProofWithBa, {
          v0: portfolioStats.totalPhotos,
          v1: portfolioStats.beforeAfterCount,
        })
      : portfolioStats.totalPhotos === 1
      ? ux.portfolioCardProofSingleLabel
      : interpolateCopy(ux.portfolioCardProofLabel, { v0: portfolioStats.totalPhotos });
  const cinTooltipId = `cin-tooltip-${provider.id}`;

  const providerWhatsappUrl =
    contactRevealed && hasDirectPhone
      ? buildWhatsAppUrl({
          phone: provider.phone,
          lang,
          providerName: displayName,
          category: t.categories[provider.category],
        })
      : '';
  const telHref =
    contactRevealed && hasDirectPhone
      ? `tel:${provider.phone.replace(/[^\d+]/g, '')}`
      : '';

  return (
    <article className="bg-white border border-slate-200 rounded-xl flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5">
      <div>
        <div className="relative h-44 bg-slate-100 rounded-t-xl overflow-hidden group">
          <button
            type="button"
            onClick={() => onViewDetails(provider)}
            aria-label={`${ux.openProviderProfileAria} ${displayName}`}
            className="block w-full h-full text-start cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
          >
            <OptimizedPicture
              src={imgSrc}
              alt={displayName}
              width={800}
              height={597}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => {
                const fallback = DEFAULT_CATEGORY_IMAGE[provider.category];
                if (imgSrc !== fallback) setImgSrc(fallback);
              }}
              pictureClassName="block w-full h-full"
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

            <div className="absolute bottom-3 inset-x-4 flex items-center justify-between gap-2 text-white text-xs">
              <span
                data-testid="provider-proximity-label"
                className="font-medium flex items-center gap-1 truncate"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">
                  {t.cities[provider.location.city]} – {displayQuartier}
                </span>
              </span>
              <span className="tabular-nums font-semibold flex items-center gap-1 shrink-0">
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                <span>{provider.ratingAvg.toFixed(1)}</span>
                <span className="text-slate-200 font-normal">({provider.reviewCount})</span>
              </span>
            </div>
          </button>

          {/* Clean 40x40px Favorite Button Only (zero top-image pill clutter) */}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => {
                onToggleFavorite(provider.id);
                showToast(
                  isFavorite
                    ? ux.toastFavoriteRemoved
                    : ux.toastFavoriteAdded,
                  'info'
                );
              }}
              aria-pressed={isFavorite}
              aria-label={isFavorite ? t.removeFavoriteLabel : t.saveFavoriteLabel}
              className={`absolute top-2.5 end-2.5 w-10 h-10 rounded-lg inline-flex items-center justify-center shadow-xs transition-colors cursor-pointer ${
                isFavorite
                  ? 'bg-rose-600 text-white'
                  : 'bg-white/90 text-slate-700 hover:bg-white hover:text-rose-600'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-white' : ''}`} />
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-2.5">
          {/* Category + Availability Line (Zero-Pill Typography) */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 truncate">
              <TradeIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{getTradeShortLabel(provider.category, lang)}</span>
            </span>
            <span
              className={`shrink-0 ${
                provider.isAvailableNow ? 'text-emerald-700 font-semibold' : 'text-slate-500'
              }`}
            >
              {provider.isAvailableNow ? t.availableNowText : t.busyScheduledText}
            </span>
          </div>

          <h3 className="text-base font-bold text-slate-900 leading-snug">
            <button
              type="button"
              onClick={() => onViewDetails(provider)}
              className="text-start hover:text-emerald-700 transition-colors cursor-pointer focus:outline-none focus-visible:underline"
            >
              {displayName}
            </button>
          </h3>

          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{displayBio}</p>

          {/* Editorial Unboxed Trust & Track-Record Metadata */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500 pt-0.5">
            {provider.verifiedBadge ? (
              <div
                className="relative inline-flex items-center"
                onMouseEnter={() => setCinTooltipOpen(true)}
                onMouseLeave={() => setCinTooltipOpen(false)}
              >
                <button
                  type="button"
                  data-testid="cin-verified-badge"
                  aria-label={ux.cinInfoAriaLabel}
                  aria-expanded={cinTooltipOpen}
                  aria-describedby={cinTooltipOpen ? cinTooltipId : undefined}
                  onClick={() => setCinTooltipOpen((prev) => !prev)}
                  onFocus={() => setCinTooltipOpen(true)}
                  onBlur={() => setCinTooltipOpen(false)}
                  className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:text-emerald-800 focus:outline-none focus-visible:underline cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.verifiedCinLabel}</span>
                  <Info className="w-3 h-3 text-emerald-600/80 shrink-0" />
                </button>
                {cinTooltipOpen && (
                  <div
                    id={cinTooltipId}
                    role="tooltip"
                    data-testid="cin-verified-tooltip"
                    className="absolute bottom-full start-0 mb-2 z-30 w-64 p-3 rounded-xl bg-slate-900 text-white text-[11px] leading-relaxed shadow-lg text-start"
                  >
                    <div className="font-bold text-emerald-300 mb-0.5">{ux.cinTooltipTitle}</div>
                    <p className="text-slate-100">{ux.cinTooltipBody}</p>
                  </div>
                )}
              </div>
            ) : (
              <span className="text-slate-500 font-medium">
                {uiText(isAr).publicUi.verificationEnCours}
              </span>
            )}
            {provider.ofpptVerified && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="ofppt-verified-badge"
                  className="inline-flex items-center gap-1 font-semibold text-indigo-700"
                >
                  <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                  <span>{ux.ofpptVerifiedBadge}</span>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {provider.experienceYears} {t.experienceYears}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {provider.completedJobs} {t.jobsCompleted}
            </span>
            {responseLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="provider-response-time"
                  className="inline-flex items-center gap-1 tabular-nums text-slate-600"
                >
                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{responseLabel}</span>
                </span>
              </>
            )}
            {provider.distanceKm != null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold tabular-nums">
                  <Navigation className="w-3 h-3" />
                  {provider.distanceKm} {t.distanceAwayUnit}
                </span>
              </>
            )}
          </div>

          {/* Verified Reviews Tied Only to Completed Bookings */}
          <div
            data-testid="verified-reviews-signal"
            className="flex items-center gap-1.5 text-[11px] text-slate-600"
          >
            <BadgeCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">
              {provider.reviewCount > 0
                ? `${interpolateCopy(ux.verifiedReviewsCount, { v0: provider.reviewCount })} · ${ux.verifiedReviewsCompletedOnly}`
                : ux.verifiedReviewsNewPro}
            </span>
          </div>

          {serviceZonesSummary && (
            <div
              data-testid="provider-service-zones"
              className="flex items-center gap-1.5 text-[11px] text-slate-600 truncate"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="truncate">
                <span className="font-semibold text-slate-700">{ux.serviceZonesCardLabel} :</span>{' '}
                {serviceZonesSummary}
              </span>
            </div>
          )}

          {showPortfolioProof && (
            <div
              data-testid="provider-portfolio-proof"
              className="flex items-center gap-1.5 text-[11px] text-emerald-800 font-medium truncate"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="truncate tabular-nums">{portfolioProofLabel}</span>
            </div>
          )}

          {displaySkills.length > 0 && (
            <div className="text-xs text-slate-500 truncate">
              {displaySkills.slice(0, 3).join(' · ')}
            </div>
          )}

          {/* Subtle Unboxed Payment Trust Line */}
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 pt-0.5">
            <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span className="truncate">
              {cmiEscrowEnabled
                ? uiText(isAr).publicUi.paiementApresInterventionOuSequestreCmi
                : uiText(isAr).publicUi.paiementEspecesApresIntervention}
            </span>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 rounded-b-xl space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold tabular-nums text-slate-900">
              {formatMadCurrency(provider.hourlyRateMAD, lang)}{' '}
              <span className="text-xs font-normal text-slate-500">{ux.perHourUnit}</span>
            </div>
            <div
              data-testid="provider-callout-signal"
              className={`text-[11px] truncate ${
                provider.fixedVisitFeeMAD <= 0
                  ? 'text-emerald-700 font-semibold'
                  : 'text-slate-600 font-medium'
              }`}
            >
              {calloutSignal}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onViewDetails(provider)}
              className="inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t.viewDetailsBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => onBookProvider(provider)}
              className="inline-flex items-center justify-center px-4 min-h-[40px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              {t.bookProviderBtn}
            </button>
          </div>
        </div>

        {/* Quiet Inline Masked Contact Gate (Preserves Provider Phone Privacy) */}
        {maskedPhone &&
          (!hasDirectPhone ? (
            <button
              type="button"
              onClick={() => onBookProvider(provider)}
              aria-label={`${t.bookProviderBtn} — ${displayName}`}
              className="w-full pt-2 border-t border-slate-200/70 inline-flex items-center justify-between gap-2 min-h-[36px] text-xs font-medium text-slate-600 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>{uiText(isAr).common.bookToRevealContact}</span>
              </span>
              <span className="font-mono-tabular text-slate-500" dir="ltr">
                {maskedPhone}
              </span>
            </button>
          ) : !contactRevealed ? (
            <button
              type="button"
              data-testid="reveal-provider-phone-btn"
              onClick={() => setContactRevealed(true)}
              aria-label={`${uiText(isAr).publicUi.afficherLeNumeroDe} ${displayName}`}
              className="w-full pt-2 border-t border-slate-200/70 inline-flex items-center justify-between gap-2 min-h-[36px] text-xs font-medium text-slate-600 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>{uiText(isAr).publicUi.afficherTelephoneWhatsapp}</span>
              </span>
              <span className="font-mono-tabular text-slate-500" dir="ltr">
                {maskedPhone}
              </span>
            </button>
          ) : (
            <div className="pt-2 border-t border-slate-200/70 grid grid-cols-2 gap-2">
              <a
                href={telHref}
                aria-label={`${uiText(isAr).publicUi.appeler} ${displayName}`}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[38px] text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="font-mono-tabular" dir="ltr">
                  {provider.phone}
                </span>
              </a>
              {providerWhatsappUrl && (
                <a
                  href={providerWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[38px] text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          ))}
      </div>
    </article>
  );
};
