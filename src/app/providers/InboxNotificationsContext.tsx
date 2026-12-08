import { createContext, use, useContext } from 'react';
import type { useNotifications } from '../../hooks/useNotifications.ts';
import type { useConversations } from '../../hooks/useConversations.ts';
import type { useDisputes } from '../../hooks/useDisputes.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface InboxNotificationsContextValue {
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
  disputes: ReturnType<typeof useDisputes>['disputes'];
  openDisputesCount: number;
  openDispute: ReturnType<typeof useDisputes>['openDispute'];
}

export const InboxNotificationsContext = createContext<InboxNotificationsContextValue | null>(null);

const defaultOpenDisputeNoop = Object.assign(async () => '', {
  __isDefaultNoop: true,
}) as unknown as InboxNotificationsContextValue['openDispute'];

export const EMPTY_INBOX_NOTIFICATIONS_CONTEXT_VALUE: InboxNotificationsContextValue = {
  notifications: [],
  unreadNotificationCount: 0,
  notificationPreferences: {
    uid: '',
    inAppEnabled: true,
    emailEnabled: true,
    smsWhatsAppEnabled: true,
    bookingUpdates: true,
    quotationUpdates: true,
    chatMessages: true,
    marketingUpdates: false,
  },
  markNotificationRead: async () => {},
  markAllNotificationsRead: async () => {},
  deleteNotification: async () => {},
  saveNotificationPreferences: async () => {},
  conversationsByBookingId: {},
  unreadConversationsCount: 0,
  markConversationRead: async () => {},
  updateConversationOnMessage: async () => {},
  sendChatMessageAtomic: async () => {},
  toggleBlockConversation: async () => {},
  submitChatReport: async () => {},
  disputes: [],
  openDisputesCount: 0,
  openDispute: defaultOpenDisputeNoop,
};

export function useInboxNotifications(): InboxNotificationsContextValue {
  const focused = useContext(InboxNotificationsContext);
  if (focused) return focused;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      notifications: legacy.notifications,
      unreadNotificationCount: legacy.unreadNotificationCount,
      notificationPreferences: legacy.notificationPreferences,
      markNotificationRead: legacy.markNotificationRead,
      markAllNotificationsRead: legacy.markAllNotificationsRead,
      deleteNotification: legacy.deleteNotification,
      saveNotificationPreferences: legacy.saveNotificationPreferences,
      conversationsByBookingId: legacy.conversationsByBookingId,
      unreadConversationsCount: legacy.unreadConversationsCount,
      markConversationRead: legacy.markConversationRead,
      updateConversationOnMessage: legacy.updateConversationOnMessage,
      sendChatMessageAtomic: legacy.sendChatMessageAtomic,
      toggleBlockConversation: legacy.toggleBlockConversation,
      submitChatReport: legacy.submitChatReport,
      disputes: legacy.disputes,
      openDisputesCount: legacy.openDisputesCount,
      openDispute: legacy.openDispute,
    };
  }
  throw new Error('useInboxNotifications must be used inside MarketplaceProvider');
}
