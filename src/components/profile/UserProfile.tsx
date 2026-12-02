import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  LogIn,
  User as UserIcon,
  Wrench,
  CalendarClock,
  ExternalLink,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BookingRecord,
  LanguageCode,
  MoroccanCity,
  ServiceCategory,
  UserProfileRecord,
  UserRole,
  VettedProvider,
} from '../../utils/marketplace';
import type { SaveFullProviderCardInput } from '../../hooks/useMarketplaceAuth';
import type { Translations } from '../../i18n/translations';
import { OnboardingForm } from '../OnboardingModal';
import { ProviderServicesManager } from '../dashboards/ProviderServicesManager';
import { ProviderVerificationPanel } from '../dashboards/ProviderVerificationPanel';
import { ProviderRatesCard } from './ProviderRatesCard';
import { ProviderReadinessBar } from './ProviderReadinessBar';
import { ClientBookingHistorySection } from './ClientBookingHistorySection';
import {
  computeClientBookingHistorySummary,
  getAvailableProfileTabs,
  resolveInitialProfileTab,
  type UserProfileTabId,
} from '../../utils/profileLogic';
import { uiText } from '../../i18n/uiCopy';

export interface UserProfileProps {
  lang: LanguageCode;
  t: Translations;
  firebaseUser: User | null;
  currentProfile: UserProfileRecord | null;
  ownProvider: VettedProvider | null;
  allProviders: VettedProvider[];
  bookings: BookingRecord[];
  isPureProvider: boolean;
  initialTab?: string | null;
  onTabChange?: (tab: UserProfileTabId) => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onSaveProfile: (profileData: {
    role: UserRole;
    fullName: string;
    phone: string;
    city: MoroccanCity;
    neighborhood: string;
    languagePref: LanguageCode;
    specialty: ServiceCategory | 'none';
    hourlyRateMad: number;
    bio: string;
  }) => Promise<void>;
  onSaveFullProviderCard: (input: SaveFullProviderCardInput) => Promise<void>;
  onOpenAuth: () => void;
  onBack: () => void;
  onGoToProviderWorkspace?: () => void;
  onGoToClientWorkspace?: () => void;
  onExploreServices: () => void;
  onOpenBookingDetail: (booking: BookingRecord) => void;
  onOpenBookingChat: (booking: BookingRecord) => void;
  onOpenBookingReschedule: (booking: BookingRecord) => void;
  onOpenBookingCancel: (booking: BookingRecord) => void;
  onOpenBookingReview: (booking: BookingRecord) => void;
  onRebookProvider: (provider: VettedProvider) => void;
  onCompleteBooking?: (booking: BookingRecord) => Promise<boolean | void> | void;
}

export const UserProfile: React.FC<UserProfileProps> = ({
  lang,
  t,
  firebaseUser,
  currentProfile,
  ownProvider,
  allProviders,
  bookings,
  isPureProvider,
  initialTab,
  onTabChange,
  onGoogleSignIn,
  onSignOut,
  onDeleteAccount,
  onSaveProfile,
  onSaveFullProviderCard,
  onOpenAuth,
  onBack,
  onGoToProviderWorkspace,
  onGoToClientWorkspace,
  onExploreServices,
  onOpenBookingDetail,
  onOpenBookingChat,
  onOpenBookingReschedule,
  onOpenBookingCancel,
  onOpenBookingReview,
  onRebookProvider,
  onCompleteBooking,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).profile;
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const effectiveRole: UserRole = currentProfile?.role || (isPureProvider ? 'provider' : 'client');
  const isMaalem = effectiveRole === 'provider' || effectiveRole === 'both';
  const isClient = effectiveRole === 'client' || effectiveRole === 'both';

  const availableTabs = useMemo(
    () => getAvailableProfileTabs(effectiveRole),
    [effectiveRole]
  );

  const [activeTab, setActiveTab] = useState<UserProfileTabId>(() =>
    resolveInitialProfileTab(initialTab, availableTabs)
  );

  useEffect(() => {
    setActiveTab((prev) =>
      resolveInitialProfileTab(initialTab ?? prev, availableTabs)
    );
  }, [initialTab, availableTabs]);

  const handleSelectTab = (tab: UserProfileTabId) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const bookingSummary = useMemo(
    () => computeClientBookingHistorySummary(bookings, firebaseUser?.uid || ''),
    [bookings, firebaseUser?.uid]
  );

  if (!firebaseUser) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900">
              {copy.connectezVousPourGererVotreProfil}
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">{t.localPreviewNotice}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{copy.connexionInscription}</span>
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-5 min-h-[44px] text-sm font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
            >
              {copy.retourALAccueil}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayName =
    currentProfile?.fullName ||
    ownProvider?.fullNameFr ||
    firebaseUser.displayName ||
    firebaseUser.email ||
    copy.monProfilUtilisateur;

  const roleLabel =
    effectiveRole === 'both'
      ? copy.roleDouble
      : effectiveRole === 'provider'
      ? copy.roleMaalem
      : copy.roleClient;

  const isCinVerified = Boolean(ownProvider?.verifiedBadge || currentProfile?.verifiedBadge);
  const cityLabel = currentProfile?.city ? t.cities[currentProfile.city] : '';

  const defaultCategory: ServiceCategory =
    ownProvider?.category ||
    (currentProfile?.specialty && currentProfile.specialty !== 'none'
      ? currentProfile.specialty
      : 'Plomberie');

  const tabMeta: Record<
    UserProfileTabId,
    { label: string; icon: React.ComponentType<{ className?: string }>; count?: number }
  > = {
    account: { label: copy.tabCompteSecurite, icon: UserIcon },
    services_rates: { label: copy.tabServicesTarifs, icon: Wrench },
    cin_verification: { label: copy.tabVerificationCin, icon: ShieldCheck },
    bookings: {
      label: copy.tabHistoriqueReservations,
      icon: CalendarClock,
      count: bookingSummary.total > 0 ? bookingSummary.total : undefined,
    },
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Breadcrumb / Back & Header */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <BackIcon className="w-4 h-4" />
            <span>
              {isPureProvider ? copy.retourAMonEspaceMaalem : copy.retourAMonTableauDeBord}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-3">
            {isMaalem && onGoToProviderWorkspace && (
              <button
                type="button"
                onClick={onGoToProviderWorkspace}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
              >
                <span>{copy.ouvrirEspaceMaalemComplet}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
            {isClient && onGoToClientWorkspace && (
              <button
                type="button"
                onClick={onGoToClientWorkspace}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                <span>{copy.ouvrirTableauDeBordClient}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Clean Identity Header (Single elevation, zero pill clutter) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
              {displayName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">{roleLabel}</span>
              {cityLabel && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>
                    {cityLabel}
                    {currentProfile?.neighborhood ? ` (${currentProfile.neighborhood})` : ''}
                  </span>
                </>
              )}
              {isMaalem && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span
                    className={
                      isCinVerified
                        ? 'inline-flex items-center gap-1 font-semibold text-emerald-700'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>{isCinVerified ? copy.cinStatutVerifie : copy.cinStatutEnCours}</span>
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">{copy.espaceUnifieSubtitle}</p>
          </div>

          {firebaseUser.email && (
            <div className="text-xs text-slate-500 shrink-0 font-mono" dir="ltr">
              {firebaseUser.email}
            </div>
          )}
        </div>
      </div>

      {isMaalem && (
        <ProviderReadinessBar
          lang={lang}
          currentProfile={currentProfile}
          ownProvider={ownProvider}
          onSelectTab={handleSelectTab}
        />
      )}

      {/* Main 2-Column Workspace Layout (Sidebar Tabs + Content Viewport) */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
        <div
          role="tablist"
          aria-label={copy.monProfilUtilisateur}
          className="bg-white border border-slate-200 rounded-xl p-2 flex lg:flex-col gap-1 overflow-x-auto"
        >
          {availableTabs.map((tabId) => {
            const meta = tabMeta[tabId];
            const Icon = meta.icon;
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                id={`profile-tab-${tabId}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`profile-panel-${tabId}`}
                data-testid={`profile-tab-${tabId}`}
                onClick={() => handleSelectTab(tabId)}
                className={`flex items-center justify-between gap-2 px-3 min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{meta.label}</span>
                </span>
                {typeof meta.count === 'number' && (
                  <span className="tabular-nums text-[11px] text-slate-500">{meta.count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div
          id={`profile-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`profile-tab-${activeTab}`}
          className="min-w-0 space-y-6"
        >
          {activeTab === 'account' && (
            <OnboardingForm
              lang={lang}
              t={t}
              firebaseUser={firebaseUser}
              currentProfile={currentProfile}
              onGoogleSignIn={onGoogleSignIn}
              onSignOut={onSignOut}
              onDeleteAccount={onDeleteAccount}
              onSaveProfile={onSaveProfile}
            />
          )}

          {activeTab === 'services_rates' && isMaalem && (
            <div className="space-y-6">
              <ProviderRatesCard
                lang={lang}
                t={t}
                currentProfile={currentProfile}
                ownProvider={ownProvider}
                onSaveFullProviderCard={onSaveFullProviderCard}
              />

              <section
                aria-labelledby="profile-services-heading"
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="space-y-1 pb-3 border-b border-slate-100">
                  <h2 id="profile-services-heading" className="text-base font-bold text-slate-900">
                    {copy.catalogueServicesTitre}
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {copy.catalogueServicesSubtitle}
                  </p>
                </div>

                <ProviderServicesManager
                  providerId={firebaseUser.uid}
                  defaultCategory={defaultCategory}
                  hasProviderProfile={Boolean(ownProvider)}
                  lang={lang}
                  t={t}
                  onGoToCardSetup={() => handleSelectTab('account')}
                />
              </section>
            </div>
          )}

          {activeTab === 'cin_verification' && isMaalem && (
            <section
              aria-labelledby="profile-cin-heading"
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="space-y-1 pb-3 border-b border-slate-100">
                <h2 id="profile-cin-heading" className="text-base font-bold text-slate-900">
                  {copy.verificationCinTitre}
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {copy.verificationCinSubtitle}
                </p>
              </div>

              <ProviderVerificationPanel
                uid={firebaseUser.uid}
                isVerifiedBadge={isCinVerified}
                lang={lang}
              />
            </section>
          )}

          {activeTab === 'bookings' && isClient && (
            <ClientBookingHistorySection
              clientUid={firebaseUser.uid}
              bookings={bookings}
              allProviders={allProviders}
              lang={lang}
              t={t}
              onExploreServices={onExploreServices}
              onOpenDetail={onOpenBookingDetail}
              onOpenChat={onOpenBookingChat}
              onOpenReschedule={onOpenBookingReschedule}
              onOpenCancel={onOpenBookingCancel}
              onOpenReview={onOpenBookingReview}
              onRebookProvider={onRebookProvider}
              onCompleteBooking={onCompleteBooking}
            />
          )}
        </div>
      </div>
    </div>
  );
};
