import { interpolateCopy, uiText } from '../i18n/uiCopy.ts';
import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Globe,
  ChevronDown,
  LayoutDashboard,
  User as UserIcon,
  ShieldCheck,
  LogOut,
  LogIn,
  Plus,
  Briefcase,
  Bell,
  MessageSquare,
  CheckCheck,
  Scale,
  Calendar,
  ArrowLeftRight,
} from 'lucide-react';
import {
  useAuthSession,
  useBookingsDomain,
  useInboxNotifications,
  useJobsDomain,
  useLocale,
  useModalsState,
  useWorkspaceNav,
} from '../app/providers/MarketplaceContext.tsx';
import { ROUTE_PATHS, getProviderTabFromPathname } from '../app/routePaths.ts';
import {
  resolveActiveWorkspaceMode,
  type ActiveWorkspaceMode,
} from '../utils/uxHelpers.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const NavbarInboxControls: React.FC = React.memo(() => {
  const { t, isAr } = useLocale();
  const {
    notifications,
    unreadNotificationCount,
    unreadConversationsCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useInboxNotifications();
  const location = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotifOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <>
      <Link
        to={ROUTE_PATHS.MESSAGES}
        aria-label={t.navMessages}
        className={`relative inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg transition-colors shrink-0 ${
          location.pathname.startsWith(ROUTE_PATHS.MESSAGES)
            ? 'bg-emerald-50 text-emerald-700'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <MessageSquare className="w-4 h-4" />
        {unreadConversationsCount > 0 && (
          <span className="absolute top-1 end-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
            {unreadConversationsCount > 9 ? '9+' : unreadConversationsCount}
          </span>
        )}
      </Link>

      <div ref={notifRef} className="relative">
        <button
          type="button"
          onClick={() => setNotifOpen((v) => !v)}
          aria-label={t.navNotifications}
          aria-expanded={notifOpen}
          aria-haspopup="menu"
          className={`relative inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg transition-colors shrink-0 cursor-pointer ${
            notifOpen || location.pathname === ROUTE_PATHS.NOTIFICATIONS
              ? 'bg-emerald-50 text-emerald-700'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Bell className="w-4 h-4" />
          {unreadNotificationCount > 0 && (
            <span className="absolute top-1 end-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
              {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
            </span>
          )}
        </button>

        {notifOpen && (
          <div
            role="menu"
            data-testid="navbar-notifications-dropdown"
            className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:end-0 sm:top-auto sm:mt-2 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50"
          >
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
              <span className="text-xs font-bold text-slate-900">
                {t.navNotifications}
                {unreadNotificationCount > 0 ? ` (${unreadNotificationCount})` : ''}
              </span>
              {unreadNotificationCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    void markAllNotificationsRead();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{t.notificationsMarkAllRead}</span>
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {t.notificationsEmpty}
                </div>
              ) : (
                notifications.slice(0, 5).map((notif) => (
                  <Link
                    key={notif.id}
                    to={notif.linkPath}
                    role="menuitem"
                    onClick={() => {
                      setNotifOpen(false);
                      if (!notif.isRead) void markNotificationRead(notif.id);
                    }}
                    className={`block px-4 py-3 hover:bg-slate-50 transition-colors ${
                      notif.isRead ? 'bg-white' : 'bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {isAr ? notif.titleAr : notif.titleFr}
                      </span>
                      {!notif.isRead && (
                        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                      {isAr ? notif.bodyAr : notif.bodyFr}
                    </p>
                  </Link>
                ))
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 text-center">
              <Link
                to={ROUTE_PATHS.NOTIFICATIONS}
                onClick={() => setNotifOpen(false)}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
              >
                {t.notificationsViewAll}
              </Link>
            </div>
          </div>
        )}
      </div>
    </>
  );
});
NavbarInboxControls.displayName = 'NavbarInboxControls';

export const Navbar: React.FC = () => {
  const { t, isAr, toggleLanguage } = useLocale();
  const {
    firebaseUser,
    isVerified,
    userProfile,
    effectiveRole,
    isPureProvider,
    canExplore,
    hasAdminAccess,
    signOutUser,
  } = useAuthSession();
  const { activeWorkspaceMode, switchWorkspaceMode } = useWorkspaceNav();
  const { clientActiveCount, providerPendingCount } = useBookingsDomain();
  const { openJobsCount } = useJobsDomain();
  const { setIsPostJobModalOpen } = useModalsState();

  const location = useLocation();
  const navigate = useNavigate();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isDoubleAccount = Boolean(firebaseUser && effectiveRole === 'both');
  const resolvedWorkspaceMode: ActiveWorkspaceMode =
    activeWorkspaceMode ??
    resolveActiveWorkspaceMode({
      effectiveRole,
      preferredMode: null,
      pathname: location.pathname,
    });
  const isProviderMode = Boolean(firebaseUser && resolvedWorkspaceMode === 'provider');
  const isClientMode = Boolean(firebaseUser && resolvedWorkspaceMode === 'client');

  const activeProviderTab = getProviderTabFromPathname(location.pathname);
  const isProviderRoute = location.pathname.startsWith(ROUTE_PATHS.PROVIDER_ROOT);
  const isOnProviderCalendar = location.pathname === ROUTE_PATHS.PROVIDER_CALENDAR;

  const displayName =
    userProfile?.fullName ||
    firebaseUser?.displayName ||
    firebaseUser?.email?.split('@')[0] ||
    (uiText(isAr).publicUi.monCompte);

  const firstName = displayName.split(' ')[0];
  const initials = getInitials(displayName);

  const activeModeLabel = isDoubleAccount
    ? isProviderMode
      ? uiText(isAr).ux.activeModeProviderBadge
      : uiText(isAr).ux.activeModeClientBadge
    : effectiveRole === 'provider'
    ? uiText(isAr).publicUi.maalem
    : uiText(isAr).common.client;

  const handleSwitchMode = (nextMode: ActiveWorkspaceMode) => {
    setDropdownOpen(false);
    if (switchWorkspaceMode) {
      switchWorkspaceMode(nextMode);
      return;
    }
    navigate(
      nextMode === 'provider' ? ROUTE_PATHS.PROVIDER_DASHBOARD : ROUTE_PATHS.CUSTOMER_DASHBOARD
    );
  };

  // Close menus on route change
  useEffect(() => {
    setDropdownOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSignOutClick = async () => {
    setIsSigningOut(true);
    try {
      await signOutUser();
      setDropdownOpen(false);
      navigate(ROUTE_PATHS.HOME, { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
      isActive ? 'text-emerald-700 font-semibold' : ''
    }`;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-1.5 sm:gap-5 px-2.5 sm:px-6 lg:px-8 h-16">
        {/* Zone 1: Brand Wordmark (routes Maâlem mode to /provider/dashboard, others to /) */}
        <Link
          to={isProviderMode ? ROUTE_PATHS.PROVIDER_DASHBOARD : ROUTE_PATHS.HOME}
          className="inline-flex items-center gap-1.5 sm:gap-2 text-[13px] sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap min-w-0"
        >
          <span className="w-7 h-7 rounded-lg bg-emerald-700 text-white inline-flex items-center justify-center text-xs font-extrabold shrink-0">
            M
          </span>
          <span className="truncate">{t.brandName}</span>
        </Link>

        {/* Zone 2: Single Active-Role Desktop Primary Navigation */}
        <nav
          aria-label={uiText(isAr).ux.primaryNavAria}
          className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-slate-600"
        >
          {!firebaseUser ? (
            <>
              <NavLink to={ROUTE_PATHS.SERVICES} className={navLinkClass}>
                {t.navProviders}
              </NavLink>
              <Link
                to={`${ROUTE_PATHS.HOME}#how-it-works`}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                {uiText(isAr).publicUi.commentCaMarche}
              </Link>
            </>
          ) : !isVerified ? (
            <Link
              to={ROUTE_PATHS.VERIFY_EMAIL}
              className="text-xs font-medium text-amber-700 hover:underline"
            >
              {uiText(isAr).publicUi.verificationEMailEnAttente}
            </Link>
          ) : isProviderMode ? (
            /* Active Maâlem Mode Navigation: 4 consolidated workspace destinations */
            <>
              <NavLink
                to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                className={() =>
                  `inline-flex items-center gap-1.5 min-h-[40px] hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                    isProviderRoute &&
                    (activeProviderTab === 'jobs' || activeProviderTab === 'missions')
                      ? 'text-emerald-700 font-semibold'
                      : ''
                  }`
                }
              >
                <span>{uiText(isAr).ux.providerTabOffers}</span>
                {openJobsCount + providerPendingCount > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    ({openJobsCount + providerPendingCount})
                  </span>
                )}
              </NavLink>
              <NavLink to={ROUTE_PATHS.PROVIDER_CALENDAR} className={navLinkClass}>
                {uiText(isAr).ux.providerTabAgenda}
              </NavLink>
              <NavLink
                to={ROUTE_PATHS.PROVIDER_CARD}
                className={() =>
                  `inline-flex items-center gap-1.5 min-h-[40px] hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                    isProviderRoute &&
                    (activeProviderTab === 'card' ||
                      activeProviderTab === 'services' ||
                      activeProviderTab === 'verification')
                      ? 'text-emerald-700 font-semibold'
                      : ''
                  }`
                }
              >
                {uiText(isAr).ux.providerTabMyCard}
              </NavLink>
              <NavLink
                to={ROUTE_PATHS.PROVIDER_EARNINGS}
                className={() =>
                  `inline-flex items-center gap-1.5 min-h-[40px] hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                    isProviderRoute && activeProviderTab === 'earnings'
                      ? 'text-emerald-700 font-semibold'
                      : ''
                  }`
                }
              >
                {uiText(isAr).ux.providerTabEarnings}
              </NavLink>
              {hasAdminAccess && (
                <NavLink to={ROUTE_PATHS.ADMIN_ROOT} className={navLinkClass}>
                  {t.navAdmin}
                </NavLink>
              )}
            </>
          ) : (
            /* Active Client Mode Navigation: Explorer les Maâlems & Mes Demandes */
            <>
              {canExplore && (
                <NavLink to={ROUTE_PATHS.SERVICES} className={navLinkClass}>
                  {uiText(isAr).common.explorerLesMaalems}
                </NavLink>
              )}
              <NavLink to={ROUTE_PATHS.CUSTOMER_DASHBOARD} className={navLinkClass}>
                <span>{uiText(isAr).ux.navMyRequests}</span>
                {clientActiveCount > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    ({clientActiveCount})
                  </span>
                )}
              </NavLink>
              {hasAdminAccess && (
                <NavLink to={ROUTE_PATHS.ADMIN_ROOT} className={navLinkClass}>
                  {t.navAdmin}
                </NavLink>
              )}
            </>
          )}
        </nav>

        {/* Zone 3: Single Role-Aware Primary CTA + Messages + Notifications + Language + Account Dropdown */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {firebaseUser && isVerified && isClientMode && (
            <button
              type="button"
              data-testid="navbar-primary-cta-client"
              onClick={() => setIsPostJobModalOpen(true)}
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{uiText(isAr).publicUi.publierUnBesoin}</span>
            </button>
          )}

          {firebaseUser && isVerified && isProviderMode && (
            <Link
              to={
                isOnProviderCalendar
                  ? ROUTE_PATHS.PROVIDER_DASHBOARD
                  : ROUTE_PATHS.PROVIDER_CALENDAR
              }
              data-testid="navbar-primary-cta-provider"
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              {isOnProviderCalendar ? (
                <Briefcase className="w-3.5 h-3.5" />
              ) : (
                <Calendar className="w-3.5 h-3.5" />
              )}
              <span>
                {isOnProviderCalendar
                  ? uiText(isAr).ux.providerPrimaryCtaOffers
                  : uiText(isAr).ux.providerPrimaryCtaCalendar}
              </span>
            </Link>
          )}

          {firebaseUser && isVerified && <NavbarInboxControls />}

          <PWAInstallButton />

          <button
            type="button"
            onClick={toggleLanguage}
            aria-label={interpolateCopy(uiText(isAr).ux.switchLangAria, {
              v0: t.langSwitchLabel,
            })}
            className="inline-flex items-center gap-1 sm:gap-1.5 min-h-[38px] sm:min-h-[40px] px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>{t.langSwitchLabel}</span>
          </button>

          {!firebaseUser ? (
            <>
              <Link
                to={ROUTE_PATHS.LOGIN}
                className="inline-flex items-center gap-1 sm:gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-emerald-700 shrink-0 rtl:-scale-x-100" />
                <span>{uiText(isAr).common.connexion}</span>
              </Link>
              <Link
                to={`${ROUTE_PATHS.REGISTER}?role=provider`}
                className="hidden md:inline-flex items-center min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                {uiText(isAr).publicUi.devenirMaalem}
              </Link>
            </>
          ) : (
            <div ref={dropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setDropdownOpen((v) => !v)}
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 min-h-[40px] ps-1.5 pe-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span className="w-7 h-7 rounded-md bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-slate-900 max-w-[110px] truncate">
                  {firstName}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dropdownOpen && (
                <div
                  role="menu"
                  className="absolute end-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg py-2 z-50"
                >
                  <div className="px-4 py-2.5 border-b border-slate-100 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {displayName}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                        {hasAdminAccess ? t.navAdmin : activeModeLabel}
                      </span>
                    </div>
                    {firebaseUser.email && (
                      <div className="text-xs text-slate-500 truncate" dir="ltr">
                        {firebaseUser.email}
                      </div>
                    )}
                    {userProfile?.verifiedBadge && (
                      <div className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.verifiedCinLabel}</span>
                      </div>
                    )}
                  </div>

                  {isVerified && isDoubleAccount && (
                    <div className="px-2.5 py-2 border-b border-slate-100">
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="workspace-mode-switcher"
                        onClick={() => handleSwitchMode(isProviderMode ? 'client' : 'provider')}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg text-start text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <ArrowLeftRight className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>
                            {isProviderMode
                              ? uiText(isAr).ux.switchToClientMode
                              : uiText(isAr).ux.switchToProviderMode}
                          </span>
                        </span>
                        {!isProviderMode && providerPendingCount > 0 && (
                          <span className="text-xs font-bold text-amber-800 tabular-nums">
                            ({providerPendingCount})
                          </span>
                        )}
                        {isProviderMode && clientActiveCount > 0 && (
                          <span className="text-xs font-bold text-emerald-800 tabular-nums">
                            ({clientActiveCount})
                          </span>
                        )}
                      </button>
                    </div>
                  )}

                  {isVerified && (
                    <div className="py-1.5">
                      {isClientMode && (
                        <Link
                          to={ROUTE_PATHS.CUSTOMER_DASHBOARD}
                          role="menuitem"
                          className="w-full px-4 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between gap-2"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <LayoutDashboard className="w-4 h-4 text-emerald-700" />
                            <span>{uiText(isAr).ux.navMyRequests}</span>
                          </span>
                          {clientActiveCount > 0 && (
                            <span className="text-xs font-bold text-emerald-700 tabular-nums">
                              {clientActiveCount}
                            </span>
                          )}
                        </Link>
                      )}

                      {isProviderMode && (
                        <Link
                          to={ROUTE_PATHS.PROVIDER_CALENDAR}
                          role="menuitem"
                          className="w-full px-4 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2.5"
                        >
                          <Calendar className="w-4 h-4 text-emerald-700" />
                          <span>{uiText(isAr).ux.providerPrimaryCtaCalendar}</span>
                        </Link>
                      )}

                      <Link
                        to={ROUTE_PATHS.CUSTOMER_PROFILE}
                        role="menuitem"
                        className="w-full px-4 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2.5"
                      >
                        <UserIcon className="w-4 h-4 text-slate-500" />
                        <span>
                          {isPureProvider
                            ? uiText(isAr).publicUi.parametresCompteDouble
                            : uiText(isAr).publicUi.monProfilSecurite}
                        </span>
                      </Link>

                      <Link
                        to={ROUTE_PATHS.DISPUTES}
                        role="menuitem"
                        className="w-full px-4 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2.5"
                      >
                        <Scale className="w-4 h-4 text-amber-600" />
                        <span>{t.navDisputes}</span>
                      </Link>

                      {hasAdminAccess && (
                        <Link
                          to={ROUTE_PATHS.ADMIN_ROOT}
                          role="menuitem"
                          data-testid="navbar-dropdown-admin-link"
                          className="w-full px-4 py-2 text-start text-xs font-medium text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5"
                        >
                          <ShieldCheck className="w-4 h-4 text-emerald-700" />
                          <span>{t.navAdmin}</span>
                        </Link>
                      )}
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-slate-100">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSigningOut}
                      onClick={() => {
                        void handleSignOutClick();
                      }}
                      className="w-full px-4 py-2 text-start text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 disabled:opacity-60 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 rtl:-scale-x-100" />
                      <span>{t.signOutBtn}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </header>
  );
};
