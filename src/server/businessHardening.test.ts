import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearServiceAccountTokenCache,
  createServiceAccountJwtAssertion,
  getServiceAccountAccessToken,
  isServiceAccountConfigured,
  parseServiceAccountJson,
} from './googleServiceAccountAuth.ts';
import {
  buildRateLimitDocId,
  checkFirestoreRateLimit,
  type RateLimitFirestoreClient,
} from './firestoreRateLimit.ts';
import { parseAdminClaimArgs, runSetAdminClaim } from '../../scripts/set-admin-claim.ts';
import {
  STAGE1_PAYMENT_INSTRUCTIONS,
  buildTopupReceiptWhatsAppUrl,
  computeLeadCreditCost,
  normalizeWhatsAppDigits,
  resolveDynamicCreditPacks,
  resolveMaxLeadUnlocks,
  resolveWelcomeBonusCredits,
} from '../config/pricing.ts';
import { compareCreatedDesc } from '../utils/marketplace.ts';
import { buildAtomicChatMessagePayloads } from '../hooks/useConversations.ts';

function generateEphemeralRsaKeyPair(): { privateKeyPem: string; publicKeyPem: string } {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { privateKeyPem: privateKey, publicKeyPem: publicKey };
}

function createFakeRateLimitClient(): {
  client: RateLimitFirestoreClient;
  docs: Map<string, Record<string, unknown>>;
} {
  const docs = new Map<string, Record<string, unknown>>();
  const client: RateLimitFirestoreClient = {
    beginTransaction: async () => 'tx_token_1',
    getDocument: async (docPath) => {
      const found = docs.get(docPath);
      return found
        ? { exists: true, path: docPath, data: structuredClone(found) }
        : { exists: false, path: docPath, data: null };
    },
    commitTransaction: async (_txToken, ops) => {
      for (const op of ops) {
        docs.set(op.docPath, structuredClone(op.data));
      }
    },
    rollbackTransaction: async () => undefined,
  };
  return { client, docs };
}

test('googleServiceAccountAuth parses raw/base64 JSON, rejects placeholders, signs RS256 JWT, and caches OAuth2 tokens', async () => {
  const { privateKeyPem, publicKeyPem } = generateEphemeralRsaKeyPair();
  const rawObj = {
    client_email: 'srv-account@serviceproviders-530c4.iam.gserviceaccount.com',
    private_key: privateKeyPem,
    project_id: 'serviceproviders-530c4',
  };
  const rawJson = JSON.stringify(rawObj);
  const b64Json = Buffer.from(rawJson, 'utf8').toString('base64');

  const parsedRaw = parseServiceAccountJson(rawJson);
  assert.ok(parsedRaw);
  assert.equal(parsedRaw.client_email, rawObj.client_email);
  assert.equal(parsedRaw.project_id, 'serviceproviders-530c4');

  const parsedB64 = parseServiceAccountJson(b64Json);
  assert.ok(parsedB64);
  assert.equal(parsedB64.client_email, rawObj.client_email);

  // Placeholders & malformed values return null
  assert.equal(parseServiceAccountJson('YOUR_SERVICE_ACCOUNT_JSON'), null);
  assert.equal(parseServiceAccountJson('{"client_email":"bad","private_key":"not-a-key"}'), null);
  assert.equal(isServiceAccountConfigured(rawJson), true);
  assert.equal(isServiceAccountConfigured(''), false);

  // RS256 JWT assertion signature validates with matching public key
  const nowSec = Math.floor(Date.now() / 1000);
  const jwt = createServiceAccountJwtAssertion(
    parsedRaw,
    ['https://www.googleapis.com/auth/datastore'],
    nowSec
  );
  const [headerB64, payloadB64, sigB64] = jwt.split('.');
  assert.ok(headerB64 && payloadB64 && sigB64);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  assert.equal(verifier.verify(publicKeyPem, Buffer.from(sigB64, 'base64url')), true);

  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    iss: string;
    scope: string;
    iat: number;
    exp: number;
  };
  assert.equal(payload.iss, rawObj.client_email);
  assert.equal(payload.scope, 'https://www.googleapis.com/auth/datastore');
  assert.equal(payload.exp - payload.iat, 3600);

  // Token exchange + in-memory cache
  clearServiceAccountTokenCache();
  let fetchCalls = 0;
  const mockFetch: typeof fetch = async () => {
    fetchCalls += 1;
    return new Response(
      JSON.stringify({ access_token: 'ya29.test-oauth-token', expires_in: 3600 }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const t1 = await getServiceAccountAccessToken({
    rawJson,
    scopes: ['https://www.googleapis.com/auth/datastore'],
    fetchFn: mockFetch,
    nowMs: 1_700_000_000_000,
  });
  const t2 = await getServiceAccountAccessToken({
    rawJson,
    scopes: ['https://www.googleapis.com/auth/datastore'],
    fetchFn: mockFetch,
    nowMs: 1_700_000_100_000,
  });
  assert.equal(t1?.accessToken, 'ya29.test-oauth-token');
  assert.equal(t2?.accessToken, 'ya29.test-oauth-token');
  assert.equal(fetchCalls, 1, 'Cached OAuth2 token should be reused without redundant token exchange');
  clearServiceAccountTokenCache();
});

test('firestoreRateLimit enforces sliding window limits, resets after expiry, and falls back safely on store failure', async () => {
  const { client } = createFakeRateLimitClient();
  const docId = buildRateLimitDocId('wa-lead-alerts:user_123');
  assert.ok(docId.startsWith('rl_wa-lead-alerts_user_123_'));

  const baseNow = 1_750_000_000_000;
  const r1 = await checkFirestoreRateLimit({
    client,
    bucketKey: 'wa-lead-alerts:user_123',
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: baseNow,
  });
  assert.equal(r1.limited, false);
  assert.equal(r1.remaining, 1);
  assert.equal(r1.source, 'firestore');

  const r2 = await checkFirestoreRateLimit({
    client,
    bucketKey: 'wa-lead-alerts:user_123',
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: baseNow + 10_000,
  });
  assert.equal(r2.limited, false);
  assert.equal(r2.remaining, 0);

  const r3 = await checkFirestoreRateLimit({
    client,
    bucketKey: 'wa-lead-alerts:user_123',
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: baseNow + 20_000,
  });
  assert.equal(r3.limited, true);
  assert.equal(r3.remaining, 0);
  assert.equal(r3.source, 'firestore');

  // After sliding window expires, requests are allowed again
  const r4 = await checkFirestoreRateLimit({
    client,
    bucketKey: 'wa-lead-alerts:user_123',
    maxRequests: 2,
    windowMs: 60_000,
    nowMs: baseNow + 65_000,
  });
  assert.equal(r4.limited, false);
  assert.equal(r4.source, 'firestore');

  // Null or failing client falls back gracefully to memory_fallback
  const nullRes = await checkFirestoreRateLimit({
    client: null,
    bucketKey: 'wa-test:u1',
    maxRequests: 3,
    windowMs: 60_000,
    nowMs: baseNow,
  });
  assert.equal(nullRes.limited, false);
  assert.equal(nullRes.source, 'memory_fallback');

  const failingClient: RateLimitFirestoreClient = {
    beginTransaction: async () => {
      throw new Error('simulated network outage');
    },
    getDocument: async () => {
      throw new Error('simulated network outage');
    },
    commitTransaction: async () => {
      throw new Error('simulated network outage');
    },
    rollbackTransaction: async () => undefined,
  };
  const fb = await checkFirestoreRateLimit({
    client: failingClient,
    bucketKey: 'wa-test-fb:u1',
    maxRequests: 3,
    windowMs: 60_000,
    nowMs: baseNow,
  });
  assert.equal(fb.limited, false);
  assert.equal(fb.source, 'memory_fallback');
});

test('set-admin-claim CLI parses arguments and mints/revokes Firebase Auth custom claims + /admins/{uid}', async () => {
  const parsedGrant = parseAdminClaimArgs(['--email', 'ops@moul-lkhedma.ma', '--role', 'finance']);
  assert.equal(parsedGrant.email, 'ops@moul-lkhedma.ma');
  assert.equal(parsedGrant.role, 'finance');
  assert.equal(parsedGrant.revoke, false);

  const parsedRevoke = parseAdminClaimArgs(['--email=admin@moul-lkhedma.ma', '--revoke']);
  assert.equal(parsedRevoke.email, 'admin@moul-lkhedma.ma');
  assert.equal(parsedRevoke.revoke, true);

  assert.throws(() => parseAdminClaimArgs(['--role', 'super_admin']), /Usage:/);
  assert.throws(() => parseAdminClaimArgs(['--email', 'a@b.ma', '--role', 'root']), /Invalid --role/);

  const { privateKeyPem } = generateEphemeralRsaKeyPair();
  const serviceAccountJson = JSON.stringify({
    client_email: 'cli-test@serviceproviders-530c4.iam.gserviceaccount.com',
    private_key: privateKeyPem,
    project_id: 'serviceproviders-530c4',
  });

  clearServiceAccountTokenCache();
  const capturedAuthUpdates: Array<{ localId?: string; customAttributes?: string }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({ access_token: 'ya29.cli-token', expires_in: 3600 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.includes('accounts:lookup')) {
      return new Response(
        JSON.stringify({
          users: [{ localId: 'uid_admin_9', email: 'admin@moul-lkhedma.ma' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('accounts:update')) {
      capturedAuthUpdates.push(body as { localId?: string; customAttributes?: string });
      return new Response(JSON.stringify({ localId: 'uid_admin_9' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  };

  const writtenAdminDocs = new Map<string, Record<string, unknown>>();
  const deletedPaths: string[] = [];
  const fakeFsClient = {
    commitTransaction: async (
      _txToken: string | undefined,
      ops: Array<{ docPath: string; data: Record<string, unknown> }>
    ) => {
      for (const op of ops) {
        writtenAdminDocs.set(op.docPath, op.data);
      }
    },
    deleteDocument: async (docPath: string) => {
      deletedPaths.push(docPath);
      return writtenAdminDocs.delete(docPath);
    },
  };

  const grantRes = await runSetAdminClaim(
    { email: 'admin@moul-lkhedma.ma', role: 'super_admin', revoke: false, projectId: 'serviceproviders-530c4' },
    { serviceAccountJson, fetchFn: mockFetch, firestoreClient: fakeFsClient }
  );
  assert.equal(grantRes.uid, 'uid_admin_9');
  assert.equal(grantRes.role, 'super_admin');
  assert.equal(grantRes.revoked, false);
  assert.equal(writtenAdminDocs.get('admins/uid_admin_9')?.role, 'super_admin');
  assert.equal(writtenAdminDocs.get('admins/uid_admin_9')?.active, true);
  assert.deepEqual(JSON.parse(capturedAuthUpdates[0]?.customAttributes || '{}'), {
    admin: true,
    adminRole: 'super_admin',
  });

  const revokeRes = await runSetAdminClaim(
    { email: 'admin@moul-lkhedma.ma', role: 'super_admin', revoke: true, projectId: 'serviceproviders-530c4' },
    { serviceAccountJson, fetchFn: mockFetch, firestoreClient: fakeFsClient }
  );
  assert.equal(revokeRes.revoked, true);
  assert.equal(revokeRes.role, null);
  assert.deepEqual(JSON.parse(capturedAuthUpdates[1]?.customAttributes || '{}'), {});
  assert.deepEqual(deletedPaths, ['admins/uid_admin_9']);
  clearServiceAccountTokenCache();
});

test('pricing config strips fake RIB / +212600000000 fallback and supports dynamic pack & lead cost overrides', () => {
  assert.equal(STAGE1_PAYMENT_INSTRUCTIONS.rib, '');
  assert.equal(STAGE1_PAYMENT_INSTRUCTIONS.bankName, '');
  assert.equal(normalizeWhatsAppDigits(''), '');
  assert.equal(normalizeWhatsAppDigits('+212 661-23-45-67'), '212661234567');

  const noPhoneUrl = buildTopupReceiptWhatsAppUrl({
    supportPhone: '',
    artisanRefCode: 'MK-1234',
    packId: 'artisan',
    amountMAD: 250,
    creditsToGrant: 30,
    method: 'virement',
    lang: 'fr',
  });
  assert.equal(noPhoneUrl, '');

  const leadCosts = {
    smallRepairMaxMad: 250,
    smallRepairCredits: 1,
    standardCredits: 3,
    urgentLowMaxMad: 599,
    urgentLowCredits: 4,
    urgentHighCredits: 4,
    largeProjectMinMad: 1500,
    largeProjectCredits: 5,
  };
  const dynamicPricing = {
    packs: [{ id: 'artisan' as const, priceMad: 220, credits: 25 }],
    welcomeBonusCredits: 6,
    maxLeadUnlocks: 4,
    leadCosts,
  };
  const packs = resolveDynamicCreditPacks(dynamicPricing);
  assert.equal(packs.find((p) => p.id === 'artisan')?.priceMad, 220);
  assert.equal(packs.find((p) => p.id === 'artisan')?.credits, 25);
  assert.equal(resolveWelcomeBonusCredits(dynamicPricing), 6);
  assert.equal(resolveMaxLeadUnlocks(dynamicPricing), 4);
  assert.equal(computeLeadCreditCost({ budgetMad: 400, urgency: 'this_week', leadCosts }), 3);
  assert.equal(computeLeadCreditCost({ budgetMad: 400, urgency: 'urgent', leadCosts }), 4);
});

test('compareCreatedDesc preserves intra-day millisecond ordering and buildAtomicChatMessagePayloads builds atomic batch payloads', () => {
  const sameDayEarly = { createdAtIso: '2026-12-06', createdAtMs: 1_765_010_000_000 };
  const sameDayLate = { createdAtIso: '2026-12-06', createdAtMs: 1_765_040_000_000 };
  const sorted = [sameDayEarly, sameDayLate].sort(compareCreatedDesc);
  assert.equal(sorted[0], sameDayLate);

  const payloads = buildAtomicChatMessagePayloads({
    booking: { id: 'bk_99', clientId: 'client_1', providerId: 'prov_1' },
    senderId: 'client_1',
    senderName: 'Salma Bennani',
    senderRole: 'client',
    text: '  Bonjour, arrivez-vous à 10h ?  ',
    timestampValue: 'SERVER_TS',
  });
  assert.equal(payloads.messageDoc.text, 'Bonjour, arrivez-vous à 10h ?');
  assert.equal(payloads.messageDoc.createdAt, 'SERVER_TS');
  assert.equal(payloads.conversationDoc.bookingId, 'bk_99');
  assert.equal(payloads.conversationDoc.lastSenderId, 'client_1');
  assert.equal(payloads.conversationDoc.clientLastReadAt, 'SERVER_TS');
  assert.equal('providerLastReadAt' in payloads.conversationDoc, false);
});

test('Hardening regression guards: no BOOTSTRAP_SUPER_ADMIN_EMAIL bypass, synchronous App Check init, and ordered admin wallet queries', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.equal(
    serverSrc.includes('BOOTSTRAP_SUPER_ADMIN_EMAIL'),
    false,
    'server.ts must not contain BOOTSTRAP_SUPER_ADMIN_EMAIL runtime bypass'
  );
  assert.ok(serverSrc.includes('checkFirestoreRateLimit'), 'server.ts must enforce Firestore-backed rate limits');
  assert.ok(serverSrc.includes('getServiceAccountAccessToken'), 'server.ts must mint OAuth2 service account tokens');

  const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/firebase.ts'), 'utf8');
  const appCheckIdx = firebaseSrc.indexOf('initializeAppCheck(');
  const getFirestoreIdx = firebaseSrc.indexOf('getFirestore(app,');
  assert.ok(appCheckIdx > 0, 'src/firebase.ts must initialize Firebase App Check');
  assert.ok(appCheckIdx < getFirestoreIdx, 'initializeAppCheck must execute synchronously BEFORE getFirestore');

  const adminWalletHookSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useAdminWallet.ts'), 'utf8');
  const orderByMatches = adminWalletHookSrc.match(/orderBy\('createdAt', 'desc'\)/g) || [];
  assert.ok(orderByMatches.length >= 2, 'useAdminWallet.ts must order both topup_requests and leads by createdAt desc');
});
