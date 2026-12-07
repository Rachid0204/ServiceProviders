#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  getServiceAccountAccessToken,
  parseServiceAccountJson,
} from '../src/server/googleServiceAccountAuth.ts';
import { FirestoreRestClient } from '../src/server/firestoreRestClient.ts';
import type { AdminRole } from '../src/types/admin.ts';

export interface AdminClaimCliOptions {
  email: string;
  role: AdminRole;
  revoke: boolean;
  projectId?: string;
  databaseId?: string;
}

const ALLOWED_ROLES: readonly AdminRole[] = ['super_admin', 'ops', 'finance'];

export function parseAdminClaimArgs(argv: readonly string[]): AdminClaimCliOptions {
  let email = '';
  let role: AdminRole = 'super_admin';
  let revoke = false;
  let projectId: string | undefined;
  let databaseId: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--email' && argv[i + 1]) {
      email = argv[i + 1].trim().toLowerCase();
      i += 1;
    } else if (arg.startsWith('--email=')) {
      email = arg.slice('--email='.length).trim().toLowerCase();
    } else if (arg === '--role' && argv[i + 1]) {
      const candidate = argv[i + 1].trim().toLowerCase() as AdminRole;
      if (!ALLOWED_ROLES.includes(candidate)) {
        throw new Error(`Invalid --role "${candidate}". Allowed: ${ALLOWED_ROLES.join(', ')}`);
      }
      role = candidate;
      i += 1;
    } else if (arg.startsWith('--role=')) {
      const candidate = arg.slice('--role='.length).trim().toLowerCase() as AdminRole;
      if (!ALLOWED_ROLES.includes(candidate)) {
        throw new Error(`Invalid --role "${candidate}". Allowed: ${ALLOWED_ROLES.join(', ')}`);
      }
      role = candidate;
    } else if (arg === '--revoke') {
      revoke = true;
    } else if (arg === '--project' && argv[i + 1]) {
      projectId = argv[i + 1].trim();
      i += 1;
    } else if (arg === '--database' && argv[i + 1]) {
      databaseId = argv[i + 1].trim();
      i += 1;
    }
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(
      'Usage: npx tsx scripts/set-admin-claim.ts --email <user@example.com> [--role super_admin|ops|finance] [--revoke]'
    );
  }

  return { email, role, revoke, projectId, databaseId };
}

function readFallbackProjectConfig(): { projectId?: string; databaseId?: string } {
  try {
    const cfgPath = path.resolve(import.meta.dirname, '..', 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    return {
      projectId: parsed.projectId,
      databaseId: parsed.firestoreDatabaseId,
    };
  } catch {
    return {};
  }
}

export async function runSetAdminClaim(
  options: AdminClaimCliOptions,
  deps?: {
    serviceAccountJson?: string;
    fetchFn?: typeof fetch;
    firestoreClient?: Pick<FirestoreRestClient, 'commitTransaction' | 'deleteDocument'>;
  }
): Promise<{
  uid: string;
  email: string;
  role: AdminRole | null;
  revoked: boolean;
  projectId: string;
}> {
  const rawJson = deps?.serviceAccountJson ?? process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const creds = parseServiceAccountJson(rawJson);
  if (!creds) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT_JSON is missing or invalid. Export a valid Google Cloud service account JSON before running this utility.'
    );
  }

  const fetchImpl = deps?.fetchFn ?? fetch;
  const tokenRes = await getServiceAccountAccessToken({
    rawJson,
    fetchFn: fetchImpl,
  });
  if (!tokenRes) {
    throw new Error('Unable to mint Google OAuth2 access token from FIREBASE_SERVICE_ACCOUNT_JSON.');
  }

  const fallbackCfg = readFallbackProjectConfig();
  const projectId =
    options.projectId ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    creds.project_id ||
    fallbackCfg.projectId ||
    'serviceproviders-530c4';
  const databaseId =
    options.databaseId ||
    process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    fallbackCfg.databaseId ||
    '(default)';

  // 1. Lookup Firebase Auth UID by email via Identity Toolkit Admin REST API
  const lookupRes = await fetchImpl(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: [options.email] }),
    }
  );
  if (!lookupRes.ok) {
    const errText = await lookupRes.text().catch(() => '');
    throw new Error(`Firebase Auth lookup failed (HTTP ${lookupRes.status}): ${errText.slice(0, 200)}`);
  }
  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; email?: string }>;
  };
  const uid = lookupJson.users?.[0]?.localId;
  if (!uid) {
    throw new Error(`No Firebase Auth user found for email "${options.email}".`);
  }

  // 2. Mint or clear Firebase Auth Custom Claims (`admin: true`, `adminRole`)
  const customClaims = options.revoke
    ? {}
    : {
        admin: true,
        adminRole: options.role,
      };
  const updateRes = await fetchImpl(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:update`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        localId: uid,
        customAttributes: JSON.stringify(customClaims),
      }),
    }
  );
  if (!updateRes.ok) {
    const errText = await updateRes.text().catch(() => '');
    throw new Error(
      `Failed to update Firebase custom claims (HTTP ${updateRes.status}): ${errText.slice(0, 200)}`
    );
  }

  // 3. Synchronize `/admins/{uid}` document in Firestore so security rules & client RBAC match claims
  const firestoreClient =
    deps?.firestoreClient ??
    new FirestoreRestClient(tokenRes.accessToken, {
      projectId,
      databaseId,
    });

  if (options.revoke) {
    await firestoreClient.deleteDocument(`admins/${uid}`);
  } else {
    await firestoreClient.commitTransaction(undefined, [
      {
        docPath: `admins/${uid}`,
        data: {
          uid,
          email: options.email,
          role: options.role,
          adminRole: options.role,
          active: true,
          bootstrappedBy: 'scripts/set-admin-claim.ts',
        },
        serverTimestampFields: ['updatedAt'],
      },
    ]);
  }

  return {
    uid,
    email: options.email,
    role: options.revoke ? null : options.role,
    revoked: options.revoke,
    projectId,
  };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isMainModule) {
  const args = parseAdminClaimArgs(process.argv.slice(2));
  runSetAdminClaim(args)
    .then((result) => {
      if (result.revoked) {
        console.log(
          `[set-admin-claim] Revoked admin claims & removed /admins/${result.uid} for ${result.email} (${result.projectId}).`
        );
      } else {
        console.log(
          `[set-admin-claim] Granted adminRole="${result.role}" custom claim & synced /admins/${result.uid} for ${result.email} (${result.projectId}).`
        );
        console.log(
          '[set-admin-claim] Note: the user should sign out and sign back in (or refresh ID token) to activate the new custom claim.'
        );
      }
    })
    .catch((err) => {
      console.error('[set-admin-claim] Error:', err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}
