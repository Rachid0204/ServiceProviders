import { uiText } from '../../i18n/uiCopy.ts';
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Wrench,
  ArrowRight,
  Navigation,
  CheckCircle2,
  Plus,
  Search,
  MapPin,
  Zap,
} from 'lucide-react';
import {
  CITY_COORDINATES,
  type MoroccanCity,
  type ServiceCategory,
} from '../../utils/marketplace.ts';
import { countSosAvailableProviders } from '../../utils/sosExpressLane.ts';
import { getTradeShortLabel } from '../../utils/tradeMeta.ts';
import { getActiveCities, getActiveTrades } from '../../utils/catalogHelpers.ts';
import { formatHeroSosAvailabilityLabel, getHomepageTrustMetrics } from '../../utils/uxHelpers.ts';
import { useLocale } from '../../app/providers/LocaleContext.tsx';
import { useAuthSession } from '../../app/providers/AuthSessionContext.tsx';
import { useProvidersDomain } from '../../app/providers/ProvidersContext.tsx';
import { useModalsState } from '../../app/providers/ModalsStateContext.tsx';
import { buildHomePageMeta, usePageMeta } from '../../hooks/usePageMeta.ts';
import { ROUTE_PATHS, buildServiceCategoryPath } from '../../app/routePaths.ts';
import { ProviderDiscoverySection } from '../../components/ProviderDiscoverySection.tsx';
import { OptimizedPicture } from '../../components/OptimizedPicture.tsx';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { lang, t, isAr } = useLocale();
  const { firebaseUser, userProfile, isVerified, effectiveRole } = useAuthSession();
  const { allProviders, systemSettings } = useProvidersDomain();
  const { setAuthModalIntent, setIsPostJobModalOpen, openPostJobModal } = useModalsState();

  usePageMeta(buildHomePageMeta(lang));

  const [nearMeActive, setNearMeActive] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [heroTrade, setHeroTrade] = useState<ServiceCategory | 'ALL'>('ALL');
  const [heroCity, setHeroCity] = useState<MoroccanCity | 'ALL'>('ALL');

  const sosOnlineCount = useMemo(
    () => countSosAvailableProviders(allProviders, heroCity, heroTrade),
    [allProviders, heroCity, heroTrade]
  );
  const heroSosAvailabilityLabel = useMemo(
    () => formatHeroSosAvailabilityLabel(sosOnlineCount, lang),
    [sosOnlineCount, lang]
  );

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const basePath =
      heroTrade === 'ALL' ? ROUTE_PATHS.SERVICES : buildServiceCategoryPath(heroTrade);
    const params = new URLSearchParams();
    if (heroCity !== 'ALL') {
      params.set('city', heroCity);
    }
    const qs = params.toString();
    navigate(qs ? `${basePath}?${qs}` : basePath);
  };

  const handleOpenSosExpress = () => {
    if (firebaseUser) {
      if (!isVerified) {
        navigate(ROUTE_PATHS.VERIFY_EMAIL);
        return;
      }
      if (openPostJobModal) {
        openPostJobModal({
          urgency: 'urgent',
          category: heroTrade !== 'ALL' ? heroTrade : undefined,
          city: heroCity !== 'ALL' ? heroCity : undefined,
        });
      } else {
        setIsPostJobModalOpen(true);
      }
      return;
    }
    const basePath =
      heroTrade === 'ALL' ? ROUTE_PATHS.SERVICES : buildServiceCategoryPath(heroTrade);
    const params = new URLSearchParams();
    params.set('available', '1');
    if (heroCity !== 'ALL') {
      params.set('city', heroCity);
    }
    navigate(`${basePath}?${params.toString()}`);
  };

  const handleToggleNearMe = () => {
    if (nearMeActive) {
      setNearMeActive(false);
      setUserCoords(null);
      return;
    }

    setNearMeActive(true);
    const fallbackCity: MoroccanCity = userProfile?.city || 'Casablanca';
    const fallbackRef = CITY_COORDINATES[fallbackCity];

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setIsLocating(false);
          setUserCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: uiText(isAr).publicUi.maPositionGps,
          });
        },
        () => {
          setIsLocating(false);
          setUserCoords({
            lat: fallbackRef.lat,
            lng: fallbackRef.lng,
            label: isAr ? fallbackRef.labelAr : fallbackRef.labelFr,
          });
        },
        { timeout: 3500 }
      );
    } else {
      setUserCoords({
        lat: fallbackRef.lat,
        lng: fallbackRef.lng,
        label: isAr ? fallbackRef.labelAr : fallbackRef.labelFr,
      });
    }
  };

  const isAlreadyProvider = Boolean(
    firebaseUser && (effectiveRole === 'provider' || effectiveRole === 'both')
  );
  const becomeMaalemPath = !firebaseUser
    ? `${ROUTE_PATHS.REGISTER}?role=provider`
    : !isVerified
    ? ROUTE_PATHS.VERIFY_EMAIL
    : isAlreadyProvider
    ? ROUTE_PATHS.PROVIDER_DASHBOARD
    : ROUTE_PATHS.BECOME_PROVIDER;

  return (
    <>
      {/* Section 1: Editorial Split Hero + 4-Column Trust Strip */}
      <section className="bg-white border-b border-slate-200 py-8 sm:py-10 lg:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3.5">
                <p className="text-xs font-semibold text-emerald-700 tracking-wide">
                  {t.heroKicker}
                </p>
                <h1
                  className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-slate-900 leading-[1.16] tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  {t.heroTitle}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                  {t.heroSubtitle}
                </p>
              </div>

              {/* Intent-First Hero Search Bar (Trade + City -> Search) */}
              <form
                onSubmit={handleHeroSearch}
                aria-label={uiText(isAr).ux.heroSearchFormLabel}
                data-testid="hero-quick-search"
                className="bg-slate-50 border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-12 gap-2"
              >
                <div className="sm:col-span-5 relative">
                  <Wrench className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <select
                    aria-label={uiText(isAr).ux.heroTradeSelectLabel}
                    value={heroTrade}
                    onChange={(e) => setHeroTrade(e.target.value as ServiceCategory | 'ALL')}
                    className="w-full min-h-[44px] ps-9 pe-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="ALL">{uiText(isAr).ux.heroTradePlaceholder}</option>
                    {getActiveTrades(systemSettings.catalog).map((cat) => (
                      <option key={cat} value={cat}>
                        {getTradeShortLabel(cat, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4 relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <select
                    aria-label={uiText(isAr).ux.heroCitySelectLabel}
                    value={heroCity}
                    onChange={(e) => setHeroCity(e.target.value as MoroccanCity | 'ALL')}
                    className="w-full min-h-[44px] ps-9 pe-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="ALL">{uiText(isAr).ux.heroCityPlaceholder}</option>
                    {getActiveCities(systemSettings.catalog).map((city) => (
                      <option key={city} value={city}>
                        {t.cities[city]}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  className="sm:col-span-3 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Search className="w-4 h-4 shrink-0" />
                  <span>{uiText(isAr).ux.heroSearchBtn}</span>
                </button>
              </form>

              {/* Calm Secondary Actions below Hero Search */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <button
                  type="button"
                  data-testid="hero-sos-express-btn"
                  onClick={handleOpenSosExpress}
                  className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-h-[40px] text-sm font-semibold text-amber-900 hover:text-amber-700 transition-colors text-start cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{uiText(isAr).sosExpress.heroSosCta}</span>
                  {heroSosAvailabilityLabel && (
                    <span
                      data-testid="hero-sos-availability-suffix"
                      className="text-xs font-medium text-slate-500 tabular-nums"
                    >
                      · {heroSosAvailabilityLabel}
                    </span>
                  )}
                </button>
                <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                  ·
                </span>
                <button
                  type="button"
                  data-testid="home-post-need-cta"
                  onClick={() => {
                    if (firebaseUser) {
                      if (!isVerified) {
                        navigate(ROUTE_PATHS.VERIFY_EMAIL);
                        return;
                      }
                      setIsPostJobModalOpen(true);
                    } else {
                      setAuthModalIntent('client');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-semibold text-slate-800 hover:text-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-emerald-700" />
                  <span>{uiText(isAr).publicUi.publierUnBesoin2}</span>
                </button>
                <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!nearMeActive) handleToggleNearMe();
                    document.getElementById('providers')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-semibold text-slate-700 hover:text-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-emerald-700" />
                  <span>{t.nearMeToggle}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative h-full min-h-[240px] sm:min-h-[280px] rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                <OptimizedPicture
                  src="/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg"
                  alt={t.heroTitle}
                  width={1200}
                  height={670}
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  pictureClassName="block w-full h-full"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col justify-end p-5 sm:p-6 text-white">
                  <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{t.verifiedCinLabel}</span>
                  </div>
                  <p className="text-sm font-semibold mt-1">
                    {uiText(isAr).publicUi.diagnosticPrecisPonctualiteEtDevisTransparent}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column KPI / Trust Row (Evergreen cold-start value props until > 100 verified pros) */}
          <div
            data-testid="homepage-kpi-bar"
            className="mt-8 sm:mt-10 pt-7 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6"
          >
            {getHomepageTrustMetrics({
              verifiedProviderCount: allProviders.filter((p) => p.verifiedBadge).length,
              lang,
            }).map((metric) => (
              <div key={metric.id} data-testid={`homepage-kpi-${metric.id}`}>
                <div
                  className={`text-lg sm:text-xl font-bold tabular-nums ${
                    metric.tone === 'emerald'
                      ? 'text-emerald-700'
                      : metric.tone === 'amber'
                      ? 'text-amber-700'
                      : 'text-slate-900'
                  }`}
                >
                  {metric.value}
                </div>
                <div className="text-xs text-slate-600 mt-1">{metric.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 2: Unified 12-Trade Discovery & Service Provider Catalog */}
      <ProviderDiscoverySection
        showSectionHeader
        nearMeActive={nearMeActive}
        isLocating={isLocating}
        userCoords={userCoords}
        onToggleNearMe={handleToggleNearMe}
        onUpdateUserCoords={setUserCoords}
      />

      {/* Section 3: How It Works & Trust Guarantees */}
      <section id="how-it-works" className="py-12 lg:py-16 bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{t.howItWorksTitle}</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-2.5">
              <ShieldCheck className="w-6 h-6 text-emerald-700" />
              <h3 className="text-sm font-bold text-slate-900">{t.howItWorksStep1Title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{t.howItWorksStep1Desc}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-2.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-700" />
              <h3 className="text-sm font-bold text-slate-900">{t.howItWorksStep2Title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{t.howItWorksStep2Desc}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-2.5">
              <Navigation className="w-6 h-6 text-amber-700" />
              <h3 className="text-sm font-bold text-slate-900">{t.howItWorksStep3Title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{t.howItWorksStep3Desc}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Dedicated Pro / Maâlem Onboarding CTA Banner */}
      <section className="py-12 lg:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-slate-900 text-white rounded-2xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Wrench className="w-4 h-4" />
                <span>{uiText(isAr).publicUi.artisansMaalemsQualifies}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {uiText(isAr).publicUi.vousEtesUnMaalemQualifieDeveloppez}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                {uiText(isAr).publicUi.rejoignezGratuitementMoulLKhedmaConsultez}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to={becomeMaalemPath}
                data-testid="home-become-maalem-cta"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 text-sm font-semibold text-slate-900 bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-colors"
              >
                <span>
                  {isAlreadyProvider
                    ? t.providerDashboardTab
                    : uiText(isAr).publicUi.rejoindreEnTantQueMaalem}
                </span>
                <ArrowRight className="w-4 h-4 rtl:-scale-x-100" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
