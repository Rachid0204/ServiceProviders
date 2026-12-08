import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Compass,
  ClipboardList,
  Briefcase,
  IdCard,
  Calendar,
  User as UserIcon,
  Plus,
  Wallet,
} from 'lucide-react';
import {
  useAuthSession,
  useBookingsDomain,
  useJobsDomain,
  useLocale,
  useModalsState,
  useWorkspaceNav,
} from '../app/providers/MarketplaceContext.tsx';
import { ROUTE_PATHS } from '../app/routePaths.ts';
import { uiText } from '../i18n/uiCopy.ts';
import { resolveActiveWorkspaceMode } from '../utils/uxHelpers.ts';

/**
 * Sticky mobile bottom navigation bar (< 768px) replacing top-bar links:
 * - Client mode: Accueil, Explorer, + Besoin (primary action), Demandes, Profil
 * - Maâlem mode: Offres, Agenda, Ma Fiche, Portefeuille (account settings remain in top-right avatar menu)
 */
export const MobileBottomNav: React.FC = () => {
  const { isAr } = useLocale();
  const { firebaseUser, isVerified, effectiveRole } = useAuthSession();
  const { activeWorkspaceMode } = useWorkspaceNav();
  const { clientActiveCount, providerPendingCount } = useBookingsDomain();
  const { openJobsCount } = useJobsDomain();
  const { setIsPostJobModalOpen } = useModalsState();
  const location = useLocation();
  const navigate = useNavigate();

  const copy = uiText(isAr).ux;
  const resolvedMode =
    firebaseUser &&
    (activeWorkspaceMode ??
      resolveActiveWorkspaceMode({
        effectiveRole,
        preferredMode: null,
        pathname: location.pathname,
      })) === 'provider'
      ? 'provider'
      : 'client';
  const isProviderMode = resolvedMode === 'provider';

  const handleMobilePostNeed = () => {
    if (!firebaseUser) {
      navigate(ROUTE_PATHS.LOGIN);
      return;
    }
    if (!isVerified) {
      navigate(ROUTE_PATHS.VERIFY_EMAIL);
      return;
    }
    setIsPostJobModalOpen(true);
  };

  const providerItems = [
    {
      id: 'offers',
      to: ROUTE_PATHS.PROVIDER_DASHBOARD,
      label: copy.mobileNavJobs,
      Icon: Briefcase,
      badge: openJobsCount + providerPendingCount,
      active:
        location.pathname === ROUTE_PATHS.PROVIDER_ROOT ||
        location.pathname === ROUTE_PATHS.PROVIDER_DASHBOARD ||
        location.pathname === ROUTE_PATHS.PROVIDER_JOBS ||
        location.pathname === ROUTE_PATHS.PROVIDER_MISSIONS,
    },
    {
      id: 'agenda',
      to: ROUTE_PATHS.PROVIDER_CALENDAR,
      label: copy.mobileNavAgenda,
      Icon: Calendar,
      badge: 0,
      active: location.pathname === ROUTE_PATHS.PROVIDER_CALENDAR,
    },
    {
      id: 'card',
      to: ROUTE_PATHS.PROVIDER_CARD,
      label: copy.mobileNavCard,
      Icon: IdCard,
      badge: 0,
      active:
        location.pathname === ROUTE_PATHS.PROVIDER_CARD ||
        location.pathname === ROUTE_PATHS.PROVIDER_SERVICES ||
        location.pathname === ROUTE_PATHS.PROVIDER_VERIFICATION,
    },
    {
      id: 'wallet',
      to: ROUTE_PATHS.PROVIDER_WALLET,
      label: copy.mobileNavWallet,
      Icon: Wallet,
      badge: 0,
      active:
        location.pathname === ROUTE_PATHS.PROVIDER_EARNINGS ||
        location.pathname === ROUTE_PATHS.PROVIDER_WALLET,
    },
  ];

  const clientStartItems = [
    {
      id: 'home',
      to: ROUTE_PATHS.HOME,
      label: copy.mobileNavHome,
      Icon: Home,
      badge: 0,
      active: location.pathname === ROUTE_PATHS.HOME,
    },
    {
      id: 'explore',
      to: ROUTE_PATHS.SERVICES,
      label: copy.mobileNavExplore,
      Icon: Compass,
      badge: 0,
      active:
        location.pathname.startsWith(ROUTE_PATHS.SERVICES) ||
        location.pathname.startsWith('/providers/'),
    },
  ];

  const clientEndItems = [
    {
      id: 'requests',
      to: ROUTE_PATHS.CUSTOMER_DASHBOARD,
      label: copy.mobileNavRequests,
      Icon: ClipboardList,
      badge: firebaseUser ? clientActiveCount : 0,
      active:
        location.pathname === ROUTE_PATHS.CUSTOMER_DASHBOARD ||
        location.pathname === ROUTE_PATHS.CUSTOMER_REQUESTS,
    },
    {
      id: 'profile',
      to: firebaseUser ? ROUTE_PATHS.CUSTOMER_PROFILE : ROUTE_PATHS.LOGIN,
      label: copy.mobileNavProfile,
      Icon: UserIcon,
      badge: 0,
      active:
        location.pathname === ROUTE_PATHS.CUSTOMER_PROFILE ||
        location.pathname === ROUTE_PATHS.CUSTOMER_ALT_PROFILE ||
        location.pathname === ROUTE_PATHS.LOGIN ||
        location.pathname === ROUTE_PATHS.REGISTER,
    },
  ];

  const renderNavItem = ({
    id,
    to,
    label,
    Icon,
    badge,
    active,
  }: {
    id: string;
    to: string;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge: number;
    active: boolean;
  }) => (
    <NavLink
      key={id}
      to={to}
      data-testid={`mobile-nav-${id}`}
      data-active={active ? 'true' : 'false'}
      aria-current={active ? 'page' : undefined}
      className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors whitespace-nowrap ${
        active ? 'text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
      }`}
    >
      <span className="relative inline-flex items-center justify-center">
        <Icon className="w-5 h-5" />
        {badge > 0 && (
          <span className="absolute -top-1.5 -end-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </span>
      <span className="truncate max-w-full px-1">{label}</span>
    </NavLink>
  );

  return (
    <nav
      aria-label={copy.mobileNavAria}
      data-testid="mobile-bottom-nav"
      data-mode={resolvedMode}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-xs border-t border-slate-200"
    >
      {isProviderMode ? (
        <div className="grid grid-cols-4 h-full max-w-lg mx-auto">
          {providerItems.map(renderNavItem)}
        </div>
      ) : (
        <div className="grid grid-cols-5 h-full max-w-lg mx-auto">
          {clientStartItems.map(renderNavItem)}
          <button
            type="button"
            onClick={handleMobilePostNeed}
            data-testid="mobile-nav-post-need"
            aria-label={copy.mobileNavPostNeed}
            className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-700 text-white shadow-xs">
              <Plus className="w-4 h-4" />
            </span>
            <span className="truncate max-w-full px-0.5">{copy.mobileNavPostNeed}</span>
          </button>
          {clientEndItems.map(renderNavItem)}
        </div>
      )}
    </nav>
  );
};
