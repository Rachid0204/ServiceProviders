import { uiText, interpolateCopy } from '../i18n/uiCopy.ts';
import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Wrench,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Mail,
  Trash2,
  X,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  MOROCCAN_CITIES,
  validateUserProfileInput,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
  type UserProfileRecord,
  type UserRole,
} from '../utils/marketplace.ts';
import type { Translations } from '../i18n/translations.ts';
import {
  mapFirebaseAuthError,
  mapProfileSaveError,
  isVerifiedAuthUser,
  getInitialOnboardingFormState,
  validateEmailPasswordInput,
} from '../utils/authHelpers.ts';
import {
  resendVerificationEmail,
  reloadCurrentUser,
  signInWithEmail,
  signUpWithEmail,
  requestPasswordReset,
} from '../firebase.ts';
import { resolveProfileSaveRole } from '../utils/profileLogic.ts';

interface OnboardingFormProps {
  lang: LanguageCode;
  t: Translations;
  firebaseUser: User | null;
  currentProfile: UserProfileRecord | null;
  isMaalem?: boolean;
  onBecomeMaalem?: () => void | Promise<void>;
  onOpenProviderWorkspace?: () => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAccount?: (password?: string) => Promise<void>;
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
  onClose?: () => void;
  isModal?: boolean;
}

export const OnboardingForm: React.FC<OnboardingFormProps> = ({
  lang,
  t,
  firebaseUser,
  currentProfile,
  isMaalem = false,
  onBecomeMaalem,
  onOpenProviderWorkspace,
  onGoogleSignIn,
  onSignOut,
  onDeleteAccount,
  onSaveProfile,
  onClose,
  isModal = false,
}) => {
  const isAr = lang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;
  const initial = getInitialOnboardingFormState(currentProfile, firebaseUser, lang);
  // Every account is a Client by default; existing provider/both roles are preserved silently.
  const preservedRole: UserRole = resolveProfileSaveRole(currentProfile?.role, isMaalem);
  const [fullName, setFullName] = useState<string>(initial.fullName);
  const [phone, setPhone] = useState<string>(initial.phone);
  const [city, setCity] = useState<MoroccanCity>(initial.city);
  const [neighborhood, setNeighborhood] = useState<string>(initial.neighborhood);
  const [languagePref, setLanguagePref] = useState<LanguageCode>(initial.languagePref);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isActivatingMaalem, setIsActivatingMaalem] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfoNotice, setAuthInfoNotice] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [emailAuthMode, setEmailAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false);
  const [dangerZoneOpen, setDangerZoneOpen] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteReauthRequired, setDeleteReauthRequired] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const isUnverifiedAccount = Boolean(firebaseUser && !isVerifiedAuthUser(firebaseUser));

  useEffect(() => {
    setLanguagePref(lang);
  }, [lang]);

  const firebaseUserRef = useRef(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => {
    const next = getInitialOnboardingFormState(
      currentProfile,
      firebaseUserRef.current,
      langRef.current
    );
    setFullName(next.fullName);
    setPhone(next.phone);
    setCity(next.city);
    setNeighborhood(next.neighborhood);
    setLanguagePref(next.languagePref);
    setErrors({});
    setSaveSuccess(false);
    setVerificationNotice(null);
    setConfirmDeleteAccount(false);
  }, [currentProfile, firebaseUser?.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveSuccess(false);
    setAuthError(null);

    // Strictly validate personal account details on /profile
    const validation = validateUserProfileInput({
      role: 'client',
      fullName,
      phone,
      city,
      neighborhood,
      languagePref,
      specialty: 'none',
    });

    if (!validation.valid) {
      setErrors(validation.errors as Record<string, string>);
      return;
    }

    setErrors({});
    setIsSaving(true);
    try {
      await onSaveProfile({
        role: preservedRole,
        fullName: fullName.trim(),
        phone: validation.normalizedPhone,
        city,
        neighborhood: neighborhood.trim(),
        languagePref,
        specialty: currentProfile?.specialty ?? 'none',
        hourlyRateMad: currentProfile?.hourlyRateMad ?? 0,
        bio: currentProfile?.bio ?? '',
      });
      setPhone(validation.normalizedPhone);
      setSaveSuccess(true);
    } catch (err) {
      setAuthError(mapProfileSaveError(err, lang));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSignedInPasswordReset = async () => {
    if (!firebaseUser?.email) return;
    setAuthError(null);
    setAuthInfoNotice(null);
    setIsSendingPasswordReset(true);
    try {
      await requestPasswordReset(firebaseUser.email);
      setAuthInfoNotice(
        interpolateCopy(uiText(lang).ux.passwordResetSentNotice, {
          v0: firebaseUser.email,
        })
      );
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsSendingPasswordReset(false);
    }
  };

  const handleGoogleClick = async () => {
    setAuthError(null);
    setAuthInfoNotice(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, lang));
    }
  };

  const handleSignOutClick = async () => {
    setAuthError(null);
    setAuthInfoNotice(null);
    try {
      await onSignOut();
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, lang));
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfoNotice(null);
    const check = validateEmailPasswordInput({
      email: authEmail,
      password: authPassword,
      mode: emailAuthMode,
      lang,
    });
    if (!check.valid) {
      setAuthError(check.error || null);
      return;
    }

    setIsEmailSubmitting(true);
    try {
      if (emailAuthMode === 'signin') {
        await signInWithEmail(check.normalizedEmail, authPassword);
        setAuthPassword('');
        setShowEmailAuth(false);
      } else if (emailAuthMode === 'signup') {
        await signUpWithEmail(check.normalizedEmail, authPassword);
        setAuthPassword('');
        setShowEmailAuth(false);
        setAuthInfoNotice(
          uiText(lang).publicUi.compteCreeUnLienDeVerification
        );
      } else {
        await requestPasswordReset(check.normalizedEmail);
        setAuthInfoNotice(
          uiText(lang).publicUi.unEMailDeReinitialisationDu
        );
      }
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsEmailSubmitting(false);
    }
  };

  const handleConfirmAccountDelete = async () => {
    if (!onDeleteAccount) return;
    setAuthError(null);
    if (deleteReauthRequired && !deletePassword.trim()) {
      setAuthError(uiText(lang).common.deletePasswordRequired);
      return;
    }
    setIsDeletingAccount(true);
    try {
      await onDeleteAccount(deletePassword.trim() || undefined);
      setConfirmDeleteAccount(false);
      setDeleteReauthRequired(false);
      setDeletePassword('');
      setAuthInfoNotice(
        uiText(lang).publicUi.votreCompteAEteSupprimeAvec
      );
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      const msg = err instanceof Error ? err.message : '';
      if (code === 'auth/requires-recent-login' || msg.includes('requires-recent-login')) {
        setDeleteReauthRequired(true);
      }
      setAuthError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleActivateMaalemClick = async () => {
    if (!onBecomeMaalem || isActivatingMaalem) return;
    setAuthError(null);
    setIsActivatingMaalem(true);
    try {
      await onBecomeMaalem();
    } catch (err) {
      setAuthError(mapProfileSaveError(err, lang));
    } finally {
      setIsActivatingMaalem(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 shadow-sm">
      <div className="flex items-start justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900">
            {firebaseUser ? uiText(lang).ux.accountSettingsTitle : t.onboardingTitle}
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            {firebaseUser ? uiText(lang).ux.accountSettingsSubtitle : t.onboardingSubtitle}
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Firebase Auth Bar */}
      <div className="mt-6 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          {firebaseUser ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <span className="text-slate-600">{t.signedInAs} </span>
                <span className="font-semibold text-slate-900">
                  {firebaseUser.email || firebaseUser.uid}
                </span>
                <span className="mx-2 text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-emerald-700 font-medium">{t.firestoreSyncBadge}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-600">{t.localPreviewNotice}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => {
                  void handleSignOutClick();
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-4 h-4 rtl:-scale-x-100" />
                <span>{t.signOutBtn}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shadow-2xs cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-emerald-700" />
                  <span>{t.googleSignInBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmailAuth((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{uiText(lang).publicUi.eMail}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Collapsible Email/Password Sign-In, Sign-Up & Password Reset Panel */}
        {!firebaseUser && showEmailAuth && (
          <form
            onSubmit={handleEmailAuthSubmit}
            noValidate
            className="pt-3 border-t border-slate-200 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              {(['signin', 'signup', 'reset'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setEmailAuthMode(mode);
                    setAuthError(null);
                    setAuthInfoNotice(null);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    emailAuthMode === mode
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'signin'
                    ? uiText(lang).common.connexion
                    : mode === 'signup'
                    ? uiText(lang).common.creerUnCompte
                    : uiText(lang).publicUi.motDePasseOublie}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="email"
                dir="ltr"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="nom@exemple.ma"
                aria-label={uiText(lang).ux.emailInputAria}
                className="px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              {emailAuthMode !== 'reset' && (
                <input
                  type="password"
                  dir="ltr"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={uiText(lang).publicUi.motDePasse8Caracteres}
                  aria-label={uiText(lang).ux.passwordInputAria}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              )}
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isEmailSubmitting}
                className="px-4 py-2 font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                {isEmailSubmitting
                  ? uiText(lang).publicUi.traitement
                  : emailAuthMode === 'signin'
                  ? uiText(lang).publicUi.seConnecter
                  : emailAuthMode === 'signup'
                  ? uiText(lang).publicUi.sInscrire
                  : uiText(lang).publicUi.envoyerLienDeReinitialisation}
              </button>
            </div>
          </form>
        )}
      </div>

      {authInfoNotice && (
        <div
          role="status"
          className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{authInfoNotice}</span>
        </div>
      )}

      {isUnverifiedAccount && (
        <div
          role="alert"
          className="mt-4 p-4 bg-amber-50 border border-amber-300 rounded-lg space-y-2.5 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {uiText(lang).publicUi.votreAdresseEMailNEst}
            </p>
          </div>
          {verificationNotice && (
            <p className="text-emerald-800 font-medium">{verificationNotice}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isCheckingVerification}
              onClick={async () => {
                setAuthError(null);
                setVerificationNotice(null);
                setIsCheckingVerification(true);
                try {
                  await resendVerificationEmail();
                  setVerificationNotice(
                    uiText(lang).publicUi.unLienDeVerificationVientD
                  );
                } catch (err) {
                  setAuthError(mapFirebaseAuthError(err, lang));
                } finally {
                  setIsCheckingVerification(false);
                }
              }}
              className="px-3 py-1.5 font-semibold bg-amber-700 text-white rounded-md hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
            >
              {uiText(lang).publicUi.renvoyerLEMailDeVerification}
            </button>
            <button
              type="button"
              disabled={isCheckingVerification}
              onClick={async () => {
                setAuthError(null);
                setVerificationNotice(null);
                setIsCheckingVerification(true);
                try {
                  const refreshed = await reloadCurrentUser();
                  if (refreshed && isVerifiedAuthUser(refreshed)) {
                    setVerificationNotice(
                      uiText(lang).publicUi.adresseEMailVerifieeAvecSucces
                    );
                  } else {
                    setVerificationNotice(
                      uiText(lang).publicUi.eMailPasEncoreConfirmeVerifiez
                    );
                  }
                } catch (err) {
                  setAuthError(mapFirebaseAuthError(err, lang));
                } finally {
                  setIsCheckingVerification(false);
                }
              }}
              className="px-3 py-1.5 font-semibold bg-white text-amber-900 border border-amber-300 rounded-md hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
            >
              {uiText(lang).publicUi.jAiVerifieMonEMail}
            </button>
          </div>
        </div>
      )}

      {authError && (
        <div
          role="alert"
          className="mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900"
        >
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{authError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6">
        {/* Personal Account Details (name, +212 phone, city/neighborhood, language) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="onboarding-fullname"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.fullNameLabel} <span className="text-rose-600">*</span>
            </label>
            <input
              id="onboarding-fullname"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t.fullNamePlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.fullName}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="onboarding-phone"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.phoneLabel} <span className="text-rose-600">*</span>
            </label>
            <input
              id="onboarding-phone"
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+212661234567"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <p className="mt-1 text-xs text-slate-500">{t.phoneHint}</p>
            {errors.phone && (
              <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.phone}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="onboarding-city"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.cityLabel} <span className="text-rose-600">*</span>
            </label>
            <select
              id="onboarding-city"
              value={city}
              onChange={(e) => setCity(e.target.value as MoroccanCity)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {MOROCCAN_CITIES.map((c) => (
                <option key={c} value={c}>
                  {t.cities[c]}
                </option>
              ))}
            </select>
            {errors.city && <p className="mt-1 text-xs text-rose-600">{errors.city}</p>}
          </div>

          <div>
            <label
              htmlFor="onboarding-neighborhood"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.neighborhoodLabel} <span className="text-rose-600">*</span>
            </label>
            <input
              id="onboarding-neighborhood"
              type="text"
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
              placeholder={t.neighborhoodPlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            {errors.neighborhood && (
              <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.neighborhood}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="onboarding-langpref"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.languagePrefLabel}
            </label>
            <select
              id="onboarding-langpref"
              value={languagePref}
              onChange={(e) => setLanguagePref(e.target.value as LanguageCode)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="fr">Français (LTR)</option>
              <option value="ar">العربية (RTL)</option>
            </select>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t.verifiedStatusLabel}
            </span>
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-2 text-xs text-slate-700">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  currentProfile?.verifiedBadge ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
              <span>
                {currentProfile?.verifiedBadge ? t.verifiedActiveText : t.verifiedPendingText}
              </span>
            </div>
          </div>
        </div>

        {saveSuccess && (
          <div
            role="status"
            className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-xs font-medium text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{t.profileSavedSuccess}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
            >
              {t.closeBtn}
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isSaving ? t.savingProfileBtn : t.saveProfileBtn}
          </button>
        </div>
      </form>

      {/* Password & Security Card */}
      {firebaseUser?.email && (
        <section
          data-testid="account-password-security"
          className="mt-6 p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {uiText(lang).ux.passwordSecurityTitle}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {uiText(lang).ux.passwordSecurityDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSendingPasswordReset}
            data-testid="password-reset-btn"
            onClick={() => {
              void handleSignedInPasswordReset();
            }}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {uiText(lang).ux.sendPasswordResetBtn}
          </button>
        </section>
      )}

      {/* Single "Activer mon espace Maâlem" path (or quick link to active Maâlem Workspace) */}
      {firebaseUser && !isMaalem && onBecomeMaalem && (
        <section
          data-testid="become-maalem-cta-card"
          className="mt-5 p-4 sm:p-5 bg-emerald-50/60 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <Wrench className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {uiText(lang).ux.becomeMaalemCardTitle}
              </h3>
              <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                {uiText(lang).ux.becomeMaalemCardDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isActivatingMaalem}
            data-testid="become-maalem-btn"
            onClick={() => {
              void handleActivateMaalemClick();
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>
              {isActivatingMaalem
                ? uiText(lang).ux.activatingMaalemBtn
                : uiText(lang).ux.becomeMaalemBtn}
            </span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {firebaseUser && isMaalem && onOpenProviderWorkspace && (
        <section
          data-testid="manage-maalem-workspace-card"
          className="mt-5 p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <Wrench className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {uiText(lang).ux.manageMaalemWorkspaceTitle}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {uiText(lang).ux.manageMaalemWorkspaceDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="open-maalem-workspace-btn"
            onClick={onOpenProviderWorkspace}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{uiText(lang).ux.openMaalemWorkspaceBtn}</span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Collapsed Danger Zone at the very bottom of Account Settings */}
      {firebaseUser && onDeleteAccount && (
        <section
          data-testid="account-danger-zone"
          className="mt-5 border border-rose-200/80 rounded-xl bg-white overflow-hidden"
        >
          <button
            type="button"
            data-testid="danger-zone-toggle"
            aria-expanded={dangerZoneOpen}
            onClick={() => {
              setDangerZoneOpen((prev) => {
                if (prev) setConfirmDeleteAccount(false);
                return !prev;
              });
            }}
            className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-rose-50/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{uiText(lang).ux.dangerZoneTitle}</span>
            </div>
            {dangerZoneOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {dangerZoneOpen && (
            <div className="px-4 pb-4 pt-3 border-t border-rose-100 space-y-3 bg-rose-50/30">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-xs text-slate-700 leading-relaxed">
                  {uiText(lang).ux.dangerZoneHint}
                </p>
                {!confirmDeleteAccount && (
                  <button
                    type="button"
                    data-testid="danger-zone-delete-btn"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-300 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{uiText(lang).publicUi.supprimerCompte}</span>
                  </button>
                )}
              </div>

              {confirmDeleteAccount && (
                <div className="pt-3 border-t border-rose-200 space-y-3 text-xs text-rose-900 bg-rose-50 p-3 rounded-lg">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <p className="leading-snug">
                      {uiText(lang).publicUi.confirmerLaSuppressionDefinitiveDeVotre}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteAccount(false);
                          setDeleteReauthRequired(false);
                          setDeletePassword('');
                        }}
                        className="px-3 py-1.5 font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        {uiText(lang).common.annuler}
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingAccount}
                        onClick={() => {
                          void handleConfirmAccountDelete();
                        }}
                        className="px-3 py-1.5 font-semibold bg-rose-700 text-white rounded-md hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                      >
                        {isDeletingAccount
                          ? uiText(lang).publicUi.suppression
                          : uiText(lang).publicUi.confirmerSuppression}
                      </button>
                    </div>
                  </div>
                  {deleteReauthRequired && (
                    <div className="pt-2 border-t border-rose-200/80 space-y-1.5">
                      <label
                        htmlFor="delete-account-reauth-password"
                        className="block text-xs font-semibold text-rose-900"
                      >
                        {uiText(lang).common.deletePasswordLabel}
                      </label>
                      <input
                        id="delete-account-reauth-password"
                        type="password"
                        autoComplete="current-password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full max-w-xs px-3 py-2 text-xs bg-white border border-rose-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
