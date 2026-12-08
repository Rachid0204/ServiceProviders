import { getTodayIsoDate } from './phoneAndFormatting.ts';
import type {
  BookingRecord,
  BookingStatus,
  EscrowSplitBreakdown,
  PaymentMethod,
  PaymentStatus,
  ProviderEarningsBreakdown,
  UserRole,
} from './types.ts';

/**
 * Pure financial helper calculating exact integer MAD split for CMI Escrow:
 * - Standard release (`providerShareOfNetPct = 100`, `feePct = 10`): 10% platform fee, 90% provider payout, 0% client refund.
 * - Full refund (`providerShareOfNetPct = 0`, `feePct = 0`): 100% client refund, 0 provider payout, 0 platform fee.
 * - Dispute split (`providerShareOfNetPct = 50`, `feePct = 10`): 10% platform fee, 45% provider payout, 45% client refund (or exact integer remainder so sum === totalMad).
 */
export function calculateEscrowSplit(
  amountMad: number,
  feePct = 10,
  providerShareOfNetPct = 100
): EscrowSplitBreakdown {
  const totalMad = Math.max(0, Math.round(amountMad));
  const clampedFeePct = Math.max(0, Math.min(50, feePct));
  const clampedProviderShare = Math.max(0, Math.min(100, providerShareOfNetPct));

  if (clampedProviderShare === 0 && clampedFeePct === 0) {
    return {
      totalMad,
      platformFeeMad: 0,
      providerPayoutMad: 0,
      refundedClientMad: totalMad,
    };
  }

  const platformFeeMad = Math.round((totalMad * clampedFeePct) / 100);
  const netPoolMad = Math.max(0, totalMad - platformFeeMad);
  const providerPayoutMad = Math.round((netPoolMad * clampedProviderShare) / 100);
  const refundedClientMad = Math.max(0, totalMad - platformFeeMad - providerPayoutMad);

  return {
    totalMad,
    platformFeeMad,
    providerPayoutMad,
    refundedClientMad,
  };
}

/**
 * Generates collision-free Firestore booking document ID and human-readable MK- reference.
 */
export function generateBookingIds(): { bookingId: string; bookingRef: string } {
  const randomHex =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
  return {
    bookingId: `booking-${randomHex.slice(0, 16)}`,
    bookingRef: `MK-${randomHex.slice(0, 6).toUpperCase()}`,
  };
}

/**
 * Computes the automatic refund patch when a provider or client cancels a booking:
 * - If `cmi_escrow` and `escrow_held` (and auto-refund is enabled for provider cancels),
 *   automatically refunds 100% of `estimatedMad` (`paymentStatus: 'refunded'`).
 * - If `cash_on_completion`, keeps `unpaid_cod` with 0 refund.
 */
export function computeCancellationSettlement(
  booking: Pick<BookingRecord, 'paymentMethod' | 'paymentStatus' | 'estimatedMad'>,
  cancelledBy: 'client' | 'provider' | 'admin',
  reason: string,
  autoRefundOnProviderCancel = true
): Pick<
  BookingRecord,
  | 'status'
  | 'paymentStatus'
  | 'providerPayoutMad'
  | 'platformFeeMad'
  | 'refundedClientMad'
  | 'cancellationReason'
  | 'cancelledBy'
> {
  const isEscrowHeld =
    booking.paymentMethod === 'cmi_escrow' &&
    (booking.paymentStatus === 'escrow_held' || booking.paymentStatus === undefined);
  const shouldRefund =
    isEscrowHeld && (cancelledBy !== 'provider' || autoRefundOnProviderCancel);

  if (shouldRefund) {
    return {
      status: 'cancelled',
      paymentStatus: 'refunded',
      providerPayoutMad: 0,
      platformFeeMad: 0,
      refundedClientMad: Math.round(booking.estimatedMad),
      cancellationReason: reason.trim().slice(0, 300),
      cancelledBy,
    };
  }

  return {
    status: 'cancelled',
    paymentStatus: booking.paymentStatus ?? 'unpaid_cod',
    providerPayoutMad: 0,
    platformFeeMad: 0,
    refundedClientMad: 0,
    cancellationReason: reason.trim().slice(0, 300),
    cancelledBy,
  };
}

/**
 * Recalculates a provider's average rating and total review count when a client submits a 1-5 star review.
 */
export function recalculateProviderRating(
  currentAvg: number,
  currentCount: number,
  newRating: number
): { ratingAvg: number; reviewCount: number } {
  const clampedRating = Math.max(1, Math.min(5, Math.round(newRating)));
  const safeCount = Math.max(0, currentCount);
  const nextCount = safeCount + 1;
  const totalPoints = currentAvg * safeCount + clampedRating;
  const nextAvg = Math.round((totalPoints / nextCount) * 10) / 10;
  return {
    ratingAvg: nextAvg,
    reviewCount: nextCount,
  };
}

/**
 * Enforces the strict sequential booking lifecycle state machine (matching firestore.rules):
 * - Client: pending/accepted -> cancelled; in_progress -> completed; completed -> reviewed
 * - Provider: pending -> accepted | cancelled; accepted -> in_progress | cancelled; in_progress -> completed
 */
export function canTransitionBookingStatus(
  currentStatus: BookingStatus,
  nextStatus: BookingStatus,
  actorRole: UserRole
): boolean {
  if (currentStatus === 'reviewed' || currentStatus === 'cancelled') {
    return false;
  }

  if (actorRole === 'client') {
    if (nextStatus === 'cancelled') {
      return currentStatus === 'pending' || currentStatus === 'accepted';
    }
    if (nextStatus === 'completed') {
      return currentStatus === 'in_progress';
    }
    if (nextStatus === 'reviewed') {
      return currentStatus === 'completed';
    }
    return false;
  }

  // Provider or 'both' acting in provider mode (strictly sequential — no skipping from pending straight to completed)
  if (currentStatus === 'pending') {
    return nextStatus === 'accepted' || nextStatus === 'cancelled';
  }
  if (currentStatus === 'accepted') {
    return nextStatus === 'in_progress' || nextStatus === 'cancelled';
  }
  if (currentStatus === 'in_progress') {
    return nextStatus === 'completed';
  }
  return false;
}

/**
 * Computes the permitted next paymentStatus for a booking transition.
 * Cash on completion settles to 'paid' when completed; CMI escrow remains 'escrow_held'
 * until released by escrow settlement, or becomes 'refunded' when cancelled.
 */
export function getNextPaymentStatus(
  paymentMethod: PaymentMethod,
  currentPaymentStatus: PaymentStatus | undefined,
  nextStatus: BookingStatus
): PaymentStatus {
  const baseline: PaymentStatus =
    currentPaymentStatus ?? (paymentMethod === 'cmi_escrow' ? 'escrow_held' : 'unpaid_cod');
  if (nextStatus === 'completed' && paymentMethod === 'cash_on_completion') {
    return 'paid';
  }
  if (
    nextStatus === 'cancelled' &&
    paymentMethod === 'cmi_escrow' &&
    baseline === 'escrow_held'
  ) {
    return 'refunded';
  }
  return baseline;
}

/**
 * Pure itemized quotation calculator ensuring integer MAD consistency:
 * totalMad === laborCostMad + materialsCostMad.
 */
export function computeQuotationTotals(laborCostMad: number, materialsCostMad: number): {
  laborCostMad: number;
  materialsCostMad: number;
  totalMad: number;
} {
  const labor = Math.max(0, Math.round(Number(laborCostMad) || 0));
  const materials = Math.max(0, Math.round(Number(materialsCostMad) || 0));
  return {
    laborCostMad: labor,
    materialsCostMad: materials,
    totalMad: labor + materials,
  };
}

export function isQuotationExpired(
  validUntilIso: string | undefined,
  todayIso = getTodayIsoDate()
): boolean {
  if (!validUntilIso || validUntilIso.length < 8) return false;
  return validUntilIso.slice(0, 10) < todayIso.slice(0, 10);
}

export function getDefaultQuoteValidUntilIso(daysAhead = 7): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return getTodayIsoDate(d);
}

export function buildWithdrawalRequestId(providerId: string, nowMs = Date.now()): string {
  const safeUid = providerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `wd_${safeUid}_${nowMs}`;
}

/**
 * Computes a provider's financial metrics while strictly separating cash collected directly
 * on site (COD) from funds actually held by the platform (AUD-001).
 * While CMI escrow is disabled (cmiEscrowEnabled = false), platform-held withdrawable balance is always 0 MAD.
 */
export function computeProviderEarningsBreakdown(params: {
  bookings: Pick<
    BookingRecord,
    'paymentMethod' | 'paymentStatus' | 'estimatedMad' | 'providerPayoutMad'
  >[];
  withdrawals: {
    amountMad: number;
    status: 'pending' | 'approved' | 'completed' | 'frozen' | 'rejected';
  }[];
  platformFeePct: number;
  minWithdrawalMad: number;
  cmiEscrowEnabled?: boolean;
}): ProviderEarningsBreakdown {
  const {
    bookings,
    withdrawals,
    platformFeePct,
    minWithdrawalMad,
    cmiEscrowEnabled = false,
  } = params;

  let cashCollectedDirectlyMad = 0;
  let platformSettledEscrowMad = 0;
  let escrowHeldMad = 0;

  for (const b of bookings) {
    if (b.paymentMethod === 'cash_on_completion') {
      if (b.paymentStatus === 'paid') {
        cashCollectedDirectlyMad += Math.max(0, Math.round(b.estimatedMad || 0));
      }
    } else if (cmiEscrowEnabled && b.paymentMethod === 'cmi_escrow') {
      const split = calculateEscrowSplit(b.estimatedMad, platformFeePct, 100);
      if (b.paymentStatus === 'paid') {
        platformSettledEscrowMad += Math.max(
          0,
          Math.round(b.providerPayoutMad ?? split.providerPayoutMad)
        );
      } else if (b.paymentStatus === 'escrow_held') {
        escrowHeldMad += Math.max(0, Math.round(split.providerPayoutMad));
      }
    }
  }

  let pendingWithdrawalsMad = 0;
  let approvedWithdrawalsMad = 0;
  let hasPendingWithdrawal = false;

  for (const w of withdrawals) {
    if (w.status === 'pending' || w.status === 'frozen') {
      hasPendingWithdrawal = true;
      pendingWithdrawalsMad += Math.max(0, Math.round(w.amountMad || 0));
    } else if (w.status === 'approved' || w.status === 'completed') {
      approvedWithdrawalsMad += Math.max(0, Math.round(w.amountMad || 0));
    }
  }

  const platformHeldWithdrawableMad = cmiEscrowEnabled
    ? Math.max(0, platformSettledEscrowMad - pendingWithdrawalsMad - approvedWithdrawalsMad)
    : 0;

  const minAllowed = Math.max(100, Math.round(minWithdrawalMad || 100));
  const canRequestWithdrawal =
    cmiEscrowEnabled &&
    !hasPendingWithdrawal &&
    platformHeldWithdrawableMad >= minAllowed;

  return {
    cashCollectedDirectlyMad,
    platformSettledEscrowMad,
    escrowHeldMad,
    pendingWithdrawalsMad,
    approvedWithdrawalsMad,
    platformHeldWithdrawableMad,
    hasPendingWithdrawal,
    canRequestWithdrawal,
  };
}
