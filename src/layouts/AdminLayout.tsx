import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Coins,
  FileCheck2,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { MarketplaceContext } from '../app/providers/MarketplaceContext';
import { ROUTE_PATHS, getAdminModuleFromPathname } from '../app/routePaths';
import type {
  AdminModuleId,
  AdminQuickSearchResult,
  AdminRole,
} from '../types/admin';
import type { LanguageCode } from '../utils/marketplace';
import { canAccessAdminModule } from '../utils/adminDashboardHelpers';

export interface AdminLayoutBadges {
  cin: number;
  topups: number;
  leads: number;
  support: number;
}

export interface AdminLayoutToast {
  fr: string;
  ar: string;
  variant?: 'success' | 'error';
}

export interface AdminLayoutNotificationItem {
  id: string;
  titleFr: string;
  titleAr: string;
  detailFr: string;
  detailAr: string;
  count: number;
  to: string;
  severity: 'critical' | 'warning' | 'info';
  moduleId: AdminModuleId;
}

export interface AdminLayoutNavItem {
  id: AdminModuleId;
  to: string;
  labelFr: string;
  labelAr: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: keyof AdminLayoutBadges;
  end?: boolean;
}

/**
 * Canonical Module 2 navigation links for the 8 required Moul L'Khedma Admin modules.
 */
export const ADMIN_MODULE_NAV_ITEMS: readonly AdminLayoutNavItem[] = [
  {
    id: 'overview',
    to: ROUTE_PATHS.ADMIN_ROOT,
    labelFr: "Vue d'ensemble",
    labelAr: 'نظرة عامة',
    icon: LayoutDashboard,
    end: true,
  },
  {
    id: 'verifications',
    to: ROUTE_PATHS.ADMIN_VERIFICATIONS,
    labelFr: 'Vérifications CIN',
    labelAr: 'التحقق من CIN',
    icon: FileCheck2,
    badgeKey: 'cin',
  },
  {
    id: 'finance',
    to: ROUTE_PATHS.ADMIN_FINANCE,
    labelFr: 'Finances & Crédits',
    labelAr: 'المالية والأرصدة',
    icon: Coins,
    badgeKey: 'topups',
  },
  {
    id: 'leads',
    to: ROUTE_PATHS.ADMIN_LEADS,
    labelFr: 'Offres & Dispatch',
    labelAr: 'الطلبات والتوزيع',
    icon: Radio,
    badgeKey: 'leads',
  },
  {
    id: 'users',
    to: ROUTE_PATHS.ADMIN_USERS,
    labelFr: 'Utilisateurs & Maâlems',
    labelAr: 'المعلمون والزبناء',
    icon: Users,
  },
  {
    id: 'support',
    to: ROUTE_PATHS.ADMIN_SUPPORT,
    labelFr: 'Litiges & Support',
    labelAr: 'الدعم والشكاوى',
    icon: LifeBuoy,
    badgeKey: 'support',
  },
  {
    id: 'settings',
    to: ROUTE_PATHS.ADMIN_SETTINGS,
    labelFr: 'Configuration',
    labelAr: 'الإعدادات',
    icon: Settings,
  },
  {
    id: 'audit-logs',
    to: ROUTE_PATHS.ADMIN_AUDIT_LOGS,
    labelFr: "Journal d'audit",
    labelAr: 'سجل التدقيق',
    icon: ScrollText,
  },
];

/**
 * Default mock pending-queue counts for the global notification badge when
 * AdminLayout is rendered standalone or before live Firestore listeners hydrate.
 */
export const MOCK_ADMIN_NOTIFICATION_BADGES: AdminLayoutBadges = {
  cin: 3,
  topups: 2,
  leads: 1,
  support: 1,
};

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  ops: 'Opérations (Ops)',
  finance: 'Finance',
};

export interface AdminLayoutBridgeState {
  adminRole?: AdminRole;
  badges?: AdminLayoutBadges;
  toast?: AdminLayoutToast | null;
  searchResults?: AdminQuickSearchResult[];
  onSelectSearchResult?: (item: AdminQuickSearchResult) => void;
}

interface AdminLayoutContextValue {
  isInsideAdminLayout: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  syncBridgeState: (patch: AdminLayoutBridgeState) => void;
}

const AdminLayoutContext = createContext<AdminLayoutContextValue>({
  isInsideAdminLayout: false,
  searchQuery: '',
  setSearchQuery: () => {},
  syncBridgeState: () => {},
});

export function useAdminLayoutBridge(): AdminLayoutContextValue {
  return useContext(AdminLayoutContext);
}

export interface AdminLayoutProps {
  /** Optional explicit role override (primarily for isolated tests or previews). */
  adminRole?: AdminRole;
  /** Optional explicit badge counts override (falls back to live bridge counts or mock defaults). */
  initialBadges?: AdminLayoutBadges;
  /** Optional children when mounting AdminLayout directly outside React Router Outlet. */
  children?: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  adminRole: propAdminRole,
  initialBadges,
  children,
}) => {
  const marketplace = useContext(MarketplaceContext);
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchFocused, setSearchFocused] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [localLang, setLocalLang] = useState<LanguageCode>('fr');
  const [bridgeState, setBridgeState] = useState<AdminLayoutBridgeState>({});

  const syncBridgeState = useCallback((patch: AdminLayoutBridgeState) => {
    setBridgeState((prev) => ({ ...prev, ...patch }));
  }, []);

  const lang: LanguageCode = marketplace?.lang ?? localLang;
  const isAr = lang === 'ar';
  const adminRole: AdminRole = propAdminRole ?? bridgeState.adminRole ?? 'super_admin';
  const adminEmail = marketplace?.firebaseUser?.email || 'admin@moul-lkhedma.ma';
  const activeModule = getAdminModuleFromPathname(location.pathname);

  const badges: AdminLayoutBadges =
    bridgeState.badges ?? initialBadges ?? MOCK_ADMIN_NOTIFICATION_BADGES;

  const isMockNotificationState = !bridgeState.badges && !initialBadges;

  const visibleNavItems = useMemo(
    () => ADMIN_MODULE_NAV_ITEMS.filter((item) => canAccessAdminModule(adminRole, item.id)),
    [adminRole]
  );

  const notificationItems = useMemo<AdminLayoutNotificationItem[]>(() => {
    const all: AdminLayoutNotificationItem[] = [
      {
        id: 'notif-topups',
        titleFr: 'Recharges en attente',
        titleAr: 'طلبات تعبئة قيد الانتظار',
        detailFr: 'Virements & CashPlus à créditer (SLA < 15 min)',
        detailAr: 'تحويلات بنكية وكاش بلوس للمصادقة',
        count: badges.topups,
        to: ROUTE_PATHS.ADMIN_FINANCE,
        severity: 'critical',
        moduleId: 'finance',
      },
      {
        id: 'notif-cin',
        titleFr: 'Vérifications CIN en attente',
        titleAr: 'ملفات البطاقة الوطنية قيد المراجعة',
        detailFr: 'Dossiers Maâlems à valider (+3 crédits Pack Découverte)',
        detailAr: 'ملفات المعلمين للموافقة',
        count: badges.cin,
        to: ROUTE_PATHS.ADMIN_VERIFICATIONS,
        severity: 'warning',
        moduleId: 'verifications',
      },
      {
        id: 'notif-leads',
        titleFr: 'Alertes Offres & SOS 24h',
        titleAr: 'تنبيهات الطلبات المستعجلة',
        detailFr: 'Demandes 0/3 déblocages ou numéros injoignables',
        detailAr: 'طلبات مستعجلة بدون معلم أو أرقام غير متاحة',
        count: badges.leads,
        to: ROUTE_PATHS.ADMIN_LEADS,
        severity: 'critical',
        moduleId: 'leads',
      },
      {
        id: 'notif-support',
        titleFr: 'Tickets Litiges & Support',
        titleAr: 'تذاكر الدعم والشكاوى',
        detailFr: 'Signalements clients / artisans ouverts',
        detailAr: 'شكاوى مفتوحة تحتاج متابعة',
        count: badges.support,
        to: ROUTE_PATHS.ADMIN_SUPPORT,
        severity: 'info',
        moduleId: 'support',
      },
    ];
    return all.filter((item) => canAccessAdminModule(adminRole, item.moduleId));
  }, [adminRole, badges]);

  const totalPendingNotifications = useMemo(
    () => notificationItems.reduce((sum, item) => sum + Math.max(0, item.count), 0),
    [notificationItems]
  );

  const searchResults = bridgeState.searchResults ?? [];
  const toast = bridgeState.toast ?? null;

  const handleToggleLanguage = () => {
    if (marketplace?.toggleLanguage) {
      marketplace.toggleLanguage();
    } else {
      setLocalLang((prev) => (prev === 'fr' ? 'ar' : 'fr'));
    }
  };

  const handleSignOut = async () => {
    if (marketplace?.signOutUser) {
      await marketplace.signOutUser();
    }
    navigate(ROUTE_PATHS.HOME, { replace: true });
  };

  const contextValue = useMemo<AdminLayoutContextValue>(
    () => ({
      isInsideAdminLayout: true,
      searchQuery,
      setSearchQuery,
      syncBridgeState,
    }),
    [searchQuery, syncBridgeState]
  );

  const renderNavLinks = (compact: boolean, onLinkClick?: () => void) => (
    <nav
      className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto"
      aria-label={isAr ? 'قائمة الإدارة' : 'Navigation Administration'}
    >
      {visibleNavItems.map((item) => {
        const Icon = item.icon;
        const badgeCount = item.badgeKey ? badges[item.badgeKey] : 0;
        const isOverviewAliasActive =
          item.id === 'overview' && activeModule === 'overview';

        return (
          <NavLink
            key={item.id}
            to={item.to}
            end={item.end}
            onClick={onLinkClick}
            data-testid={`admin-nav-${item.id}`}
            title={isAr ? item.labelAr : item.labelFr}
            className={({ isActive }) => {
              const active = isActive || isOverviewAliasActive;
              return `w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                active
                  ? 'bg-emerald-50 text-emerald-800 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`;
            }}
          >
            {({ isActive }) => {
              const active = isActive || isOverviewAliasActive;
              return (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                    {!compact && (
                      <span className="truncate">
                        {isAr ? item.labelAr : item.labelFr}
                      </span>
                    )}
                  </span>
                  {!compact && badgeCount > 0 && (
                    <span
                      data-testid={`admin-nav-badge-${item.id}`}
                      className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                        item.badgeKey === 'topups'
                          ? 'bg-rose-100 text-rose-700'
                          : item.badgeKey === 'cin'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </>
              );
            }}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <AdminLayoutContext.Provider value={contextValue}>
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        data-layout="admin"
        className="min-h-screen bg-slate-50/70 text-slate-900 flex overflow-x-clip"
      >
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          data-testid="admin-sidebar"
          data-collapsed={sidebarCollapsed ? 'true' : 'false'}
          className={`hidden lg:flex flex-col bg-white border-e border-slate-200 transition-all duration-150 shrink-0 ${
            sidebarCollapsed ? 'w-16' : 'w-64'
          }`}
        >
          <div className="h-14 px-3 border-b border-slate-200 flex items-center justify-between gap-2">
            {!sidebarCollapsed && (
              <Link
                to={ROUTE_PATHS.ADMIN_ROOT}
                className="flex items-center gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-lg"
              >
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    Moul L’Khedma
                  </div>
                  <div className="text-[10px] font-medium text-emerald-700 truncate">
                    {ROLE_LABELS[adminRole]}
                  </div>
                </div>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={
                sidebarCollapsed ? 'Déplier la barre latérale' : 'Réduire la barre latérale'
              }
              aria-expanded={!sidebarCollapsed}
              data-testid="admin-sidebar-toggle"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {renderNavLinks(sidebarCollapsed)}

          <div className="p-3 border-t border-slate-200 space-y-1.5">
            <Link
              to={ROUTE_PATHS.HOME}
              data-testid="admin-back-to-site"
              title={isAr ? 'العودة إلى الموقع' : 'Retour au site'}
              className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && (
                <span>{isAr ? 'العودة إلى الموقع' : 'Retour au site'}</span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={isAr ? 'تسجيل الخروج' : 'Déconnexion'}
              className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && (
                <span>{isAr ? 'تسجيل الخروج' : 'Déconnexion'}</span>
              )}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-64 bg-white h-full flex flex-col border-e border-slate-200"
            >
              <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
                <div className="text-xs font-bold text-slate-900">
                  Admin · {ROLE_LABELS[adminRole]}
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fermer le menu"
                  className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderNavLinks(false, () => setMobileMenuOpen(false))}
              <div className="p-3 border-t border-slate-200 space-y-1.5">
                <Link
                  to={ROUTE_PATHS.HOME}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{isAr ? 'العودة إلى الموقع' : 'Retour au site'}</span>
                </Link>
              </div>
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Sticky Top Header: Quick Search, Global Notification Badge & Account Controls */}
          <header
            data-testid="admin-top-header"
            className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30"
          >
            <div className="flex items-center gap-3 flex-1 max-w-xl">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Ouvrir le menu d'administration"
                className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  data-testid="admin-global-search"
                  aria-label="Recherche rapide administration"
                  placeholder={
                    isAr
                      ? 'بحث سريع: MK-XXXX، +212، البريد أو رقم الطلب...'
                      : 'Recherche rapide : MK-XXXX, +212, email ou Lead ID...'
                  }
                  className="w-full ps-9 pe-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-emerald-500"
                />

                {searchFocused && searchQuery.trim().length >= 2 && (
                  <div
                    data-testid="admin-search-results"
                    className="absolute start-0 end-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40"
                  >
                    {searchResults.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-slate-500">
                        {isAr
                          ? `لا توجد نتائج لـ « ${searchQuery} ».`
                          : `Aucun résultat pour « ${searchQuery} ».`}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {searchResults.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              bridgeState.onSelectSearchResult?.(item);
                              setSearchFocused(false);
                            }}
                            className="w-full text-start px-3.5 py-2.5 hover:bg-emerald-50/60 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {item.subtitle}
                              </div>
                            </div>
                            <span className="text-[11px] font-mono font-semibold text-emerald-700 shrink-0">
                              {item.codeOrRef}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Global Notification Badge & Pending Queue Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  aria-expanded={notificationsOpen}
                  aria-label={
                    isAr
                      ? `إشعارات الإدارة (${totalPendingNotifications})`
                      : `Notifications en attente (${totalPendingNotifications})`
                  }
                  data-testid="admin-global-notification-btn"
                  className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <Bell className="w-4 h-4" />
                  {totalPendingNotifications > 0 && (
                    <span
                      data-testid="admin-global-notification-badge"
                      className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white"
                    >
                      {totalPendingNotifications > 99 ? '99+' : totalPendingNotifications}
                    </span>
                  )}
                </button>

                {notificationsOpen && (
                  <div
                    data-testid="admin-global-notification-popover"
                    className="absolute end-0 top-full mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {isAr ? 'الملفات قيد الانتظار' : 'Files en attente'}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {totalPendingNotifications}{' '}
                          {isAr ? 'إجراء مطلوب' : 'action(s) prioritaire(s)'}
                          {isMockNotificationState ? ' · Aperçu' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNotificationsOpen(false)}
                        aria-label="Fermer les notifications"
                        className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {notificationItems.map((item) => (
                        <Link
                          key={item.id}
                          to={item.to}
                          onClick={() => setNotificationsOpen(false)}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {isAr ? item.titleAr : item.titleFr}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {isAr ? item.detailAr : item.detailFr}
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-md shrink-0 ${
                              item.count === 0
                                ? 'bg-slate-100 text-slate-500'
                                : item.severity === 'critical'
                                ? 'bg-rose-100 text-rose-700'
                                : item.severity === 'warning'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {item.count}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <span className="hidden md:inline text-xs text-slate-500 truncate max-w-[180px]">
                {adminEmail}
              </span>

              <button
                type="button"
                onClick={handleToggleLanguage}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isAr ? 'FR' : 'AR'}</span>
              </button>
            </div>
          </header>

          {/* Toast Feedback Banner */}
          {toast && (
            <div className="px-4 lg:px-6 pt-3">
              <div
                role="status"
                className={`px-4 py-2.5 rounded-lg border text-xs font-medium ${
                  toast.variant === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {isAr ? toast.ar : toast.fr}
              </div>
            </div>
          )}

          {/* Active Admin Module Viewport */}
          <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
            {children ?? <Outlet />}
          </main>
        </div>
      </div>
    </AdminLayoutContext.Provider>
  );
};
