import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Car,
  ChevronDown,
  ChevronUp,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Star,
  X,
} from 'lucide-react';
import { uiText } from '../i18n/uiCopy';
import { shouldShowRawProviderCount } from '../utils/tradeMeta';
import {
  formatMadCurrency,
  type LanguageCode,
  type VettedProvider,
} from '../utils/marketplace';
import {
  formatRouteDistance,
  formatRouteDuration,
  resolveRouteOrigin,
  type SupportedTravelMode,
} from '../utils/mapsRouting';
import type { Translations } from '../i18n/translations';
import { RouteDisplay, type RouteDisplayState } from './maps/RouteDisplay';

// Interactive map & Advanced Markers via @vis.gl/react-google-maps:
// https://developers.google.com/maps/documentation/javascript/advanced-markers/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio

interface ProviderMapProps {
  providers: VettedProvider[];
  lang: LanguageCode;
  t: Translations;
  userCoords: { lat: number; lng: number; label?: string } | null;
  selectedProviderId?: string | null;
  onSelectProvider: (provider: VettedProvider) => void;
  onBookProvider: (provider: VettedProvider) => void;
}

const DEFAULT_MOROCCO_CENTER = { lat: 33.75, lng: -7.1 };
const MAP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const MAP_LIBRARIES = ['marker', 'routes'];

interface ProviderMarkerItemProps {
  provider: VettedProvider;
  lang: LanguageCode;
  t: Translations;
  isSelected: boolean;
  isRouteTarget: boolean;
  isInfoOpen: boolean;
  onMarkerClick: () => void;
  onCloseInfo: () => void;
  onShowRoute: () => void;
  onSelectProvider: (provider: VettedProvider) => void;
  onBookProvider: (provider: VettedProvider) => void;
}

const ProviderMarkerItem: React.FC<ProviderMarkerItemProps> = ({
  provider,
  lang,
  t,
  isSelected,
  isRouteTarget,
  isInfoOpen,
  onMarkerClick,
  onCloseInfo,
  onShowRoute,
  onSelectProvider,
  onBookProvider,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isAr = lang === 'ar';
  const displayName = isAr ? provider.fullNameAr : provider.fullNameFr;
  const displayQuartier = isAr
    ? provider.location.quartierAr || provider.location.quartier
    : provider.location.quartier;
  const priceLabel = formatMadCurrency(provider.hourlyRateMAD, lang);

  const badgeTone = isRouteTarget
    ? 'bg-emerald-900 ring-2 ring-emerald-300'
    : isSelected
    ? 'bg-slate-900'
    : provider.isAvailableNow
    ? 'bg-emerald-700'
    : 'bg-amber-700';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: provider.location.lat, lng: provider.location.lng }}
        title={`${displayName} · ${priceLabel}`}
        zIndex={isRouteTarget || isInfoOpen ? 50 : isSelected ? 30 : 10}
        onClick={onMarkerClick}
      >
        <div
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-white font-bold text-xs whitespace-nowrap shadow-md border-2 border-white transition-transform hover:scale-105 cursor-pointer ${badgeTone}`}
        >
          <span>{priceLabel}</span>
        </div>
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onCloseInfo}>
          <div className="space-y-2 p-0.5 text-slate-900" dir={isAr ? 'rtl' : 'ltr'}>
            <div>
              <div className="text-sm font-bold text-slate-900 leading-snug">{displayName}</div>
              <div className="text-xs text-slate-600 mt-0.5">
                {t.categories[provider.category]} · {t.cities[provider.location.city]} ({displayQuartier})
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 tabular-nums">
              <span>{priceLabel}/h</span>
              <span className="inline-flex items-center gap-1 text-amber-600">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                <span>
                  {provider.ratingAvg.toFixed(1)} ({provider.reviewCount})
                </span>
              </span>
            </div>

            {provider.distanceKm != null && (
              <div className="text-xs font-semibold text-emerald-700 tabular-nums">
                {provider.distanceKm} {t.distanceAwayUnit}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={onShowRoute}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
              >
                <RouteIcon className="w-3.5 h-3.5 text-emerald-700" />
                <span>{isAr ? 'عرض المسار ومدة الوصول' : "Voir l'itinéraire & durée"}</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectProvider(provider)}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer"
              >
                {t.viewDetailsBtn}
              </button>
              <button
                type="button"
                onClick={() => onBookProvider(provider)}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                {t.bookProviderBtn}
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface MapBoundsControllerProps {
  pointsKey: string;
  points: Array<{ lat: number; lng: number }>;
  disabled: boolean;
}

const MapBoundsController: React.FC<MapBoundsControllerProps> = ({
  pointsKey,
  points,
  disabled,
}) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (disabled || !map || !coreLib || points.length === 0) return;

    // Deduplicate coincident coordinates so fitBounds never collapses to a zero-area box (zoom 22)
    const seen: Record<string, boolean> = {};
    const uniquePoints: Array<{ lat: number; lng: number }> = [];
    for (const pt of points) {
      const key = `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`;
      if (!seen[key]) {
        seen[key] = true;
        uniquePoints.push(pt);
      }
    }

    if (uniquePoints.length === 1) {
      map.setCenter(uniquePoints[0]);
      map.setZoom(13);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    uniquePoints.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds, { top: 44, right: 44, bottom: 44, left: 44 });

    const listener = map.addListener('idle', () => {
      const currentZoom = map.getZoom();
      if (typeof currentZoom === 'number' && currentZoom > 15) {
        map.setZoom(15);
      }
      listener.remove();
    });

    return () => {
      listener.remove();
    };
  }, [map, coreLib, pointsKey, disabled]);

  return null;
};

export const ProviderMap: React.FC<ProviderMapProps> = ({
  providers,
  lang,
  t,
  userCoords,
  selectedProviderId,
  onSelectProvider,
  onBookProvider,
}) => {
  const isAr = lang === 'ar';
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const [openInfoProviderId, setOpenInfoProviderId] = useState<string | null>(null);
  const [routeTargetId, setRouteTargetId] = useState<string | null>(null);
  const [travelMode, setTravelMode] = useState<SupportedTravelMode>('DRIVING');
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [routeState, setRouteState] = useState<RouteDisplayState>({
    loading: false,
    error: null,
    summary: null,
  });

  const routeTargetProvider = useMemo(
    () => (routeTargetId ? providers.find((p) => p.id === routeTargetId) ?? null : null),
    [providers, routeTargetId]
  );

  const routeOrigin = useMemo(() => {
    if (!routeTargetProvider) return null;
    return resolveRouteOrigin(userCoords, routeTargetProvider.location.city, lang);
  }, [userCoords, routeTargetProvider, lang]);

  const routeDestination = useMemo(() => {
    if (!routeTargetProvider) return null;
    return {
      lat: routeTargetProvider.location.lat,
      lng: routeTargetProvider.location.lng,
    };
  }, [routeTargetProvider]);

  const visiblePoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (userCoords) {
      pts.push({ lat: userCoords.lat, lng: userCoords.lng });
    }
    providers.forEach((p) => {
      pts.push({ lat: p.location.lat, lng: p.location.lng });
    });
    return pts;
  }, [providers, userCoords]);

  const pointsKey = useMemo(
    () => visiblePoints.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|'),
    [visiblePoints]
  );

  const handleStartRoute = (provider: VettedProvider) => {
    setRouteTargetId(provider.id);
    setOpenInfoProviderId(null);
    setStepsExpanded(false);
  };

  const handleClearRoute = () => {
    setRouteTargetId(null);
    setStepsExpanded(false);
    setRouteState({ loading: false, error: null, summary: null });
  };

  const quickRouteCandidate = providers[0] ?? null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs flex flex-col h-full min-h-[440px]">
      {/* Map Header Bar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-2 font-semibold text-slate-900">
          <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{uiText(lang).publicUi.carteInteractiveDesMaalemsOpenstreetmap}</span>
        </div>

        <div className="flex items-center gap-2">
          {quickRouteCandidate && !routeTargetProvider && apiKey && (
            <button
              type="button"
              data-testid="map-quick-route-btn"
              onClick={() => handleStartRoute(quickRouteCandidate)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
            >
              <RouteIcon className="w-3.5 h-3.5 text-emerald-700" />
              <span>{isAr ? 'حساب المسار' : 'Calculer un itinéraire'}</span>
            </button>
          )}

          {shouldShowRawProviderCount(providers.length) && (
            <div className="text-slate-600 tabular-nums font-medium">
              {providers.length} {uiText(lang).publicUi.positionsAffichees}
            </div>
          )}
        </div>
      </div>

      {/* Active Route Controls & Live ETA Summary */}
      {routeTargetProvider && routeOrigin && (
        <div
          data-testid="provider-route-panel"
          className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-200 space-y-2.5 text-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate">
                  {isAr ? 'المسار نحو' : 'Itinéraire vers'}{' '}
                  {isAr ? routeTargetProvider.fullNameAr : routeTargetProvider.fullNameFr}
                </span>
              </div>
              <div className="text-slate-600 truncate">
                {isAr ? 'الانطلاق:' : 'Départ :'} {routeOrigin.label}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setTravelMode('DRIVING')}
                  aria-pressed={travelMode === 'DRIVING'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer ${
                    travelMode === 'DRIVING'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>{isAr ? 'سيارة' : 'Voiture'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTravelMode('WALKING')}
                  aria-pressed={travelMode === 'WALKING'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer ${
                    travelMode === 'WALKING'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Footprints className="w-3.5 h-3.5" />
                  <span>{isAr ? 'مشياً' : 'À pied'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleClearRoute}
                aria-label={isAr ? 'إغلاق المسار' : "Fermer l'itinéraire"}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {routeState.loading ? (
            <div className="inline-flex items-center gap-2 text-emerald-800 font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{isAr ? 'جاري حساب المسار...' : "Calcul de l'itinéraire en cours..."}</span>
            </div>
          ) : routeState.error ? (
            <div className="text-rose-700 font-medium">
              {routeState.error === 'NO_ROUTE'
                ? isAr
                  ? 'لم يتم العثور على مسار بين النقطتين.'
                  : 'Aucun itinéraire trouvé entre ces deux points.'
                : isAr
                ? 'تعذر تحميل المسار حالياً. يرجى المحاولة لاحقاً.'
                : "Impossible de calculer l'itinéraire pour le moment. Vérifiez votre connexion."}
            </div>
          ) : routeState.summary ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 font-bold text-slate-900 tabular-nums">
                  <span className="text-emerald-800">
                    {formatRouteDuration(routeState.summary.durationMillis, lang)}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>{formatRouteDistance(routeState.summary.distanceMeters, lang)}</span>
                </div>

                {routeState.summary.steps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setStepsExpanded((v) => !v)}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer"
                  >
                    <span>
                      {isAr
                        ? `التفاصيل (${routeState.summary.steps.length})`
                        : `Étapes (${routeState.summary.steps.length})`}
                    </span>
                    {stepsExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              {stepsExpanded && routeState.summary.steps.length > 0 && (
                <ol className="max-h-36 overflow-y-auto bg-white border border-emerald-200 rounded-lg divide-y divide-slate-100 px-3 py-1.5 space-y-1">
                  {routeState.summary.steps.map((step, idx) => (
                    <li key={idx} className="pt-1 first:pt-0 flex items-start justify-between gap-2">
                      <span className="text-slate-700">
                        <span className="font-semibold text-slate-900 me-1">{idx + 1}.</span>
                        {step.instruction}
                      </span>
                      {step.distanceText && (
                        <span className="text-slate-500 whitespace-nowrap tabular-nums shrink-0">
                          {step.distanceText}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* Interactive Google Map Canvas (explicit height prevents 0x0 collapse) */}
      <div
        data-testid="provider-google-map"
        className="w-full flex-1 min-h-[380px] relative bg-slate-100"
      >
        {!apiKey ? (
          <div className="w-full h-full min-h-[380px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
            <MapPin className="w-7 h-7 text-slate-400" />
            <p className="text-sm font-semibold text-slate-800">
              {isAr
                ? 'مفتاح Google Maps غير مضبوط في البيئة الحالية.'
                : 'Clé Google Maps non configurée dans cet environnement.'}
            </p>
            <p className="text-xs text-slate-500 max-w-sm">
              {isAr
                ? 'أضف VITE_GOOGLE_MAPS_API_KEY لعرض الخريطة التفاعلية وحساب المسارات.'
                : 'Configurez VITE_GOOGLE_MAPS_API_KEY pour afficher la carte interactive et les itinéraires.'}
            </p>
          </div>
        ) : (
          <APIProvider
            apiKey={apiKey}
            language={lang}
            region="MA"
            libraries={MAP_LIBRARIES}
          >
            <GoogleMap
              style={{ width: '100%', height: '100%', minHeight: '380px' }}
              defaultCenter={DEFAULT_MOROCCO_CENTER}
              defaultZoom={7}
              mapId="DEMO_MAP_ID"
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={MAP_ATTRIBUTION_IDS}
              onClick={() => setOpenInfoProviderId(null)}
            >
              <MapBoundsController
                pointsKey={pointsKey}
                points={visiblePoints}
                disabled={Boolean(routeTargetProvider)}
              />

              {userCoords && (
                <AdvancedMarker
                  position={{ lat: userCoords.lat, lng: userCoords.lng }}
                  title={uiText(lang).publicUi.votrePosition}
                  zIndex={60}
                >
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-900 text-white border-2 border-emerald-400 shadow-lg text-xs font-extrabold">
                    GPS
                  </div>
                </AdvancedMarker>
              )}

              {routeOrigin && !routeOrigin.isGps && (
                <AdvancedMarker
                  position={routeOrigin.coords}
                  title={routeOrigin.label}
                  zIndex={45}
                >
                  <div className="px-2 py-0.5 rounded-md bg-slate-900 text-white border-2 border-white shadow-md text-xs font-bold whitespace-nowrap">
                    {isAr ? 'الانطلاق' : 'Départ'}
                  </div>
                </AdvancedMarker>
              )}

              {providers.map((provider) => (
                <ProviderMarkerItem
                  key={provider.id}
                  provider={provider}
                  lang={lang}
                  t={t}
                  isSelected={selectedProviderId === provider.id}
                  isRouteTarget={routeTargetId === provider.id}
                  isInfoOpen={openInfoProviderId === provider.id}
                  onMarkerClick={() => setOpenInfoProviderId(provider.id)}
                  onCloseInfo={() => setOpenInfoProviderId(null)}
                  onShowRoute={() => handleStartRoute(provider)}
                  onSelectProvider={onSelectProvider}
                  onBookProvider={onBookProvider}
                />
              ))}

              <RouteDisplay
                origin={routeOrigin?.coords ?? null}
                destination={routeDestination}
                travelMode={travelMode}
                onStateChange={setRouteState}
              />
            </GoogleMap>
          </APIProvider>
        )}
      </div>
    </div>
  );
};
