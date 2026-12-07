import crypto from 'node:crypto';
import type { FirestoreRestClient } from './firestoreRestClient.ts';

export type RateLimitFirestoreClient = Pick<
  FirestoreRestClient,
  'getDocument' | 'beginTransaction' | 'commitTransaction' | 'rollbackTransaction'
>;

export interface PersistentRateLimitResult {
  limited: boolean;
  count: number;
  remaining: number;
  source: 'firestore' | 'memory_fallback';
}

export function buildRateLimitDocId(bucketKey: string): string {
  const safePrefix = bucketKey
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const digest = crypto.createHash('sha256').update(bucketKey).digest('hex').slice(0, 16);
  return `rl_${safePrefix || 'bucket'}_${digest}`;
}

/**
 * Serverless-safe sliding-window rate limiter persisted in Firestore `rate_limits/{docId}`
 * (accessible only via server service-account OAuth2 credentials; client access denied by rules).
 * Falls back gracefully to the caller's in-memory limiter if Firestore is unconfigured or transiently unavailable.
 */
export async function checkFirestoreRateLimit(params: {
  client: RateLimitFirestoreClient | null;
  bucketKey: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}): Promise<PersistentRateLimitResult> {
  const { client, bucketKey, maxRequests, windowMs } = params;
  if (!client || maxRequests <= 0 || windowMs <= 0) {
    return {
      limited: false,
      count: 0,
      remaining: Math.max(0, maxRequests),
      source: 'memory_fallback',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const cutoff = nowMs - windowMs;
  const docPath = `rate_limits/${buildRateLimitDocId(bucketKey)}`;

  let txToken: string | null = null;
  try {
    txToken = await client.beginTransaction();
    const existing = await client.getDocument(docPath, txToken);
    const rawTimestamps = Array.isArray(existing.data?.timestampsMs)
      ? existing.data.timestampsMs
      : [];
    const activeTimestamps = rawTimestamps
      .map((v) => Number(v))
      .filter((ts) => Number.isFinite(ts) && ts > cutoff);

    if (activeTimestamps.length >= maxRequests) {
      await client.rollbackTransaction(txToken);
      return {
        limited: true,
        count: activeTimestamps.length,
        remaining: 0,
        source: 'firestore',
      };
    }

    const nextTimestamps = [...activeTimestamps, nowMs].slice(-(maxRequests + 5));
    await client.commitTransaction(txToken, [
      {
        docPath,
        data: {
          bucketKey: bucketKey.slice(0, 160),
          timestampsMs: nextTimestamps,
          windowMs,
          expiresAtMs: nowMs + windowMs,
        },
        serverTimestampFields: ['updatedAt'],
      },
    ]);

    return {
      limited: false,
      count: nextTimestamps.length,
      remaining: Math.max(0, maxRequests - nextTimestamps.length),
      source: 'firestore',
    };
  } catch {
    if (txToken) {
      await client.rollbackTransaction(txToken).catch(() => undefined);
    }
    return {
      limited: false,
      count: 0,
      remaining: maxRequests,
      source: 'memory_fallback',
    };
  }
}
