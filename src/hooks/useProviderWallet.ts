import { useState, useEffect, useCallback, useRef } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase.ts';
import {
  MAX_LEAD_UNLOCKS,
  generateArtisanRefCode,
} from '../config/pricing.ts';
import type {
  LeadPrivateContact,
  LeadRecord,
  LeadStatus,
  LeadUnlockResult,
  ProviderWallet,
  TopupMethod,
  TopupPackId,
  TopupRequest,
  TopupStatus,
  WalletLedgerEntry,
  WalletLedgerType,
} from '../types/wallet.ts';
import type {
  JobUrgency,
  MoroccanCity,
  ServiceCategory,
  TimeSlot,
} from '../utils/marketplace.ts';

function formatIsoTimestamp(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    try {
      return (ts as Timestamp).toDate().toISOString();
    } catch {
      // fallback below
    }
  }
  if (typeof ts === 'string' && ts.length > 0) return ts;
  return new Date().toISOString();
}

function mapWalletDoc(uid: string, data: DocumentData): ProviderWallet {
  return {
    uid,
    balance: Math.max(0, Number(data.balance ?? 0)),
    artisanRefCode:
      typeof data.artisanRefCode === 'string' && data.artisanRefCode.startsWith('MK-')
        ? data.artisanRefCode
        : generateArtisanRefCode(uid),
    welcomeBonusClaimed: Boolean(data.welcomeBonusClaimed),
    totalPurchasedMAD: Math.max(0, Number(data.totalPurchasedMAD ?? 0)),
    proPassExpiresAtIso: data.proPassExpiresAt ? formatIsoTimestamp(data.proPassExpiresAt) : null,
    priorityNeighborhoods: Array.isArray(data.priorityNeighborhoods)
      ? data.priorityNeighborhoods.filter((z): z is string => typeof z === 'string').slice(0, 2)
      : undefined,
    updatedAtIso: formatIsoTimestamp(data.updatedAt),
  };
}

function mapLedgerDoc(id: string, data: DocumentData): WalletLedgerEntry {
  return {
    id,
    uid: String(data.uid || ''),
    type: (data.type as WalletLedgerType) || 'lead_unlock',
    amount: Number(data.amount ?? 0),
    referenceId: String(data.referenceId || ''),
    idempotencyKey: String(data.idempotencyKey || id),
    note: String(data.note || ''),
    createdAtIso: formatIsoTimestamp(data.createdAt),
  };
}

function mapTopupDoc(id: string, data: DocumentData): TopupRequest {
  return {
    id,
    uid: String(data.uid || ''),
    artisanRefCode: String(data.artisanRefCode || ''),
    providerName: typeof data.providerName === 'string' ? data.providerName : undefined,
    packId: (data.packId as TopupPackId) || 'depart',
    amountMAD: Number(data.amountMAD ?? 0),
    creditsToGrant: Number(data.creditsToGrant ?? 0),
    method: (data.method as TopupMethod) || 'virement',
    receiptUrl: typeof data.receiptUrl === 'string' ? data.receiptUrl : null,
    status: (data.status as TopupStatus) || 'pending',
    rejectionReason: typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
    createdAtIso: formatIsoTimestamp(data.createdAt),
    reviewedAtIso: data.reviewedAt ? formatIsoTimestamp(data.reviewedAt) : null,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : null,
  };
}

function mapLeadDoc(id: string, data: DocumentData): LeadRecord {
  const unlockedBy = Array.isArray(data.unlockedBy)
    ? data.unlockedBy.filter((u): u is string => typeof u === 'string')
    : [];
  const unreachableFlags = Array.isArray(data.unreachableFlags)
    ? data.unreachableFlags.filter((u): u is string => typeof u === 'string')
    : [];
  const refundedUids = Array.isArray(data.refundedUids)
    ? data.refundedUids.filter((u): u is string => typeof u === 'string')
    : [];
  const unlockedAtByUid: Record<string, string> = {};
  if (data.unlockedAtByUid && typeof data.unlockedAtByUid === 'object') {
    for (const [k, v] of Object.entries(data.unlockedAtByUid as Record<string, unknown>)) {
      if (typeof v === 'string') unlockedAtByUid[k] = v;
    }
  }
  return {
    id,
    clientId: String(data.clientId || ''),
    jobRef: String(data.jobRef || id.slice(0, 8).toUpperCase()),
    title: String(data.title || ''),
    trade: (data.trade as ServiceCategory) || 'Plomberie',
    city: (data.city as MoroccanCity) || 'Casablanca',
    neighborhood: String(data.neighborhood || ''),
    description: String(data.description || ''),
    photos: Array.isArray(data.photos)
      ? data.photos.filter((u): u is string => typeof u === 'string').slice(0, 3)
      : [],
    budgetMad: Number(data.budgetMad ?? 0),
    urgency:
      data.urgency === 'urgent' || data.urgency === 'this_week' || data.urgency === 'flexible'
        ? (data.urgency as JobUrgency)
        : 'this_week',
    preferredDate: String(data.preferredDate || ''),
    preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
    creditCost: Math.max(1, Math.min(5, Number(data.creditCost ?? 1))),
    unlockedCount: Number(data.unlockedCount ?? unlockedBy.length),
    maxUnlocks: Number(data.maxUnlocks ?? MAX_LEAD_UNLOCKS),
    unlockedBy,
    unlockedAtByUid,
    unreachableFlags,
    refundedUids,
    status: (data.status as LeadStatus) || 'open',
    ...(typeof data.hiredProviderId === 'string' && data.hiredProviderId
      ? { hiredProviderId: data.hiredProviderId }
      : {}),
    ...(typeof data.hiredBookingId === 'string' && data.hiredBookingId
      ? { hiredBookingId: data.hiredBookingId }
      : {}),
    ...(data.clientSegment === 'household' ||
    data.clientSegment === 'airbnb_host' ||
    data.clientSegment === 'syndic' ||
    data.clientSegment === 'business'
      ? { clientSegment: data.clientSegment }
      : {}),
    clientPhoneVerified: Boolean(data.clientPhoneVerified),
    createdAtIso: formatIsoTimestamp(data.createdAt),
    updatedAtIso: formatIsoTimestamp(data.updatedAt),
  };
}

export function useProviderWallet(params: {
  firebaseUser: User | null;
  authReady: boolean;
  isVerified: boolean;
  enabled: boolean;
  requireClientPhoneOtp?: boolean;
}) {
  const {
    firebaseUser,
    authReady,
    isVerified,
    enabled,
    requireClientPhoneOtp = false,
  } = params;

  const [wallet, setWallet] = useState<ProviderWallet | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [topupRequests, setTopupRequests] = useState<TopupRequest[]>([]);
  const [leadsById, setLeadsById] = useState<Record<string, LeadRecord>>({});
  const [unlockedContactsByLeadId, setUnlockedContactsByLeadId] = useState<
    Record<string, LeadPrivateContact>
  >({});
  const [isLoadingWallet, setIsLoadingWallet] = useState(false);
  const walletInitUidRef = useRef<string | null>(null);
  const hydratedContactLeadIdsRef = useRef<Set<string>>(new Set());
  const inFlightContactLeadIdsRef = useRef<Set<string>>(new Set());

  const currentUid = firebaseUser?.uid ?? null;

  // One-time wallet bootstrap on auth load (never writes inside an onSnapshot listener)
  useEffect(() => {
    if (!authReady || !currentUid || !isVerified || !enabled) {
      walletInitUidRef.current = null;
      return;
    }

    const uid = currentUid;
    if (walletInitUidRef.current === uid) return;
    walletInitUidRef.current = uid;

    let cancelled = false;
    const walletRef = doc(db, 'provider_wallets', uid);
    void getDoc(walletRef)
      .then((snap) => {
        if (cancelled || snap.exists()) return;
        const fallbackCode = generateArtisanRefCode(uid);
        return setDoc(walletRef, {
          balance: 0,
          artisanRefCode: fallbackCode,
          welcomeBonusClaimed: false,
          totalPurchasedMAD: 0,
          proPassExpiresAt: null,
          updatedAt: serverTimestamp(),
        });
      })
      .catch(() => {
        // If offline or restricted, deterministic local fallback remains active
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, currentUid, isVerified, enabled]);

  // Subscribe to wallet, ledger, top-up requests, and verified leads
  useEffect(() => {
    hydratedContactLeadIdsRef.current.clear();
    inFlightContactLeadIdsRef.current.clear();

    if (!authReady || !currentUid || !isVerified || !enabled) {
      setWallet(null);
      setLedger([]);
      setTopupRequests([]);
      setLeadsById({});
      setUnlockedContactsByLeadId({});
      setIsLoadingWallet(false);
      return;
    }

    let active = true;
    const uid = currentUid;
    setIsLoadingWallet(true);

    const walletRef = doc(db, 'provider_wallets', uid);
    const unsubWallet = onSnapshot(
      walletRef,
      (snap) => {
        if (snap.exists()) {
          setWallet(mapWalletDoc(uid, snap.data()));
        } else {
          setWallet({
            uid,
            balance: 0,
            artisanRefCode: generateArtisanRefCode(uid),
            welcomeBonusClaimed: false,
            totalPurchasedMAD: 0,
            proPassExpiresAtIso: null,
            updatedAtIso: new Date().toISOString(),
          });
        }
        setIsLoadingWallet(false);
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, `provider_wallets/${uid}`);
        setIsLoadingWallet(false);
      }
    );

    const unsubLedger = onSnapshot(
      query(
        collection(db, 'wallet_ledger'),
        where('uid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(60)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => mapLedgerDoc(d.id, d.data()))
          .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
        setLedger(list);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'wallet_ledger')
    );

    const unsubTopups = onSnapshot(
      query(
        collection(db, 'topup_requests'),
        where('uid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => mapTopupDoc(d.id, d.data()))
          .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
        setTopupRequests(list);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'topup_requests')
    );

    const leadsQuery = requireClientPhoneOtp
      ? query(
          collection(db, 'leads'),
          where('clientPhoneVerified', '==', true),
          orderBy('createdAt', 'desc'),
          limit(100)
        )
      : query(collection(db, 'leads'), orderBy('createdAt', 'desc'), limit(100));

    const unsubLeads = onSnapshot(
      leadsQuery,
      (snap) => {
        const nextMap: Record<string, LeadRecord> = {};
        const uncachedUnlockedIds: string[] = [];
        for (const d of snap.docs) {
          const mapped = mapLeadDoc(d.id, d.data());
          nextMap[d.id] = mapped;
          if (
            mapped.unlockedBy.includes(uid) &&
            !hydratedContactLeadIdsRef.current.has(d.id) &&
            !inFlightContactLeadIdsRef.current.has(d.id)
          ) {
            uncachedUnlockedIds.push(d.id);
          }
        }
        setLeadsById(nextMap);

        // Hydrate private contacts ONLY for newly-unlocked leads not yet cached in hydratedContactLeadIdsRef
        if (uncachedUnlockedIds.length > 0) {
          for (const leadId of uncachedUnlockedIds) {
            inFlightContactLeadIdsRef.current.add(leadId);
          }
          void Promise.all(
            uncachedUnlockedIds.map(async (leadId) => {
              try {
                const cSnap = await getDoc(doc(db, 'leads', leadId, 'private', 'contact'));
                if (!cSnap.exists()) return null;
                const cd = cSnap.data();
                hydratedContactLeadIdsRef.current.add(leadId);
                return [
                  leadId,
                  {
                    clientId: String(cd.clientId || ''),
                    clientName: String(cd.clientName || 'Client'),
                    clientPhone: String(cd.clientPhone || ''),
                    clientWhatsapp: String(cd.clientWhatsapp || cd.clientPhone || ''),
                    exactAddress: typeof cd.exactAddress === 'string' ? cd.exactAddress : undefined,
                    updatedAtIso: formatIsoTimestamp(cd.updatedAt),
                  } satisfies LeadPrivateContact,
                ] as const;
              } catch {
                return null;
              } finally {
                inFlightContactLeadIdsRef.current.delete(leadId);
              }
            })
          ).then((pairs) => {
            if (!active) return;
            const updates: Record<string, LeadPrivateContact> = {};
            for (const pair of pairs) {
              if (pair) updates[pair[0]] = pair[1];
            }
            if (Object.keys(updates).length > 0) {
              setUnlockedContactsByLeadId((prev) => ({ ...prev, ...updates }));
            }
          });
        }
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'leads')
    );

    return () => {
      active = false;
      unsubWallet();
      unsubLedger();
      unsubTopups();
      unsubLeads();
    };
  }, [authReady, currentUid, isVerified, enabled, requireClientPhoneOtp]);

  const unlockLead = useCallback(
    async (leadId: string): Promise<LeadUnlockResult> => {
      if (!firebaseUser) {
        throw new Error('Authentication required.');
      }
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch(`/api/leads/${encodeURIComponent(leadId)}/unlock`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as LeadUnlockResult & { error?: string; code?: string };
      if (!res.ok) {
        const err = new Error(data.error || 'Unable to unlock lead.') as Error & { code?: string };
        err.code = data.code;
        throw err;
      }
      if (data.contact) {
        hydratedContactLeadIdsRef.current.add(leadId);
        setUnlockedContactsByLeadId((prev) => ({
          ...prev,
          [leadId]: data.contact,
        }));
      }
      return data;
    },
    [firebaseUser]
  );

  const flagLeadUnreachable = useCallback(
    async (
      leadId: string
    ): Promise<{ leadId: string; flaggedCount: number; eligibleForRefund: boolean }> => {
      if (!firebaseUser) {
        throw new Error('Authentication required.');
      }
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch(`/api/leads/${encodeURIComponent(leadId)}/flag-unreachable`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as {
        leadId: string;
        flaggedCount: number;
        eligibleForRefund: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to flag unreachable number.');
      }
      return data;
    },
    [firebaseUser]
  );

  const submitTopupRequest = useCallback(
    async (payload: {
      packId: TopupPackId;
      method: TopupMethod;
      receiptUrl?: string | null;
      providerName?: string;
    }): Promise<TopupRequest> => {
      if (!firebaseUser) {
        throw new Error('Authentication required.');
      }
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/wallet/topup-request', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as TopupRequest & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to submit top-up request.');
      }
      return data;
    },
    [firebaseUser]
  );

  return {
    wallet,
    ledger,
    topupRequests,
    leadsById,
    unlockedContactsByLeadId,
    isLoadingWallet,
    unlockLead,
    flagLeadUnreachable,
    submitTopupRequest,
  };
}
