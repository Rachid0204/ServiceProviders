import { uiText } from '../../i18n/uiCopy.ts';
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Wrench } from 'lucide-react';
import { SharedAuthFields } from '../../components/SharedAuthFields.tsx';
import type { UserRole } from '../../utils/marketplace.ts';
import {
  useAuthSession,
  useLocale,
  useWorkspaceNav,
} from '../../app/providers/MarketplaceContext.tsx';
import { ROUTE_PATHS } from '../../app/routePaths.ts';
import {
  mapFirebaseAuthError,
  persistTermsAcceptedIntent,
  validateEmailPasswordInput,
} from '../../utils/authHelpers.ts';
import { signUpWithEmail } from '../../firebase.ts';

export const RegisterPage: React.FC = () => {
  const { lang, t, isAr } = useLocale();
  const { setSignupRoleIntent, signInWithGoogle } = useAuthSession();
  const { handleAuthSuccess } = useWorkspaceNav();
  const [searchParams] = useSearchParams();
  const roleParam = searchParams.get('role');
  const initialRole: UserRole =
    roleParam === 'provider' || roleParam === 'both' ? roleParam : 'client';

  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    if (!termsAccepted) {
      setError(t.termsConsentRequiredError);
      return;
    }
    persistTermsAcceptedIntent();
    setSignupRoleIntent(selectedRole);
    setIsSubmitting(true);
    try {
      await signInWithGoogle();
      handleAuthSuccess(selectedRole, false);
    } catch (err) {
      setError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!termsAccepted) {
      setError(t.termsConsentRequiredError);
      return;
    }

    const check = validateEmailPasswordInput({ email, password, mode: 'signup', lang });
    if (!check.valid) {
      setError(check.error || null);
      return;
    }

    setIsSubmitting(true);
    try {
      persistTermsAcceptedIntent();
      setSignupRoleIntent(selectedRole);
      await signUpWithEmail(check.normalizedEmail, password, selectedRole);
      setPassword('');
      handleAuthSuccess(selectedRole, true);
    } catch (err) {
      setError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="max-w-lg mx-auto px-4 py-12 sm:py-16">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="space-y-1.5 text-center">
          <h1 className="text-xl font-bold text-slate-900">{t.registerPageTitle}</h1>
          <p className="text-xs text-slate-600">{t.registerPageSubtitle}</p>
        </div>

        {/* Client by default, with a single "Activer mon espace Maâlem" opt-in for artisans */}
        <div className="space-y-2.5">
          <p className="text-xs text-slate-600 text-center">
            {uiText(isAr).auth.signupClientDefaultNote}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={selectedRole !== 'client'}
            data-testid="register-activate-maalem-toggle"
            onClick={() => {
              const nextActive = selectedRole === 'client';
              const nextRole: UserRole = nextActive
                ? roleParam === 'provider'
                  ? 'provider'
                  : 'both'
                : 'client';
              setSelectedRole(nextRole);
            }}
            className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-start text-xs transition-colors cursor-pointer ${
              selectedRole !== 'client'
                ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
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

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Law 09-08 / Terms & Privacy Explicit Consent */}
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
            <Link
              to={ROUTE_PATHS.TERMS}
              className="text-emerald-700 font-semibold hover:underline"
            >
              {uiText(isAr).common.cgu}
            </Link>{' '}
            ·{' '}
            <Link
              to={ROUTE_PATHS.PRIVACY}
              className="text-emerald-700 font-semibold hover:underline"
            >
              {uiText(isAr).common.confidentialiteLoi0908}
            </Link>
          </span>
        </label>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            void handleGoogle();
          }}
          className="w-full min-h-[44px] py-2.5 px-4 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {t.googleSignInBtn}
        </button>

        <div className="relative flex items-center justify-center text-[11px] text-slate-400">
          <span className="bg-white px-2 relative z-10">
            {uiText(isAr).auth.ouParAdresseEMail}
          </span>
          <span className="absolute inset-x-0 h-px bg-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <SharedAuthFields
            lang={lang}
            emailId="reg-email"
            passwordId="reg-password"
            email={email}
            onEmailChange={setEmail}
            password={password}
            onPasswordChange={setPassword}
            passwordLabel={uiText(isAr).auth.motDePasse8CaracteresMinimum}
            passwordAutoComplete="new-password"
            required
            inputVariant="subtle"
          />

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {uiText(isAr).auth.creerMonCompte}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 text-center text-xs text-slate-600">
          {uiText(isAr).auth.dejaInscrit}{' '}
          <Link to={ROUTE_PATHS.LOGIN} className="font-semibold text-emerald-700 hover:underline">
            {uiText(isAr).common.connexion}
          </Link>
        </div>
      </div>
    </section>
  );
};
