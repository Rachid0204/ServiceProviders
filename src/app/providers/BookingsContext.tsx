import { createContext, use, useContext } from 'react';
import type { BookingRecord } from '../../utils/marketplace.ts';
import type { useBookings } from '../../hooks/useBookings.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface BookingsContextValue {
  bookings: BookingRecord[];
  bookingActionError: string | null;
  clearBookingActionError: () => void;
  submitBooking: ReturnType<typeof useBookings>['submitBooking'];
  updateBookingStatus: ReturnType<typeof useBookings>['updateBookingStatus'];
  submitRevisedQuote: ReturnType<typeof useBookings>['submitRevisedQuote'];
  respondToRevisedQuote: ReturnType<typeof useBookings>['respondToRevisedQuote'];
  clientConfirmAndReleaseEscrow: ReturnType<typeof useBookings>['clientConfirmAndReleaseEscrow'];
  cancelBookingWithReason: ReturnType<typeof useBookings>['cancelBookingWithReason'];
  rescheduleBooking: ReturnType<typeof useBookings>['rescheduleBooking'];
  submitClientReview: ReturnType<typeof useBookings>['submitClientReview'];
  applyAdminBookingPatch: ReturnType<typeof useBookings>['applyAdminBookingPatch'];
  clientActiveCount: number;
  providerPendingCount: number;
}

export const BookingsContext = createContext<BookingsContextValue | null>(null);

export const EMPTY_BOOKINGS_CONTEXT_VALUE: BookingsContextValue = {
  bookings: [],
  bookingActionError: null,
  clearBookingActionError: () => {},
  submitBooking: (async () => {}) as unknown as BookingsContextValue['submitBooking'],
  updateBookingStatus: (async () => {}) as unknown as BookingsContextValue['updateBookingStatus'],
  submitRevisedQuote: (async () => {}) as unknown as BookingsContextValue['submitRevisedQuote'],
  respondToRevisedQuote: (async () => {}) as unknown as BookingsContextValue['respondToRevisedQuote'],
  clientConfirmAndReleaseEscrow: (async () => {}) as unknown as BookingsContextValue['clientConfirmAndReleaseEscrow'],
  cancelBookingWithReason: (async () => {}) as unknown as BookingsContextValue['cancelBookingWithReason'],
  rescheduleBooking: (async () => {}) as unknown as BookingsContextValue['rescheduleBooking'],
  submitClientReview: (async () => {}) as unknown as BookingsContextValue['submitClientReview'],
  applyAdminBookingPatch: () => {},
  clientActiveCount: 0,
  providerPendingCount: 0,
};

export function useBookingsDomain(): BookingsContextValue {
  const focused = useContext(BookingsContext);
  if (focused) return focused;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      bookings: legacy.bookings,
      bookingActionError: legacy.bookingActionError,
      clearBookingActionError: legacy.clearBookingActionError,
      submitBooking: legacy.submitBooking,
      updateBookingStatus: legacy.updateBookingStatus,
      submitRevisedQuote: legacy.submitRevisedQuote,
      respondToRevisedQuote: legacy.respondToRevisedQuote,
      clientConfirmAndReleaseEscrow: legacy.clientConfirmAndReleaseEscrow,
      cancelBookingWithReason: legacy.cancelBookingWithReason,
      rescheduleBooking: legacy.rescheduleBooking,
      submitClientReview: legacy.submitClientReview,
      applyAdminBookingPatch: legacy.applyAdminBookingPatch,
      clientActiveCount: legacy.clientActiveCount,
      providerPendingCount: legacy.providerPendingCount,
    };
  }
  throw new Error('useBookingsDomain must be used inside MarketplaceProvider');
}
