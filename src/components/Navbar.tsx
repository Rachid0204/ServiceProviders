import { uiText } from '../i18n/uiCopy';
import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Globe,
  Menu,
  X,
  ChevronDown,
  LayoutDashboard,
  Wrench,
  User as UserIcon,
  ShieldCheck,
  LogOut,
  LogIn,
  Compass,
  Plus,
  Briefcase,
  IdCard,
  Wallet,
  Bell,
  MessageSquare,
  CheckCheck,
  Scale,
} from 'lucide-react';
import { useMarketplace } from '../app/providers/MarketplaceContext';
import { ROUTE_PATHS, getProviderTabFromPathname } from '../app/routePaths';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const Navbar: React.FC = () => {
  const {
    lang,
    t,
    isAr,
    firebaseUser,
    isVerified,
    userProfile,
    effectiveRole,
    isPureProvider,
    canExplore,
    hasAdminAccess,
    clientActiveCount,
    providerPendingCount,
    openJobsCount,
    notifications,
    unreadNotificationCount,
    unreadConversationsCount,
    markNotificationRead,
    markAllNotificationsRead,
    toggleLanguage,
    setAuthModalIntent,
    setIsPostJobModalOpen,
    signOutUser,
  } = useMarketplace();

  const location = useLocation();
  const navigate = useNavigate();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const isDoubleAccount = Boolean(firebaseUser && effectiveRole === 'both');
  const isClientCapable = Boolean(
    firebaseUser && (!effectiveRole || effectiveRole === 'client' || effectiveRole === 'both')
  );
  const isProviderCapable = Boolean(
    firebaseUser && (effectiveRole === 'provider' || effectiveRole === 'both')
  );

  const activeProviderTab = getProviderTabFromPathname(location.pathname);
  const isProviderRoute = location.pathname.startsWith(ROUTE_PATHS.PROVIDER_ROOT);

  const displayName =
    userProfile?.fullName ||
    firebaseUser?.displayName ||
    firebaseUser?.email?.split('@')[0] ||
    (uiText(isAr).publicUi.monCompte);

  const firstName = displayName.split(' ')[0];
  const initials = getInitials(displayName);

  const roleBadgeLabel =
    effectiveRole === 'both'
      ? uiText(isAr).publicUi.clientMaalem
      : effectiveRole === 'provider'
      ? uiText(isAr).publicUi.maalem
      : uiText(isAr).common.client;

  // Close menus on route change
  useEffect(() => {
    setDropdownOpen(false);
    setNotifOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setNotifOpen(false);
        setMobileMenuOpen(false);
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
      setMobileMenuOpen(false);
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
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-5 px-3 sm:px-6 lg:px-8 h-16">
        {/* Zone 1: Brand Wordmark (routes pure Maâlem to /provider/dashboard, others to /) */}
        <Link
          to={isPureProvider ? ROUTE_PATHS.PROVIDER_DASHBOARD : ROUTE_PATHS.HOME}
          className="inline-flex items-center gap-2 text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          <span className="w-7 h-7 rounded-lg bg-emerald-700 text-white inline-flex items-center justify-center text-xs font-extrabold">
            M
          </span>
          <span>{t.brandName}</span>
        </Link>

        {/* Zone 2: Strict Role-Aware Desktop Primary Navigation */}
        <nav
          aria-label="Primary Navigation"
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
          ) : isPureProvider ? (
            /* Pure Maâlem Navigation: 4 streamlined core destinations (+ Admin if granted) */
            <>
              <NavLink
                to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                className={() =>
                  `inline-flex items-center gap-1.5 min-h-[40px] hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                    isProviderRoute &&
                    (activeProviderTab === 'jobs' ||
                      activeProviderTab === 'services' ||
                      activeProviderTab === 'calendar' ||
                      activeProviderTab === 'verification')
                      ? 'text-emerald-700 font-semibold'
                      : ''
                  }`
                }
              >
                <span>{uiText(isAr).publicUi.offresClients}</span>
                {openJobsCount > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    ({openJobsCount})
                  </span>
                )}
              </NavLink>
              <NavLink to={ROUTE_PATHS.PROVIDER_MISSIONS} className={navLinkClass}>
                <span>{uiText(isAr).publicUi.mesMissions}</span>
                {providerPendingCount > 0 && (
                  <span className="text-xs font-semibold text-amber-700 tabular-nums">
                    ({providerPendingCount})
                  </span>
                )}
              </NavLink>
              <NavLink to={ROUTE_PATHS.PROVIDER_CARD} className={navLinkClass}>
                {uiText(isAr).publicUi.maFicheMaalem}
              </NavLink>
              <NavLink to={ROUTE_PATHS.PROVIDER_EARNINGS} className={navLinkClass}>
                {uiText(isAr).publicUi.revenus}
              </NavLink>
              {hasAdminAccess && (
                <NavLink to={ROUTE_PATHS.ADMIN_DASHBOARD} className={navLinkClass}>
                  {t.navAdmin}
                </NavLink>
              )}
            </>
          ) : (
            /* Client or Double Account ('both') Navigation */
            <>
              {canExplore && (
                <NavLink to={ROUTE_PATHS.SERVICES} className={navLinkClass}>
                  {uiText(isAr).common.explorerLesMaalems}
                </NavLink>
              )}
              {isClientCapable && (
                <NavLink to={ROUTE_PATHS.CUSTOMER_DASHBOARD} className={navLinkClass}>
                  <span>{uiText(isAr).publicUi.espaceClient}</span>
                  {clientActiveCount > 0 && (
                    <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                      ({clientActiveCount})
                    </span>
                  )}
                </NavLink>
              )}
              {isDoubleAccount && (
                <NavLink
                  to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                  className={() =>
                    `inline-flex items-center gap-1.5 min-h-[40px] hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                      isProviderRoute ? 'text-emerald-700 font-semibold' : ''
                    }`
                  }
                >
                  <span>{t.providerDashboardTab}</span>
                  {providerPendingCount > 0 && (
                    <span className="text-xs font-semibold text-amber-700 tabular-nums">
                      ({providerPendingCount})
                    </span>
                  )}
                </NavLink>
              )}
              {hasAdminAccess && (
                <NavLink to={ROUTE_PATHS.ADMIN_DASHBOARD} className={navLinkClass}>
                  {t.navAdmin}
                </NavLink>
              )}
            </>
          )}
        </nav>

        {/* Zone 3: Quick Action + Messages + Notification Bell + Language + Auth / Account Dropdown */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {firebaseUser && isVerified && isClientCapable && (
            <button
              type="button"
              onClick={() => setIsPostJobModalOpen(true)}
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{uiText(isAr).publicUi.publierUnBesoin}</span>
            </button>
          )}

          {firebaseUser && isVerified && (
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
                    className="absolute end-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50"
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
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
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
                            <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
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
          )}

          <button
            type="button"
            onClick={toggleLanguage}
            aria-label={`Switch language to ${t.langSwitchLabel}`}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{t.langSwitchLabel}</span>
          </button>

          {!firebaseUser ? (
            <>
              <Link
                to={ROUTE_PATHS.LOGIN}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-emerald-700" />
                <span>{uiText(isAr).common.connexion}</span>
              </Link>
              <Link
                to={`${ROUTE_PATHS.REGISTER}?role=provider`}
                className="hidden sm:inline-flex items-center min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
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
                  className="absolute end-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-2 z-50"
                >
                  <div className="px-4 py-2.5 border-b border-slate-100 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {displayName}
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
                        {roleBadgeLabel}
                      </span>
                    </div>
                    {firebaseUser.email && (
                      <div className="text-[11px] text-slate-500 truncate" dir="ltr">
                        {firebaseUser.email}
                      </div>
                    )}
                    {userProfile?.verifiedBadge && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.verifiedCinLabel}</span>
                      </div>
                    )}
                  </div>

                  {isVerified && isDoubleAccount && (
                    <div
                      data-testid="workspace-mode-switcher"
                      className="px-3 py-2.5 border-b border-slate-100 space-y-1.5"
                    >
                      <div className="text-[11px] font-semibold text-slate-500">
                        {uiText(isAr).ux.workspaceModeLabel}
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                        <Link
                          to={ROUTE_PATHS.CUSTOMER_DASHBOARD}
                          role="menuitem"
                          aria-current={!isProviderRoute ? 'page' : undefined}
                          className={`px-2 py-1.5 rounded-md text-center text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            !isProviderRoute
                              ? 'bg-white text-emerald-800 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {uiText(isAr).ux.switchToClientMode}
                        </Link>
                        <Link
                          to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                          role="menuitem"
                          aria-current={isProviderRoute ? 'page' : undefined}
                          className={`px-2 py-1.5 rounded-md text-center text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            isProviderRoute
                              ? 'bg-white text-emerald-800 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {uiText(isAr).ux.switchToProviderMode}
                        </Link>
                      </div>
                    </div>
                  )}

                  {isVerified && (
                    <div className="py-1.5">
                      {isClientCapable && (
                        <Link
                          to={ROUTE_PATHS.CUSTOMER_DASHBOARD}
                          role="menuitem"
                          className="w-full px-4 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between gap-2"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <LayoutDashboard className="w-4 h-4 text-emerald-700" />
                            <span>{uiText(isAr).publicUi.espaceClient}</span>
                          </span>
                          {clientActiveCount > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800 tabular-nums">
                              {clientActiveCount}
                            </span>
                          )}
                        </Link>
                      )}

                      {isProviderCapable && (
                        <Link
                          to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                          role="menuitem"
                          className="w-full px-4 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between gap-2"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <Wrench className="w-4 h-4 text-amber-700" />
                            <span>{t.providerDashboardTab}</span>
                          </span>
                          {providerPendingCount > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-900 tabular-nums">
                              {providerPendingCount}
                            </span>
                          )}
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
                          to={ROUTE_PATHS.ADMIN_DASHBOARD}
                          role="menuitem"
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
                      <LogOut className="w-4 h-4" />
                      <span>{t.signOutBtn}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? t.closeBtn : 'Menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Role-Aware Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 shadow-md">
          {!firebaseUser ? (
            <>
              <Link
                to={ROUTE_PATHS.SERVICES}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <Compass className="w-4 h-4 text-emerald-700" />
                <span>{t.navProviders}</span>
              </Link>
              <Link
                to={`${ROUTE_PATHS.HOME}#how-it-works`}
                className="block w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {uiText(isAr).publicUi.commentCaMarche}
              </Link>
              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalIntent('client');
                  }}
                  className="inline-flex items-center justify-center min-h-[44px] px-3 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  {uiText(isAr).common.connexion}
                </button>
                <Link
                  to={`${ROUTE_PATHS.REGISTER}?role=provider`}
                  className="inline-flex items-center justify-center min-h-[44px] px-3 py-2.5 text-center text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  {uiText(isAr).publicUi.devenirMaalem}
                </Link>
              </div>
            </>
          ) : isPureProvider ? (
            <>
              <Link
                to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <Briefcase className="w-4 h-4 text-emerald-700" />
                <span>{uiText(isAr).publicUi.offresClients2}</span>
              </Link>
              <Link
                to={ROUTE_PATHS.PROVIDER_MISSIONS}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <Wrench className="w-4 h-4 text-amber-700" />
                <span>{uiText(isAr).publicUi.mesMissions}</span>
              </Link>
              <Link
                to={ROUTE_PATHS.PROVIDER_CARD}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <IdCard className="w-4 h-4 text-emerald-700" />
                <span>{uiText(isAr).publicUi.maFicheMaalem}</span>
              </Link>
              <Link
                to={ROUTE_PATHS.PROVIDER_EARNINGS}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <Wallet className="w-4 h-4 text-slate-600" />
                <span>{uiText(isAr).publicUi.revenusRetraits}</span>
              </Link>
              <Link
                to={ROUTE_PATHS.MESSAGES}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-emerald-700" />
                  <span>{t.navMessages}</span>
                </span>
                {unreadConversationsCount > 0 && (
                  <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-100 text-emerald-800">
                    {unreadConversationsCount}
                  </span>
                )}
              </Link>
              <Link
                to={ROUTE_PATHS.NOTIFICATIONS}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Bell className="w-4 h-4 text-rose-600" />
                  <span>{t.navNotifications}</span>
                </span>
                {unreadNotificationCount > 0 && (
                  <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-rose-100 text-rose-800">
                    {unreadNotificationCount}
                  </span>
                )}
              </Link>
              <Link
                to={ROUTE_PATHS.CUSTOMER_PROFILE}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <UserIcon className="w-4 h-4 text-slate-500" />
                <span>{uiText(isAr).publicUi.parametresCompteDouble}</span>
              </Link>
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={() => {
                    void handleSignOutClick();
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.signOutBtn}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {canExplore && (
                <Link
                  to={ROUTE_PATHS.SERVICES}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <Compass className="w-4 h-4 text-emerald-700" />
                  <span>{uiText(isAr).common.explorerLesMaalems}</span>
                </Link>
              )}
              {isClientCapable && (
                <Link
                  to={ROUTE_PATHS.CUSTOMER_DASHBOARD}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <LayoutDashboard className="w-4 h-4 text-emerald-700" />
                    <span>{uiText(isAr).publicUi.espaceClient}</span>
                  </span>
                  {clientActiveCount > 0 && (
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-100 text-emerald-800">
                      {clientActiveCount}
                    </span>
                  )}
                </Link>
              )}
              {isClientCapable && isVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setIsPostJobModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 flex items-center gap-2.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-emerald-700" />
                  <span>{uiText(isAr).common.publierUnBesoin}</span>
                </button>
              )}
              {isDoubleAccount && (
                <Link
                  to={ROUTE_PATHS.PROVIDER_DASHBOARD}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <Wrench className="w-4 h-4 text-amber-700" />
                  <span>{t.providerDashboardTab}</span>
                </Link>
              )}
              {isVerified && (
                <>
                  <Link
                    to={ROUTE_PATHS.MESSAGES}
                    className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MessageSquare className="w-4 h-4 text-emerald-700" />
                      <span>{t.navMessages}</span>
                    </span>
                    {unreadConversationsCount > 0 && (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-100 text-emerald-800">
                        {unreadConversationsCount}
                      </span>
                    )}
                  </Link>
                  <Link
                    to={ROUTE_PATHS.NOTIFICATIONS}
                    className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Bell className="w-4 h-4 text-rose-600" />
                      <span>{t.navNotifications}</span>
                    </span>
                    {unreadNotificationCount > 0 && (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-rose-100 text-rose-800">
                        {unreadNotificationCount}
                      </span>
                    )}
                  </Link>
                </>
              )}
              <Link
                to={ROUTE_PATHS.CUSTOMER_PROFILE}
                className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5"
              >
                <UserIcon className="w-4 h-4 text-slate-500" />
                <span>{uiText(isAr).publicUi.monProfilSecurite}</span>
              </Link>
              {hasAdminAccess && (
                <Link
                  to={ROUTE_PATHS.ADMIN_DASHBOARD}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-medium text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>{t.navAdmin}</span>
                </Link>
              )}
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={() => {
                    void handleSignOutClick();
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-start text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.signOutBtn}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </header>
  );
};
