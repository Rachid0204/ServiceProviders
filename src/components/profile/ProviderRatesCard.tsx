import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Save } from 'lucide-react';
import {
  DEFAULT_CATEGORY_IMAGE,
  SERVICE_CATEGORIES,
  formatMadCurrency,
  type LanguageCode,
  type ServiceCategory,
  type UserProfileRecord,
  type VettedProvider,
} from '../../utils/marketplace';
import type { SaveFullProviderCardInput } from '../../hooks/useMarketplaceAuth';
import type { Translations } from '../../i18n/translations';
import { validateProviderRatesInput } from '../../utils/profileLogic';
import { uiText } from '../../i18n/uiCopy';
import { useToast } from '../ToastProvider';

interface ProviderRatesCardProps {
  lang: LanguageCode;
  t: Translations;
  currentProfile: UserProfileRecord | null;
  ownProvider: VettedProvider | null;
  onSaveFullProviderCard: (input: SaveFullProviderCardInput) => Promise<void>;
}

export const ProviderRatesCard: React.FC<ProviderRatesCardProps> = ({
  lang,
  t,
  currentProfile,
  ownProvider,
  onSaveFullProviderCard,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).profile;
  const { showToast } = useToast();

  const initialCategory: ServiceCategory =
    ownProvider?.category ||
    (currentProfile?.specialty && currentProfile.specialty !== 'none'
      ? currentProfile.specialty
      : 'Plomberie');

  const [category, setCategory] = useState<ServiceCategory>(initialCategory);
  const [hourlyRateMAD, setHourlyRateMAD] = useState<number>(
    ownProvider?.hourlyRateMAD ?? currentProfile?.hourlyRateMad ?? 150
  );
  const [fixedVisitFeeMAD, setFixedVisitFeeMAD] = useState<number>(
    ownProvider?.fixedVisitFeeMAD ?? 70
  );
  const [experienceYears, setExperienceYears] = useState<number>(
    ownProvider?.experienceYears ?? 5
  );
  const [isAvailableNow, setIsAvailableNow] = useState<boolean>(
    ownProvider?.isAvailableNow ?? true
  );
  const [bio, setBio] = useState<string>(
    (isAr ? ownProvider?.bioAr : ownProvider?.bioFr) ||
      currentProfile?.bio ||
      ''
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (ownProvider) {
      setCategory(ownProvider.category);
      setHourlyRateMAD(ownProvider.hourlyRateMAD);
      setFixedVisitFeeMAD(ownProvider.fixedVisitFeeMAD);
      setExperienceYears(ownProvider.experienceYears);
      setIsAvailableNow(ownProvider.isAvailableNow);
      setBio((isAr ? ownProvider.bioAr : ownProvider.bioFr) || currentProfile?.bio || '');
    }
  }, [
    ownProvider?.id,
    ownProvider?.category,
    ownProvider?.hourlyRateMAD,
    ownProvider?.fixedVisitFeeMAD,
    ownProvider?.experienceYears,
    ownProvider?.isAvailableNow,
    ownProvider?.bioFr,
    ownProvider?.bioAr,
    currentProfile?.bio,
    isAr,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const validation = validateProviderRatesInput({
      hourlyRateMAD,
      fixedVisitFeeMAD,
      experienceYears,
      bio,
    });
    if (!validation.valid) {
      if (validation.errorField === 'hourlyRateMAD') setErrorMsg(copy.erreurTarifHoraire);
      else if (validation.errorField === 'fixedVisitFeeMAD') setErrorMsg(copy.erreurFraisVisite);
      else if (validation.errorField === 'experienceYears') setErrorMsg(copy.erreurExperience);
      else setErrorMsg(copy.erreurBio);
      return;
    }

    setIsSaving(true);
    try {
      const effectiveRole = currentProfile?.role === 'both' ? 'both' : 'provider';
      const fallbackName =
        currentProfile?.fullName ||
        ownProvider?.fullNameFr ||
        'Maâlem';
      const fallbackPhone =
        currentProfile?.phone || ownProvider?.phone || '+212600000000';
      const fallbackCity =
        currentProfile?.city || ownProvider?.location.city || 'Casablanca';
      const fallbackNeighborhood =
        currentProfile?.neighborhood || ownProvider?.location.quartier || 'Centre';

      await onSaveFullProviderCard({
        role: effectiveRole,
        fullName: fallbackName,
        phone: fallbackPhone,
        city: fallbackCity,
        neighborhood: fallbackNeighborhood,
        languagePref: lang,
        category,
        hourlyRateMAD: Math.round(hourlyRateMAD),
        fixedVisitFeeMAD: Math.round(fixedVisitFeeMAD),
        experienceYears: Math.round(experienceYears),
        bio: bio.trim(),
        diploma: ownProvider?.diplomaFr || '',
        skills:
          ownProvider?.skills && ownProvider.skills.length > 0
            ? ownProvider.skills
            : [category],
        portfolioImages:
          ownProvider?.portfolioImages && ownProvider.portfolioImages.length > 0
            ? ownProvider.portfolioImages
            : [DEFAULT_CATEGORY_IMAGE[category]],
        isAvailableNow,
        lat: ownProvider?.location.lat,
        lng: ownProvider?.location.lng,
      });
      setSuccessMsg(copy.tarifsEnregistresSucces);
      showToast(uiText(isAr).ux.toastRatesSaved, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : copy.erreurSauvegardeTarifs);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="profile-rates-heading"
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="space-y-1">
          <h2 id="profile-rates-heading" className="text-base font-bold text-slate-900">
            {copy.tarifsDeBaseTitre}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">{copy.tarifsDeBaseSubtitle}</p>
        </div>
        <div className="text-end shrink-0 tabular-nums">
          <div className="text-sm font-bold text-slate-900">
            {formatMadCurrency(hourlyRateMAD || 0, lang)}{' '}
            <span className="text-xs font-normal text-slate-500">/ h</span>
          </div>
          <div className="text-xs text-slate-500">
            {t.calloutFeeLabel}{' '}
            {fixedVisitFeeMAD > 0
              ? formatMadCurrency(fixedVisitFeeMAD, lang)
              : t.freeCallout}
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-rate-category"
              className="block text-xs font-semibold text-slate-700"
            >
              {copy.metierPrincipalLabel}
            </label>
            <select
              id="profile-rate-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ServiceCategory)}
              className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            >
              {SERVICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t.categories[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-hourly-rate"
              className="block text-xs font-semibold text-slate-700"
            >
              {copy.tarifHoraireLabel}
            </label>
            <input
              id="profile-hourly-rate"
              type="number"
              min={50}
              max={50000}
              step={10}
              required
              value={hourlyRateMAD}
              onChange={(e) => setHourlyRateMAD(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 text-sm tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-visit-fee"
              className="block text-xs font-semibold text-slate-700"
            >
              {copy.fraisVisiteLabel}
            </label>
            <input
              id="profile-visit-fee"
              type="number"
              min={0}
              max={10000}
              step={10}
              required
              value={fixedVisitFeeMAD}
              onChange={(e) => setFixedVisitFeeMAD(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 text-sm tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-experience-years"
              className="block text-xs font-semibold text-slate-700"
            >
              {copy.anneesExperienceLabel}
            </label>
            <input
              id="profile-experience-years"
              type="number"
              min={0}
              max={60}
              required
              value={experienceYears}
              onChange={(e) => setExperienceYears(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 text-sm tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="profile-provider-bio"
            className="block text-xs font-semibold text-slate-700"
          >
            {copy.presentationProLabel}
          </label>
          <textarea
            id="profile-provider-bio"
            rows={3}
            minLength={10}
            maxLength={600}
            required
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
          />
        </div>

        <label className="flex items-start gap-3 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={isAvailableNow}
            onChange={(e) => setIsAvailableNow(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
          />
          <span className="space-y-0.5">
            <span className="block text-xs font-semibold text-slate-800">
              {copy.disponibleMaintenantLabel}
            </span>
            <span className="block text-xs text-slate-500">{copy.disponibleMaintenantHint}</span>
          </span>
        </label>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[40px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? copy.enregistrementEnCours : copy.enregistrerTarifsBtn}</span>
          </button>
        </div>
      </form>
    </section>
  );
};
