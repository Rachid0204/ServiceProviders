import {
  type JobPostRecord,
  type MoroccanCity,
  type ServiceCategory,
  type VettedProvider,
} from './marketplace.ts';
import { evaluateProviderServiceZoneMatch } from './serviceZones.ts';

export interface SosExpressMatchResult {
  availableInCityTrade: VettedProvider[];
  availableInNeighborhoodCount: number;
  availableInCityAnyTradeCount: number;
  fastestResponseMinutes: number | null;
  previewProviders: VettedProvider[];
}

export interface FindSosProvidersParams {
  providers: VettedProvider[];
  city: MoroccanCity;
  category: ServiceCategory;
  neighborhood?: string;
  excludeUid?: string | null;
  maxPreview?: number;
}

/**
 * Finds artisans who currently have `Disponible maintenant` (`isAvailableNow === true`)
 * switched on in the requested city and trade for the SOS Dépannage (Urgent 24h) express lane.
 * Ranks exact neighborhood / zone matches first, then CIN-verified, fastest response time, and rating.
 */
export function findSosAvailableProviders(
  params: FindSosProvidersParams
): SosExpressMatchResult {
  const {
    providers,
    city,
    category,
    neighborhood = '',
    excludeUid = null,
    maxPreview = 3,
  } = params;

  const trimmedNeighborhood = neighborhood.trim();
  const seen = new Set<string>();
  let availableInCityAnyTradeCount = 0;

  interface ScoredCandidate {
    provider: VettedProvider;
    zoneRank: number;
    distanceKm: number;
    neighborhoodMatch: boolean;
  }

  const scored: ScoredCandidate[] = [];

  for (const provider of providers) {
    const uid = String(provider.uid || provider.id || '').trim();
    if (!uid || (excludeUid && uid === excludeUid) || seen.has(uid)) {
      continue;
    }
    if (!provider.isAvailableNow) continue;
    if (provider.location?.city !== city) continue;

    seen.add(uid);
    availableInCityAnyTradeCount += 1;

    if (provider.category !== category) continue;

    let zoneRank = 2;
    let distanceKm = 9999;
    let neighborhoodMatch = false;

    if (trimmedNeighborhood.length >= 2) {
      const zoneCheck = evaluateProviderServiceZoneMatch(provider, city, trimmedNeighborhood);
      if (
        zoneCheck.matches &&
        (zoneCheck.reason === 'selected_neighborhood' ||
          zoneCheck.reason === 'primary_neighborhood')
      ) {
        zoneRank = 0;
        neighborhoodMatch = true;
      } else if (zoneCheck.matches && zoneCheck.reason === 'within_radius') {
        zoneRank = 1;
        distanceKm = zoneCheck.distanceKm ?? 9999;
        neighborhoodMatch = true;
      }
    }

    scored.push({
      provider,
      zoneRank,
      distanceKm,
      neighborhoodMatch,
    });
  }

  scored.sort((a, b) => {
    if (a.zoneRank !== b.zoneRank) return a.zoneRank - b.zoneRank;
    if (a.zoneRank === 1 && b.zoneRank === 1 && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    if (a.provider.verifiedBadge !== b.provider.verifiedBadge) {
      return a.provider.verifiedBadge ? -1 : 1;
    }
    const respA = Number(a.provider.responseMinutes || 60);
    const respB = Number(b.provider.responseMinutes || 60);
    if (respA !== respB) return respA - respB;
    return Number(b.provider.ratingAvg || 0) - Number(a.provider.ratingAvg || 0);
  });

  const availableInCityTrade = scored.map((entry) => entry.provider);
  const availableInNeighborhoodCount = scored.filter((entry) => entry.neighborhoodMatch).length;
  const measuredResponseValues = availableInCityTrade
    .map((p) => p.responseMinutes)
    .filter((mins): mins is number => typeof mins === 'number' && Number.isFinite(mins) && mins > 0);
  const fastestResponseMinutes =
    measuredResponseValues.length > 0
      ? Math.max(5, Math.round(Math.min(...measuredResponseValues)))
      : null;

  return {
    availableInCityTrade,
    availableInNeighborhoodCount,
    availableInCityAnyTradeCount,
    fastestResponseMinutes,
    previewProviders: availableInCityTrade.slice(0, Math.max(1, maxPreview)),
  };
}

/**
 * Counts currently `Disponible maintenant` artisans optionally filtered by city and trade.
 */
export function countSosAvailableProviders(
  providers: VettedProvider[],
  city: MoroccanCity | 'ALL' = 'ALL',
  category: ServiceCategory | 'ALL' = 'ALL'
): number {
  let count = 0;
  for (const p of providers) {
    if (!p.isAvailableNow) continue;
    if (city !== 'ALL' && p.location?.city !== city) continue;
    if (category !== 'ALL' && p.category !== category) continue;
    count += 1;
  }
  return count;
}

/**
 * Returns true when an open job is an Urgent 24h lead in the artisan's city while
 * the artisan has `Disponible maintenant` switched ON.
 */
export function isSosExpressJobForProvider(
  job: Pick<JobPostRecord, 'urgency' | 'city'>,
  provider: Pick<VettedProvider, 'isAvailableNow' | 'location'>
): boolean {
  return (
    job.urgency === 'urgent' &&
    Boolean(provider.isAvailableNow) &&
    job.city === provider.location?.city
  );
}

export interface PrioritizedSosLeadsResult {
  sortedJobs: JobPostRecord[];
  urgentInCityCount: number;
  urgentMatchingTradeInCityCount: number;
}

/**
 * Orders client leads for a provider dashboard. When the Maâlem has `Disponible maintenant`
 * enabled, open Urgent 24h ("SOS Dépannage") requests in their city are pinned to the top
 * (matching trade first, then same city urgent, then all remaining leads preserving order).
 */
export function prioritizeSosLeadsForProvider(
  jobs: JobPostRecord[],
  provider: Pick<VettedProvider, 'isAvailableNow' | 'category' | 'location'>
): PrioritizedSosLeadsResult {
  const providerCity = provider.location?.city;
  let urgentInCityCount = 0;
  let urgentMatchingTradeInCityCount = 0;

  for (const job of jobs) {
    if (job.urgency === 'urgent' && job.city === providerCity) {
      urgentInCityCount += 1;
      if (job.category === provider.category) {
        urgentMatchingTradeInCityCount += 1;
      }
    }
  }

  if (!provider.isAvailableNow) {
    return {
      sortedJobs: [...jobs],
      urgentInCityCount,
      urgentMatchingTradeInCityCount,
    };
  }

  const tier = (job: JobPostRecord): number => {
    if (job.urgency === 'urgent' && job.city === providerCity && job.category === provider.category) {
      return 0;
    }
    if (job.urgency === 'urgent' && job.city === providerCity) {
      return 1;
    }
    return 2;
  };

  const indexed = jobs.map((job, idx) => ({ job, idx, bucket: tier(job) }));
  indexed.sort((a, b) => (a.bucket !== b.bucket ? a.bucket - b.bucket : a.idx - b.idx));

  return {
    sortedJobs: indexed.map((item) => item.job),
    urgentInCityCount,
    urgentMatchingTradeInCityCount,
  };
}
