import crypto from 'node:crypto';

export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
}

export interface ServiceAccountTokenResult {
  accessToken: string;
  projectId?: string;
  expiresAtMs: number;
}

const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
export const DEFAULT_GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/identitytoolkit',
] as const;

const PLACEHOLDER_RE = /^(|YOUR_.*|MY_.*|REPLACE_.*)$/i;

interface CachedToken {
  accessToken: string;
  projectId?: string;
  expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Parses `FIREBASE_SERVICE_ACCOUNT_JSON` (raw JSON string or base64-encoded JSON)
 * into validated service-account credentials. Returns `null` if unconfigured or invalid.
 */
export function parseServiceAccountJson(
  rawInput: string | undefined = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
): ServiceAccountCredentials | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) return null;

  let jsonText = trimmed;
  if (!jsonText.startsWith('{')) {
    try {
      const decoded = Buffer.from(jsonText, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      return null;
    }
  }

  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
    const privateKeyRaw = typeof parsed.private_key === 'string' ? parsed.private_key : '';
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n').trim();
    if (!clientEmail || !clientEmail.includes('@')) return null;
    if (!privateKey || !privateKey.includes('PRIVATE KEY')) return null;

    const projectId =
      typeof parsed.project_id === 'string' && parsed.project_id.trim()
        ? parsed.project_id.trim()
        : undefined;
    const tokenUri =
      typeof parsed.token_uri === 'string' && /^https:\/\//.test(parsed.token_uri.trim())
        ? parsed.token_uri.trim()
        : DEFAULT_TOKEN_URI;

    return {
      client_email: clientEmail,
      private_key: privateKey,
      project_id: projectId,
      token_uri: tokenUri,
    };
  } catch {
    return null;
  }
}

export function isServiceAccountConfigured(
  rawInput: string | undefined = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
): boolean {
  return parseServiceAccountJson(rawInput) !== null;
}

/**
 * Signs a Google OAuth2 RS256 JWT assertion using Node's built-in `node:crypto`.
 */
export function createServiceAccountJwtAssertion(
  creds: ServiceAccountCredentials,
  scopes: readonly string[] = DEFAULT_GOOGLE_OAUTH_SCOPES,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const tokenUri = creds.token_uri || DEFAULT_TOKEN_URI;
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: scopes.join(' '),
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  return `${signingInput}.${signature}`;
}

/**
 * Mints and caches a short-lived Google OAuth2 Bearer access token for server-side
 * Firestore REST and Firebase Identity Toolkit operations.
 */
export async function getServiceAccountAccessToken(options?: {
  rawJson?: string;
  scopes?: readonly string[];
  fetchFn?: typeof fetch;
  nowMs?: number;
}): Promise<ServiceAccountTokenResult | null> {
  const creds = parseServiceAccountJson(options?.rawJson);
  if (!creds) return null;

  const scopes = options?.scopes?.length ? options.scopes : DEFAULT_GOOGLE_OAUTH_SCOPES;
  const cacheKey = `${creds.client_email}::${scopes.join(' ')}`;
  const nowMs = options?.nowMs ?? Date.now();
  const cached = tokenCache.get(cacheKey);
  if (cached && nowMs < cached.expiresAtMs - 120_000) {
    return cached;
  }

  const assertion = createServiceAccountJwtAssertion(creds, scopes, Math.floor(nowMs / 1000));
  const tokenUri = creds.token_uri || DEFAULT_TOKEN_URI;
  const fetchImpl = options?.fetchFn ?? fetch;

  const res = await fetchImpl(tokenUri, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Google OAuth2 token exchange failed (HTTP ${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) {
    throw new Error('Google OAuth2 token exchange returned no access_token.');
  }

  const ttlSec = Math.max(60, Math.min(3600, Number(json.expires_in || 3600)));
  const entry: CachedToken = {
    accessToken: json.access_token,
    projectId: creds.project_id,
    expiresAtMs: nowMs + ttlSec * 1000,
  };
  tokenCache.set(cacheKey, entry);
  return entry;
}

export function clearServiceAccountTokenCache(): void {
  tokenCache.clear();
}
