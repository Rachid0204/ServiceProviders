import { createContext } from 'react';
import type { User } from 'firebase/auth';
import type { Translations } from '../../i18n/translations.ts';
import type {
  BookingRecord,
  LanguageCode,
  ProviderServiceItem,
  UserProfileRecord,
  UserRole,
  VettedProvider,
} from '../../utils/marketplace.ts';
import type { ActiveWorkspaceMode } from '../../utils/uxHelpers.ts';
import type { SystemSettingsRecord } from '../../utils/systemSettings.ts';
import type { useProviders } from '../../hooks/useProviders.ts';
import type { useBookings } from '../../hooks/useBookings.ts';
import type { useJobPosts } from '../../hooks/useJobPosts.ts';
import type { useLeadAlerts } from '../../hooks/useLeadAlerts.ts';
import type { useNotifications } from '../../hooks/useNotifications.ts';
import type { useConversations } from '../../hooks/useConversations.ts';
import type { useDisputes } from '../../hooks/useDisputes.ts';
import type { useMarketplaceAuth } from '../../hooks/useMarketplaceAuth.ts';
import type { PostJobModalDefaults } from './ModalsStateContext.tsx';

export interface MarketplaceContextValue {
  // Localization
  lang: LanguageCode;
  t: Translations;
  isAr: boolean;
  setLang: (next: LanguageCode) => void;
  toggleLanguage: () => void;

  // Auth & Role State
  firebaseUser: User | null;
  authReady: boolean;
  profileLoaded: boolean;
  isVerified: boolean;
  mustVerifyEmail: boolean;
  userProfile: UserProfileRecord | null;
  signupRoleIntent: UserRole | null;
  setSignupRoleIntent: (role: UserRole | null) => void;
  effectiveRole: UserRole | null;
  isPureProvider: boolean;
  activeWorkspaceMode?: ActiveWorkspaceMode;
  switchWorkspaceMode?: (mode: ActiveWorkspaceMode) => void;
  canExplore: boolean;
  hasAdminAccess: boolean;
  isCheckingAdmin: boolean;
  refreshVerificationStatus: () => Promise<boolean>;
  signInWithGoogle: () => Promise<unknown>;
  signOutUser: () => Promise<void>;
  deleteAccount: (password?: string) => Promise<void>;
  handleSaveProfile: ReturnType<typeof useMarketplaceAuth>['handleSaveProfile'];
  saveFullProviderCard: ReturnType<typeof useMarketplaceAuth>['saveFullProviderCard'];

  // System & Marketplace Data
  systemSettings: SystemSettingsRecord;
  updateLocalSettings: (next: SystemSettingsRecord) => void;
  supportWhatsAppUrl: string;
  allProviders: VettedProvider[];
  firestoreProviders: VettedProvider[];
  isLoadingProviders: boolean;
  hasMoreProviders: boolean;
  isLoadingMoreProviders: boolean;
  loadMoreProviders: () => Promise<void>;
  queryProvidersByFilters: ReturnType<typeof useProviders>['queryProvidersByFilters'];
  ownProvider: VettedProvider | null;
  favoriteProviderIds: string[];
  toggleFavoriteProvider: (providerId: string) => Promise<void>;
  toggleProviderAvailability: ReturnType<typeof useProviders>['toggleProviderAvailability'];
  applyAdminProviderOverride: ReturnType<typeof useProviders>['applyAdminProviderOverride'];
  removeProviderReview: ReturnType<typeof useProviders>['removeProviderReview'];

  // Bookings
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

  // Open Client Job Board & Proposals
  openJobPosts: ReturnType<typeof useJobPosts>['openJobPosts'];
  myClientJobPosts: ReturnType<typeof useJobPosts>['myClientJobPosts'];
  myClientLeadsById?: ReturnType<typeof useJobPosts>['myClientLeadsById'];
  myProposalsByJobId: ReturnType<typeof useJobPosts>['myProposalsByJobId'];
  confirmLeadCompletionAndReview?: ReturnType<typeof useJobPosts>['confirmLeadCompletionAndReview'];
  jobActionError: string | null;
  clearJobActionError: () => void;
  createJobPost: ReturnType<typeof useJobPosts>['createJobPost'];
  cancelJobPost: ReturnType<typeof useJobPosts>['cancelJobPost'];
  submitJobProposal: ReturnType<typeof useJobPosts>['submitJobProposal'];
  withdrawJobProposal: ReturnType<typeof useJobPosts>['withdrawJobProposal'];
  rejectJobProposal: ReturnType<typeof useJobPosts>['rejectJobProposal'];
  acceptProposalAndCreateBooking: ReturnType<typeof useJobPosts>['acceptProposalAndCreateBooking'];

  // WhatsApp Neighborhood Lead Alerts
  providerLeadAlerts?: ReturnType<typeof useLeadAlerts>['providerLeadAlerts'];
  lastLeadAlertDispatch?: ReturnType<typeof useLeadAlerts>['lastLeadAlertDispatch'];
  clearLastLeadAlertDispatch?: ReturnType<typeof useLeadAlerts>['clearLastLeadAlertDispatch'];
  markLeadAlertStatus?: ReturnType<typeof useLeadAlerts>['markLeadAlertStatus'];
  toggleProviderWhatsappAlerts?: ReturnType<typeof useLeadAlerts>['toggleProviderWhatsappAlerts'];
  sendTestWhatsAppAlert?: ReturnType<typeof useLeadAlerts>['sendTestWhatsAppAlert'];

  // Badge Counts
  clientActiveCount: number;
  providerPendingCount: number;
  openJobsCount: number;

  // Notifications & Messaging Inbox
  notifications: ReturnType<typeof useNotifications>['notifications'];
  unreadNotificationCount: number;
  notificationPreferences: ReturnType<typeof useNotifications>['notificationPreferences'];
  markNotificationRead: ReturnType<typeof useNotifications>['markNotificationRead'];
  markAllNotificationsRead: ReturnType<typeof useNotifications>['markAllNotificationsRead'];
  deleteNotification: ReturnType<typeof useNotifications>['deleteNotification'];
  saveNotificationPreferences: ReturnType<typeof useNotifications>['saveNotificationPreferences'];
  conversationsByBookingId: ReturnType<typeof useConversations>['conversationsByBookingId'];
  unreadConversationsCount: number;
  markConversationRead: ReturnType<typeof useConversations>['markConversationRead'];
  updateConversationOnMessage: ReturnType<typeof useConversations>['updateConversationOnMessage'];
  sendChatMessageAtomic: ReturnType<typeof useConversations>['sendChatMessageAtomic'];
  toggleBlockConversation: ReturnType<typeof useConversations>['toggleBlockConversation'];
  submitChatReport: ReturnType<typeof useConversations>['submitChatReport'];

  // Structured Disputes
  disputes: ReturnType<typeof useDisputes>['disputes'];
  openDisputesCount: number;
  openDispute: ReturnType<typeof useDisputes>['openDispute'];

  // Global Modal Controls
  authModalIntent: UserRole | null;
  setAuthModalIntent: (intent: UserRole | null) => void;
  isPostJobModalOpen: boolean;
  postJobModalDefaults?: PostJobModalDefaults | null;
  setIsPostJobModalOpen: (open: boolean) => void;
  openPostJobModal?: (defaults?: PostJobModalDefaults | null) => void;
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

  // Shared auth completion handlers
  handleAuthSuccess: (role: UserRole, isNewEmailSignup?: boolean, redirectTo?: string) => void;
  handleEmailVerifiedRedirect: () => void;
}

export const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);
