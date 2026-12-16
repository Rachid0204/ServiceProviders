import {
  calculateDistanceKm,
  getTodayIsoDate,
  isSafeImageUrl,
  normalizeMoroccanPhone,
} from './phoneAndFormatting.ts';
import { matchesDarijaOrTradeQuery } from '../catalogHelpers.ts';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  TIME_SLOTS,
  type AcceptedProposalBookingBundle,
  type ConversationMetadataRecord,
  type JobPostFilterOptions,
  type JobPostRecord,
  type JobProposalRecord,
  type JobUrgency,
  type MoroccanCity,
  type NotificationPreferencesRecord,
  type ProviderFilterOptions,
  type QuoteAgreementRecord,
  type ServiceCategory,
  type TimeSlot,
  type VettedProvider,
} from './types.ts';

export function filterProviders(
  providers: VettedProvider[],
  filters: ProviderFilterOptions
): VettedProvider[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const quartierQuery = (filters.quartier ?? '').trim().toLowerCase();
  const maxRate = filters.maxHourlyRateMAD ?? 10000;
  const favSet = filters.favoriteIds
    ? filters.favoriteIds instanceof Set
      ? filters.favoriteIds
      : new Set(filters.favoriteIds)
    : null;

  const filtered = providers
    .map((p) => {
      const distanceKm =
        filters.userCoords != null
          ? calculateDistanceKm(
              filters.userCoords.lat,
              filters.userCoords.lng,
              p.location.lat,
              p.location.lng
            )
          : null;
      return { ...p, distanceKm };
    })
    .filter((p) => {
      if (filters.city !== 'ALL' && p.location.city !== filters.city) return false;
      if (filters.category !== 'ALL' && p.category !== filters.category) return false;
      if (filters.verifiedOnly && !p.verifiedBadge) return false;
      if (filters.availableNowOnly && !p.isAvailableNow) return false;
      if (filters.favoritesOnly && (!favSet || !favSet.has(p.id))) return false;
      if (p.hourlyRateMAD > maxRate) return false;

      if (quartierQuery && quartierQuery !== 'all') {
        const normalizeQ = (val: string) =>
          val
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
        const normQuartierQuery = normalizeQ(quartierQuery);
        const qMatch =
          normalizeQ(p.location.quartier).includes(normQuartierQuery) ||
          normalizeQ(p.location.quartierAr ?? '').includes(normQuartierQuery) ||
          (Array.isArray(p.serviceNeighborhoods) &&
            p.serviceNeighborhoods.some((zone) => normalizeQ(zone).includes(normQuartierQuery)));
        if (!qMatch) return false;
      }

      if (!q) return true;

      const haystacks = [
        p.fullNameFr,
        p.fullNameAr,
        p.category,
        p.location.city,
        p.location.quartier,
        p.location.quartierAr ?? '',
        ...(Array.isArray(p.serviceNeighborhoods) ? p.serviceNeighborhoods : []),
        p.bioFr,
        p.bioAr,
        ...p.skills,
        ...p.skillsAr,
      ]
        .join(' ')
        .toLowerCase();

      return (
        haystacks.includes(q) || matchesDarijaOrTradeQuery(p.category, q, filters.catalog)
      );
    });

  if (filters.nearMeActive && filters.userCoords != null) {
    filtered.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
  } else if (filters.sortBy && filters.sortBy !== 'recommended') {
    switch (filters.sortBy) {
      case 'rating_desc':
        filtered.sort((a, b) => b.ratingAvg - a.ratingAvg || b.reviewCount - a.reviewCount);
        break;
      case 'price_asc':
        filtered.sort((a, b) => a.hourlyRateMAD - b.hourlyRateMAD);
        break;
      case 'price_desc':
        filtered.sort((a, b) => b.hourlyRateMAD - a.hourlyRateMAD);
        break;
      case 'experience_desc':
        filtered.sort((a, b) => b.experienceYears - a.experienceYears);
        break;
      case 'distance_asc':
        filtered.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
        break;
    }
  }

  return filtered;
}

export function createDefaultNotificationPreferences(uid = ''): NotificationPreferencesRecord {
  return {
    uid,
    inAppEnabled: true,
    emailEnabled: true,
    smsWhatsAppEnabled: true,
    bookingUpdates: true,
    quotationUpdates: true,
    chatMessages: true,
    marketingUpdates: false,
  };
}

/**
 * Determines whether a conversation has unread messages for the given participant UID.
 */
export function isConversationUnreadForUser(
  meta: ConversationMetadataRecord | null | undefined,
  uid: string
): boolean {
  if (!meta || !uid || meta.lastMessageAtMs <= 0) return false;
  if (meta.lastSenderId === uid) return false;
  const lastReadMs =
    uid === meta.clientId
      ? meta.clientLastReadAtMs ?? 0
      : uid === meta.providerId
      ? meta.providerLastReadAtMs ?? 0
      : 0;
  return meta.lastMessageAtMs > lastReadMs;
}

/**
 * Sanitizes notification deep-link paths so notifications only navigate to safe internal routes.
 */
export function sanitizeNotificationLinkPath(raw: string | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw.slice(0, 160);
}

export function generateJobPostIds(): { jobId: string; jobRef: string } {
  const randomHex =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
  return {
    jobId: `job-${randomHex.slice(0, 16)}`,
    jobRef: `JOB-${randomHex.slice(0, 6).toUpperCase()}`,
  };
}

const URGENCY_WEIGHT: Record<JobUrgency, number> = {
  urgent: 0,
  this_week: 1,
  flexible: 2,
};

export function filterJobPosts(
  jobs: JobPostRecord[],
  filters: JobPostFilterOptions
): JobPostRecord[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const quartierQ = (filters.quartier ?? '').trim().toLowerCase();

  return jobs
    .filter((job) => {
      if (filters.category !== 'ALL' && job.category !== filters.category) return false;
      if (filters.city !== 'ALL' && job.city !== filters.city) return false;
      if (filters.urgency !== 'ALL' && job.urgency !== filters.urgency) return false;
      if (quartierQ && !job.neighborhood.toLowerCase().includes(quartierQ)) return false;

      if (!q) return true;
      const haystack = [
        job.title,
        job.description,
        job.category,
        job.city,
        job.neighborhood,
        job.jobRef,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => {
      if (URGENCY_WEIGHT[a.urgency] !== URGENCY_WEIGHT[b.urgency]) {
        return URGENCY_WEIGHT[a.urgency] - URGENCY_WEIGHT[b.urgency];
      }
      return b.createdAtIso.localeCompare(a.createdAtIso);
    });
}

/**
 * Selects competing pending proposals that should be auto-rejected after a customer
 * accepts a winning quote on a job post (AUD-013).
 */
export function selectCompetingPendingProposals<
  T extends { id: string; providerId?: string; status: string }
>(proposals: T[], acceptedProviderId: string): T[] {
  return proposals.filter((proposal) => {
    const pid = proposal.providerId || proposal.id;
    return proposal.status === 'pending' && pid !== acceptedProviderId;
  });
}

/**
 * Builds schema-compliant booking, job assignment, timestamped Devis Express agreement,
 * and schedule-lock fields when a client accepts a Maâlem's job proposal.
 */
export function buildAcceptedProposalBookingPayload(params: {
  bookingRef: string;
  clientId: string;
  job: Pick<
    JobPostRecord,
    | 'jobRef'
    | 'clientName'
    | 'clientPhone'
    | 'title'
    | 'category'
    | 'city'
    | 'neighborhood'
    | 'description'
    | 'preferredDate'
    | 'preferredTimeSlot'
    | 'problemPhotoUrl'
    | 'problemPhotoUrls'
  > & { id?: string };
  proposal: Pick<
    JobProposalRecord,
    | 'providerId'
    | 'providerName'
    | 'providerPhone'
    | 'proposedPriceMad'
    | 'estimatedDuration'
    | 'laborCostMad'
    | 'materialsCostMad'
    | 'arrivalDate'
    | 'arrivalTimeSlot'
  > & { id?: string };
  liveJobData?: Record<string, unknown>;
  livePropData?: Record<string, unknown>;
  clientPhoneOverride?: string;
  acceptedAtIso?: string;
}): AcceptedProposalBookingBundle {
  const {
    bookingRef,
    clientId,
    job,
    proposal,
    liveJobData = {},
    livePropData = {},
    clientPhoneOverride,
  } = params;

  const rawClientName = String(liveJobData.clientName || job.clientName || 'Client').trim();
  const clientName = (rawClientName.length >= 2 ? rawClientName : 'Client').slice(0, 80);

  const rawProviderName = String(livePropData.providerName || proposal.providerName || 'Maâlem').trim();
  const providerName = (rawProviderName.length >= 2 ? rawProviderName : 'Maâlem').slice(0, 80);

  const clientPhone = normalizeMoroccanPhone(
    String(clientPhoneOverride || liveJobData.clientPhone || job.clientPhone || '')
  );
  const providerPhone = normalizeMoroccanPhone(
    String(livePropData.providerPhone || proposal.providerPhone || '')
  );

  const category = (
    SERVICE_CATEGORIES.includes(liveJobData.category as ServiceCategory)
      ? liveJobData.category
      : job.category
  ) as ServiceCategory;
  const city = (
    MOROCCAN_CITIES.includes(liveJobData.city as MoroccanCity)
      ? liveJobData.city
      : job.city
  ) as MoroccanCity;

  const rawNeighborhood = String(liveJobData.neighborhood || job.neighborhood || 'Centre').trim();
  const neighborhood = (rawNeighborhood.length >= 2 ? rawNeighborhood : 'Centre').slice(0, 80);

  const rawTitle = String(liveJobData.title || job.title || category).trim();
  const serviceType = (rawTitle.length >= 2 ? rawTitle : category).slice(0, 120);

  const safeJobRef = String(liveJobData.jobRef || job.jobRef || 'JOB').trim().slice(0, 32);
  const rawAddressPin = `${neighborhood}, ${city} (${safeJobRef})`.trim();
  const addressPin = (rawAddressPin.length >= 2 ? rawAddressPin : `${city}`).slice(0, 160);

  const rawDescription = String(liveJobData.description || job.description || '').trim();
  const rawDuration = String(livePropData.estimatedDuration || proposal.estimatedDuration || '').trim();
  const combinedDesc = rawDuration
    ? `${rawDescription} — Devis accepté (${rawDuration})`
    : rawDescription;
  const description = (
    combinedDesc.length >= 10 ? combinedDesc : `${combinedDesc} — Intervention confirmée`
  ).slice(0, 600);

  // Prefer the artisan's structured Devis Express arrivalDate/arrivalTimeSlot when valid, falling back to job preference
  const pickIsoDate = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    return match ? match[1] : null;
  };
  const propArrivalDate = pickIsoDate(livePropData.arrivalDate ?? proposal.arrivalDate);
  const rawJobDate = String(liveJobData.preferredDate || job.preferredDate || getTodayIsoDate()).trim();
  const jobIsoDate = pickIsoDate(rawJobDate);
  const preferredDate = propArrivalDate
    ? propArrivalDate
    : jobIsoDate
    ? jobIsoDate
    : rawJobDate.length >= 8
    ? rawJobDate.slice(0, 16)
    : getTodayIsoDate();

  const propArrivalSlot = livePropData.arrivalTimeSlot ?? proposal.arrivalTimeSlot;
  const rawJobSlot = liveJobData.preferredTimeSlot || job.preferredTimeSlot;
  const preferredTimeSlot: TimeSlot = TIME_SLOTS.includes(propArrivalSlot as TimeSlot)
    ? (propArrivalSlot as TimeSlot)
    : TIME_SLOTS.includes(rawJobSlot as TimeSlot)
    ? (rawJobSlot as TimeSlot)
    : '09:00 - 12:00';

  const estimatedMad = Math.max(
    50,
    Math.min(100000, Math.round(Number(livePropData.proposedPriceMad ?? proposal.proposedPriceMad) || 50))
  );

  // Build immutable timestamped Devis Express agreement with strict labor + materials === totalMad invariant
  const rawLabor = livePropData.laborCostMad ?? proposal.laborCostMad;
  const rawMaterials = livePropData.materialsCostMad ?? proposal.materialsCostMad;
  let agreementLaborMad =
    typeof rawLabor === 'number' && Number.isFinite(rawLabor) && rawLabor >= 0
      ? Math.round(rawLabor)
      : estimatedMad;
  let agreementMaterialsMad =
    typeof rawMaterials === 'number' && Number.isFinite(rawMaterials) && rawMaterials >= 0
      ? Math.round(rawMaterials)
      : 0;
  if (agreementLaborMad + agreementMaterialsMad !== estimatedMad) {
    agreementLaborMad = estimatedMad;
    agreementMaterialsMad = 0;
  }

  const safeBookingRef = bookingRef.slice(0, 32);
  const agreementRef = `AGR-${safeBookingRef.replace(/^AGR-/i, '').slice(0, 28)}`.slice(0, 32);
  const safeJobId = String(livePropData.jobId || job.id || safeJobRef).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'job';
  const safeProposalId = String(proposal.id || proposal.providerId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || proposal.providerId;
  const acceptedAtIso = (params.acceptedAtIso || new Date().toISOString()).slice(0, 32);
  const arrivalWindowLabel = `${preferredDate} · ${preferredTimeSlot}`.slice(0, 80);

  const quoteAgreement: QuoteAgreementRecord = {
    agreementRef,
    jobId: safeJobId,
    jobRef: safeJobRef,
    proposalId: safeProposalId,
    laborMad: agreementLaborMad,
    materialsMad: agreementMaterialsMad,
    totalMad: estimatedMad,
    arrivalDate: preferredDate,
    arrivalTimeSlot: preferredTimeSlot,
    arrivalWindowLabel,
    acceptedAtIso,
    clientId,
    providerId: proposal.providerId,
  };

  // Resolve primary photo safely from problemPhotoUrl or first valid entry in problemPhotoUrls
  let safeProblemPhotoUrl: string | undefined;
  const directPhoto =
    typeof liveJobData.problemPhotoUrl === 'string'
      ? liveJobData.problemPhotoUrl
      : job.problemPhotoUrl;
  if (isSafeImageUrl(directPhoto)) {
    safeProblemPhotoUrl = directPhoto;
  } else {
    const listCandidate = Array.isArray(liveJobData.problemPhotoUrls)
      ? liveJobData.problemPhotoUrls
      : job.problemPhotoUrls;
    if (Array.isArray(listCandidate)) {
      const firstSafe = listCandidate.find(
        (u): u is string => typeof u === 'string' && isSafeImageUrl(u)
      );
      if (firstSafe) safeProblemPhotoUrl = firstSafe;
    }
  }

  return {
    bookingFields: {
      bookingRef: safeBookingRef,
      clientId,
      clientName,
      clientPhone,
      providerId: proposal.providerId,
      providerName,
      providerPhone,
      category,
      serviceType,
      city,
      neighborhood,
      addressPin,
      description,
      ...(safeProblemPhotoUrl ? { problemPhotoUrl: safeProblemPhotoUrl } : {}),
      preferredDate,
      preferredTimeSlot,
      paymentMethod: 'cash_on_completion',
      paymentStatus: 'unpaid_cod',
      estimatedMad,
      quoteAgreement,
      status: 'pending',
    },
    assignedProviderName: providerName,
    preferredDate,
    preferredTimeSlot,
    quoteAgreement,
  };
}
