import React from 'react';
import { UserProfile, type UserProfileProps } from '../profile/UserProfile';

type ProfileSettingsViewProps = Omit<
  UserProfileProps,
  | 'ownProvider'
  | 'allProviders'
  | 'bookings'
  | 'onSaveFullProviderCard'
  | 'onExploreServices'
  | 'onOpenBookingDetail'
  | 'onOpenBookingChat'
  | 'onOpenBookingReschedule'
  | 'onOpenBookingCancel'
  | 'onOpenBookingReview'
  | 'onRebookProvider'
> &
  Partial<
    Pick<
      UserProfileProps,
      | 'ownProvider'
      | 'allProviders'
      | 'bookings'
      | 'onSaveFullProviderCard'
      | 'onExploreServices'
      | 'onOpenBookingDetail'
      | 'onOpenBookingChat'
      | 'onOpenBookingReschedule'
      | 'onOpenBookingCancel'
      | 'onOpenBookingReview'
      | 'onRebookProvider'
    >
  >;

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  ownProvider = null,
  allProviders = [],
  bookings = [],
  onSaveFullProviderCard = async () => {},
  onExploreServices = () => {},
  onOpenBookingDetail = () => {},
  onOpenBookingChat = () => {},
  onOpenBookingReschedule = () => {},
  onOpenBookingCancel = () => {},
  onOpenBookingReview = () => {},
  onRebookProvider = () => {},
  ...rest
}) => (
  <UserProfile
    {...rest}
    ownProvider={ownProvider}
    allProviders={allProviders}
    bookings={bookings}
    onSaveFullProviderCard={onSaveFullProviderCard}
    onExploreServices={onExploreServices}
    onOpenBookingDetail={onOpenBookingDetail}
    onOpenBookingChat={onOpenBookingChat}
    onOpenBookingReschedule={onOpenBookingReschedule}
    onOpenBookingCancel={onOpenBookingCancel}
    onOpenBookingReview={onOpenBookingReview}
    onRebookProvider={onRebookProvider}
  />
);

