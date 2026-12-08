import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase.ts';
import {
  isConversationUnreadForUser,
  isSafeImageUrl,
  type BookingRecord,
  type ConversationMetadataRecord,
} from '../utils/marketplace.ts';
import { isVerifiedAuthUser } from '../utils/authHelpers.ts';

export interface SendChatMessageAtomicParams {
  booking: BookingRecord;
  msgId: string;
  senderName: string;
  senderRole: 'client' | 'provider';
  text: string;
  photoUrl?: string;
}

export function buildAtomicChatMessagePayloads(params: {
  booking: Pick<BookingRecord, 'id' | 'clientId' | 'providerId'>;
  senderId: string;
  senderName: string;
  senderRole: 'client' | 'provider';
  text: string;
  photoUrl?: string;
  timestampValue: unknown;
}) {
  const safeText = params.text.trim().slice(0, 500);
  const safeSenderName = params.senderName.trim().slice(0, 80);
  const safePhotoUrl =
    params.photoUrl && isSafeImageUrl(params.photoUrl) ? params.photoUrl : undefined;
  const readField =
    params.senderId === params.booking.clientId ? 'clientLastReadAt' : 'providerLastReadAt';

  return {
    messageDoc: {
      bookingId: params.booking.id,
      clientId: params.booking.clientId,
      providerId: params.booking.providerId,
      senderId: params.senderId,
      senderName: safeSenderName.length >= 2 ? safeSenderName : 'Utilisateur',
      senderRole: params.senderRole,
      text: safeText,
      ...(safePhotoUrl ? { photoUrl: safePhotoUrl } : {}),
      createdAt: params.timestampValue,
    },
    conversationDoc: {
      bookingId: params.booking.id,
      clientId: params.booking.clientId,
      providerId: params.booking.providerId,
      lastMessageText: safeText,
      lastSenderId: params.senderId,
      lastMessageAt: params.timestampValue,
      [readField]: params.timestampValue,
      updatedAt: params.timestampValue,
    },
  };
}

function toMillis(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts) {
    try {
      return (ts as Timestamp).toMillis();
    } catch {
      return 0;
    }
  }
  return 0;
}

function mapFirestoreConversation(id: string, data: DocumentData): ConversationMetadataRecord {
  return {
    bookingId: String(data.bookingId || id),
    clientId: String(data.clientId || ''),
    providerId: String(data.providerId || ''),
    lastMessageText: String(data.lastMessageText || ''),
    lastSenderId: String(data.lastSenderId || ''),
    lastMessageAtMs: toMillis(data.lastMessageAt),
    clientLastReadAtMs: data.clientLastReadAt ? toMillis(data.clientLastReadAt) : undefined,
    providerLastReadAtMs: data.providerLastReadAt ? toMillis(data.providerLastReadAt) : undefined,
    blockedByUid:
      typeof data.blockedByUid === 'string' && data.blockedByUid.length > 0
        ? data.blockedByUid
        : undefined,
  };
}

export function useConversations(
  firebaseUser: User | null,
  authReady: boolean,
  isVerified: boolean,
  isProvider = false
) {
  const [clientConvos, setClientConvos] = useState<ConversationMetadataRecord[]>([]);
  const [providerConvos, setProviderConvos] = useState<ConversationMetadataRecord[]>([]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified || !isVerifiedAuthUser(firebaseUser)) {
      setClientConvos([]);
      setProviderConvos([]);
      return;
    }

    const uid = firebaseUser.uid;
    const clientQ = query(
      collection(db, 'conversations'),
      where('clientId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );

    const unsubClient = onSnapshot(
      clientQ,
      (snap) => {
        setClientConvos(snap.docs.map((d) => mapFirestoreConversation(d.id, d.data())));
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'conversations');
      }
    );

    let unsubProvider: (() => void) | null = null;
    if (isProvider) {
      const providerQ = query(
        collection(db, 'conversations'),
        where('providerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        limit(100)
      );
      unsubProvider = onSnapshot(
        providerQ,
        (snap) => {
          setProviderConvos(snap.docs.map((d) => mapFirestoreConversation(d.id, d.data())));
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'conversations');
        }
      );
    } else {
      setProviderConvos([]);
    }

    return () => {
      unsubClient();
      unsubProvider?.();
    };
  }, [authReady, firebaseUser, isVerified, isProvider]);

  const conversationsByBookingId = useMemo(() => {
    const map: Record<string, ConversationMetadataRecord> = {};
    clientConvos.forEach((c) => {
      map[c.bookingId] = c;
    });
    providerConvos.forEach((c) => {
      map[c.bookingId] = c;
    });
    return map;
  }, [clientConvos, providerConvos]);

  const unreadConversationsCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return Object.values(conversationsByBookingId).filter((meta) =>
      isConversationUnreadForUser(meta, firebaseUser.uid)
    ).length;
  }, [conversationsByBookingId, firebaseUser]);

  const markConversationRead = useCallback(
    async (booking: BookingRecord) => {
      if (!firebaseUser || !isVerified || booking.id.startsWith('booking-demo-')) return;
      const uid = firebaseUser.uid;
      if (uid !== booking.clientId && uid !== booking.providerId) return;

      const convRef = doc(db, 'conversations', booking.id);
      const readField = uid === booking.clientId ? 'clientLastReadAt' : 'providerLastReadAt';

      try {
        const snap = await getDoc(convRef);
        if (snap.exists()) {
          await updateDoc(convRef, {
            [readField]: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking read receipt sync
      }
    },
    [firebaseUser, isVerified]
  );

  const updateConversationOnMessage = useCallback(
    async (booking: BookingRecord, messageText: string) => {
      if (!firebaseUser || !isVerified || booking.id.startsWith('booking-demo-')) return;
      const uid = firebaseUser.uid;
      if (uid !== booking.clientId && uid !== booking.providerId) return;

      const convRef = doc(db, 'conversations', booking.id);
      const readField = uid === booking.clientId ? 'clientLastReadAt' : 'providerLastReadAt';
      const safePreview = messageText.trim().slice(0, 500);

      try {
        const snap = await getDoc(convRef);
        if (snap.exists()) {
          await updateDoc(convRef, {
            lastMessageText: safePreview,
            lastSenderId: uid,
            lastMessageAt: serverTimestamp(),
            [readField]: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(convRef, {
            bookingId: booking.id,
            clientId: booking.clientId,
            providerId: booking.providerId,
            lastMessageText: safePreview,
            lastSenderId: uid,
            lastMessageAt: serverTimestamp(),
            [readField]: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking metadata update
      }
    },
    [firebaseUser, isVerified]
  );

  const toggleBlockConversation = useCallback(
    async (booking: BookingRecord) => {
      if (!firebaseUser || !isVerified || booking.id.startsWith('booking-demo-')) return;
      const uid = firebaseUser.uid;
      if (uid !== booking.clientId && uid !== booking.providerId) return;

      const existingMeta = conversationsByBookingId[booking.id];
      const nextBlockedBy = existingMeta?.blockedByUid === uid ? '' : uid;
      const convRef = doc(db, 'conversations', booking.id);

      const snap = await getDoc(convRef);
      if (snap.exists()) {
        await updateDoc(convRef, {
          blockedByUid: nextBlockedBy,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(convRef, {
          bookingId: booking.id,
          clientId: booking.clientId,
          providerId: booking.providerId,
          lastMessageText: '',
          lastSenderId: uid,
          lastMessageAt: serverTimestamp(),
          blockedByUid: nextBlockedBy,
          updatedAt: serverTimestamp(),
        });
      }
    },
    [firebaseUser, isVerified, conversationsByBookingId]
  );

  const submitChatReport = useCallback(
    async (booking: BookingRecord, reason: string, details: string) => {
      if (!firebaseUser || !isVerified || booking.id.startsWith('booking-demo-')) return;
      const uid = firebaseUser.uid;
      if (uid !== booking.clientId && uid !== booking.providerId) return;

      const reportedUserId = uid === booking.clientId ? booking.providerId : booking.clientId;
      const safeReason = reason.trim().slice(0, 80);
      const safeDetails = details.trim().slice(0, 500);
      if (safeReason.length < 3 || safeDetails.length < 5) {
        throw new Error('Invalid report input');
      }

      const reportId = `rpt-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      await setDoc(doc(db, 'chatReports', reportId), {
        bookingId: booking.id,
        reporterId: uid,
        reportedUserId,
        reason: safeReason,
        details: safeDetails,
        status: 'open',
        createdAt: serverTimestamp(),
      });
    },
    [firebaseUser, isVerified]
  );

  const sendChatMessageAtomic = useCallback(
    async (params: SendChatMessageAtomicParams) => {
      if (!firebaseUser || !isVerified || params.booking.id.startsWith('booking-demo-')) return;
      const uid = firebaseUser.uid;
      if (uid !== params.booking.clientId && uid !== params.booking.providerId) {
        throw new Error('Unauthorized chat participant');
      }

      const payloads = buildAtomicChatMessagePayloads({
        booking: params.booking,
        senderId: uid,
        senderName: params.senderName,
        senderRole: params.senderRole,
        text: params.text,
        photoUrl: params.photoUrl,
        timestampValue: serverTimestamp(),
      });

      const batch = writeBatch(db);
      batch.set(
        doc(db, 'chats', params.booking.id, 'messages', params.msgId),
        payloads.messageDoc
      );
      batch.set(doc(db, 'conversations', params.booking.id), payloads.conversationDoc, {
        merge: true,
      });
      await batch.commit();
    },
    [firebaseUser, isVerified]
  );

  return {
    conversationsByBookingId,
    unreadConversationsCount,
    markConversationRead,
    updateConversationOnMessage,
    sendChatMessageAtomic,
    toggleBlockConversation,
    submitChatReport,
  };
}
