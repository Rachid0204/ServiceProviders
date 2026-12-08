import type { MoroccanCity, ServiceCategory } from '../utils/marketplace.ts';
import type { TopupMethod, TopupPackId } from './wallet.ts';

export type AdminRole = 'super_admin' | 'ops' | 'finance';

export type AdminModuleId =
  | 'overview'
  | 'verifications'
  | 'finance'
  | 'leads'
  | 'users'
  | 'support'
  | 'settings'
  | 'audit-logs';

export type AdminTimeRange = 'today' | '7d' | '30d' | 'all';

export type CinStatus = 'pending' | 'verified' | 'rejected' | 'not_submitted';

export type CinRejectionReasonCode =
  | 'Photo floue'
  | 'Document expiré'
  | 'Nom non conforme'
  | 'Document incomplet';

export const CIN_REJECTION_REASONS: readonly CinRejectionReasonCode[] = [
  'Photo floue',
  'Document expiré',
  'Nom non conforme',
  'Document incomplet',
] as const;

export type AdminAuditActionType =
  | 'cin_approved'
  | 'cin_rejected'
  | 'cin_revoked'
  | 'ofppt_badge_updated'
  | 'topup_approved'
  | 'topup_rejected'
  | 'wallet_adjusted'
  | 'lead_refunded'
  | 'user_status_updated'
  | 'pro_pass_updated'
  | 'support_ticket_updated'
  | 'config_updated'
  | 'document_viewed'
  | 'welcome_bonus_granted'
  | 'booking_override'
  | 'review_deleted';

export interface AdminAuditLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  adminRole?: AdminRole;
  actionType: AdminAuditActionType | string;
  targetCollection: string;
  targetId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string;
  createdAtIso: string;
}

export type SystemConfigSectionId =
  | 'pricing'
  | 'topup_instructions'
  | 'catalog'
  | 'feature_flags';

export interface CreditPackConfigItem {
  id: TopupPackId;
  labelFr: string;
  labelAr: string;
  priceMad: number;
  credits: number;
  popular?: boolean;
}

export interface LeadCostTierConfig {
  smallRepairMaxMad: number;
  smallRepairCredits: number;
  standardCredits: number;
  urgentLowMaxMad: number;
  urgentLowCredits: number;
  urgentHighCredits: number;
  largeProjectMinMad: number;
  largeProjectCredits: number;
}

export interface PricingSystemConfig {
  packs: CreditPackConfigItem[];
  welcomeBonusCredits: number;
  maxLeadUnlocks: number;
  proPassMonthlyPriceMad: number;
  proPassMonthlyCredits: number;
  leadCosts: LeadCostTierConfig;
  updatedAtIso?: string;
  updatedByEmail?: string;
}

export interface TopupInstructionsSystemConfig {
  bankName: string;
  beneficiaryName: string;
  rib: string;
  cashplusBeneficiary: string;
  wafacashBeneficiary: string;
  supportWhatsAppPhone: string;
  updatedAtIso?: string;
  updatedByEmail?: string;
}

export interface TradeCatalogItem {
  id: ServiceCategory;
  nameFr: string;
  nameAr: string;
  darijaSynonyms: string[];
  active: boolean;
}

export interface CityCatalogItem {
  id: MoroccanCity;
  nameFr: string;
  nameAr: string;
  quartiers: string[];
  active: boolean;
}

export interface CatalogSystemConfig {
  trades: TradeCatalogItem[];
  cities: CityCatalogItem[];
  updatedAtIso?: string;
  updatedByEmail?: string;
}

export interface FeatureFlagsSystemConfig {
  publicProviderCountThreshold: number;
  enableProPass: boolean;
  enableAutomatedCardGateway: boolean;
  requireClientPhoneOtp: boolean;
  updatedAtIso?: string;
  updatedByEmail?: string;
}

export interface SystemConfigBundle {
  pricing: PricingSystemConfig;
  topup_instructions: TopupInstructionsSystemConfig;
  catalog: CatalogSystemConfig;
  feature_flags: FeatureFlagsSystemConfig;
}

export interface AdminOverviewKpis {
  revenueCollectedMad: number;
  approvedTopupsCount: number;
  proPassActiveCount: number;
  creditsConsumed: number;
  creditsRefunded: number;
  netCreditBurn: number;
  refundRatePct: number;
  leadsPublished: number;
  leadsUnlockedAtLeastOnce: number;
  unlockRatePct: number;
  leadsReachedFullCap: number;
  fullCapRatePct: number;
  verifiedProvidersCount: number;
  availableNowProvidersCount: number;
}

export interface AdminSlaAlerts {
  pendingTopupsTotal: number;
  pendingTopupsOver15m: number;
  pendingCinTotal: number;
  pendingCinOver24h: number;
  urgentZeroUnlockOver20m: number;
  unreachableFlaggedLeads: number;
}

export interface DailyLeadUnlockPoint {
  dateIso: string;
  label: string;
  leadsPosted: number;
  leadUnlocks: number;
}

export interface CityTradeSupplyDemandRow {
  city: MoroccanCity;
  trade: ServiceCategory;
  leadsCount: number;
  verifiedProsCount: number;
  availableNowCount: number;
  ratioLabel: 'Sous-doté' | 'Équilibré' | 'Forte offre';
}

export interface AdminOverviewMetricsResponse {
  range: AdminTimeRange;
  kpis: AdminOverviewKpis;
  sla: AdminSlaAlerts;
  trend14d: DailyLeadUnlockPoint[];
  supplyDemand: CityTradeSupplyDemandRow[];
  generatedAtIso: string;
}

export interface AdminQuickSearchResult {
  id: string;
  kind: 'provider' | 'client' | 'lead' | 'topup';
  title: string;
  subtitle: string;
  codeOrRef: string;
  targetModule: AdminModuleId;
  targetEntityId: string;
}

export interface AdminVerificationActionResult {
  uid: string;
  cinStatus: 'verified' | 'rejected';
  ofpptVerified?: boolean;
  welcomeBonusGranted?: boolean;
  creditsGranted?: number;
  newBalance?: number;
  rejectionReason?: string;
  rejectionNote?: string;
}

export interface AdminWalletAdjustResult {
  uid: string;
  artisanRefCode: string;
  delta: number;
  previousBalance: number;
  newBalance: number;
  ledgerId: string;
}

export interface AdminUserStatusPatchPayload {
  accountStatus?: 'active' | 'suspended';
  suspensionReason?: string;
  ofpptVerified?: boolean;
  proPassEnabled?: boolean;
  proPassDays?: number;
  proPassBonusCredits?: number;
  reason: string;
}

export interface AdminUserStatusPatchResult {
  uid: string;
  accountStatus?: 'active' | 'suspended';
  ofpptVerified?: boolean;
  proPassExpiresAtIso?: string | null;
  newBalance?: number;
}

export interface AdminSupportTicket {
  id: string;
  source: 'disputes' | 'chatReports' | 'reviewReports';
  bookingId?: string;
  bookingRef?: string;
  leadId?: string;
  reporterId: string;
  reporterName: string;
  reporterRole: 'client' | 'provider';
  clientId?: string;
  providerId?: string;
  category: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNotes?: string;
  createdAtIso: string;
  updatedAtIso?: string;
}

export interface AdminWalletLedgerRow {
  id: string;
  uid: string;
  artisanRefCode: string;
  providerName: string;
  type: string;
  amount: number;
  referenceId: string;
  idempotencyKey: string;
  note: string;
  createdAtIso: string;
}

export interface AdminTopupQueueRow {
  id: string;
  uid: string;
  artisanRefCode: string;
  providerName: string;
  packId: TopupPackId;
  amountMAD: number;
  creditsToGrant: number;
  method: TopupMethod;
  receiptUrl: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  createdAtIso: string;
  reviewedAtIso: string | null;
  reviewedBy: string | null;
  ageMinutes: number;
  isSlaBreached: boolean;
}
