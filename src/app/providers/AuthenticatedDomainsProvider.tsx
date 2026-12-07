import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocale } from './LocaleContext';
import { useAuthSession } from './AuthSessionContext';
import { useProvidersDomain } from './ProvidersContext';
import { useBookings } from '../../hooks/useBookings';
import { useJobPosts } from '../../hooks/useJobPosts';
import { useLeadAlerts } from '../../hooks/useLeadAlerts';
import { useNotifications } from '../../hooks/useNotifications';
import { useConversations } from '../../hooks/useConversations';
import { useDisputes } from '../../hooks/useDisputes';
import {
  EMPTY_BOOKINGS_CONTEXT_VALUE,
  type BookingsContextValue,
} from './BookingsContext';
import { EMPTY_JOBS_CONTEXT_VALUE, type JobsContextValue } from './JobsContext';
import {
  EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE,
  type InboxNotificationsContextValue,
} from './InboxNotificationsContext';

export interface AuthenticatedDomainsBridgeProps {
  onBookingsChange: (next: BookingsContextValue) => void;
  onJobsChange: (next: JobsContextValue) => void;
  onInboxChange: (next: InboxNotificationsContextValue) => void;
}

/**
 * Dynamically loaded ONLY when `firebaseUser != null` so anonymous public landing visitors
 * never download Bookings, JobPosts, LeadAlerts, Notifications, Chat, or Disputes hooks.
 */
export const AuthenticatedDomainsBridge: React.FC<AuthenticatedDomainsBridgeProps> = memo(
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
      myProposalsByJobId,
      jobActionError,
      clearJobActionError,
      createJobPost,
      cancelJobPost,
      submitJobProposal,
      withdrawJobProposal,
      rejectJobProposal,
      acceptProposalAndCreateBooking,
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
    } = useConversations(firebaseUser, authReady, isVerified);

    const { disputes, openDisputesCount, openDispute } = useDisputes(
      firebaseUser,
      authReady,
      isVerified,
      lang
    );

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
      openDispute,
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
      openDispute,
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
        openDispute: ((...args) =>
          inboxActionsRef.current.openDispute(
            ...args
          )) as InboxNotificationsContextValue['openDispute'],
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
        disputes,
        openDisputesCount,
        ...stableInboxActions,
      }),
      [
        notifications,
        unreadNotificationCount,
        notificationPreferences,
        conversationsByBookingId,
        unreadConversationsCount,
        disputes,
        openDisputesCount,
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
