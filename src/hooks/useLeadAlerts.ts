import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
  doc,
  updateDoc,
  writeBatch,
  serverTimestamp,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase';
import { isVerifiedAuthUser } from '../utils/authHelpers';
import {
  getTodayIsoDate,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
  type TimeSlot,
  type VettedProvider,
} from '../utils/marketplace';
import {
  buildLeadAlertDocId,
  buildProviderJobQuotePath,
  buildProviderJobQuoteUrl,
  buildWhatsAppLeadAlertDeeplink,
  buildWhatsAppLeadAlertMessage,
  matchProvidersForJobAlert,
  type LeadAlertChannel,
  type LeadAlertDeliveryStatus,
  type LeadAlertDispatchSummary,
  type LeadAlertMatchScope,
  type LeadAlertRecord,
  type LeadAlertRecipientResult,
} from '../utils/whatsappLeadAlerts';
import { dispatchUserNotification } from './useNotifications';

function parseTimestamp(ts: unknown): { ms: number; iso: string } {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    try {
      const date = (ts as Timestamp).toDate();
      return { ms: date.getTime(), iso: date.toISOString() };
    } catch {
      // fallback
    }
  }
  const now = new Date();
  return { ms: now.getTime(), iso: now.toISOString() };
}

function mapFirestoreLeadAlert(id: string, data: DocumentData): LeadAlertRecord {
  const { ms, iso } = parseTimestamp(data.createdAt);
  return {
    id,
    jobId: String(data.jobId || ''),
    jobRef: String(data.jobRef || ''),
    clientId: String(data.clientId || ''),
    providerId: String(data.providerId || ''),
    providerName: String(data.providerName || ''),
    providerPhoneMasked: String(data.providerPhoneMasked || ''),
    category: (data.category as ServiceCategory) || 'Plomberie',
    city: (data.city as MoroccanCity) || 'Casablanca',
    neighborhood: String(data.neighborhood || ''),
    jobTitle: String(data.jobTitle || ''),
    budgetMad: Number(data.budgetMad || 0),
    urgency:
      data.urgency === 'urgent' || data.urgency === 'this_week' || data.urgency === 'flexible'
        ? (data.urgency as JobUrgency)
        : 'urgent',
    preferredDate: String(data.preferredDate || ''),
    preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
    photoCount: Number(data.photoCount || 0),
    matchScope: data.matchScope === 'neighborhood' ? 'neighborhood' : 'city',
    channel:
      data.channel === 'whatsapp_cloud' || data.channel === 'twilio_whatsapp'
        ? (data.channel as LeadAlertChannel)
        : 'whatsapp_deeplink',
    deliveryStatus:
      data.deliveryStatus === 'sent' ||
      data.deliveryStatus === 'queued' ||
      data.deliveryStatus === 'failed' ||
      data.deliveryStatus === 'opened' ||
      data.deliveryStatus === 'quoted'
        ? (data.deliveryStatus as LeadAlertDeliveryStatus)
        : 'queued',
    quotePath: String(data.quotePath || buildProviderJobQuotePath(String(data.jobId || ''))),
    createdAtIso: iso,
    createdAtMs: ms,
  };
}

export interface DispatchLeadAlertsJobInput {
  jobId: string;
  jobRef: string;
  title: string;
  category: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  photoCount: number;
}

export interface TestWhatsAppAlertResult {
  gatewayConfigured: boolean;
  gatewayProvider: 'whatsapp_cloud' | 'twilio_whatsapp' | null;
  channel: LeadAlertChannel;
  deliveryStatus: 'sent' | 'queued' | 'failed';
  quoteUrl: string;
  whatsappDeeplink: string;
  messagePreview: string;
  errorReason?: string;
}

export function useLeadAlerts(params: {
  firebaseUser: User | null;
  authReady: boolean;
  isVerified: boolean;
  ownProvider: VettedProvider | null;
  allProviders: VettedProvider[];
  lang: LanguageCode;
}) {
  const { firebaseUser, authReady, isVerified, ownProvider, allProviders, lang } = params;
  const [providerLeadAlerts, setProviderLeadAlerts] = useState<LeadAlertRecord[]>([]);
  const [lastLeadAlertDispatch, setLastLeadAlertDispatch] =
    useState<LeadAlertDispatchSummary | null>(null);

  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !isVerified ||
      !ownProvider ||
      !isVerifiedAuthUser(firebaseUser)
    ) {
      setProviderLeadAlerts([]);
      return;
    }

    const q = query(
      collection(db, 'leadAlerts'),
      where('providerId', '==', firebaseUser.uid),
      limit(30)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const mapped = snap.docs
          .map((d) => mapFirestoreLeadAlert(d.id, d.data()))
          .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
        setProviderLeadAlerts(mapped);
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'leadAlerts');
      }
    );

    return () => unsub();
  }, [authReady, firebaseUser, isVerified, ownProvider]);

  const dispatchLeadAlertsForJob = useCallback(
    async (jobInput: DispatchLeadAlertsJobInput): Promise<LeadAlertDispatchSummary> => {
      if (!firebaseUser || !isVerified) {
        return {
          jobId: jobInput.jobId,
          jobRef: jobInput.jobRef,
          gatewayConfigured: false,
          gatewayProvider: null,
          totalMatched: 0,
          neighborhoodMatches: 0,
          sentCount: 0,
          queuedCount: 0,
          results: [],
        };
      }

      const matched = matchProvidersForJobAlert({
        job: {
          clientId: firebaseUser.uid,
          category: jobInput.category,
          city: jobInput.city,
          neighborhood: jobInput.neighborhood,
          urgency: jobInput.urgency,
        },
        providers: allProviders,
        maxRecipients: 10,
      });

      if (matched.length === 0) {
        const emptySummary: LeadAlertDispatchSummary = {
          jobId: jobInput.jobId,
          jobRef: jobInput.jobRef,
          gatewayConfigured: false,
          gatewayProvider: null,
          totalMatched: 0,
          neighborhoodMatches: 0,
          availableNowMatches: 0,
          expressLaneActive: false,
          sentCount: 0,
          queuedCount: 0,
          results: [],
        };
        setLastLeadAlertDispatch(emptySummary);
        return emptySummary;
      }

      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://moul-lkhedma.ma';
      const quotePath = buildProviderJobQuotePath(jobInput.jobId, true);
      const quoteUrl = buildProviderJobQuoteUrl(origin, jobInput.jobId, true);

      let summary: LeadAlertDispatchSummary | null = null;
      try {
        const idToken =
          typeof firebaseUser.getIdToken === 'function' ? await firebaseUser.getIdToken() : '';
        if (idToken && typeof fetch === 'function') {
          const res = await fetch('/api/whatsapp/lead-alerts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              ...jobInput,
              lang,
              recipients: matched.map((m) => ({
                providerId: m.providerId,
                providerName: m.providerName,
                phone: m.phone,
                matchScope: m.matchScope,
                languagePref: lang,
                isAvailableNow: m.isAvailableNow,
                expressLane: Boolean(m.expressLane),
              })),
            }),
          });
          if (res.ok) {
            summary = (await res.json()) as LeadAlertDispatchSummary;
          }
        }
      } catch {
        // Fallback below builds deterministic queued results so Firestore + in-app alerts still succeed
      }

      if (!summary) {
        const fallbackResults: LeadAlertRecipientResult[] = matched.map((m) => {
          const messagePreview = buildWhatsAppLeadAlertMessage({
            providerName: m.providerName,
            jobRef: jobInput.jobRef,
            title: jobInput.title,
            category: jobInput.category,
            city: jobInput.city,
            neighborhood: jobInput.neighborhood,
            budgetMad: jobInput.budgetMad,
            urgency: jobInput.urgency,
            preferredDate: jobInput.preferredDate,
            preferredTimeSlot: jobInput.preferredTimeSlot,
            photoCount: jobInput.photoCount,
            quoteUrl,
            matchScope: m.matchScope,
            lang,
            expressLane: Boolean(m.expressLane),
          });
          return {
            providerId: m.providerId,
            providerName: m.providerName,
            phoneMasked: m.phoneMasked,
            matchScope: m.matchScope,
            isAvailableNow: m.isAvailableNow,
            ...(m.expressLane ? { expressLane: true } : {}),
            channel: 'whatsapp_deeplink',
            deliveryStatus: 'queued',
            quotePath,
            quoteUrl,
            whatsappDeeplink: buildWhatsAppLeadAlertDeeplink(m.phone, messagePreview),
            messagePreview,
          };
        });

        const availableNowMatches = fallbackResults.filter((r) => r.isAvailableNow === true).length;
        summary = {
          jobId: jobInput.jobId,
          jobRef: jobInput.jobRef,
          gatewayConfigured: false,
          gatewayProvider: null,
          totalMatched: fallbackResults.length,
          neighborhoodMatches: fallbackResults.filter((r) => r.matchScope === 'neighborhood').length,
          availableNowMatches,
          expressLaneActive: jobInput.urgency === 'urgent' && availableNowMatches > 0,
          sentCount: 0,
          queuedCount: fallbackResults.length,
          results: fallbackResults,
        };
      }

      // Persist deterministic /leadAlerts/{jobId}_{providerId} records + in-app lead_alert notifications
      try {
        const batch = writeBatch(db);
        const safeDate = jobInput.preferredDate.trim().slice(0, 16);
        for (const r of summary.results) {
          const alertId = buildLeadAlertDocId(jobInput.jobId, r.providerId);
          batch.set(doc(db, 'leadAlerts', alertId), {
            jobId: jobInput.jobId,
            jobRef: jobInput.jobRef.slice(0, 32),
            clientId: firebaseUser.uid,
            providerId: r.providerId,
            providerName: r.providerName.slice(0, 80),
            providerPhoneMasked: (r.phoneMasked || '+212 6•• ••• •••').slice(0, 32),
            category: jobInput.category,
            city: jobInput.city,
            neighborhood: jobInput.neighborhood.trim().slice(0, 80),
            jobTitle: jobInput.title.trim().slice(0, 120),
            budgetMad: Math.max(50, Math.min(100000, Math.round(jobInput.budgetMad))),
            urgency: jobInput.urgency,
            preferredDate: safeDate,
            preferredTimeSlot: jobInput.preferredTimeSlot,
            photoCount: Math.max(0, Math.min(3, Math.round(jobInput.photoCount))),
            matchScope: r.matchScope,
            channel: r.channel,
            deliveryStatus: r.deliveryStatus,
            quotePath: r.quotePath,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, 'leadAlerts');
      }

      for (const r of summary.results) {
        const scopeFr = r.matchScope === 'neighborhood' ? 'dans votre quartier' : 'dans votre ville';
        const scopeAr = r.matchScope === 'neighborhood' ? 'في حيك' : 'في مدينتك';
        const isSosPriority = jobInput.urgency === 'urgent' && r.expressLane === true;
        void dispatchUserNotification({
          recipientUserId: r.providerId,
          actorUserId: firebaseUser.uid,
          type: 'lead_alert',
          titleFr: isSosPriority
            ? `⚡ SOS Dépannage · ${jobInput.category} ${scopeFr}`
            : `Nouveau besoin ${jobInput.category} ${scopeFr}`,
          titleAr: isSosPriority
            ? `⚡ تدخل استعجالي (24 ساعة) ${scopeAr} (${jobInput.jobRef})`
            : `طلب خدمة جديد ${scopeAr} (${jobInput.jobRef})`,
          bodyFr: `${jobInput.title} · ${jobInput.city} (${jobInput.neighborhood}) · Budget ${Math.round(jobInput.budgetMad)} DH. Cliquez pour envoyer votre devis.`,
          bodyAr: `${jobInput.title} · ${jobInput.neighborhood} · الميزانية ${Math.round(jobInput.budgetMad)} د.م. اضغط لإرسال عرض الثمن مباشرة.`,
          linkPath: r.quotePath,
        });
      }

      setLastLeadAlertDispatch(summary);
      return summary;
    },
    [firebaseUser, isVerified, allProviders, lang]
  );

  const markLeadAlertStatus = useCallback(
    async (jobId: string, nextStatus: 'opened' | 'quoted') => {
      if (!firebaseUser || !isVerified || !jobId) return;
      const alertId = buildLeadAlertDocId(jobId, firebaseUser.uid);
      const existsLocally = providerLeadAlerts.some((a) => a.id === alertId);
      if (!existsLocally) return;
      try {
        await updateDoc(doc(db, 'leadAlerts', alertId), {
          deliveryStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking status sync
      }
    },
    [firebaseUser, isVerified, providerLeadAlerts]
  );

  const toggleProviderWhatsappAlerts = useCallback(
    async (provider: VettedProvider) => {
      if (!firebaseUser || !isVerified || provider.uid !== firebaseUser.uid) return;
      const nextOptIn = !(provider.whatsappAlertsOptIn ?? true);
      try {
        await updateDoc(doc(db, 'providers', provider.uid), {
          whatsappAlertsOptIn: nextOptIn,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `providers/${provider.uid}`);
      }
    },
    [firebaseUser, isVerified]
  );

  const sendTestWhatsAppAlert = useCallback(
    async (provider: VettedProvider): Promise<TestWhatsAppAlertResult> => {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://moul-lkhedma.ma';
      const providerName = (lang === 'ar' ? provider.fullNameAr : provider.fullNameFr) || 'Maâlem';
      const sampleJobId = 'job-test-preview';
      const fallbackQuoteUrl = buildProviderJobQuoteUrl(origin, sampleJobId, true);
      const fallbackMessage = buildWhatsAppLeadAlertMessage({
        providerName,
        jobRef: 'JOB-TEST01',
        title:
          lang === 'ar'
            ? `طلب تجريبي — ${provider.location.quartier}`
            : `Demande test — Intervention ${provider.location.quartier}`,
        category: provider.category,
        city: provider.location.city,
        neighborhood: provider.location.quartier || 'Centre',
        budgetMad: 350,
        urgency: 'urgent',
        preferredDate: getTodayIsoDate(),
        preferredTimeSlot: '09:00 - 12:00',
        photoCount: 2,
        quoteUrl: fallbackQuoteUrl,
        matchScope: 'neighborhood',
        lang,
      });

      try {
        const idToken =
          firebaseUser && typeof firebaseUser.getIdToken === 'function'
            ? await firebaseUser.getIdToken()
            : '';
        if (idToken && typeof fetch === 'function') {
          const res = await fetch('/api/whatsapp/test-alert', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              phone: provider.phone,
              providerName,
              category: provider.category,
              city: provider.location.city,
              neighborhood: provider.location.quartier,
              lang,
            }),
          });
          if (res.ok) {
            return (await res.json()) as TestWhatsAppAlertResult;
          }
        }
      } catch {
        // graceful preview fallback below
      }

      return {
        gatewayConfigured: false,
        gatewayProvider: null,
        channel: 'whatsapp_deeplink',
        deliveryStatus: 'queued',
        quoteUrl: fallbackQuoteUrl,
        whatsappDeeplink: buildWhatsAppLeadAlertDeeplink(provider.phone, fallbackMessage),
        messagePreview: fallbackMessage,
      };
    },
    [firebaseUser, lang]
  );

  return {
    providerLeadAlerts,
    lastLeadAlertDispatch,
    clearLastLeadAlertDispatch: () => setLastLeadAlertDispatch(null),
    dispatchLeadAlertsForJob,
    markLeadAlertStatus,
    toggleProviderWhatsappAlerts,
    sendTestWhatsAppAlert,
  };
}
