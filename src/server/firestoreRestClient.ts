import fs from 'node:fs';
import path from 'node:path';

export interface FirestoreRestConfig {
  projectId: string;
  databaseId: string;
  baseOrigin?: string;
}

export interface FirestoreRestDoc {
  path: string;
  exists: boolean;
  data: Record<string, unknown> | null;
  updateTime?: string;
}

export interface FirestoreRestWriteOp {
  docPath: string;
  data: Record<string, unknown>;
  serverTimestampFields?: string[];
  /** true = must exist (update), false = must not exist (create), undefined = upsert */
  mustExist?: boolean;
  /** Optimistic concurrency precondition: commit fails if document changed since this updateTime */
  expectedUpdateTime?: string;
}

export type FirestoreRestFilterOp =
  | 'EQUAL'
  | 'NOT_EQUAL'
  | 'LESS_THAN'
  | 'LESS_THAN_OR_EQUAL'
  | 'GREATER_THAN'
  | 'GREATER_THAN_OR_EQUAL'
  | 'IN';

export interface FirestoreRestQueryFilter {
  field: string;
  op?: FirestoreRestFilterOp;
  value: unknown;
}

export interface FirestoreRestOrderBy {
  field: string;
  direction?: 'ASCENDING' | 'DESCENDING';
}

export type FirestoreRestAggregation =
  | { alias: string; type: 'count' }
  | { alias: string; type: 'sum'; field: string }
  | { alias: string; type: 'avg'; field: string };

export function buildStructuredQuery(
  collectionId: string,
  filters: FirestoreRestQueryFilter[] = [],
  options?: { limit?: number; orderBy?: FirestoreRestOrderBy[] }
): Record<string, unknown> {
  const cleanCollection = collectionId.replace(/^\/+/, '');
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: cleanCollection }],
  };

  if (filters.length === 1) {
    const f = filters[0];
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: f.field },
        op: f.op || 'EQUAL',
        value: toFirestoreValue(f.value),
      },
    };
  } else if (filters.length > 1) {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: filters.map((f) => ({
          fieldFilter: {
            field: { fieldPath: f.field },
            op: f.op || 'EQUAL',
            value: toFirestoreValue(f.value),
          },
        })),
      },
    };
  }

  if (options?.orderBy && options.orderBy.length > 0) {
    structuredQuery.orderBy = options.orderBy.map((o) => ({
      field: { fieldPath: o.field },
      direction: o.direction || 'DESCENDING',
    }));
  }

  if (typeof options?.limit === 'number' && options.limit > 0) {
    structuredQuery.limit = Math.max(1, Math.min(300, Math.round(options.limit)));
  }

  return structuredQuery;
}

export function buildStructuredAggregationQuery(
  collectionId: string,
  aggregations: FirestoreRestAggregation[],
  filters: FirestoreRestQueryFilter[] = []
): Record<string, unknown> {
  return {
    structuredQuery: buildStructuredQuery(collectionId, filters),
    aggregations: aggregations.map((agg) => {
      if (agg.type === 'count') {
        return { alias: agg.alias, count: {} };
      }
      if (agg.type === 'sum') {
        return { alias: agg.alias, sum: { field: { fieldPath: agg.field } } };
      }
      return { alias: agg.alias, avg: { field: { fieldPath: agg.field } } };
    }),
  };
}

export class FirestoreRestError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, message: string, body = '') {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_FIREBASE_PROJECT_ID = 'serviceproviders-530c4';
const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-721fde67-a110-4e25-bcc2-2f011a526460';

function sanitizeEnvValue(raw: string | undefined): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || trimmed.startsWith('YOUR_')) return '';
  return trimmed;
}

function sanitizeDatabaseId(raw: string | undefined): string {
  const trimmed = sanitizeEnvValue(raw);
  if (!trimmed) return '';
  // Guard against misconfigured "DEFAULT" (missing parentheses) or invalid uppercase strings
  if (trimmed === 'DEFAULT' || trimmed === 'default') return '';
  return trimmed;
}

export function resolveFirestoreRestConfig(
  env: Record<string, string | undefined> = process.env
): FirestoreRestConfig {
  const projectId =
    sanitizeEnvValue(env.FIREBASE_PROJECT_ID) || sanitizeEnvValue(env.VITE_FIREBASE_PROJECT_ID);
  const databaseId =
    sanitizeDatabaseId(env.FIREBASE_FIRESTORE_DATABASE_ID) ||
    sanitizeDatabaseId(env.VITE_FIREBASE_FIRESTORE_DATABASE_ID) ||
    sanitizeDatabaseId(env.VITE_FIREBASE_DATABASE_ID);

  let configProjectId = '';
  let configDatabaseId = '';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      configProjectId = sanitizeEnvValue(parsed.projectId);
      configDatabaseId = sanitizeDatabaseId(parsed.firestoreDatabaseId);
    }
  } catch {
    // fallback below
  }

  const resolvedProjectId = projectId || configProjectId || DEFAULT_FIREBASE_PROJECT_ID;
  let resolvedDatabaseId = databaseId || configDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID;

  // Prevent accidentally routing the provisioned project to "(default)" when its named DB is required
  if (
    resolvedProjectId === DEFAULT_FIREBASE_PROJECT_ID &&
    resolvedDatabaseId === '(default)' &&
    !sanitizeDatabaseId(env.FIREBASE_FIRESTORE_DATABASE_ID) &&
    !sanitizeDatabaseId(env.VITE_FIREBASE_FIRESTORE_DATABASE_ID)
  ) {
    resolvedDatabaseId = configDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID;
  }

  return {
    projectId: resolvedProjectId,
    databaseId: resolvedDatabaseId,
    baseOrigin: 'https://firestore.googleapis.com',
  };
}

export const ISO_TIMESTAMP_MARKER = '__firestore_timestamp__';

export function asFirestoreTimestamp(iso: string): Record<string, string> {
  return { [ISO_TIMESTAMP_MARKER]: iso };
}

export function toFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj[ISO_TIMESTAMP_MARKER] === 'string') {
      return { timestampValue: obj[ISO_TIMESTAMP_MARKER] };
    }
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

export function fromFirestoreValue(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return String(v.stringValue ?? '');
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return String(v.timestampValue ?? '');
  if ('arrayValue' in v) {
    const arr = v.arrayValue as { values?: unknown[] } | undefined;
    return Array.isArray(arr?.values) ? arr.values.map((item) => fromFirestoreValue(item)) : [];
  }
  if ('mapValue' in v) {
    const map = v.mapValue as { fields?: Record<string, unknown> } | undefined;
    const out: Record<string, unknown> = {};
    if (map?.fields) {
      for (const [k, fv] of Object.entries(map.fields)) {
        out[k] = fromFirestoreValue(fv);
      }
    }
    return out;
  }
  return null;
}

export function decodeFirestoreDocumentFields(
  fields: Record<string, unknown> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

/**
 * Lightweight Firestore v1 REST client that forwards the verified caller's Firebase ID token.
 * Works seamlessly on Starter Tier projects without requiring Cloud IAM / firebase-admin credentials,
 * while remaining 100% protected by firestore.rules.
 */
export class FirestoreRestClient {
  private readonly projectId: string;
  private readonly databaseId: string;
  private readonly baseOrigin: string;
  private readonly bearerToken: string;

  constructor(bearerToken: string, config?: Partial<FirestoreRestConfig>) {
    const resolved = resolveFirestoreRestConfig();
    this.projectId = config?.projectId || resolved.projectId;
    this.databaseId = config?.databaseId || resolved.databaseId;
    this.baseOrigin = config?.baseOrigin || resolved.baseOrigin || 'https://firestore.googleapis.com';
    this.bearerToken = bearerToken;
  }

  private get documentsRootName(): string {
    return `projects/${this.projectId}/databases/${this.databaseId}/documents`;
  }

  private get documentsBaseUrl(): string {
    return `${this.baseOrigin}/v1/${this.documentsRootName}`;
  }

  private buildHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.bearerToken}`,
      'Content-Type': 'application/json',
    };
  }

  private async timedFetch(url: string, init: RequestInit, timeoutMs = 20_000): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new FirestoreRestError(504, `Firestore REST request timed out (${timeoutMs}ms)`);
      }
      throw err;
    }
  }

  async getDocument(docPath: string, transaction?: string): Promise<FirestoreRestDoc> {
    const cleanPath = docPath.replace(/^\/+/, '');

    // Canonical Firestore v1 REST transactional read uses POST :batchGet rather than
    // GET ?transaction=..., which hangs on Firestore Emulator and can fail with base64 query encoding.
    if (transaction) {
      const fullName = `${this.documentsRootName}/${cleanPath}`;
      const res = await this.timedFetch(`${this.documentsBaseUrl}:batchGet`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          documents: [fullName],
          transaction,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new FirestoreRestError(
          res.status,
          `Firestore batchGet ${cleanPath} failed (${res.status})`,
          body
        );
      }
      const rows = (await res.json()) as Array<{
        found?: { name?: string; fields?: Record<string, unknown>; updateTime?: string };
        missing?: string;
      }>;
      const first = Array.isArray(rows) ? rows[0] : undefined;
      if (!first || !first.found) {
        return { path: cleanPath, exists: false, data: null };
      }
      return {
        path: cleanPath,
        exists: true,
        data: decodeFirestoreDocumentFields(first.found.fields),
        updateTime: typeof first.found.updateTime === 'string' ? first.found.updateTime : undefined,
      };
    }

    const res = await this.timedFetch(`${this.documentsBaseUrl}/${cleanPath}`, {
      method: 'GET',
      headers: this.buildHeaders(),
    });
    if (res.status === 404) {
      return { path: cleanPath, exists: false, data: null };
    }
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(
        res.status,
        `Firestore GET ${cleanPath} failed (${res.status})`,
        body
      );
    }
    const json = (await res.json()) as { fields?: Record<string, unknown>; updateTime?: string };
    return {
      path: cleanPath,
      exists: true,
      data: decodeFirestoreDocumentFields(json.fields),
      updateTime: typeof json.updateTime === 'string' ? json.updateTime : undefined,
    };
  }

  async listDocuments(
    collectionPath: string,
    pageSize = 200
  ): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
    const cleanCollection = collectionPath.replace(/^\/+/, '');
    const clampedPageSize = Math.max(1, Math.min(300, Math.round(pageSize)));
    const res = await fetch(
      `${this.documentsBaseUrl}/${cleanCollection}?pageSize=${clampedPageSize}`,
      {
        method: 'GET',
        headers: this.buildHeaders(),
      }
    );
    if (res.status === 404) {
      return [];
    }
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(
        res.status,
        `Firestore LIST ${cleanCollection} failed (${res.status})`,
        body
      );
    }
    const json = (await res.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, unknown> }>;
    };
    const docs = Array.isArray(json.documents) ? json.documents : [];
    return docs.map((d) => {
      const segments = String(d.name || '').split('/');
      const id = segments[segments.length - 1] || '';
      return {
        id,
        data: decodeFirestoreDocumentFields(d.fields),
      };
    });
  }

  async runQuery(
    collectionId: string,
    filters: FirestoreRestQueryFilter[],
    limitCount = 50,
    orderByList?: FirestoreRestOrderBy[]
  ): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
    const structuredQuery = buildStructuredQuery(collectionId, filters, {
      limit: limitCount,
      orderBy: orderByList,
    });
    const res = await fetch(`${this.documentsBaseUrl}:runQuery`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({ structuredQuery }),
    });
    if (res.status === 404) {
      return [];
    }
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(
        res.status,
        `Firestore runQuery ${collectionId} failed (${res.status})`,
        body
      );
    }
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown> };
    }>;
    if (!Array.isArray(rows)) return [];
    const out: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const row of rows) {
      if (!row?.document?.name) continue;
      const segments = String(row.document.name).split('/');
      const id = segments[segments.length - 1] || '';
      if (!id) continue;
      out.push({
        id,
        data: decodeFirestoreDocumentFields(row.document.fields),
      });
    }
    return out;
  }

  async runAggregationQuery(
    collectionId: string,
    aggregations: FirestoreRestAggregation[],
    filters: FirestoreRestQueryFilter[] = []
  ): Promise<Record<string, number>> {
    const structuredAggregationQuery = buildStructuredAggregationQuery(
      collectionId,
      aggregations,
      filters
    );
    const res = await fetch(`${this.documentsBaseUrl}:runAggregationQuery`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({ structuredAggregationQuery }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(
        res.status,
        `Firestore runAggregationQuery ${collectionId} failed (${res.status})`,
        body
      );
    }
    const rows = (await res.json()) as Array<{
      result?: { aggregateFields?: Record<string, unknown> };
    }>;
    const totals: Record<string, number> = {};
    for (const agg of aggregations) {
      totals[agg.alias] = 0;
    }
    if (!Array.isArray(rows)) return totals;
    for (const row of rows) {
      const fields = row?.result?.aggregateFields;
      if (!fields) continue;
      for (const [alias, rawVal] of Object.entries(fields)) {
        const parsed = fromFirestoreValue(rawVal);
        totals[alias] = typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
      }
    }
    return totals;
  }

  async beginTransaction(): Promise<string> {
    const res = await this.timedFetch(`${this.documentsBaseUrl}:beginTransaction`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({ options: { readWrite: {} } }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(
        res.status,
        `Firestore beginTransaction failed (${res.status})`,
        body
      );
    }
    const json = (await res.json()) as { transaction?: string };
    if (!json.transaction) {
      throw new FirestoreRestError(500, 'Firestore beginTransaction returned no transaction token');
    }
    return json.transaction;
  }

  async commitTransaction(
    transaction: string | undefined,
    ops: FirestoreRestWriteOp[]
  ): Promise<void> {
    const writes = ops.map((op) => {
      const cleanPath = op.docPath.replace(/^\/+/, '');
      const fields: Record<string, unknown> = {};
      const serverTsSet = new Set(op.serverTimestampFields || []);
      for (const [k, v] of Object.entries(op.data)) {
        if (v !== undefined && !serverTsSet.has(k)) {
          fields[k] = toFirestoreValue(v);
        }
      }
      const writeObj: Record<string, unknown> = {
        update: {
          name: `${this.documentsRootName}/${cleanPath}`,
          fields,
        },
      };
      if (op.serverTimestampFields && op.serverTimestampFields.length > 0) {
        writeObj.updateTransforms = op.serverTimestampFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        }));
      }
      if (op.expectedUpdateTime) {
        writeObj.currentDocument = { updateTime: op.expectedUpdateTime };
      } else if (op.mustExist !== undefined) {
        writeObj.currentDocument = { exists: op.mustExist };
      }
      return writeObj;
    });

    const bodyPayload: Record<string, unknown> = { writes };
    if (transaction) {
      bodyPayload.transaction = transaction;
    }

    const res = await this.timedFetch(`${this.documentsBaseUrl}:commit`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify(bodyPayload),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(res.status, `Firestore commit failed (${res.status})`, body);
    }
  }

  async deleteDocument(docPath: string): Promise<boolean> {
    const cleanPath = docPath.replace(/^\/+/, '');
    const res = await fetch(`${this.documentsBaseUrl}/${cleanPath}`, {
      method: 'DELETE',
      headers: this.buildHeaders(),
    });
    if (res.status === 404) {
      return false;
    }
    if (!res.ok) {
      const body = await res.text();
      throw new FirestoreRestError(
        res.status,
        `Firestore DELETE ${cleanPath} failed (${res.status})`,
        body
      );
    }
    return true;
  }

  async rollbackTransaction(transaction: string): Promise<void> {
    try {
      await fetch(`${this.documentsBaseUrl}:rollback`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({ transaction }),
      });
    } catch {
      // Best-effort rollback cleanup
    }
  }
}
