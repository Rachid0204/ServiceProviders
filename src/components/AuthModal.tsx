import { uiText } from '../i18n/uiCopy.ts';
import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  LogIn,
  AlertCircle,
  CheckCircle2,
  Wrench,
} from 'lucide-react';
import { SharedAuthFields } from './SharedAuthFields.tsx';
import type { LanguageCode, UserRole } from '../utils/marketplace.ts';
import type { Translations } from '../i18n/translations.ts';
import {
  mapFirebaseAuthError,
  persistTermsAcceptedIntent,
  validateEmailPasswordInput,
} from '../utils/authHelpers.ts';
import {
  signInWithEmail,
  signUpWithEmail,
  requestPasswordReset,
} from '../firebase.ts';

interface AuthModalProps {
  lang: LanguageCode;
  t: Translations;
  intent: UserRole;
  onSelectRoleIntent: (role: UserRole) => void;
  onGoogleSignIn: () => Promise<void>;
  onAuthSuccess: (role: UserRole, isNewEmailSignup?: boolean) => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  lang,
  t,
  intent,
  onSelectRoleIntent,
  onGoogleSignIn,
  onAuthSuccess,
  onClose,
}) => {
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>(
    intent === 'provider' ? 'signup' : 'signin'
  );
  const [selectedRole, setSelectedRole] = useState<UserRole>(intent);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    if (mode === 'signup') {
      if (!termsAccepted) {
        setError(t.termsConsentRequiredError);
        return;
      }
      persistTermsAcceptedIntent();
    }
    onSelectRoleIntent(selectedRole);
    setIsSubmitting(true);
    try {
      await onGoogleSignIn();
      onAuthSuccess(selectedRole, false);
      onClose();
    } catch (err) {
      setError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'signup' && !termsAccepted) {
      setError(t.termsConsentRequiredError);
      return;
    }

    const check = validateEmailPasswordInput({
      email,
      password,
      mode,
      lang,
    });
    if (!check.valid) {
      setError(check.error || null);
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(check.normalizedEmail, password);
        setPassword('');
        onAuthSuccess(selectedRole, false);
        onClose();
      } else if (mode === 'signup') {
        persistTermsAcceptedIntent();
        onSelectRoleIntent(selectedRole);
        await signUpWithEmail(check.normalizedEmail, password, selectedRole);
        setPassword('');
        onAuthSuccess(selectedRole, true);
        onClose();
      } else {
        await requestPasswordReset(check.normalizedEmail);
        setNotice(
          uiText(isAr).auth.unLienDeReinitialisationDuMot
        );
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-xl space-y-5 my-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              {selectedRole === 'provider' ? (
                <Wrench className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {selectedRole === 'provider'
                  ? uiText(isAr).auth.espaceMaalemArtisans
                  : t.brandName}
              </span>
            </div>
            <h2 id="auth-modal-title" className="text-xl font-bold text-slate-900">
              {mode === 'signin'
                ? uiText(isAr).auth.connexionAVotreEspace
                : mode === 'signup'
                ? selectedRole === 'provider'
                  ? uiText(isAr).auth.creerMonCompteMaalem
                  : selectedRole === 'both'
                  ? uiText(isAr).auth.creerUnDoubleCompte
                  : uiText(isAr).auth.creerMonCompteClient
                : uiText(isAr).auth.reinitialiserLeMotDePasse}
            </h2>
            <p className="text-xs text-slate-600">
              {selectedRole === 'provider'
                ? uiText(isAr).auth.consultezLesOffresPosteesParLes
                : uiText(isAr).auth.publiezVosBesoinsPourRecevoirDes}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setNotice(null);
            }}
            className={`py-1.5 font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'signin'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {uiText(isAr).common.connexion}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
              setNotice(null);
            }}
            className={`py-1.5 font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'signup'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {uiText(isAr).auth.creerUnCompte}
          </button>
        </div>

        {/* Client by default, with a single "Activer mon espace Maâlem" opt-in for artisans */}
        {mode === 'signup' && (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-600">{uiText(isAr).auth.signupClientDefaultNote}</p>
            <button
              type="button"
              role="switch"
              aria-checked={selectedRole !== 'client'}
              data-testid="signup-activate-maalem-toggle"
              onClick={() => {
                const nextActive = selectedRole === 'client';
                const nextRole: UserRole = nextActive
                  ? intent === 'provider'
                    ? 'provider'
                    : 'both'
                  : 'client';
                setSelectedRole(nextRole);
              }}
              className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-start text-xs transition-colors cursor-pointer ${
                selectedRole !== 'client'
                  ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-start gap-2.5 min-w-0">
                <Wrench
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    selectedRole !== 'client' ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <span className="space-y-0.5 min-w-0">
                  <span className="block font-semibold text-slate-900">
                    {uiText(isAr).auth.signupMaalemOptInTitle}
                  </span>
                  <span className="block text-[11px] text-slate-600 leading-snug">
                    {uiText(isAr).auth.signupMaalemOptInDesc}
                  </span>
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  selectedRole !== 'client' ? 'bg-emerald-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-2xs transition-transform ${
                    selectedRole !== 'client'
                      ? isAr
                        ? '-translate-x-4.5'
                        : 'translate-x-4.5'
                      : isAr
                      ? '-translate-x-0.5'
                      : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>
        )}

        {/* Law 09-08 / Terms & Privacy Explicit Consent (Required in Sign Up mode) */}
        {mode === 'signup' && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => {
                setTermsAccepted(e.target.checked);
                if (e.target.checked) setError(null);
              }}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0"
            />
            <span className="leading-relaxed">
              {t.termsConsentLabel}{' '}
              <a
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 font-semibold hover:underline"
              >
                {uiText(isAr).common.cgu}
              </a>{' '}
              ·{' '}
              <a
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 font-semibold hover:underline"
              >
                {uiText(isAr).common.confidentialiteLoi0908}
              </a>
            </span>
          </label>
        )}

        {/* Google One-Click Auth */}
        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                void handleGoogle();
              }}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-60 transition-colors shadow-2xs cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-emerald-700" />
              <span>{t.googleSignInBtn}</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                {uiText(isAr).auth.ouParEMail}
              </span>
              <div className="border-t border-slate-200 w-full" />
            </div>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2 text-xs text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* Email Form */}
        <form onSubmit={handleEmailSubmit} noValidate className="space-y-3.5">
          <SharedAuthFields
            lang={lang}
            emailId="auth-modal-email"
            passwordId="auth-modal-password"
            email={email}
            onEmailChange={setEmail}
            password={password}
            onPasswordChange={setPassword}
            showPasswordField={mode !== 'reset'}
            passwordPlaceholder={uiText(isAr).auth.n8CaracteresMinLettresChiffres}
            passwordAutoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            inputVariant="white"
            onForgotPassword={
              mode === 'signin'
                ? () => {
                    setMode('reset');
                    setError(null);
                    setNotice(null);
                  }
                : undefined
            }
          />

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isSubmitting
              ? uiText(isAr).auth.chargement
              : mode === 'signin'
              ? uiText(isAr).auth.seConnecter
              : mode === 'signup'
              ? uiText(isAr).auth.creerMonCompte2
              : uiText(isAr).auth.envoyerLeLien}
          </button>
        </form>
      </div>
    </div>
  );
};
