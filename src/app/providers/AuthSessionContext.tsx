import { createContext, use, useContext } from 'react';
import type { User } from 'firebase/auth';
import type { UserProfileRecord, UserRole } from '../../utils/marketplace.ts';
import type { useMarketplaceAuth } from '../../hooks/useMarketplaceAuth.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface AuthSessionContextValue {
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
  canExplore: boolean;
  hasAdminAccess: boolean;
  isCheckingAdmin: boolean;
  hydrateUserProfile: (profile: UserProfileRecord) => void;
  refreshVerificationStatus: () => Promise<boolean>;
  signInWithGoogle: () => Promise<unknown>;
  signOutUser: () => Promise<void>;
  deleteAccount: (password?: string) => Promise<void>;
  handleSaveProfile: ReturnType<typeof useMarketplaceAuth>['handleSaveProfile'];
  saveFullProviderCard: ReturnType<typeof useMarketplaceAuth>['saveFullProviderCard'];
}

export const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export const INITIAL_AUTH_SESSION_VALUE: AuthSessionContextValue = {
  firebaseUser: null,
  authReady: false,
  profileLoaded: false,
  isVerified: false,
  mustVerifyEmail: false,
  userProfile: null,
  signupRoleIntent: null,
  setSignupRoleIntent: () => {},
  effectiveRole: null,
  isPureProvider: false,
  canExplore: true,
  hasAdminAccess: false,
  isCheckingAdmin: true,
  hydrateUserProfile: () => {},
  refreshVerificationStatus: async () => false,
  signInWithGoogle: async () => null,
  signOutUser: async () => {},
  deleteAccount: async () => {},
  handleSaveProfile: (async () => {}) as unknown as AuthSessionContextValue['handleSaveProfile'],
  saveFullProviderCard: (async () => {}) as unknown as AuthSessionContextValue['saveFullProviderCard'],
};

export function useAuthSession(): AuthSessionContextValue {
  const ctx = useContext(AuthSessionContext);
  if (ctx) return ctx;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      firebaseUser: legacy.firebaseUser,
      authReady: legacy.authReady,
      profileLoaded: legacy.profileLoaded,
      isVerified: legacy.isVerified,
      mustVerifyEmail: legacy.mustVerifyEmail,
      userProfile: legacy.userProfile,
      signupRoleIntent: legacy.signupRoleIntent,
      setSignupRoleIntent: legacy.setSignupRoleIntent,
      effectiveRole: legacy.effectiveRole,
      isPureProvider: legacy.isPureProvider,
      canExplore: legacy.canExplore,
      hasAdminAccess: legacy.hasAdminAccess,
      isCheckingAdmin: legacy.isCheckingAdmin,
      hydrateUserProfile: () => {},
      refreshVerificationStatus: legacy.refreshVerificationStatus,
      signInWithGoogle: legacy.signInWithGoogle,
      signOutUser: legacy.signOutUser,
      deleteAccount: legacy.deleteAccount,
      handleSaveProfile: legacy.handleSaveProfile,
      saveFullProviderCard: legacy.saveFullProviderCard,
    };
  }
  throw new Error('useAuthSession must be used inside MarketplaceProvider');
}
