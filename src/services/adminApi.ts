import type { User } from 'firebase/auth';
import type {
  AdminOverviewMetricsResponse,
  AdminRole,
  AdminTimeRange,
  AdminUserStatusPatchPayload,
  AdminUserStatusPatchResult,
  AdminVerificationActionResult,
  AdminWalletAdjustResult,
  SystemConfigSectionId,
} from '../types/admin.ts';
import type { LeadRefundResult, TopupDecisionResult } from '../types/wallet.ts';

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

async function adminAuthedFetch<T>(
  firebaseUser: User | null,
  url: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT'; body?: unknown } = {}
): Promise<T> {
  if (!firebaseUser) {
    throw new AdminApiError(401, 'UNAUTHENTICATED', 'Session administrateur requise.');
  }
  const idToken = await firebaseUser.getIdToken();
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AdminApiError(
      res.status,
      String(payload.code || `HTTP_${res.status}`),
      String(payload.error || 'Erreur serveur lors de l’opération administrative.')
    );
  }
  return payload as T;
}

export async function fetchAdminSessionMe(
  firebaseUser: User | null
): Promise<{ uid: string; email: string; role: AdminRole }> {
  return adminAuthedFetch(firebaseUser, '/api/admin/me');
}

export async function fetchAdminOverviewMetricsApi(
  firebaseUser: User | null,
  range: AdminTimeRange
): Promise<AdminOverviewMetricsResponse> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/metrics/overview?range=${encodeURIComponent(range)}`
  );
}

export async function approveCinVerificationApi(
  firebaseUser: User | null,
  providerUid: string,
  params?: { ofpptVerified?: boolean; reason?: string }
): Promise<AdminVerificationActionResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/verifications/${encodeURIComponent(providerUid)}/approve`,
    { method: 'POST', body: params || {} }
  );
}

export async function rejectCinVerificationApi(
  firebaseUser: User | null,
  providerUid: string,
  params: { rejectionReason: string; rejectionNote?: string }
): Promise<AdminVerificationActionResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/verifications/${encodeURIComponent(providerUid)}/reject`,
    { method: 'POST', body: params }
  );
}

export async function approveTopupApi(
  firebaseUser: User | null,
  reqId: string,
  reason?: string
): Promise<TopupDecisionResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/topups/${encodeURIComponent(reqId)}/approve`,
    { method: 'POST', body: { reason } }
  );
}

export async function rejectTopupApi(
  firebaseUser: User | null,
  reqId: string,
  reason?: string
): Promise<TopupDecisionResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/topups/${encodeURIComponent(reqId)}/reject`,
    { method: 'POST', body: { reason } }
  );
}

export async function refundLeadApi(
  firebaseUser: User | null,
  leadId: string,
  params?: { reason?: string; targetProviderUids?: string[] }
): Promise<LeadRefundResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/leads/${encodeURIComponent(leadId)}/refund`,
    { method: 'POST', body: params || {} }
  );
}

export async function adjustProviderWalletApi(
  firebaseUser: User | null,
  providerUid: string,
  params: { delta: number; reason: string; idempotencyKey?: string }
): Promise<AdminWalletAdjustResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/wallets/${encodeURIComponent(providerUid)}/adjust`,
    { method: 'POST', body: params }
  );
}

export async function patchAdminUserStatusApi(
  firebaseUser: User | null,
  targetUid: string,
  patch: AdminUserStatusPatchPayload
): Promise<AdminUserStatusPatchResult> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/users/${encodeURIComponent(targetUid)}/status`,
    { method: 'PATCH', body: patch }
  );
}

export async function updateSystemConfigSectionApi(
  firebaseUser: User | null,
  section: SystemConfigSectionId,
  data: Record<string, unknown>,
  reason?: string
): Promise<{ section: SystemConfigSectionId; updatedByEmail: string }> {
  return adminAuthedFetch(
    firebaseUser,
    `/api/admin/config/${encodeURIComponent(section)}`,
    { method: 'PUT', body: { data, reason } }
  );
}
