import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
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
import type {
  AdminModuleId,
  AdminQuickSearchResult,
  AdminRole,
} from '../../types/admin';
import type { LanguageCode } from '../../utils/marketplace';
import { canAccessAdminModule } from '../../utils/adminDashboardHelpers';

interface AdminNavDefinition {
  id: AdminModuleId;
  labelFr: string;
  labelAr: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: 'cin' | 'topups' | 'leads' | 'support';
}

const ADMIN_NAV_ITEMS: readonly AdminNavDefinition[] = [
  { id: 'overview', labelFr: "Vue d'ensemble", labelAr: 'نظرة عامة', icon: LayoutDashboard },
  {
    id: 'verifications',
    labelFr: 'Vérifications CIN',
    labelAr: 'التحقق من CIN',
    icon: FileCheck2,
    badgeKey: 'cin',
  },
  {
    id: 'finance',
    labelFr: 'Finances & Crédits',
    labelAr: 'المالية والأرصدة',
    icon: Coins,
    badgeKey: 'topups',
  },
  {
    id: 'leads',
    labelFr: 'Offres & Dispatch',
    labelAr: 'الطلبات والتوزيع',
    icon: Radio,
    badgeKey: 'leads',
  },
  { id: 'users', labelFr: 'Utilisateurs & Maâlems', labelAr: 'المعلمون والزبناء', icon: Users },
  {
    id: 'support',
    labelFr: 'Litiges & Support',
    labelAr: 'الدعم والشكاوى',
    icon: LifeBuoy,
    badgeKey: 'support',
  },
  { id: 'settings', labelFr: 'Configuration', labelAr: 'الإعدادات', icon: Settings },
  { id: 'audit-logs', labelFr: "Journal d'audit", labelAr: 'سجل التدقيق', icon: ScrollText },
];

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  ops: 'Opérations (Ops)',
  finance: 'Finance',
};

interface AdminConsoleShellProps {
  lang: LanguageCode;
  adminEmail: string;
  adminRole: AdminRole;
  activeModule: AdminModuleId;
  badges: {
    cin: number;
    topups: number;
    leads: number;
    support: number;
  };
  toast: { fr: string; ar: string; variant?: 'success' | 'error' } | null;
  searchQuery: string;
  searchResults: AdminQuickSearchResult[];
  onSearchQueryChange: (q: string) => void;
  onSelectSearchResult: (item: AdminQuickSearchResult) => void;
  onNavigateModule: (moduleId: AdminModuleId) => void;
  onToggleLanguage: () => void;
  onExitAdmin: () => void;
  onSignOut: () => Promise<void>;
  children: React.ReactNode;
}

export const AdminConsoleShell: React.FC<AdminConsoleShellProps> = ({
  lang,
  adminEmail,
  adminRole,
  activeModule,
  badges,
  toast,
  searchQuery,
  searchResults,
  onSearchQueryChange,
  onSelectSearchResult,
  onNavigateModule,
  onToggleLanguage,
  onExitAdmin,
  onSignOut,
  children,
}) => {
  const isAr = lang === 'ar';
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [searchFocused, setSearchFocused] = useState<boolean>(false);

  const visibleNavItems = useMemo(
    () => ADMIN_NAV_ITEMS.filter((item) => canAccessAdminModule(adminRole, item.id)),
    [adminRole]
  );

  const renderNavList = (compact: boolean, onItemClick?: () => void) => (
    <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto" aria-label="Navigation Admin">
      {visibleNavItems.map((item) => {
        const Icon = item.icon;
        const active = activeModule === item.id;
        const badgeCount = item.badgeKey ? badges[item.badgeKey] : 0;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onNavigateModule(item.id);
              onItemClick?.();
            }}
            data-testid={`admin-nav-${item.id}`}
            title={isAr ? item.labelAr : item.labelFr}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              active
                ? 'bg-emerald-50 text-emerald-800 font-semibold'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600' : 'text-slate-400'}`}
              />
              {!compact && <span className="truncate">{isAr ? item.labelAr : item.labelFr}</span>}
            </span>
            {!compact && badgeCount > 0 && (
              <span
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
          </button>
        );
      })}
    </nav>
  );

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="admin-dashboard-page"
      className="min-h-screen bg-slate-50/70 text-slate-900 flex"
    >
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-e border-slate-200 transition-all duration-150 shrink-0 ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="h-14 px-3 border-b border-slate-200 flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">Moul L’Khedma</div>
                <div className="text-[10px] font-medium text-emerald-700 truncate">
                  {ROLE_LABELS[adminRole]}
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Réduire le menu"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderNavList(sidebarCollapsed)}

        <div className="p-3 border-t border-slate-200 space-y-1.5">
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Retour au site</span>}
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Déconnexion</span>}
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
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavList(false, () => setMobileMenuOpen(false))}
            <div className="p-3 border-t border-slate-200 space-y-1.5">
              <button
                type="button"
                onClick={onExitAdmin}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Retour au site</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Quick Search */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                data-testid="admin-global-search"
                placeholder="Recherche rapide : MK-XXXX, +212, email ou Lead ID..."
                className="w-full ps-9 pe-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-emerald-500"
              />

              {searchFocused && searchQuery.trim().length >= 2 && (
                <div
                  data-testid="admin-search-results"
                  className="absolute start-0 end-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40"
                >
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-slate-500">
                      Aucun résultat pour « {searchQuery} ».
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                      {searchResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            onSelectSearchResult(item);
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
            <span className="hidden md:inline text-xs text-slate-500 truncate max-w-[180px]">
              {adminEmail}
            </span>
            <button
              type="button"
              onClick={onToggleLanguage}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isAr ? 'FR' : 'AR'}</span>
            </button>
          </div>
        </header>

        {/* Toast Notification */}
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

        {/* Active Module Workspace */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
