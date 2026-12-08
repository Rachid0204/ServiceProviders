import React, {
  createContext,
  use,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import type {
  BookingRecord,
  JobUrgency,
  MoroccanCity,
  ProviderServiceItem,
  ServiceCategory,
  UserRole,
  VettedProvider,
} from '../../utils/marketplace.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface PostJobModalDefaults {
  category?: ServiceCategory;
  city?: MoroccanCity;
  urgency?: JobUrgency;
}

export interface ModalsStateContextValue {
  authModalIntent: UserRole | null;
  setAuthModalIntent: (intent: UserRole | null) => void;
  isPostJobModalOpen: boolean;
  postJobModalDefaults: PostJobModalDefaults | null;
  setIsPostJobModalOpen: (open: boolean) => void;
  openPostJobModal: (defaults?: PostJobModalDefaults | null) => void;
  bookingProvider: VettedProvider | null;
  bookingServiceItem: ProviderServiceItem | null;
  setBookingProvider: (p: VettedProvider | null) => void;
  openBookingModal: (provider: VettedProvider, service?: ProviderServiceItem | null) => void;
  detailBooking: BookingRecord | null;
  setDetailBooking: (b: BookingRecord | null) => void;
  cancellingBooking: BookingRecord | null;
  setCancellingBooking: (b: BookingRecord | null) => void;
  reschedulingBooking: BookingRecord | null;
  setReschedulingBooking: (b: BookingRecord | null) => void;
  reviewingBooking: BookingRecord | null;
  setReviewingBooking: (b: BookingRecord | null) => void;
}

export const ModalsStateContext = createContext<ModalsStateContextValue | null>(null);

export function useModalsState(): ModalsStateContextValue {
  const ctx = useContext(ModalsStateContext);
  if (ctx) return ctx;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      authModalIntent: legacy.authModalIntent,
      setAuthModalIntent: legacy.setAuthModalIntent,
      isPostJobModalOpen: legacy.isPostJobModalOpen,
      postJobModalDefaults: legacy.postJobModalDefaults ?? null,
      setIsPostJobModalOpen: legacy.setIsPostJobModalOpen,
      openPostJobModal:
        legacy.openPostJobModal ??
        (() => {
          legacy.setIsPostJobModalOpen(true);
        }),
      bookingProvider: legacy.bookingProvider,
      bookingServiceItem: legacy.bookingServiceItem,
      setBookingProvider: legacy.setBookingProvider,
      openBookingModal: legacy.openBookingModal,
      detailBooking: legacy.detailBooking,
      setDetailBooking: legacy.setDetailBooking,
      cancellingBooking: legacy.cancellingBooking,
      setCancellingBooking: legacy.setCancellingBooking,
      reschedulingBooking: legacy.reschedulingBooking,
      setReschedulingBooking: legacy.setReschedulingBooking,
      reviewingBooking: legacy.reviewingBooking,
      setReviewingBooking: legacy.setReviewingBooking,
    };
  }
  throw new Error('useModalsState must be used inside ModalsStateProvider');
}

export const ModalsStateProvider: React.FC<{
  activeUserUid?: string | null;
  children: React.ReactNode;
}> = ({ activeUserUid, children }) => {
  const [authModalIntent, setAuthModalIntent] = useState<UserRole | null>(null);
  const [isPostJobModalOpen, setIsPostJobModalOpenState] = useState(false);
  const [postJobModalDefaults, setPostJobModalDefaults] = useState<PostJobModalDefaults | null>(
    null
  );
  const [bookingProvider, setBookingProviderState] = useState<VettedProvider | null>(null);
  const [bookingServiceItem, setBookingServiceItem] = useState<ProviderServiceItem | null>(null);
  const [detailBooking, setDetailBooking] = useState<BookingRecord | null>(null);
  const [cancellingBooking, setCancellingBooking] = useState<BookingRecord | null>(null);
  const [reschedulingBooking, setReschedulingBooking] = useState<BookingRecord | null>(null);
  const [reviewingBooking, setReviewingBooking] = useState<BookingRecord | null>(null);

  const setIsPostJobModalOpen = useCallback((open: boolean) => {
    setIsPostJobModalOpenState(open);
    if (!open) {
      setPostJobModalDefaults(null);
    }
  }, []);

  const openPostJobModal = useCallback((defaults: PostJobModalDefaults | null = null) => {
    setPostJobModalDefaults(defaults);
    setIsPostJobModalOpenState(true);
  }, []);

  const setBookingProvider = useCallback((p: VettedProvider | null) => {
    setBookingProviderState(p);
    if (!p) {
      setBookingServiceItem(null);
    }
  }, []);

  const openBookingModal = useCallback(
    (provider: VettedProvider, service: ProviderServiceItem | null = null) => {
      setBookingProviderState(provider);
      setBookingServiceItem(service);
    },
    []
  );

  // Wipe user-scoped modals on sign-out or account switch to prevent stale PII display
  useEffect(() => {
    setIsPostJobModalOpenState(false);
    setPostJobModalDefaults(null);
    setBookingProviderState(null);
    setBookingServiceItem(null);
    setDetailBooking(null);
    setCancellingBooking(null);
    setReschedulingBooking(null);
    setReviewingBooking(null);
  }, [activeUserUid]);

  const value = useMemo<ModalsStateContextValue>(
    () => ({
      authModalIntent,
      setAuthModalIntent,
      isPostJobModalOpen,
      postJobModalDefaults,
      setIsPostJobModalOpen,
      openPostJobModal,
      bookingProvider,
      bookingServiceItem,
      setBookingProvider,
      openBookingModal,
      detailBooking,
      setDetailBooking,
      cancellingBooking,
      setCancellingBooking,
      reschedulingBooking,
      setReschedulingBooking,
      reviewingBooking,
      setReviewingBooking,
    }),
    [
      authModalIntent,
      isPostJobModalOpen,
      postJobModalDefaults,
      setIsPostJobModalOpen,
      openPostJobModal,
      bookingProvider,
      bookingServiceItem,
      setBookingProvider,
      openBookingModal,
      detailBooking,
      cancellingBooking,
      reschedulingBooking,
      reviewingBooking,
    ]
  );

  return <ModalsStateContext.Provider value={value}>{children}</ModalsStateContext.Provider>;
};
