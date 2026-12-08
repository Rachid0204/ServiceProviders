import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  getDoc,
  getDocs,
  doc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase.ts';
import {
  getLocalizedNeighborhoodName,
  sanitizeServiceNeighborhoods,
  sanitizeServiceRadiusKm,
} from '../utils/serviceZones.ts';
import {
  sanitizePortfolioGallery,
  type PortfolioGalleryItem,
} from '../utils/portfolioGallery.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import { isDemoFixturesEnabled } from '../utils/featureFlags.ts';
import {
  DEFAULT_CATEGORY_IMAGE,
  isSafeImageUrl,
  maskMoroccanPhone,
  type MoroccanCity,
  type ServiceCategory,
  type UserProfileRecord,
  type VettedProvider,
} from '../utils/marketplace.ts';
import type { Translations } from '../i18n/translations.ts';

export const PROVIDERS_PAGE_SIZE = 24;

export type ProviderOverride = Partial<
  Pick<
    VettedProvider,
    | 'isAvailableNow'
    | 'ratingAvg'
    | 'reviewCount'
    | 'completedJobs'
    | 'reviews'
    | 'verifiedBadge'
    | 'cinVerified'
    | 'cinStatus'
    | 'ofpptVerified'
    | 'cinRejectionReason'
    | 'cinRejectionNote'
    | 'cinNumberMasked'
  >
> & {
  removedReviewIds?: string[];
};

const DEMO_FIXTURES_ACTIVE = isDemoFixturesEnabled();
const SEEDED_BY_ID = DEMO_FIXTURES_ACTIVE
  ? new Map(VETTED_PROVIDERS.map((p) => [p.id, p]))
  : new Map<string, VettedProvider>();

export function mapFirestoreProviderDoc(id: string, data: DocumentData): VettedProvider {
  const seeded = SEEDED_BY_ID.get(id);
  const loc = data.location || {
    lat: 33.5883,
    lng: -7.6325,
    city: 'Casablanca',
    quartier: 'Maârif',
  };
  const isVerified = Boolean(data.verifiedBadge);
  const resolvedCategory =
    (data.category as ServiceCategory) || seeded?.category || 'Plomberie';
  const rawImages = Array.isArray(data.portfolioImages)
    ? data.portfolioImages.map(String).filter((u) => isSafeImageUrl(u))
    : [];
  const hasOnlyGenericHero =
    rawImages.length === 1 &&
    rawImages[0] === '/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg';

  const measuredResponseMinutes =
    typeof data.responseMinutes === 'number' && data.responseMinutes > 0
      ? Math.round(data.responseMinutes)
      : seeded?.responseMinutes;

  return {
    uid: id,
    id,
    fullNameFr: String(data.fullNameFr || seeded?.fullNameFr || 'Maâlem'),
    fullNameAr: String(data.fullNameAr || seeded?.fullNameAr || 'معلم'),
    category: resolvedCategory,
    bioFr: String(data.bioFr || seeded?.bioFr || ''),
    bioAr: String(data.bioAr || seeded?.bioAr || ''),
    hourlyRateMAD: Number(data.hourlyRateMAD || seeded?.hourlyRateMAD || 150),
    fixedVisitFeeMAD: Number(data.fixedVisitFeeMAD ?? seeded?.fixedVisitFeeMAD ?? 70),
    experienceYears: Number(data.experienceYears ?? seeded?.experienceYears ?? 5),
    skills: Array.isArray(data.skills)
      ? data.skills.map(String)
      : seeded?.skills || ['Service vérifié'],
    skillsAr:
      seeded?.skillsAr ||
      (Array.isArray(data.skills) ? data.skills.map(String) : ['خدمة موثقة']),
    portfolioImages:
      rawImages.length > 0 && !hasOnlyGenericHero
        ? rawImages
        : seeded?.portfolioImages || [DEFAULT_CATEGORY_IMAGE[resolvedCategory]],
    ...(() => {
      const gallery = Array.isArray(data.portfolioGallery)
        ? sanitizePortfolioGallery(data.portfolioGallery as PortfolioGalleryItem[])
        : seeded?.portfolioGallery
        ? sanitizePortfolioGallery(seeded.portfolioGallery)
        : [];
      return gallery.length > 0 ? { portfolioGallery: gallery } : {};
    })(),
    ratingAvg: Number(data.ratingAvg ?? 5.0),
    reviewCount: Number(data.reviewCount ?? 0),
    isAvailableNow: Boolean(data.isAvailableNow),
    verifiedBadge: isVerified,
    cinVerified: isVerified,
    cinStatus:
      data.cinStatus === 'not_submitted' ||
      data.cinStatus === 'pending' ||
      data.cinStatus === 'verified' ||
      data.cinStatus === 'rejected'
        ? data.cinStatus
        : isVerified
        ? 'verified'
        : 'not_submitted',
    ofpptVerified: Boolean(data.ofpptVerified),
    ...(typeof data.cinRejectionReason === 'string' && data.cinRejectionReason
      ? { cinRejectionReason: data.cinRejectionReason }
      : {}),
    ...(typeof data.cinRejectionNote === 'string' && data.cinRejectionNote
      ? { cinRejectionNote: data.cinRejectionNote }
      : {}),
    cinNumberMasked: isVerified
      ? seeded?.cinNumberMasked || 'CIN Vérifiée'
      : 'En attente',
    diplomaFr:
      (typeof data.diplomaFr === 'string' && data.diplomaFr) ||
      seeded?.diplomaFr ||
      (isVerified
        ? 'Qualification Professionnelle Vérifiée — Maroc'
        : 'Profil prestataire inscrit sur Moul L’Khedma'),
    diplomaAr:
      (typeof data.diplomaAr === 'string' && data.diplomaAr) ||
      seeded?.diplomaAr ||
      (isVerified
        ? 'تأهيل مهني موثق — المغرب'
        : 'مقدم خدمة مسجل على منصة مول الخدمة'),
    completedJobs:
      typeof data.completedJobs === 'number'
        ? data.completedJobs
        : seeded?.completedJobs ?? 0,
    ...(measuredResponseMinutes !== undefined ? { responseMinutes: measuredResponseMinutes } : {}),
    phone:
      typeof data.phone === 'string' && data.phone
        ? data.phone
        : seeded?.phone || '',
    phoneMasked:
      typeof data.phoneMasked === 'string' && data.phoneMasked
        ? data.phoneMasked
        : maskMoroccanPhone(
            typeof data.phone === 'string' && data.phone ? data.phone : seeded?.phone || ''
          ),
    ...(typeof data.whatsappAlertsOptIn === 'boolean'
      ? { whatsappAlertsOptIn: data.whatsappAlertsOptIn }
      : {}),
    ...(() => {
      const zones = Array.isArray(data.serviceNeighborhoods)
        ? sanitizeServiceNeighborhoods(data.serviceNeighborhoods.map(String))
        : seeded?.serviceNeighborhoods
        ? sanitizeServiceNeighborhoods(seeded.serviceNeighborhoods)
        : [];
      return zones.length > 0 ? { serviceNeighborhoods: zones } : {};
    })(),
    ...(() => {
      const radius =
        sanitizeServiceRadiusKm(data.serviceRadiusKm) ??
        sanitizeServiceRadiusKm(seeded?.serviceRadiusKm);
      return radius !== undefined ? { serviceRadiusKm: radius } : {};
    })(),
    location: {
      lat: Number(loc.lat || 33.5883),
      lng: Number(loc.lng || -7.6325),
      city: (loc.city as MoroccanCity) || 'Casablanca',
      quartier: String(loc.quartier || 'Centre'),
      quartierAr:
        seeded?.location.quartierAr ||
        getLocalizedNeighborhoodName(
          (loc.city as MoroccanCity) || 'Casablanca',
          String(loc.quartier || 'المركز'),
          'ar'
        ),
    },
    reviews: seeded?.reviews || [],
  };
}

export function useProviders(
  firebaseUser: User | null,
  userProfile: UserProfileRecord | null,
  _t: Translations
) {
  const [firestoreProviders, setFirestoreProviders] = useState<VettedProvider[]>([]);
  const [ownFirestoreProvider, setOwnFirestoreProvider] = useState<VettedProvider | null>(null);
  const [lastVisibleDoc, setLastVisibleDoc] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreProviders, setHasMoreProviders] = useState(false);
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [isLoadingMoreProviders, setIsLoadingMoreProviders] = useState(false);
  const [providerOverrides, setProviderOverrides] = useState<Record<string, ProviderOverride>>({});

  // Paginated public directory read (limit 24 via getDocs) instead of unbounded 200-doc real-time stream (AUD-019)
  useEffect(() => {
    let active = true;
    const providersPath = 'providers';
    setIsLoadingProviders(true);
    const q = query(
      collection(db, providersPath),
      orderBy('createdAt', 'desc'),
      limit(PROVIDERS_PAGE_SIZE)
    );
    void getDocs(q)
      .then((snapshot) => {
        if (!active) return;
        const loaded = snapshot.docs.map((d) => mapFirestoreProviderDoc(d.id, d.data()));
        setFirestoreProviders(loaded);
        setLastVisibleDoc(snapshot.docs[snapshot.docs.length - 1] ?? null);
        setHasMoreProviders(snapshot.docs.length === PROVIDERS_PAGE_SIZE);
      })
      .catch((err) => {
        if (active) {
          reportFirestoreError(err, OperationType.LIST, providersPath);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingProviders(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Targeted single-doc hydration & live sync for the signed-in provider (public card + private profile)
  const currentUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    let active = true;
    if (!currentUid) {
      setOwnFirestoreProvider(null);
      return;
    }
    const uid = currentUid;
    const providerRef = doc(db, 'providers', uid);
    const privateRef = doc(db, 'providers', uid, 'private', 'profile');

    const mergeWithPrivateProfile = (
      baseSnap: { exists: () => boolean; id: string; data: () => DocumentData | undefined },
      privateSnap: { exists: () => boolean; data: () => DocumentData | undefined } | null
    ): VettedProvider | null => {
      if (!baseSnap.exists()) return null;
      const baseData = baseSnap.data();
      if (!baseData) return null;
      const mapped = mapFirestoreProviderDoc(baseSnap.id, baseData);
      if (privateSnap && privateSnap.exists()) {
        const priv = privateSnap.data() ?? {};
        if (typeof priv.phone === 'string' && priv.phone) {
          mapped.phone = priv.phone;
          if (!mapped.phoneMasked) {
            mapped.phoneMasked = maskMoroccanPhone(priv.phone);
          }
        }
        if (typeof priv.cinRejectionReason === 'string' && priv.cinRejectionReason) {
          mapped.cinRejectionReason = priv.cinRejectionReason;
        }
        if (typeof priv.cinRejectionNote === 'string' && priv.cinRejectionNote) {
          mapped.cinRejectionNote = priv.cinRejectionNote;
        }
      }
      return mapped;
    };

    const hydrateOwnProvider = () => {
      void Promise.all([
        getDoc(providerRef),
        getDoc(privateRef).catch(() => null),
      ])
        .then(([snap, privateSnap]) => {
          if (!active) return;
          setOwnFirestoreProvider(mergeWithPrivateProfile(snap, privateSnap));
        })
        .catch(() => {
          if (active) setOwnFirestoreProvider(null);
        });
    };

    hydrateOwnProvider();

    const isProviderAccount =
      userProfile?.role === 'provider' || userProfile?.role === 'both';
    if (!isProviderAccount) {
      return () => {
        active = false;
      };
    }

    const unsubscribe = onSnapshot(
      providerRef,
      (snap) => {
        if (!active) return;
        if (!snap.exists()) {
          setOwnFirestoreProvider(null);
          return;
        }
        void getDoc(privateRef)
          .catch(() => null)
          .then((privateSnap) => {
            if (!active) return;
            setOwnFirestoreProvider(mergeWithPrivateProfile(snap, privateSnap));
          });
      },
      () => {
        // Initial getDoc hydration remains authoritative if snapshot is unavailable
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [currentUid, userProfile?.role]);

  const loadMoreProviders = useCallback(async () => {
    if (!hasMoreProviders || !lastVisibleDoc || isLoadingMoreProviders) return;
    const providersPath = 'providers';
    setIsLoadingMoreProviders(true);
    try {
      const nextQ = query(
        collection(db, providersPath),
        orderBy('createdAt', 'desc'),
        startAfter(lastVisibleDoc),
        limit(PROVIDERS_PAGE_SIZE)
      );
      const snapshot = await getDocs(nextQ);
      const nextBatch = snapshot.docs.map((d) => mapFirestoreProviderDoc(d.id, d.data()));
      setFirestoreProviders((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const uniqueNext = nextBatch.filter((p) => !seen.has(p.id));
        return [...prev, ...uniqueNext];
      });
      setLastVisibleDoc(snapshot.docs[snapshot.docs.length - 1] ?? lastVisibleDoc);
      setHasMoreProviders(snapshot.docs.length === PROVIDERS_PAGE_SIZE);
    } catch (err) {
      reportFirestoreError(err, OperationType.LIST, providersPath);
    } finally {
      setIsLoadingMoreProviders(false);
    }
  }, [hasMoreProviders, lastVisibleDoc, isLoadingMoreProviders]);

  // Composite-indexed server-side provider query for category / city / verified / availability filters
  // Safely merges results into firestoreProviders and falls back silently if an index is still building
  const queryProvidersByFilters = useCallback(
    async (filters: {
      category?: ServiceCategory | 'ALL';
      city?: MoroccanCity | 'ALL';
      verifiedOnly?: boolean;
      availableNowOnly?: boolean;
    }) => {
      const constraints: QueryConstraint[] = [];
      if (filters.category && filters.category !== 'ALL') {
        constraints.push(where('category', '==', filters.category));
      }
      if (filters.city && filters.city !== 'ALL') {
        constraints.push(where('location.city', '==', filters.city));
      }
      if (filters.verifiedOnly) {
        constraints.push(where('verifiedBadge', '==', true));
      }
      if (filters.availableNowOnly) {
        constraints.push(where('isAvailableNow', '==', true));
      }
      if (constraints.length === 0) return;

      constraints.push(limit(PROVIDERS_PAGE_SIZE));
      try {
        const snapshot = await getDocs(query(collection(db, 'providers'), ...constraints));
        const fetched = snapshot.docs.map((d) => mapFirestoreProviderDoc(d.id, d.data()));
        if (fetched.length > 0) {
          setFirestoreProviders((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            fetched.forEach((p) => byId.set(p.id, p));
            return Array.from(byId.values());
          });
        }
      } catch {
        // Safe fallback to already-loaded paginated directory if composite index is still building
      }
    },
    []
  );

  // Merge paginated Firestore providers (+ optional dev-only fixtures) + own provider card + overrides
  const allProviders = useMemo(() => {
    const mergedMap = new Map<string, VettedProvider>();
    if (DEMO_FIXTURES_ACTIVE) {
      VETTED_PROVIDERS.forEach((p) => mergedMap.set(p.id, p));
    }
    firestoreProviders.forEach((p) => mergedMap.set(p.id, p));
    if (ownFirestoreProvider) {
      mergedMap.set(ownFirestoreProvider.id, ownFirestoreProvider);
    }

    return Array.from(mergedMap.values()).map((p) => {
      const ov = providerOverrides[p.id];
      if (!ov) return p;
      const removedSet = new Set(ov.removedReviewIds || []);
      const combinedReviews =
        ov.reviews && ov.reviews.length > 0
          ? [
              ...ov.reviews,
              ...p.reviews.filter((r) => !ov.reviews!.some((nr) => nr.id === r.id)),
            ]
          : p.reviews;
      const filteredReviews =
        removedSet.size > 0
          ? combinedReviews.filter((r) => !removedSet.has(r.id))
          : combinedReviews;
      const { removedReviewIds: _ignored, ...cleanOverride } = ov;
      return {
        ...p,
        ...cleanOverride,
        reviews: filteredReviews,
        reviewCount:
          cleanOverride.reviewCount !== undefined
            ? cleanOverride.reviewCount
            : removedSet.size > 0
            ? Math.max(0, p.reviewCount - removedSet.size)
            : p.reviewCount,
      };
    });
  }, [firestoreProviders, ownFirestoreProvider, providerOverrides]);

  const toggleProviderAvailability = async (provider: VettedProvider) => {
    const previousVal = provider.isAvailableNow;
    const nextVal = !previousVal;

    setProviderOverrides((prev) => ({
      ...prev,
      [provider.id]: {
        ...prev[provider.id],
        isAvailableNow: nextVal,
      },
    }));

    if (firebaseUser && provider.uid === firebaseUser.uid) {
      const path = `providers/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'providers', firebaseUser.uid), {
          isAvailableNow: nextVal,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        setProviderOverrides((prev) => ({
          ...prev,
          [provider.id]: {
            ...prev[provider.id],
            isAvailableNow: previousVal,
          },
        }));
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  };

  const applyLocalReviewOverride = (
    providerId: string,
    update: {
      ratingAvg: number;
      reviewCount: number;
      review: VettedProvider['reviews'][number];
    }
  ) => {
    setProviderOverrides((prev) => ({
      ...prev,
      [providerId]: {
        ...prev[providerId],
        ratingAvg: update.ratingAvg,
        reviewCount: update.reviewCount,
        reviews: [update.review, ...(prev[providerId]?.reviews || [])],
      },
    }));
  };

  const applyAdminProviderOverride = (providerId: string, patch: ProviderOverride) => {
    setProviderOverrides((prev) => ({
      ...prev,
      [providerId]: {
        ...prev[providerId],
        ...patch,
      },
    }));
  };

  const removeProviderReview = (
    providerId: string,
    reviewId: string,
    nextRating?: { ratingAvg: number; reviewCount: number }
  ) => {
    setProviderOverrides((prev) => {
      const existing = prev[providerId] || {};
      const nextRemoved = Array.from(new Set([...(existing.removedReviewIds || []), reviewId]));
      return {
        ...prev,
        [providerId]: {
          ...existing,
          ...(nextRating ? { ratingAvg: nextRating.ratingAvg, reviewCount: nextRating.reviewCount } : {}),
          removedReviewIds: nextRemoved,
        },
      };
    });
  };

  return {
    allProviders,
    firestoreProviders,
    isLoadingProviders,
    hasMoreProviders,
    isLoadingMoreProviders,
    loadMoreProviders,
    queryProvidersByFilters,
    toggleProviderAvailability,
    applyLocalReviewOverride,
    applyAdminProviderOverride,
    removeProviderReview,
  };
}
