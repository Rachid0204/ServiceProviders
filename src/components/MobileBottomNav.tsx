import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Compass,
  CalendarClock,
  Briefcase,
  Wrench,
  MessageSquare,
  User as UserIcon,
} from 'lucide-react';
import { useMarketplace } from '../app/providers/MarketplaceContext';
import { ROUTE_PATHS } from '../app/routePaths';
import { uiText } from '../i18n/uiCopy';

/**
 * Compact 56px thumb-zone bottom navigation bar for authenticated mobile users.
 * Keeps total fixed mobile chrome strictly under the 15% sticky height cap.
 */
export const MobileBottomNav: React.FC = () => {
  const {
    isAr,
    firebaseUser,
    isVerified,
    isPureProvider,
    clientActiveCount,
    providerPendingCount,
    openJobsCount,
    unreadConversationsCount,
  } = useMarketplace();
  const location = useLocation();

  if (!firebaseUser || !isVerified) {
    return null;
  }

  const copy = uiText(isAr).ux;

  const items = isPureProvider
    ? [
        {
          to: ROUTE_PATHS.PROVIDER_DASHBOARD,
          label: copy.mobileNavJobs,
          Icon: Briefcase,
          badge: openJobsCount,
          active:
            location.pathname === ROUTE_PATHS.PROVIDER_DASHBOARD ||
            location.pathname === ROUTE_PATHS.PROVIDER_JOBS,
        },
        {
          to: ROUTE_PATHS.PROVIDER_MISSIONS,
          label: copy.mobileNavMissions,
          Icon: Wrench,
          badge: providerPendingCount,
          active: location.pathname === ROUTE_PATHS.PROVIDER_MISSIONS,
        },
        {
          to: ROUTE_PATHS.MESSAGES,
          label: copy.mobileNavMessages,
          Icon: MessageSquare,
          badge: unreadConversationsCount,
          active: location.pathname.startsWith(ROUTE_PATHS.MESSAGES),
        },
        {
          to: ROUTE_PATHS.CUSTOMER_PROFILE,
          label: copy.mobileNavProfile,
          Icon: UserIcon,
          badge: 0,
          active:
            location.pathname === ROUTE_PATHS.CUSTOMER_PROFILE ||
            location.pathname === ROUTE_PATHS.CUSTOMER_ALT_PROFILE,
        },
      ]
    : [
        {
          to: ROUTE_PATHS.SERVICES,
          label: copy.mobileNavExplore,
          Icon: Compass,
          badge: 0,
          active:
            location.pathname === ROUTE_PATHS.HOME ||
            location.pathname.startsWith(ROUTE_PATHS.SERVICES),
        },
        {
          to: ROUTE_PATHS.CUSTOMER_DASHBOARD,
          label: copy.mobileNavBookings,
          Icon: CalendarClock,
          badge: clientActiveCount,
          active:
            location.pathname === ROUTE_PATHS.CUSTOMER_DASHBOARD ||
            location.pathname === ROUTE_PATHS.CUSTOMER_REQUESTS,
        },
        {
          to: ROUTE_PATHS.MESSAGES,
          label: copy.mobileNavMessages,
          Icon: MessageSquare,
          badge: unreadConversationsCount,
          active: location.pathname.startsWith(ROUTE_PATHS.MESSAGES),
        },
        {
          to: ROUTE_PATHS.CUSTOMER_PROFILE,
          label: copy.mobileNavProfile,
          Icon: UserIcon,
          badge: 0,
          active:
            location.pathname === ROUTE_PATHS.CUSTOMER_PROFILE ||
            location.pathname === ROUTE_PATHS.CUSTOMER_ALT_PROFILE,
        },
      ];

  return (
    <nav
      aria-label={copy.mobileNavAria}
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-xs border-t border-slate-200"
    >
      <div className="grid grid-cols-4 h-full max-w-lg mx-auto">
        {items.map(({ to, label, Icon, badge, active }) => (
          <NavLink
            key={to}
            to={to}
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
