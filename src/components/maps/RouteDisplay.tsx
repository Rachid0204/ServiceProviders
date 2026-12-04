import React, { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  buildRouteRequestKey,
  isQuotaExceededError,
  serializeRouteEndpoint,
  type RouteEndpoint,
  type RouteSummaryDetails,
  type SupportedTravelMode,
} from '../../utils/mapsRouting';

// Modern Routes API integration via Maps JavaScript SDK:
// https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio

export interface RouteDisplayState {
  loading: boolean;
  error: string | null;
  summary: RouteSummaryDetails | null;
}

interface RouteDisplayProps {
  origin: RouteEndpoint | null;
  destination: RouteEndpoint | null;
  travelMode: SupportedTravelMode;
  onStateChange?: (state: RouteDisplayState) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

/**
 * Computes and renders a route on the active Google Map using the modern
 * Routes library (`Route.computeRoutes` + `createPolylines`).
 * Stores imperative polylines strictly in `useRef` and deduplicates requests
 * by primitive key to prevent re-render loops.
 */
export const RouteDisplay: React.FC<RouteDisplayProps> = ({
  origin,
  destination,
  travelMode,
  onStateChange,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onStateChangeRef = useRef(onStateChange);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onStateChangeRef.current = onStateChange;
  });

  const originKey = serializeRouteEndpoint(origin);
  const destinationKey = serializeRouteEndpoint(destination);
  const requestKey = buildRouteRequestKey(origin, destination, travelMode);

  useEffect(() => {
    if (!originKey || !destinationKey || !requestKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onStateChangeRef.current?.({ loading: false, error: null, summary: null });
      return;
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      onStateChangeRef.current?.({ loading: true, error: null, summary: null });
      return;
    }

    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current as string | google.maps.LatLngLiteral,
        destination: destinationRef.current as string | google.maps.LatLngLiteral,
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onStateChangeRef.current?.({ loading: true, error: null, summary: null });

    activePromise
      .then((response) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const primaryRoute = response?.routes?.[0];
        if (!primaryRoute) {
          onStateChangeRef.current?.({
            loading: false,
            error: 'NO_ROUTE',
            summary: null,
          });
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#047857',
            strokeWeight: 5,
            strokeOpacity: 0.92,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, { top: 48, right: 48, bottom: 48, left: 48 });
        }

        const rawSteps = primaryRoute.legs?.[0]?.steps ?? [];
        const steps = rawSteps
          .map((step) => ({
            instruction: step.instructions ?? '',
            distanceText: step.localizedValues?.distance ?? '',
            durationText: step.localizedValues?.staticDuration ?? '',
          }))
          .filter((s) => Boolean(s.instruction));

        const summary: RouteSummaryDetails = {
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          steps,
        };

        onStateChangeRef.current?.({
          loading: false,
          error: null,
          summary,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (isQuotaExceededError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        onStateChangeRef.current?.({
          loading: false,
          error: err instanceof Error ? err.message : 'ROUTE_ERROR',
          summary: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, requestKey, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};
