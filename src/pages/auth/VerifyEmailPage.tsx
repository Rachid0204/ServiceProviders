import React from 'react';
import { Navigate } from 'react-router-dom';
import { VerifyEmailView } from '../../components/VerifyEmailView.tsx';
import {
  useAuthSession,
  useLocale,
  useWorkspaceNav,
} from '../../app/providers/MarketplaceContext.tsx';
import { ROUTE_PATHS } from '../../app/routePaths.ts';
import { getDefaultDashboardForRole } from '../../utils/authHelpers.ts';

export const VerifyEmailPage: React.FC = () => {
  const { lang } = useLocale();
  const {
    firebaseUser,
    isVerified,
    userProfile,
    signupRoleIntent,
    refreshVerificationStatus,
    signOutUser,
  } = useAuthSession();
  const { handleEmailVerifiedRedirect } = useWorkspaceNav();

  if (!firebaseUser) {
    return <Navigate to={ROUTE_PATHS.LOGIN} replace />;
  }

  if (isVerified) {
    const target = getDefaultDashboardForRole(userProfile?.role, signupRoleIntent);
    return (
      <Navigate
        to={target === 'provider' ? ROUTE_PATHS.PROVIDER_DASHBOARD : ROUTE_PATHS.CUSTOMER_DASHBOARD}
        replace
      />
    );
  }

  return (
    <VerifyEmailView
      lang={lang}
      firebaseUser={firebaseUser}
      roleIntent={signupRoleIntent}
      onRefreshVerification={refreshVerificationStatus}
      onVerified={handleEmailVerifiedRedirect}
      onSignOut={signOutUser}
    />
  );
};
