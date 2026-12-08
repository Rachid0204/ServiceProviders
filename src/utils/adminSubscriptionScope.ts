import type { AdminModuleId } from '../types/admin.ts';

export interface ScopedCollectionConfig {
  enabled: boolean;
  limit: number;
}

export interface AdminSubscriptionPlan {
  users: ScopedCollectionConfig;
  bookings: ScopedCollectionConfig;
  providerDocuments: ScopedCollectionConfig;
  disputes: ScopedCollectionConfig;
  moderationReports: ScopedCollectionConfig;
  topupRequests: ScopedCollectionConfig;
  leads: ScopedCollectionConfig;
  providerWallets: ScopedCollectionConfig;
  walletLedger: ScopedCollectionConfig;
  providersMeta: ScopedCollectionConfig;
  auditLogs: ScopedCollectionConfig;
  systemConfig: ScopedCollectionConfig;
}

/**
 * Historical upper bound of initial Firestore document reads on `/admin`
 * before module-scoped listener decomposition:
 * users (300) + bookings (300) + providerDocuments (100) + disputes (100)
 * + reviewReports (100) + chatReports (100) + topup_requests (100) + duplicate leads (100)
 * + provider_wallets (300) + wallet_ledger (250) + leads (250) + providers (300)
 * + admin_audit_logs (200) + system_config (4) = 2,504 documents.
 */
export const LEGACY_UNSCOPED_ADMIN_MAX_READS = 2504;

const OFF: ScopedCollectionConfig = { enabled: false, limit: 0 };

/**
 * Computes the minimal Firestore `onSnapshot` subscriptions required for the active
 * Admin module (plus lightweight global quick-search expansion when the admin actively types).
 * Reduces initial `/admin` (`overview`) document reads by > 80% compared to subscribing
 * to all 14 admin collections upfront.
 */
export function getAdminModuleSubscriptionPlan(
  activeModule: AdminModuleId,
  hasActiveSearch = false
): AdminSubscriptionPlan {
  const plan: AdminSubscriptionPlan = {
    users: OFF,
    bookings: OFF,
    providerDocuments: OFF,
    disputes: OFF,
    moderationReports: OFF,
    topupRequests: OFF,
    leads: OFF,
    providerWallets: OFF,
    walletLedger: OFF,
    providersMeta: OFF,
    auditLogs: OFF,
    systemConfig: OFF,
  };

  switch (activeModule) {
    case 'verifications':
      plan.providerDocuments = { enabled: true, limit: 100 };
      plan.providersMeta = { enabled: true, limit: 200 };
      plan.providerWallets = { enabled: true, limit: 200 };
      break;

    case 'finance':
      plan.topupRequests = { enabled: true, limit: 100 };
      plan.walletLedger = { enabled: true, limit: 250 };
      plan.providerWallets = { enabled: true, limit: 300 };
      break;

    case 'leads':
      plan.leads = { enabled: true, limit: 250 };
      break;

    case 'users':
      plan.users = { enabled: true, limit: 300 };
      plan.bookings = { enabled: true, limit: 300 };
      plan.providersMeta = { enabled: true, limit: 300 };
      plan.providerWallets = { enabled: true, limit: 300 };
      plan.walletLedger = { enabled: true, limit: 200 };
      plan.leads = { enabled: true, limit: 200 };
      break;

    case 'support':
      plan.disputes = { enabled: true, limit: 100 };
      plan.users = { enabled: true, limit: 200 };
      plan.leads = { enabled: true, limit: 150 };
      break;

    case 'settings':
      plan.systemConfig = { enabled: true, limit: 10 };
      break;

    case 'audit-logs':
      plan.auditLogs = { enabled: true, limit: 200 };
      break;

    case 'overview':
    default:
      plan.topupRequests = { enabled: true, limit: 60 };
      plan.leads = { enabled: true, limit: 80 };
      plan.providerDocuments = { enabled: true, limit: 50 };
      plan.providerWallets = { enabled: true, limit: 100 };
      plan.walletLedger = { enabled: true, limit: 100 };
      break;
  }

  // When the admin actively enters a global quick-search query (>= 2 chars),
  // hydrate searchable collections on demand without inflating initial mount reads.
  if (hasActiveSearch) {
    if (!plan.users.enabled) plan.users = { enabled: true, limit: 200 };
    if (!plan.leads.enabled) plan.leads = { enabled: true, limit: 150 };
    if (!plan.topupRequests.enabled) plan.topupRequests = { enabled: true, limit: 100 };
    if (!plan.providerWallets.enabled) plan.providerWallets = { enabled: true, limit: 200 };
  }

  return plan;
}

export function computeSubscriptionPlanMaxReads(plan: AdminSubscriptionPlan): number {
  return (Object.values(plan) as ScopedCollectionConfig[]).reduce(
    (sum, item) => sum + (item.enabled ? item.limit : 0),
    0
  );
}

export function countActiveSubscriptions(plan: AdminSubscriptionPlan): number {
  return (Object.values(plan) as ScopedCollectionConfig[]).filter((item) => item.enabled).length;
}
