import { memo, useCallback, useEffect, useMemo, useRef, type FC } from 'react';
import { useLocale } from './LocaleContext.tsx';
import { useAuthSession } from './AuthSessionContext.tsx';
import { useProvidersDomain } from './ProvidersContext.tsx';
import { useBookings } from '../../hooks/useBookings.ts';
import { useJobPosts } from '../../hooks/useJobPosts.ts';
import { useLeadAlerts } from '../../hooks/useLeadAlerts.ts';
import { useNotifications } from '../../hooks/useNotifications.ts';
import { useConversations } from '../../hooks/useConversations.ts';
import {
  EMPTY_BOOKINGS_CONTEXT_VALUE,
  type BookingsContextValue,
} from './BookingsContext.tsx';
import { EMPTY_JOBS_CONTEXT_VALUE, type JobsContextValue } from './JobsContext.tsx';
import {
  EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE,
  type InboxNotificationsContextValue,
} from './InboxNotificationsContext.tsx';

export interface AuthenticatedDomainsBridgeProps {
  onBookingsChange: (next: BookingsContextValue) => void;
  onJobsChange: (next: JobsContextValue) => void;
  onInboxChange: (next: InboxNotificationsContextValue) => void;
}

/**
 * Dynamically loaded ONLY when `firebaseUser != null` so anonymous public landing visitors
 * never download Bookings, JobPosts, LeadAlerts, Notifications, Chat, or Disputes hooks.
 */
export const AuthenticatedDomainsBridge: FC<AuthenticatedDomainsBridgeProps> = memo(
  function AuthenticatedDomainsBridge({ onBookingsChange, onJobsChange, onInboxChange }) {
    const { lang } = useLocale();
    const {
      firebaseUser,
      authReady,
      isVerified,
      userProfile,
      hydrateUserProfile,
    } = useAuthSession();
    const {
      systemSettings,
      allProviders,
      ownProvider,
      isProviderAccount,
      applyLocalReviewOverride,
    } = useProvidersDomain();

    const {
      bookings,
      bookingActionError,
      clearBookingActionError,
      submitBooking,
      updateBookingStatus,
      submitRevisedQuote,
      respondToRevisedQuote,
      clientConfirmAndReleaseEscrow,
      cancelBookingWithReason,
      rescheduleBooking,
      submitClientReview,
      applyAdminBookingPatch,
    } = useBookings({
      firebaseUser,
      authReady,
      userProfile,
      isProvider: isProviderAccount,
      onBootstrapUserProfile: hydrateUserProfile,
      lang,
      allProviders,
      platformFeePct: systemSettings.platformFeePct,
      autoRefundOnProviderCancel: systemSettings.autoRefundOnProviderCancel,
      onApplyReviewOverride: applyLocalReviewOverride,
    });

    const clientActiveCount = useMemo(
      () =>
        bookings.filter(
          (b) =>
            b.clientId === firebaseUser?.uid &&
            b.status !== 'cancelled' &&
            b.status !== 'reviewed'
        ).length,
      [bookings, firebaseUser?.uid]
    );

    const providerPendingCount = useMemo(
      () =>
        bookings.filter(
          (b) =>
            b.providerId === firebaseUser?.uid &&
            (b.status === 'pending' || b.status === 'accepted' || b.status === 'in_progress')
        ).length,
      [bookings, firebaseUser?.uid]
    );

    const bookingsActionsRef = useRef({
      clearBookingActionError,
      submitBooking,
      updateBookingStatus,
      submitRevisedQuote,
      respondToRevisedQuote,
      clientConfirmAndReleaseEscrow,
      cancelBookingWithReason,
      rescheduleBooking,
      submitClientReview,
      applyAdminBookingPatch,
    });
    bookingsActionsRef.current = {
      clearBookingActionError,
      submitBooking,
      updateBookingStatus,
      submitRevisedQuote,
      respondToRevisedQuote,
      clientConfirmAndReleaseEscrow,
      cancelBookingWithReason,
      rescheduleBooking,
      submitClientReview,
      applyAdminBookingPatch,
    };

    const stableBookingsActions = useMemo(
      () => ({
        clearBookingActionError: ((...args) =>
          bookingsActionsRef.current.clearBookingActionError(
            ...args
          )) as BookingsContextValue['clearBookingActionError'],
        submitBooking: ((...args) =>
          bookingsActionsRef.current.submitBooking(
            ...args
          )) as BookingsContextValue['submitBooking'],
        updateBookingStatus: ((...args) =>
          bookingsActionsRef.current.updateBookingStatus(
            ...args
          )) as BookingsContextValue['updateBookingStatus'],
        submitRevisedQuote: ((...args) =>
          bookingsActionsRef.current.submitRevisedQuote(
            ...args
          )) as BookingsContextValue['submitRevisedQuote'],
        respondToRevisedQuote: ((...args) =>
          bookingsActionsRef.current.respondToRevisedQuote(
            ...args
          )) as BookingsContextValue['respondToRevisedQuote'],
        clientConfirmAndReleaseEscrow: ((...args) =>
          bookingsActionsRef.current.clientConfirmAndReleaseEscrow(
            ...args
          )) as BookingsContextValue['clientConfirmAndReleaseEscrow'],
        cancelBookingWithReason: ((...args) =>
          bookingsActionsRef.current.cancelBookingWithReason(
            ...args
          )) as BookingsContextValue['cancelBookingWithReason'],
        rescheduleBooking: ((...args) =>
          bookingsActionsRef.current.rescheduleBooking(
            ...args
          )) as BookingsContextValue['rescheduleBooking'],
        submitClientReview: ((...args) =>
          bookingsActionsRef.current.submitClientReview(
            ...args
          )) as BookingsContextValue['submitClientReview'],
        applyAdminBookingPatch: ((...args) =>
          bookingsActionsRef.current.applyAdminBookingPatch(
            ...args
          )) as BookingsContextValue['applyAdminBookingPatch'],
      }),
      []
    );

    const bookingsValue = useMemo<BookingsContextValue>(
      () => ({
        bookings,
        bookingActionError,
        clientActiveCount,
        providerPendingCount,
        ...stableBookingsActions,
      }),
      [
        bookings,
        bookingActionError,
        clientActiveCount,
        providerPendingCount,
        stableBookingsActions,
      ]
    );

    useEffect(() => {
      onBookingsChange(bookingsValue);
    }, [bookingsValue, onBookingsChange]);

    const {
      providerLeadAlerts,
      lastLeadAlertDispatch,
      clearLastLeadAlertDispatch,
      dispatchLeadAlertsForJob,
      markLeadAlertStatus,
      toggleProviderWhatsappAlerts,
      sendTestWhatsAppAlert,
    } = useLeadAlerts({
      firebaseUser,
      authReady,
      isVerified,
      ownProvider,
      lang,
    });

    const markLeadAlertStatusRef = useRef(markLeadAlertStatus);
    markLeadAlertStatusRef.current = markLeadAlertStatus;

    const handleProposalSubmitted = useCallback((jobId: string) => {
      void markLeadAlertStatusRef.current(jobId, 'quoted');
    }, []);

    const {
      openJobPosts,
      myClientJobPosts,
      myClientLeadsById,
      myProposalsByJobId,
      jobActionError,
      clearJobActionError,
      createJobPost,
      cancelJobPost,
      submitJobProposal,
      withdrawJobProposal,
      rejectJobProposal,
      acceptProposalAndCreateBooking,
      confirmLeadCompletionAndReview,
    } = useJobPosts({
      firebaseUser,
      authReady,
      isVerified,
      userProfile,
      ownProvider,
      lang,
      pricingConfig: systemSettings.pricing,
      onBootstrapUserProfile: hydrateUserProfile,
      onJobPostCreated: dispatchLeadAlertsForJob,
      onProposalSubmitted: handleProposalSubmitted,
    });

    const openJobsCount = useMemo(
      () => openJobPosts.filter((j) => j.status === 'open').length,
      [openJobPosts]
    );

    const jobsActionsRef = useRef({
      clearJobActionError,
      createJobPost,
      cancelJobPost,
      submitJobProposal,
      withdrawJobProposal,
      rejectJobProposal,
      acceptProposalAndCreateBooking,
      confirmLeadCompletionAndReview,
      clearLastLeadAlertDispatch,
      markLeadAlertStatus,
      toggleProviderWhatsappAlerts,
      sendTestWhatsAppAlert,
    });
    jobsActionsRef.current = {
      clearJobActionError,
      createJobPost,
      cancelJobPost,
      submitJobProposal,
      withdrawJobProposal,
      rejectJobProposal,
      acceptProposalAndCreateBooking,
      confirmLeadCompletionAndReview,
      clearLastLeadAlertDispatch,
      markLeadAlertStatus,
      toggleProviderWhatsappAlerts,
      sendTestWhatsAppAlert,
    };

    const stableJobsActions = useMemo(
      () => ({
        clearJobActionError: ((...args) =>
          jobsActionsRef.current.clearJobActionError(
            ...args
          )) as JobsContextValue['clearJobActionError'],
        createJobPost: ((...args) =>
          jobsActionsRef.current.createJobPost(...args)) as JobsContextValue['createJobPost'],
        cancelJobPost: ((...args) =>
          jobsActionsRef.current.cancelJobPost(...args)) as JobsContextValue['cancelJobPost'],
        submitJobProposal: ((...args) =>
          jobsActionsRef.current.submitJobProposal(
            ...args
          )) as JobsContextValue['submitJobProposal'],
        withdrawJobProposal: ((...args) =>
          jobsActionsRef.current.withdrawJobProposal(
            ...args
          )) as JobsContextValue['withdrawJobProposal'],
        rejectJobProposal: ((...args) =>
          jobsActionsRef.current.rejectJobProposal(
            ...args
          )) as JobsContextValue['rejectJobProposal'],
        acceptProposalAndCreateBooking: ((...args) =>
          jobsActionsRef.current.acceptProposalAndCreateBooking(
            ...args
          )) as JobsContextValue['acceptProposalAndCreateBooking'],
        confirmLeadCompletionAndReview: ((...args) =>
          jobsActionsRef.current.confirmLeadCompletionAndReview(
            ...args
          )) as JobsContextValue['confirmLeadCompletionAndReview'],
        clearLastLeadAlertDispatch: ((...args) =>
          jobsActionsRef.current.clearLastLeadAlertDispatch(
            ...args
          )) as JobsContextValue['clearLastLeadAlertDispatch'],
        markLeadAlertStatus: ((...args) =>
          jobsActionsRef.current.markLeadAlertStatus(
            ...args
          )) as JobsContextValue['markLeadAlertStatus'],
        toggleProviderWhatsappAlerts: ((...args) =>
          jobsActionsRef.current.toggleProviderWhatsappAlerts(
            ...args
          )) as JobsContextValue['toggleProviderWhatsappAlerts'],
        sendTestWhatsAppAlert: ((...args) =>
          jobsActionsRef.current.sendTestWhatsAppAlert(
            ...args
          )) as JobsContextValue['sendTestWhatsAppAlert'],
      }),
      []
    );

    const jobsValue = useMemo<JobsContextValue>(
      () => ({
        openJobPosts,
        myClientJobPosts,
        myClientLeadsById,
        myProposalsByJobId,
        jobActionError,
        providerLeadAlerts,
        lastLeadAlertDispatch,
        openJobsCount,
        ...stableJobsActions,
      }),
      [
        openJobPosts,
        myClientJobPosts,
        myClientLeadsById,
        myProposalsByJobId,
        jobActionError,
        providerLeadAlerts,
        lastLeadAlertDispatch,
        openJobsCount,
        stableJobsActions,
      ]
    );

    useEffect(() => {
      onJobsChange(jobsValue);
    }, [jobsValue, onJobsChange]);

    const {
      notifications,
      unreadNotificationCount,
      notificationPreferences,
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      saveNotificationPreferences,
    } = useNotifications(firebaseUser, authReady, isVerified);

    const {
      conversationsByBookingId,
      unreadConversationsCount,
      markConversationRead,
      updateConversationOnMessage,
      sendChatMessageAtomic,
      toggleBlockConversation,
      submitChatReport,
    } = useConversations(firebaseUser, authReady, isVerified, isProviderAccount);

    // Disputes are mounted lazily inside DisputesPage (/disputes) so non-dispute sessions attach 0 disputes listeners.
    const inboxActionsRef = useRef({
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      saveNotificationPreferences,
      markConversationRead,
      updateConversationOnMessage,
      sendChatMessageAtomic,
      toggleBlockConversation,
      submitChatReport,
    });
    inboxActionsRef.current = {
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      saveNotificationPreferences,
      markConversationRead,
      updateConversationOnMessage,
      sendChatMessageAtomic,
      toggleBlockConversation,
      submitChatReport,
    };

    const stableInboxActions = useMemo(
      () => ({
        markNotificationRead: ((...args) =>
          inboxActionsRef.current.markNotificationRead(
            ...args
          )) as InboxNotificationsContextValue['markNotificationRead'],
        markAllNotificationsRead: ((...args) =>
          inboxActionsRef.current.markAllNotificationsRead(
            ...args
          )) as InboxNotificationsContextValue['markAllNotificationsRead'],
        deleteNotification: ((...args) =>
          inboxActionsRef.current.deleteNotification(
            ...args
          )) as InboxNotificationsContextValue['deleteNotification'],
        saveNotificationPreferences: ((...args) =>
          inboxActionsRef.current.saveNotificationPreferences(
            ...args
          )) as InboxNotificationsContextValue['saveNotificationPreferences'],
        markConversationRead: ((...args) =>
          inboxActionsRef.current.markConversationRead(
            ...args
          )) as InboxNotificationsContextValue['markConversationRead'],
        updateConversationOnMessage: ((...args) =>
          inboxActionsRef.current.updateConversationOnMessage(
            ...args
          )) as InboxNotificationsContextValue['updateConversationOnMessage'],
        sendChatMessageAtomic: ((...args) =>
          inboxActionsRef.current.sendChatMessageAtomic(
            ...args
          )) as InboxNotificationsContextValue['sendChatMessageAtomic'],
        toggleBlockConversation: ((...args) =>
          inboxActionsRef.current.toggleBlockConversation(
            ...args
          )) as InboxNotificationsContextValue['toggleBlockConversation'],
        submitChatReport: ((...args) =>
          inboxActionsRef.current.submitChatReport(
            ...args
          )) as InboxNotificationsContextValue['submitChatReport'],
        openDispute: EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE.openDispute,
      }),
      []
    );

    const inboxValue = useMemo<InboxNotificationsContextValue>(
      () => ({
        notifications,
        unreadNotificationCount,
        notificationPreferences,
        conversationsByBookingId,
        unreadConversationsCount,
        disputes: EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE.disputes,
        openDisputesCount: 0,
        ...stableInboxActions,
      }),
      [
        notifications,
        unreadNotificationCount,
        notificationPreferences,
        conversationsByBookingId,
        unreadConversationsCount,
        stableInboxActions,
      ]
    );

    useEffect(() => {
      onInboxChange(inboxValue);
    }, [inboxValue, onInboxChange]);

    // Reset authenticated slices cleanly when signing out / unmounting
    useEffect(() => {
      return () => {
        onBookingsChange(EMPTY_BOOKINGS_CONTEXT_VALUE);
        onJobsChange(EMPTY_JOBS_CONTEXT_VALUE);
        onInboxChange(EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE);
      };
    }, [onBookingsChange, onJobsChange, onInboxChange]);

    return null;
  }
);
