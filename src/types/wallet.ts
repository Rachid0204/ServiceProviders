import type {
  JobUrgency,
  MoroccanCity,
  ServiceCategory,
  TimeSlot,
} from '../utils/marketplace.ts';

export type WalletLedgerType =
  | 'welcome_bonus'
  | 'topup_virement'
  | 'topup_cashplus'
  | 'topup_wafacash'
  | 'topup_card'
  | 'lead_unlock'
  | 'refund'
  | 'admin_adjustment';

export type TopupMethod = 'virement' | 'cashplus' | 'wafacash' | 'card';

export type TopupPackId = 'depart' | 'artisan' | 'equipe';

export type TopupStatus = 'pending' | 'approved' | 'rejected';

export type LeadStatus = 'open' | 'closed' | 'closed_to_quotes' | 'cancelled' | 'refunded';

export type LeadTierId = 'small_repair' | 'standard' | 'urgent_sos' | 'large_project';

export interface CreditPackDefinition {
  id: TopupPackId;
  priceMad: number;
  credits: number;
  popular?: boolean;
}

export interface ProviderWallet {
  uid: string;
  balance: number;
  artisanRefCode: string;
  welcomeBonusClaimed: boolean;
  totalPurchasedMAD: number;
  proPassExpiresAtIso: string | null;
  priorityNeighborhoods?: string[];
  updatedAtIso: string;
}

export interface WalletLedgerEntry {
  id: string;
  uid: string;
  type: WalletLedgerType;
  /** Signed integer: positive for top-ups/bonus/refunds, negative for lead_unlock */
  amount: number;
  referenceId: string;
  idempotencyKey: string;
  note: string;
  createdAtIso: string;
}

export interface TopupRequest {
  id: string;
  uid: string;
  artisanRefCode: string;
  providerName?: string;
  packId: TopupPackId;
  amountMAD: number;
  creditsToGrant: number;
  method: TopupMethod;
  receiptUrl: string | null;
  status: TopupStatus;
  rejectionReason?: string;
  createdAtIso: string;
  reviewedAtIso: string | null;
  reviewedBy: string | null;
}

export interface LeadRecord {
  id: string;
  clientId: string;
  jobRef: string;
  title: string;
  trade: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  description: string;
  photos: string[];
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  creditCost: number;
  unlockedCount: number;
  maxUnlocks: number;
  unlockedBy: string[];
  unlockedAtByUid?: Record<string, string>;
  unreachableFlags?: string[];
  refundedUids?: string[];
  status: LeadStatus;
  hiredProviderId?: string;
  hiredBookingId?: string;
  clientSegment?: 'household' | 'airbnb_host' | 'syndic' | 'business';
  clientPhoneVerified: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface LeadPrivateContact {
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientWhatsapp: string;
  exactAddress?: string;
  updatedAtIso: string;
}

export interface LeadUnlockResult {
  alreadyUnlocked: boolean;
  leadId: string;
  creditCostCharged: number;
  newBalance: number;
  unlockedCount: number;
  leadStatus: LeadStatus;
  contact: LeadPrivateContact;
}

export interface LeadRefundResult {
  leadId: string;
  refundedProviderUids: string[];
  totalCreditsRefunded: number;
  leadStatus: LeadStatus;
}

export interface WelcomeBonusResult {
  uid: string;
  granted: boolean;
  creditsGranted: number;
  newBalance: number;
}

export interface TopupDecisionResult {
  reqId: string;
  status: 'approved' | 'rejected';
  uid: string;
  creditsGranted: number;
  newBalance?: number;
}

export interface PaymentGatewayCheckoutRequest {
  uid: string;
  artisanRefCode: string;
  packId: TopupPackId;
  amountMAD: number;
  creditsToGrant: number;
  returnUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

export interface PaymentGatewayCheckoutSession {
  provider: 'payzone' | 'youcan_pay' | 'charipay' | 'cmi' | 'stub';
  sessionId: string;
  checkoutUrl: string;
  expiresAtIso: string;
}

/**
 * Clean Stage 2 payment gateway adapter interface so Moroccan PSPs
 * (Payzone, YouCan Pay, ChariPay, CMI) can be plugged in without refactoring
 * wallet ledger or top-up UI flows.
 */
export interface PaymentGatewayAdapter {
  readonly providerName: 'payzone' | 'youcan_pay' | 'charipay' | 'cmi' | 'stub';
  readonly isEnabled: boolean;
  createCheckoutSession(
    req: PaymentGatewayCheckoutRequest
  ): Promise<PaymentGatewayCheckoutSession>;
  verifyWebhookSignature(rawPayload: string, signatureHeader: string): boolean;
}

export interface LeadCompletionReviewResult {
  leadId: string;
  bookingId: string;
  reviewId: string;
  providerUid: string;
  rating: number;
  ratingAvg: number;
  reviewCount: number;
  completedJobs: number;
  alreadyCompleted: boolean;
}
