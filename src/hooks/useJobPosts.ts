import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  collectionGroup,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, reportFirestoreError, OperationType } from '../firebase.ts';
import {
  buildAcceptedProposalBookingPayload,
  buildScheduleLockId,
  compareCreatedDesc,
  computeQuotationTotals,
  generateBookingIds,
  generateJobPostIds,
  isProviderSlotAvailable,
  isQuotationExpired,
  isSafeImageUrl,
  maskMoroccanPhone,
  parseProviderAvailabilitySnapshot,
  selectCompetingPendingProposals,
  CLIENT_SEGMENTS,
  type ClientSegment,
  type JobPostRecord,
  type JobPostStatus,
  type JobProposalRecord,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ProposalStatus,
  type ServiceCategory,
  type TimeSlot,
  type UserProfileRecord,
  type VettedProvider,
} from '../utils/marketplace.ts';
import { buildBootstrapClientProfile } from '../utils/authHelpers.ts';
import type {
  LeadCompletionReviewResult,
  LeadRecord,
  LeadStatus,
} from '../types/wallet.ts';
import {
  computeLeadCreditCost,
  resolveMaxLeadUnlocks,
  type DynamicPricingConfigInput,
} from '../config/pricing.ts';
import { MAX_QUOTES_PER_JOB_POST } from '../utils/bookingModeRules.ts';
import { dispatchUserNotification } from './useNotifications.ts';
import type { DispatchLeadAlertsJobInput } from './useLeadAlerts.ts';

function extractTimestampMeta(ts: unknown): { isoDate: string; ms?: number } {
  if (ts && typeof ts === 'object') {
    if ('toMillis' in ts) {
      try {
        const ms = (ts as Timestamp).toMillis();
        if (Number.isFinite(ms)) {
          return { isoDate: new Date(ms).toISOString().slice(0, 10), ms };
        }
      } catch {
        // fallback
      }
    }
    if ('toDate' in ts) {
      try {
        const d = (ts as Timestamp).toDate();
        return { isoDate: d.toISOString().slice(0, 10), ms: d.getTime() };
      } catch {
        // fallback
      }
    }
  }
  return { isoDate: new Date().toISOString().slice(0, 10) };
}

function mapFirestoreJobPost(id: string, data: DocumentData): JobPostRecord {
  const created = extractTimestampMeta(data.createdAt);
  return {
    id,
    jobRef: String(data.jobRef || id.slice(0, 8).toUpperCase()),
    clientId: String(data.clientId || ''),
    clientName: String(data.clientName || ''),
    clientPhone: '',
    clientPhoneMasked:
      typeof data.clientPhoneMasked === 'string' && data.clientPhoneMasked
        ? data.clientPhoneMasked
        : maskMoroccanPhone(String(data.clientPhone || '')),
    title: String(data.title || ''),
    category: (data.category as ServiceCategory) || 'Plomberie',
    city: (data.city as MoroccanCity) || 'Casablanca',
    neighborhood: String(data.neighborhood || ''),
    description: String(data.description || ''),
    budgetMad: Number(data.budgetMad || 0),
    urgency:
      data.urgency === 'urgent' || data.urgency === 'this_week' || data.urgency === 'flexible'
        ? (data.urgency as JobUrgency)
        : 'this_week',
    preferredDate: String(data.preferredDate || ''),
    preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
    problemPhotoUrl: (() => {
      if (typeof data.problemPhotoUrl === 'string' && isSafeImageUrl(data.problemPhotoUrl)) {
        return data.problemPhotoUrl;
      }
      if (Array.isArray(data.problemPhotoUrls)) {
        const first = data.problemPhotoUrls.find(
          (u: unknown) => typeof u === 'string' && isSafeImageUrl(u)
        );
        if (typeof first === 'string') return first;
      }
      return undefined;
    })(),
    problemPhotoUrls: (() => {
      const urls: string[] = [];
      if (Array.isArray(data.problemPhotoUrls)) {
        for (const u of data.problemPhotoUrls) {
          if (typeof u === 'string' && isSafeImageUrl(u) && !urls.includes(u)) {
            urls.push(u);
          }
        }
      }
      if (
        typeof data.problemPhotoUrl === 'string' &&
        isSafeImageUrl(data.problemPhotoUrl) &&
        !urls.includes(data.problemPhotoUrl)
      ) {
        urls.unshift(data.problemPhotoUrl);
      }
      return urls.length > 0 ? urls.slice(0, 3) : undefined;
    })(),
    status: (data.status as JobPostStatus) || 'open',
    ...(typeof data.clientSegment === 'string' &&
    CLIENT_SEGMENTS.includes(data.clientSegment as ClientSegment)
      ? { clientSegment: data.clientSegment as ClientSegment }
      : {}),
    proposalCount: typeof data.proposalCount === 'number' ? data.proposalCount : 0,
    assignedProviderId: data.assignedProviderId ? String(data.assignedProviderId) : undefined,
    assignedProviderName: data.assignedProviderName ? String(data.assignedProviderName) : undefined,
    assignedBookingId: data.assignedBookingId ? String(data.assignedBookingId) : undefined,
    createdAtIso: created.isoDate,
    ...(created.ms !== undefined ? { createdAtMs: created.ms } : {}),
  };
}

function mapFirestoreProposal(id: string, data: DocumentData): JobProposalRecord {
  const created = extractTimestampMeta(data.createdAt);
  return {
    id,
    jobId: String(data.jobId || ''),
    clientId: String(data.clientId || ''),
    providerId: String(data.providerId || id),
    providerName: String(data.providerName || ''),
    providerPhone: String(data.providerPhone || ''),
    providerCategory: (data.providerCategory as ServiceCategory) || 'Plomberie',
    providerCity: (data.providerCity as MoroccanCity) || 'Casablanca',
    providerRating: Number(data.providerRating ?? 5.0),
    providerVerified: Boolean(data.providerVerified),
    proposedPriceMad: Number(data.proposedPriceMad || 0),
    laborCostMad: typeof data.laborCostMad === 'number' ? data.laborCostMad : undefined,
    materialsCostMad: typeof data.materialsCostMad === 'number' ? data.materialsCostMad : undefined,
    arrivalDate: typeof data.arrivalDate === 'string' ? data.arrivalDate : undefined,
    arrivalTimeSlot:
      data.arrivalTimeSlot === '09:00 - 12:00' ||
      data.arrivalTimeSlot === '14:00 - 17:00' ||
      data.arrivalTimeSlot === '18:00 - 20:00'
        ? (data.arrivalTimeSlot as TimeSlot)
        : undefined,
    validUntilIso: typeof data.validUntilIso === 'string' ? data.validUntilIso : undefined,
    warrantyNote: typeof data.warrantyNote === 'string' ? data.warrantyNote : undefined,
    estimatedDuration: String(data.estimatedDuration || ''),
    message: String(data.message || ''),
    status: (data.status as ProposalStatus) || 'pending',
    createdAtIso: created.isoDate,
    ...(created.ms !== undefined ? { createdAtMs: created.ms } : {}),
  };
}

export interface CreateJobPostPayload {
  jobId?: string;
  jobRef?: string;
  clientName: string;
  clientPhone: string;
  title: string;
  category: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  description: string;
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  clientSegment?: ClientSegment;
  problemPhotoUrl?: string;
  problemPhotoUrls?: string[];
}

export interface SubmitProposalPayload {
  proposedPriceMad: number;
  laborCostMad?: number;
  materialsCostMad?: number;
  arrivalDate?: string;
  arrivalTimeSlot?: TimeSlot;
  validUntilIso?: string;
  warrantyNote?: string;
  estimatedDuration: string;
  message: string;
}

export function useJobPosts(params: {
  firebaseUser: User | null;
  authReady: boolean;
  isVerified: boolean;
  userProfile: UserProfileRecord | null;
  ownProvider: VettedProvider | null;
  lang: LanguageCode;
  pricingConfig?: DynamicPricingConfigInput;
  onBootstrapUserProfile?: (profile: UserProfileRecord) => void;
  onJobPostCreated?: (job: DispatchLeadAlertsJobInput) => Promise<unknown> | void;
  onProposalSubmitted?: (jobId: string) => void;
}) {
  const {
    firebaseUser,
    authReady,
    isVerified,
    userProfile,
    ownProvider,
    lang,
    pricingConfig,
    onBootstrapUserProfile,
    onJobPostCreated,
    onProposalSubmitted,
  } = params;

  const [openJobPosts, setOpenJobPosts] = useState<JobPostRecord[]>([]);
  const [myClientJobPosts, setMyClientJobPosts] = useState<JobPostRecord[]>([]);
  const [myClientLeadsById, setMyClientLeadsById] = useState<Record<string, LeadRecord>>({});
  const [myProposalsByJobId, setMyProposalsByJobId] = useState<
    Record<string, JobProposalRecord>
  >({});
  const [jobActionError, setJobActionError] = useState<string | null>(null);

  const isProvider =
    Boolean(ownProvider) || userProfile?.role === 'provider' || userProfile?.role === 'both';

  // Listen to own posted jobs and own lead status/unlocks for any verified user
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified) {
      setMyClientJobPosts([]);
      setMyClientLeadsById({});
      setMyProposalsByJobId({});
      return;
    }

    const mineQuery = query(
      collection(db, 'jobPosts'),
      where('clientId', '==', firebaseUser.uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const unsubMine = onSnapshot(
      mineQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => mapFirestoreJobPost(d.id, d.data()))
          .sort(compareCreatedDesc);
        setMyClientJobPosts(list);
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'jobPosts');
      }
    );

    const myLeadsQuery = query(
      collection(db, 'leads'),
      where('clientId', '==', firebaseUser.uid),
      limit(50)
    );

    const unsubMyLeads = onSnapshot(
      myLeadsQuery,
      (snap) => {
        const nextMap: Record<string, LeadRecord> = {};
        for (const d of snap.docs) {
          const data = d.data();
          const created = extractTimestampMeta(data.createdAt);
          const updated = extractTimestampMeta(data.updatedAt);
          nextMap[d.id] = {
            id: d.id,
            clientId: String(data.clientId || ''),
            jobRef: String(data.jobRef || ''),
            title: String(data.title || ''),
            trade: (data.trade as ServiceCategory) || 'Plomberie',
            city: (data.city as MoroccanCity) || 'Casablanca',
            neighborhood: String(data.neighborhood || ''),
            description: String(data.description || ''),
            photos: Array.isArray(data.photos) ? data.photos.map(String) : [],
            budgetMad: Number(data.budgetMad || 0),
            urgency: (data.urgency as JobUrgency) || 'this_week',
            preferredDate: String(data.preferredDate || ''),
            preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
            creditCost: Number(data.creditCost || 1),
            unlockedCount: Number(data.unlockedCount || 0),
            maxUnlocks: Number(data.maxUnlocks || 3),
            unlockedBy: Array.isArray(data.unlockedBy) ? data.unlockedBy.map(String) : [],
            ...(data.unlockedAtByUid && typeof data.unlockedAtByUid === 'object'
              ? { unlockedAtByUid: data.unlockedAtByUid as Record<string, string> }
              : {}),
            unreachableFlags: Array.isArray(data.unreachableFlags)
              ? data.unreachableFlags.map(String)
              : [],
            refundedUids: Array.isArray(data.refundedUids) ? data.refundedUids.map(String) : [],
            status: (data.status as LeadStatus) || 'open',
            ...(typeof data.hiredProviderId === 'string' && data.hiredProviderId
              ? { hiredProviderId: data.hiredProviderId }
              : {}),
            ...(typeof data.hiredBookingId === 'string' && data.hiredBookingId
              ? { hiredBookingId: data.hiredBookingId }
              : {}),
            ...(typeof data.clientSegment === 'string' &&
            CLIENT_SEGMENTS.includes(data.clientSegment as ClientSegment)
              ? { clientSegment: data.clientSegment as ClientSegment }
              : {}),
            clientPhoneVerified: Boolean(data.clientPhoneVerified),
            createdAtIso: created.isoDate,
            updatedAtIso: updated.isoDate,
          };
        }
        setMyClientLeadsById(nextMap);
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'leads');
      }
    );

    return () => {
      unsubMine();
      unsubMyLeads();
    };
  }, [authReady, firebaseUser, isVerified]);

  // Subscribe to open client job board ONLY for providers (Maâlems / Double Accounts)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified || !isProvider) {
      setOpenJobPosts([]);
      return;
    }

    const openQuery = query(
      collection(db, 'jobPosts'),
      where('status', '==', 'open'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubOpen = onSnapshot(
      openQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => mapFirestoreJobPost(d.id, d.data()))
          .sort(compareCreatedDesc);
        setOpenJobPosts(list);
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'jobPosts');
      }
    );

    return () => {
      unsubOpen();
    };
  }, [authReady, firebaseUser, isVerified, isProvider]);

  // For signed-in Maâlems, batch-load all of their own submitted proposals in a single collection-group query (AUD-019)
  const currentUserUid = firebaseUser?.uid ?? null;
  const ownProviderUid = ownProvider?.uid ?? null;
  useEffect(() => {
    if (!authReady || !currentUserUid || !isVerified || !ownProviderUid) {
      setMyProposalsByJobId({});
      return;
    }
    let active = true;
    const loadMyProposalsBatch = async () => {
      try {
        const snap = await getDocs(
          query(
            collectionGroup(db, 'proposals'),
            where('providerId', '==', currentUserUid),
            orderBy('createdAt', 'desc'),
            limit(100)
          )
        );
        if (!active) return;
        const nextMap: Record<string, JobProposalRecord> = {};
        for (const docSnap of snap.docs) {
          const parsed = mapFirestoreProposal(docSnap.id, docSnap.data());
          if (parsed.jobId) {
            nextMap[parsed.jobId] = parsed;
          }
        }
        setMyProposalsByJobId(nextMap);
      } catch (err) {
        if (active) {
          reportFirestoreError(err, OperationType.LIST, 'proposals(collectionGroup)');
        }
      }
    };
    void loadMyProposalsBatch();
    return () => {
      active = false;
    };
  }, [authReady, currentUserUid, isVerified, ownProviderUid]);

  const createJobPost = useCallback(
    async (payload: CreateJobPostPayload): Promise<string> => {
      setJobActionError(null);
      if (!firebaseUser || !isVerified) {
        throw new Error(
          lang === 'ar'
            ? 'يرجى تسجيل الدخول وتأكيد بريدك الإلكتروني لنشر طلبك.'
            : 'Veuillez vous connecter et vérifier votre e-mail pour publier un besoin.'
        );
      }

      const generated = generateJobPostIds();
      const jobId = payload.jobId || generated.jobId;
      const jobRef = payload.jobRef || generated.jobRef;
      const safePhotoUrls: string[] = [];
      if (Array.isArray(payload.problemPhotoUrls)) {
        for (const u of payload.problemPhotoUrls) {
          if (typeof u === 'string' && isSafeImageUrl(u) && !safePhotoUrls.includes(u)) {
            safePhotoUrls.push(u);
          }
        }
      }
      if (
        typeof payload.problemPhotoUrl === 'string' &&
        isSafeImageUrl(payload.problemPhotoUrl) &&
        !safePhotoUrls.includes(payload.problemPhotoUrl)
      ) {
        safePhotoUrls.unshift(payload.problemPhotoUrl);
      }
      const boundedPhotos = safePhotoUrls.slice(0, 3);
      const primaryPhotoUrl = boundedPhotos[0];

      const safeClientSegment =
        payload.clientSegment && CLIENT_SEGMENTS.includes(payload.clientSegment)
          ? payload.clientSegment
          : undefined;
      const maskedClientPhone =
        maskMoroccanPhone(payload.clientPhone) || '+212 6•• ••• •••';
      const jobDocData = {
        jobRef,
        clientId: firebaseUser.uid,
        clientName: payload.clientName.trim().slice(0, 80),
        clientPhoneMasked: maskedClientPhone,
        ...(safeClientSegment ? { clientSegment: safeClientSegment } : {}),
        title: payload.title.trim().slice(0, 120),
        category: payload.category,
        city: payload.city,
        neighborhood: payload.neighborhood.trim().slice(0, 80),
        description: payload.description.trim().slice(0, 800),
        budgetMad: Math.max(50, Math.min(100000, Math.round(payload.budgetMad))),
        urgency: payload.urgency,
        preferredDate: payload.preferredDate,
        preferredTimeSlot: payload.preferredTimeSlot,
        ...(primaryPhotoUrl ? { problemPhotoUrl: primaryPhotoUrl } : {}),
        ...(boundedPhotos.length > 0 ? { problemPhotoUrls: boundedPhotos } : {}),
        status: 'open',
        proposalCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const creditCost = computeLeadCreditCost({
        budgetMad: jobDocData.budgetMad,
        urgency: jobDocData.urgency,
        leadCosts: pricingConfig?.leadCosts,
      });

      let claimVerifiedPhone = '';
      try {
        const tokenRes = await firebaseUser.getIdTokenResult();
        if (typeof tokenRes.claims.phoneVerifiedE164 === 'string') {
          claimVerifiedPhone = tokenRes.claims.phoneVerifiedE164;
        }
      } catch {
        // non-blocking fallback to firebaseUser.phoneNumber
      }

      const leadDocData = {
        clientId: firebaseUser.uid,
        jobRef,
        title: jobDocData.title,
        trade: jobDocData.category,
        city: jobDocData.city,
        neighborhood: jobDocData.neighborhood,
        description: jobDocData.description,
        photos: boundedPhotos,
        budgetMad: jobDocData.budgetMad,
        urgency: jobDocData.urgency,
        preferredDate: jobDocData.preferredDate,
        preferredTimeSlot: jobDocData.preferredTimeSlot,
        creditCost,
        unlockedCount: 0,
        maxUnlocks: resolveMaxLeadUnlocks(pricingConfig),
        unlockedBy: [] as string[],
        status: 'open',
        ...(safeClientSegment ? { clientSegment: safeClientSegment } : {}),
        clientPhoneVerified:
          Boolean(firebaseUser.phoneNumber) ||
          (claimVerifiedPhone !== '' && claimVerifiedPhone === payload.clientPhone.trim()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const leadContactDocData = {
        clientId: firebaseUser.uid,
        clientName: jobDocData.clientName,
        clientPhone: payload.clientPhone,
        clientWhatsapp: payload.clientPhone,
        updatedAt: serverTimestamp(),
      };

      const path = `jobPosts/${jobId}`;
      try {
        let needsBootstrap = !userProfile || userProfile.uid !== firebaseUser.uid;
        if (needsBootstrap) {
          const existingSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
          needsBootstrap = !existingSnap.exists();
        }
        const batch = writeBatch(db);
        let bootstrappedProfile: UserProfileRecord | null = null;
        if (needsBootstrap) {
          bootstrappedProfile = buildBootstrapClientProfile({
            uid: firebaseUser.uid,
            fullName: payload.clientName,
            phone: payload.clientPhone,
            city: payload.city,
            neighborhood: payload.neighborhood,
            languagePref: lang,
          });
          batch.set(doc(db, 'users', firebaseUser.uid), {
            ...bootstrappedProfile,
            termsAcceptedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, 'jobPosts', jobId), jobDocData);
        batch.set(doc(db, 'leads', jobId), leadDocData);
        batch.set(doc(db, 'leads', jobId, 'private', 'contact'), leadContactDocData);
        await batch.commit();
        if (bootstrappedProfile) {
          onBootstrapUserProfile?.(bootstrappedProfile);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }

      if (onJobPostCreated) {
        try {
          await onJobPostCreated({
            jobId,
            jobRef,
            title: jobDocData.title,
            category: jobDocData.category,
            city: jobDocData.city,
            neighborhood: jobDocData.neighborhood,
            budgetMad: jobDocData.budgetMad,
            urgency: jobDocData.urgency,
            preferredDate: jobDocData.preferredDate,
            preferredTimeSlot: jobDocData.preferredTimeSlot,
            photoCount: boundedPhotos.length,
          });
        } catch {
          // Lead alert dispatch is non-blocking so job publication always completes cleanly
        }
      }

      return jobRef;
    },
    [
      firebaseUser,
      isVerified,
      userProfile,
      lang,
      pricingConfig,
      onBootstrapUserProfile,
      onJobPostCreated,
    ]
  );

  const cancelJobPost = useCallback(
    async (jobId: string) => {
      setJobActionError(null);
      if (!firebaseUser || !isVerified) return;
      const path = `jobPosts/${jobId}`;
      try {
        const jobRef = doc(db, 'jobPosts', jobId);
        const leadRef = doc(db, 'leads', jobId);
        const leadSnap = await getDoc(leadRef);
        const batch = writeBatch(db);
        batch.update(jobRef, {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
        if (leadSnap.exists()) {
          batch.update(leadRef, {
            status: 'cancelled',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
        setJobActionError(
          lang === 'ar'
            ? 'تعذر إلغاء الإعلان.'
            : 'Impossible d’annuler cette annonce pour le moment.'
        );
      }
    },
    [firebaseUser, isVerified, lang]
  );

  const submitJobProposal = useCallback(
    async (job: JobPostRecord, payload: SubmitProposalPayload) => {
      setJobActionError(null);
      if (!firebaseUser || !isVerified || !ownProvider) {
        throw new Error(
          lang === 'ar'
            ? 'يرجى إكمال بطاقة المعلم الخاصة بك أولاً قبل تقديم عرض.'
            : 'Complétez d’abord votre Fiche Maâlem avant de proposer un devis.'
        );
      }
      if (job.clientId === firebaseUser.uid) {
        throw new Error(
          lang === 'ar'
            ? 'لا يمكنك تقديم عرض على طلبك الخاص.'
            : 'Vous ne pouvez pas proposer un devis sur votre propre annonce.'
        );
      }

      const providerName = (
        lang === 'ar' ? ownProvider.fullNameAr : ownProvider.fullNameFr
      ).slice(0, 80);

      const hasItemized =
        payload.laborCostMad !== undefined || payload.materialsCostMad !== undefined;
      const totals = hasItemized
        ? computeQuotationTotals(payload.laborCostMad ?? 0, payload.materialsCostMad ?? 0)
        : null;
      const finalPriceMad = Math.max(
        50,
        Math.min(100000, Math.round(totals && totals.totalMad >= 50 ? totals.totalMad : payload.proposedPriceMad))
      );

      const proposalData = {
        jobId: job.id,
        clientId: job.clientId,
        providerId: firebaseUser.uid,
        providerName,
        providerPhone: ownProvider.phone,
        providerCategory: ownProvider.category,
        providerCity: ownProvider.location.city,
        providerRating: Number(ownProvider.ratingAvg ?? 5.0),
        providerVerified: Boolean(ownProvider.verifiedBadge),
        proposedPriceMad: finalPriceMad,
        ...(totals && totals.totalMad === finalPriceMad
          ? {
              laborCostMad: totals.laborCostMad,
              materialsCostMad: totals.materialsCostMad,
            }
          : {}),
        ...(payload.arrivalDate && /^\d{4}-\d{2}-\d{2}/.test(payload.arrivalDate.trim())
          ? { arrivalDate: payload.arrivalDate.trim().slice(0, 10) }
          : {}),
        ...(payload.arrivalTimeSlot
          ? { arrivalTimeSlot: payload.arrivalTimeSlot }
          : {}),
        ...(payload.validUntilIso && payload.validUntilIso.length >= 8
          ? { validUntilIso: payload.validUntilIso.slice(0, 16) }
          : {}),
        ...(payload.warrantyNote && payload.warrantyNote.trim()
          ? { warrantyNote: payload.warrantyNote.trim().slice(0, 160) }
          : {}),
        estimatedDuration: payload.estimatedDuration.trim().slice(0, 64),
        message: payload.message.trim().slice(0, 500),
        status: 'pending' as ProposalStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const proposalRef = doc(db, 'jobPosts', job.id, 'proposals', firebaseUser.uid);
      const jobDocRef = doc(db, 'jobPosts', job.id);
      const path = `jobPosts/${job.id}/proposals/${firebaseUser.uid}`;
      try {
        await runTransaction(db, async (tx) => {
          const [liveJobSnap, livePropSnap] = await Promise.all([
            tx.get(jobDocRef),
            tx.get(proposalRef),
          ]);

          if (!liveJobSnap.exists() || liveJobSnap.data().status !== 'open') {
            throw new Error(
              lang === 'ar'
                ? 'هذا الطلب لم يعد مفتوحاً لاستقبال عروض جديدة.'
                : 'Cette demande n’est plus ouverte aux devis.'
            );
          }

          if (livePropSnap.exists()) {
            const existingProp = livePropSnap.data();
            if (existingProp.status !== 'pending' && existingProp.status !== 'withdrawn') {
              throw new Error(
                lang === 'ar'
                  ? 'لا يمكن تعديل هذا العرض بعد قبوله أو رفضه.'
                  : 'Ce devis ne peut plus être modifié après acceptation ou refus.'
              );
            }
            // Revise existing pending/withdrawn proposal in-place without incrementing proposalCount (AUD-007)
            tx.set(
              proposalRef,
              {
                ...proposalData,
                createdAt: existingProp.createdAt ?? serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: false }
            );
          } else {
            const currentCount =
              typeof liveJobSnap.data().proposalCount === 'number'
                ? Math.round(liveJobSnap.data().proposalCount)
                : job.proposalCount || 0;
            if (currentCount >= MAX_QUOTES_PER_JOB_POST) {
              throw new Error(
                lang === 'ar'
                  ? `وصل هذا الطلب إلى الحد الأقصى (${MAX_QUOTES_PER_JOB_POST} عروض ثمن) لضمان اختيار عادل بدون إزعاج.`
                  : `Cette demande a déjà atteint la limite de ${MAX_QUOTES_PER_JOB_POST} devis pour garantir une sélection équitable.`
              );
            }
            tx.set(proposalRef, proposalData);
            tx.update(jobDocRef, {
              proposalCount: currentCount + 1,
              lastProposalProviderId: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            });
          }
        });

        setMyProposalsByJobId((prev) => ({
          ...prev,
          [job.id]: {
            id: firebaseUser.uid,
            ...proposalData,
            createdAtIso: prev[job.id]?.createdAtIso || new Date().toISOString().slice(0, 10),
          },
        }));

        void dispatchUserNotification({
          recipientUserId: job.clientId,
          actorUserId: firebaseUser.uid,
          type: 'quote_received',
          jobId: job.id,
          titleFr: `Nouveau devis reçu (${finalPriceMad} DH)`,
          titleAr: `عرض ثمن جديد (${finalPriceMad} د.م.)`,
          bodyFr: `${providerName} a envoyé un devis pour « ${job.title} ».`,
          bodyAr: `أرسل ${providerName} عرض ثمن لطلبك « ${job.title} ».`,
          linkPath: '/dashboard',
        });

        onProposalSubmitted?.(job.id);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isVerified, ownProvider, lang, onProposalSubmitted]
  );

  const withdrawJobProposal = useCallback(
    async (jobId: string) => {
      setJobActionError(null);
      if (!firebaseUser || !isVerified) return;
      const path = `jobPosts/${jobId}/proposals/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'jobPosts', jobId, 'proposals', firebaseUser.uid), {
          status: 'withdrawn',
          updatedAt: serverTimestamp(),
        });
        setMyProposalsByJobId((prev) =>
          prev[jobId]
            ? { ...prev, [jobId]: { ...prev[jobId], status: 'withdrawn' } }
            : prev
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
        setJobActionError(
          lang === 'ar' ? 'تعذر سحب العرض.' : 'Impossible de retirer ce devis.'
        );
      }
    },
    [firebaseUser, isVerified, lang]
  );

  const rejectJobProposal = useCallback(
    async (jobId: string, providerId: string) => {
      setJobActionError(null);
      if (!firebaseUser || !isVerified) return;
      const path = `jobPosts/${jobId}/proposals/${providerId}`;
      try {
        await updateDoc(doc(db, 'jobPosts', jobId, 'proposals', providerId), {
          status: 'rejected',
          updatedAt: serverTimestamp(),
        });
        void dispatchUserNotification({
          recipientUserId: providerId,
          actorUserId: firebaseUser.uid,
          type: 'quote_rejected',
          jobId,
          titleFr: 'Devis non retenu',
          titleAr: 'لم يتم اختيار عرضك',
          bodyFr: 'Le client a décliné votre devis. Consultez d’autres demandes ouvertes dans votre ville.',
          bodyAr: 'رفض الزبون عرض الثمن المقدم. يمكنك تصفح طلبات أخرى متاحة في مدينتك.',
          linkPath: '/provider/jobs',
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
        setJobActionError(
          lang === 'ar' ? 'تعذر رفض هذا العرض.' : 'Impossible de refuser ce devis pour le moment.'
        );
      }
    },
    [firebaseUser, isVerified, lang]
  );

  /**
   * Transactional proposal acceptance (anti-double-acceptance & anti-double-booking):
   * Atomically verifies the job is still open, the quote is pending & unexpired, checks provider availability,
   * and acquires a deterministic schedule slot lock before assigning the job & creating the booking.
   */
  const acceptProposalAndCreateBooking = useCallback(
    async (job: JobPostRecord, proposal: JobProposalRecord): Promise<string> => {
      setJobActionError(null);
      if (!firebaseUser || !isVerified || job.clientId !== firebaseUser.uid) {
        throw new Error('Unauthorized');
      }
      if (proposal.providerId === firebaseUser.uid) {
        throw new Error(
          lang === 'ar'
            ? 'لا يمكنك قبول عرض الثمن الخاص بك.'
            : 'Vous ne pouvez pas accepter votre propre devis.'
        );
      }

      if (isQuotationExpired(proposal.validUntilIso)) {
        throw new Error(
          lang === 'ar'
            ? 'انتهت صلاحية هذا العرض. يرجى اختيار عرض آخر أو طلب تحديثه.'
            : 'Ce devis a expiré. Veuillez choisir un autre devis ou demander un devis actualisé.'
        );
      }

      const { bookingId, bookingRef } = generateBookingIds();
      const jobDocRef = doc(db, 'jobPosts', job.id);
      const leadDocRef = doc(db, 'leads', job.id);
      const leadContactDocRef = doc(db, 'leads', job.id, 'private', 'contact');
      const proposalRef = doc(db, 'jobPosts', job.id, 'proposals', proposal.providerId);
      const bookingDocRef = doc(db, 'bookings', bookingId);
      const availRef = doc(db, 'providerAvailability', proposal.providerId);
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      const path = `jobPosts/${job.id}`;

      try {
        let bootstrappedProfile: UserProfileRecord | null = null;
        await runTransaction(db, async (tx) => {
          const [liveJobSnap, livePropSnap, liveAvailSnap, liveUserSnap, liveLeadSnap, liveLeadContactSnap] =
            await Promise.all([
              tx.get(jobDocRef),
              tx.get(proposalRef),
              tx.get(availRef),
              tx.get(userDocRef),
              tx.get(leadDocRef),
              tx.get(leadContactDocRef),
            ]);

          if (!liveJobSnap.exists() || liveJobSnap.data().status !== 'open') {
            throw new Error(
              lang === 'ar'
                ? 'تم تعيين هذا الطلب بالفعل أو لم يعد مفتوحاً.'
                : 'Cette annonce a déjà été attribuée ou n’est plus ouverte.'
            );
          }

          const liveJobData = liveJobSnap.data();
          if (liveJobData.clientId !== firebaseUser.uid) {
            throw new Error('Unauthorized');
          }

          if (!livePropSnap.exists() || livePropSnap.data().status !== 'pending') {
            throw new Error(
              lang === 'ar'
                ? 'هذا العرض لم يعد متاحاً للقبول.'
                : 'Ce devis n’est plus en attente de validation.'
            );
          }

          const livePropData = livePropSnap.data();
          if (isQuotationExpired(typeof livePropData.validUntilIso === 'string' ? livePropData.validUntilIso : proposal.validUntilIso)) {
            throw new Error(
              lang === 'ar'
                ? 'انتهت صلاحية هذا العرض. يرجى اختيار عرض آخر أو طلب تحديثه.'
                : 'Ce devis a expiré. Veuillez choisir un autre devis ou demander un devis actualisé.'
            );
          }

          const privateClientPhone =
            (liveLeadContactSnap.exists() &&
              typeof liveLeadContactSnap.data().clientPhone === 'string' &&
              liveLeadContactSnap.data().clientPhone) ||
            (liveUserSnap.exists() &&
              typeof liveUserSnap.data().phone === 'string' &&
              liveUserSnap.data().phone) ||
            userProfile?.phone ||
            '';

          const normalized = buildAcceptedProposalBookingPayload({
            bookingRef,
            clientId: firebaseUser.uid,
            job,
            proposal,
            liveJobData,
            livePropData,
            clientPhoneOverride: privateClientPhone,
          });

          const liveLockId = buildScheduleLockId(
            proposal.providerId,
            normalized.preferredDate,
            normalized.preferredTimeSlot
          );
          const lockRef = doc(db, 'scheduleLocks', liveLockId);
          const liveLockSnap = await tx.get(lockRef);

          const schedule = liveAvailSnap.exists()
            ? parseProviderAvailabilitySnapshot(proposal.providerId, liveAvailSnap.data())
            : null;
          if (!isProviderSlotAvailable(schedule, normalized.preferredDate, normalized.preferredTimeSlot)) {
            throw new Error(
              lang === 'ar'
                ? 'هذا المعلم غير متاح في التاريخ أو الفترة الزمنية المحددة حسب جدول مواعيده.'
                : 'Ce Maâlem n’est pas disponible sur ce créneau selon son agenda.'
            );
          }

          if (liveLockSnap.exists()) {
            throw new Error(
              lang === 'ar'
                ? 'هذا المعلم محجوز بالفعل في نفس التاريخ والفترة الزمنية.'
                : 'Ce Maâlem est déjà réservé sur ce créneau horaire. Veuillez choisir un autre devis ou horaire.'
            );
          }

          if (!liveUserSnap.exists()) {
            bootstrappedProfile = buildBootstrapClientProfile({
              uid: firebaseUser.uid,
              fullName: normalized.bookingFields.clientName,
              phone: normalized.bookingFields.clientPhone,
              city: normalized.bookingFields.city,
              neighborhood: normalized.bookingFields.neighborhood,
              languagePref: lang,
            });
            tx.set(userDocRef, {
              ...bootstrappedProfile,
              termsAcceptedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          const bookingPayload = {
            ...normalized.bookingFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          tx.update(jobDocRef, {
            status: 'assigned',
            assignedProviderId: proposal.providerId,
            assignedProviderName: normalized.assignedProviderName,
            assignedBookingId: bookingId,
            updatedAt: serverTimestamp(),
          });
          if (liveLeadSnap.exists()) {
            const leadStatus = String(liveLeadSnap.data().status || '');
            if (leadStatus === 'open' || leadStatus === 'closed_to_quotes') {
              tx.update(leadDocRef, {
                status: 'closed',
                updatedAt: serverTimestamp(),
              });
            }
          }
          tx.update(proposalRef, {
            status: 'accepted',
            updatedAt: serverTimestamp(),
          });
          tx.set(bookingDocRef, bookingPayload);
          tx.set(lockRef, {
            providerId: proposal.providerId,
            clientId: firebaseUser.uid,
            bookingId,
            preferredDate: normalized.preferredDate,
            preferredTimeSlot: normalized.preferredTimeSlot,
            createdAt: serverTimestamp(),
          });
        });

        if (bootstrappedProfile) {
          onBootstrapUserProfile?.(bootstrappedProfile);
        }

        void dispatchUserNotification({
          recipientUserId: proposal.providerId,
          actorUserId: firebaseUser.uid,
          type: 'quote_accepted',
          jobId: job.id,
          titleFr: `Devis accepté ! (${bookingRef})`,
          titleAr: `تم قبول عرضك! (${bookingRef})`,
          bodyFr: `${job.clientName} a accepté votre devis de ${proposal.proposedPriceMad} DH pour « ${job.title} ».`,
          bodyAr: `قبل ${job.clientName} عرضك بقيمة ${proposal.proposedPriceMad} د.م. لطلب « ${job.title} ».`,
          linkPath: '/provider/missions',
        });

        // Auto-reject competing pending proposals and notify those providers (AUD-013)
        try {
          const pendingSnap = await getDocs(
            query(
              collection(db, 'jobPosts', job.id, 'proposals'),
              where('status', '==', 'pending'),
              limit(50)
            )
          );
          const competingProposals = selectCompetingPendingProposals(
            pendingSnap.docs.map((d) => ({
              id: d.id,
              providerId: String(d.data().providerId || d.id),
              status: String(d.data().status || ''),
              ref: d.ref,
            })),
            proposal.providerId
          );

          if (competingProposals.length > 0) {
            const rejectBatch = writeBatch(db);
            for (const competing of competingProposals) {
              rejectBatch.update(competing.ref, {
                status: 'rejected',
                updatedAt: serverTimestamp(),
              });
            }
            await rejectBatch.commit();

            for (const competing of competingProposals) {
              void dispatchUserNotification({
                recipientUserId: competing.providerId,
                actorUserId: firebaseUser.uid,
                type: 'quote_rejected',
                jobId: job.id,
                titleFr: 'Demande attribuée à un autre Maâlem',
                titleAr: 'تم إسناد الطلب لمعلم آخر',
                bodyFr: `Le client a retenu un autre devis pour « ${job.title} ». Consultez d’autres demandes ouvertes dans votre ville.`,
                bodyAr: `اختار الزبون عرضاً آخر لطلب « ${job.title} ». يمكنك تصفح طلبات أخرى متاحة في مدينتك.`,
                linkPath: '/provider/jobs',
              });
            }
          }
        } catch (cleanupErr) {
          reportFirestoreError(
            cleanupErr,
            OperationType.UPDATE,
            `jobPosts/${job.id}/proposals`
          );
        }

        return bookingRef;
      } catch (err) {
        if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isVerified, lang, onBootstrapUserProfile, userProfile?.phone]
  );

  const confirmLeadCompletionAndReview = useCallback(
    async (params: {
      leadId: string;
      providerUid: string;
      rating: number;
      comment?: string;
      finalPriceMad?: number;
    }): Promise<LeadCompletionReviewResult> => {
      if (!firebaseUser || !isVerified) {
        throw new Error('Authentication required');
      }
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch(
        `/api/leads/${encodeURIComponent(params.leadId)}/confirm-completion`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            providerUid: params.providerUid,
            rating: params.rating,
            comment: params.comment,
            finalPriceMad: params.finalPriceMad,
          }),
        }
      );
      const payload = (await res.json().catch(() => ({}))) as LeadCompletionReviewResult & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || `HTTP ${res.status}`);
      }
      return payload;
    },
    [firebaseUser, isVerified]
  );

  return {
    openJobPosts,
    myClientJobPosts,
    myClientLeadsById,
    myProposalsByJobId,
    jobActionError,
    clearJobActionError: () => setJobActionError(null),
    createJobPost,
    cancelJobPost,
    submitJobProposal,
    withdrawJobProposal,
    rejectJobProposal,
    acceptProposalAndCreateBooking,
    confirmLeadCompletionAndReview,
  };
}

/**
 * Real-time subcollection listener for incoming Maâlem proposals on a Client's specific job post.
 */
export function useJobProposalsForClient(jobId: string | null, enabled: boolean) {
  const [proposals, setProposals] = useState<JobProposalRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!jobId || !enabled) {
      setProposals([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(collection(db, 'jobPosts', jobId, 'proposals'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapFirestoreProposal(d.id, d.data()))
          .sort((a, b) => a.proposedPriceMad - b.proposedPriceMad);
        setProposals(list);
        setLoading(false);
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, `jobPosts/${jobId}/proposals`);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [jobId, enabled]);

  return { proposals, loading };
}
