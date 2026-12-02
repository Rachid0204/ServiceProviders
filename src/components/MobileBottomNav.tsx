import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Home,
  Compass,
  ClipboardList,
  Briefcase,
  Wrench,
  Calendar,
  User as UserIcon,
} from 'lucide-react';
import { useMarketplace } from '../app/providers/MarketplaceContext';
import { ROUTE_PATHS } from '../app/routePaths';
import { uiText } from '../i18n/uiCopy';
import { resolveActiveWorkspaceMode } from '../utils/uxHelpers';

/**
 * Sticky 4-icon mobile bottom navigation bar (< 768px) replacing top-bar links:
 * - Client mode: Accueil, Explorer, Demandes, Profil
 * - Maâlem mode: Offres, Missions, Agenda, Profil
 */
export const MobileBottomNav: React.FC = () => {
  const {
    isAr,
    firebaseUser,
    effectiveRole,
    activeWorkspaceMode,
    clientActiveCount,
    providerPendingCount,
    openJobsCount,
  } = useMarketplace();
  const location = useLocation();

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

  const items = isProviderMode
    ? [
        {
          id: 'offers',
          to: ROUTE_PATHS.PROVIDER_DASHBOARD,
          label: copy.mobileNavJobs,
          Icon: Briefcase,
          badge: openJobsCount,
          active:
            location.pathname === ROUTE_PATHS.PROVIDER_DASHBOARD ||
            location.pathname === ROUTE_PATHS.PROVIDER_JOBS,
        },
        {
          id: 'missions',
          to: ROUTE_PATHS.PROVIDER_MISSIONS,
          label: copy.mobileNavMissions,
          Icon: Wrench,
          badge: providerPendingCount,
          active: location.pathname === ROUTE_PATHS.PROVIDER_MISSIONS,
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
          id: 'profile',
          to: ROUTE_PATHS.CUSTOMER_PROFILE,
          label: copy.mobileNavProfile,
          Icon: UserIcon,
          badge: 0,
          active:
            location.pathname === ROUTE_PATHS.CUSTOMER_PROFILE ||
            location.pathname === ROUTE_PATHS.CUSTOMER_ALT_PROFILE ||
            location.pathname === ROUTE_PATHS.PROVIDER_CARD ||
            location.pathname === ROUTE_PATHS.PROVIDER_SERVICES ||
            location.pathname === ROUTE_PATHS.PROVIDER_VERIFICATION ||
            location.pathname === ROUTE_PATHS.PROVIDER_EARNINGS,
        },
      ]
    : [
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

  return (
    <nav
      aria-label={copy.mobileNavAria}
      data-testid="mobile-bottom-nav"
      data-mode={resolvedMode}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-xs border-t border-slate-200"
    >
      <div className="grid grid-cols-4 h-full max-w-lg mx-auto">
        {items.map(({ id, to, label, Icon, badge, active }) => (
          <NavLink
            key={id}
            to={to}
            data-testid={`mobile-nav-${id}`}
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
        ))}
      </div>
    </nav>
  );
};
