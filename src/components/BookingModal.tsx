import { uiText } from '../i18n/uiCopy.ts';
import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Phone,
  MapPin,
  Clock,
  Camera,
  CreditCard,
  Banknote,
  MessageCircle,
  Navigation,
  LogIn,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase.ts';
import {
  TIME_SLOTS,
  buildScheduleLockId,
  formatMadCurrency,
  validateServiceRequestInput,
  buildWhatsAppUrl,
  generateBookingIds,
  getTodayIsoDate,
  type LanguageCode,
  type ProviderServiceItem,
  type ServicePricingModel,
  type UserProfileRecord,
  type VettedProvider,
  type TimeSlot,
  type PaymentMethod,
} from '../utils/marketplace.ts';
import {
  computeCatalogBookingEstimate,
  getAvailableSlotsForDate,
} from '../utils/bookingLogic.ts';
import { useProviderServices } from '../hooks/useProviderServices.ts';
import { useProviderAvailability } from '../hooks/useProviderAvailability.ts';
import type { User } from 'firebase/auth';
import type { Translations } from '../i18n/translations.ts';
import { uploadMarketplacePhoto, revokePreviewObjectUrl } from '../utils/storageUpload.ts';
import {
  getBookingSubmissionMode,
  isVerifiedAuthUser,
  mapFirebaseAuthError,
  mapProfileSaveError,
} from '../utils/authHelpers.ts';
import { validateBookingStep, type BookingWizardStep } from '../utils/uxHelpers.ts';
import { isServiceDirectBookable } from '../utils/bookingModeRules.ts';
import { useToast } from './ToastProvider.tsx';

interface BookingModalProps {
  provider: VettedProvider;
  initialService?: ProviderServiceItem | null;
  cmiEscrowEnabled?: boolean;
  lang: LanguageCode;
  t: Translations;
  firebaseUser?: User | null;
  currentProfile: UserProfileRecord | null;
  onGoogleSignIn?: () => Promise<void>;
  onOpenAuthModal?: () => void;
  onSwitchToPostJob?: () => void;
  onClose: () => void;
  onSubmitBooking: (payload: {
    bookingId?: string;
    bookingRef?: string;
    provider: VettedProvider;
    clientName: string;
    clientPhone: string;
    serviceType: string;
    selectedServiceId?: string;
    selectedServicePricingModel?: ServicePricingModel;
    neighborhood: string;
    addressPin: string;
    description: string;
    problemPhotoUrl?: string;
    preferredDate: string;
    preferredTimeSlot: TimeSlot;
    paymentMethod: PaymentMethod;
    estimatedMad: number;
  }) => Promise<string>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  provider,
  initialService = null,
  cmiEscrowEnabled = false,
  lang,
  t,
  firebaseUser = null,
  currentProfile,
  onGoogleSignIn,
  onOpenAuthModal,
  onSwitchToPostJob,
  onClose,
  onSubmitBooking,
}) => {
  const availableServices =
    lang === 'ar' && provider.skillsAr.length > 0 ? provider.skillsAr : provider.skills;
  const { services: rawCatalogServices } = useProviderServices(provider.id, lang);
  const catalogServices = useMemo(
    () =>
      rawCatalogServices.filter(
        (s) => s.isActive && (isServiceDirectBookable(s) || s.id === initialService?.id)
      ),
    [rawCatalogServices, initialService?.id]
  );
  const { schedule: providerSchedule } = useProviderAvailability(provider.id, lang);

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const preGeneratedIds = useMemo(() => {
    void provider.id;
    return generateBookingIds();
  }, [provider.id]);
  const submissionMode = getBookingSubmissionMode(firebaseUser);

  const [clientName, setClientName] = useState(
    currentProfile?.fullName ?? firebaseUser?.displayName ?? ''
  );
  const [clientPhone, setClientPhone] = useState(currentProfile?.phone ?? '+2126');
  const [selectedServiceId, setSelectedServiceId] = useState<string>(initialService?.id ?? '');
  const [serviceType, setServiceType] = useState<string>(
    initialService
      ? lang === 'ar'
        ? initialService.titleAr
        : initialService.titleFr
      : availableServices[0] || t.categories[provider.category]
  );
  const [neighborhood, setNeighborhood] = useState(
    currentProfile?.neighborhood ?? provider.location.quartier
  );
  const [addressPin, setAddressPin] = useState(
    `${currentProfile?.neighborhood || provider.location.quartier}, ${provider.location.city}`
  );
  const [description, setDescription] = useState('');
  const [problemPhotoUrl, setProblemPhotoUrl] = useState<string>('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [preferredDate, setPreferredDate] = useState(todayIso);
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<TimeSlot>('09:00 - 12:00');
  const [bookedSlotsForDate, setBookedSlotsForDate] = useState<TimeSlot[]>([]);
  const [isCheckingSlots, setIsCheckingSlots] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash_on_completion');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSigningInInline, setIsSigningInInline] = useState(false);
  const [isLocatingPin, setIsLocatingPin] = useState(false);
  const [wizardStep, setWizardStep] = useState<BookingWizardStep>(1);
  const { showToast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const submittingLockRef = React.useRef(false);

  const selectedCatalogService = useMemo(() => {
    if (!selectedServiceId) return null;
    if (initialService && initialService.id === selectedServiceId) return initialService;
    return catalogServices.find((srv) => srv.id === selectedServiceId) ?? null;
  }, [selectedServiceId, initialService, catalogServices]);

  useEffect(() => {
    if (currentProfile) {
      setClientName((prev) => prev || currentProfile.fullName);
      setClientPhone((prev) => (prev === '+2126' || !prev ? currentProfile.phone : prev));
      setNeighborhood((prev) => prev || currentProfile.neighborhood);
    } else if (firebaseUser?.displayName) {
      setClientName((prev) => prev || firebaseUser.displayName || '');
    }
  }, [currentProfile, firebaseUser?.displayName]);

  useEffect(() => {
    return () => {
      revokePreviewObjectUrl(problemPhotoUrl);
    };
  }, [problemPhotoUrl]);

  // Live slot lock check across all 3 time windows for the chosen date
  useEffect(() => {
    let active = true;
    if (!preferredDate || !firebaseUser || !isVerifiedAuthUser(firebaseUser)) {
      setBookedSlotsForDate([]);
      setIsCheckingSlots(false);
      return;
    }

    setIsCheckingSlots(true);
    Promise.all(
      TIME_SLOTS.map(async (slot) => {
        try {
          const lockId = buildScheduleLockId(provider.id, preferredDate, slot);
          const snap = await getDoc(doc(db, 'scheduleLocks', lockId));
          return snap.exists() ? slot : null;
        } catch {
          return null;
        }
      })
    ).then((results) => {
      if (!active) return;
      setBookedSlotsForDate(results.filter((s): s is TimeSlot => s !== null));
      setIsCheckingSlots(false);
    });

    return () => {
      active = false;
    };
  }, [provider.id, preferredDate, firebaseUser]);

  const slotStatuses = useMemo(
    () => getAvailableSlotsForDate(preferredDate, providerSchedule, bookedSlotsForDate),
    [preferredDate, providerSchedule, bookedSlotsForDate]
  );

  const hasAnyAvailableSlot = useMemo(
    () => slotStatuses.some((s) => s.available),
    [slotStatuses]
  );

  // Auto-switch to the first available slot when the current slot becomes unavailable
  useEffect(() => {
    const currentStatus = slotStatuses.find((s) => s.slot === preferredTimeSlot);
    if (currentStatus && !currentStatus.available) {
      const firstOpen = slotStatuses.find((s) => s.available);
      if (firstOpen) {
        setPreferredTimeSlot(firstOpen.slot);
      }
    }
  }, [slotStatuses, preferredTimeSlot]);

  const catalogEstimate = useMemo(
    () => computeCatalogBookingEstimate(provider, selectedCatalogService, lang),
    [provider, selectedCatalogService, lang]
  );
  const estimatedMad = catalogEstimate.estimatedMad;
  const providerDisplayName = lang === 'ar' ? provider.fullNameAr : provider.fullNameFr;

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setIsUploadingPhoto(true);
    try {
      const result = await uploadMarketplacePhoto({
        file,
        scope: 'bookings',
        entityId: preGeneratedIds.bookingId,
        userId: firebaseUser?.uid ?? null,
        lang,
      });
      setProblemPhotoUrl((prev) => {
        revokePreviewObjectUrl(prev);
        return result.url;
      });
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : uiText(lang).common.impossibleDeTeleverserLaPhoto
      );
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleInsertGpsPin = () => {
    const fallbackPin = () => {
      setAddressPin(
        `${neighborhood || provider.location.quartier}, ${provider.location.city} — ${
          uiText(lang).booking.repereQuartier
        }`
      );
    };

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      setIsLocatingPin(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setIsLocatingPin(false);
          setAddressPin(
            `${neighborhood || provider.location.quartier}, ${provider.location.city} — GPS: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`
          );
        },
        () => {
          setIsLocatingPin(false);
          fallbackPin();
        },
        { timeout: 4000 }
      );
    } else {
      fallbackPin();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingLockRef.current || isSubmitting || submittedRef) {
      return;
    }
    setSubmitError(null);
    const validation = validateServiceRequestInput(
      {
        clientName,
        clientPhone,
        serviceType,
        neighborhood,
        addressPin,
        description,
        preferredDate,
        preferredTimeSlot,
        paymentMethod,
      },
      lang
    );

    if (!validation.valid) {
      setErrors(validation.errors as Record<string, string>);
      return;
    }

    if (preferredDate < todayIso) {
      setErrors({
        preferredDate:
          uiText(lang).booking.veuillezChoisirUneDateEgaleOu,
      });
      return;
    }

    const chosenSlotState = slotStatuses.find((s) => s.slot === preferredTimeSlot);
    if (!hasAnyAvailableSlot || (chosenSlotState && !chosenSlotState.available)) {
      setErrors({
        preferredDate: uiText(lang).booking.slotNoneAvailable,
      });
      return;
    }

    submittingLockRef.current = true;
    setErrors({});
    setIsSubmitting(true);
    try {
      const bookingRef = await onSubmitBooking({
        bookingId: preGeneratedIds.bookingId,
        bookingRef: preGeneratedIds.bookingRef,
        provider,
        clientName: clientName.trim(),
        clientPhone: validation.normalizedPhone,
        serviceType: serviceType.trim(),
        ...(selectedCatalogService
          ? {
              selectedServiceId: selectedCatalogService.id,
              selectedServicePricingModel: selectedCatalogService.pricingModel,
            }
          : {}),
        neighborhood: neighborhood.trim(),
        addressPin: addressPin.trim(),
        description: description.trim(),
        problemPhotoUrl: problemPhotoUrl || undefined,
        preferredDate,
        preferredTimeSlot,
        paymentMethod,
        estimatedMad,
      });
      setSubmittedRef(bookingRef);
      showToast(uiText(lang).ux.toastBookingSubmitted, 'success');
    } catch (err) {
      setSubmitError(mapProfileSaveError(err, lang));
    } finally {
      setIsSubmitting(false);
      submittingLockRef.current = false;
    }
  };

  const handleAdvanceStep = () => {
    setSubmitError(null);
    const chosenSlotState = slotStatuses.find((s) => s.slot === preferredTimeSlot);
    const stepValidation = validateBookingStep(
      wizardStep,
      {
        clientName,
        clientPhone,
        serviceType,
        neighborhood,
        addressPin,
        description,
        preferredDate,
        todayIso,
        preferredTimeSlot,
        hasAnyAvailableSlot,
        chosenSlotAvailable: Boolean(!chosenSlotState || chosenSlotState.available),
        paymentMethod,
      },
      lang
    );
    if (!stepValidation.valid) {
      setErrors(stepValidation.errors);
      return;
    }
    setErrors({});
    setWizardStep((prev) => (prev === 1 ? 2 : 3));
  };

  const handleInlineGoogleSignIn = async () => {
    if (!onGoogleSignIn) return;
    setSubmitError(null);
    setIsSigningInInline(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setSubmitError(mapFirebaseAuthError(err, lang));
    } finally {
      setIsSigningInInline(false);
    }
  };

  const whatsappUrl = buildWhatsAppUrl({
    phone: provider.phone,
    lang,
    providerName: providerDisplayName,
    category: t.categories[provider.category],
    bookingRef: submittedRef ?? undefined,
    serviceType,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 md:p-8 shadow-lg my-8 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 id="booking-modal-title" className="text-lg md:text-xl font-bold text-slate-900">
              {t.bookingModalTitle} — {providerDisplayName}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {t.categories[provider.category]} · {t.cities[provider.location.city]} (
              {lang === 'ar'
                ? provider.location.quartierAr || provider.location.quartier
                : provider.location.quartier}
              )
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedRef ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">{t.requestSubmittedTitle}</h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">{t.requestSubmittedDesc}</p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-700 max-w-md mx-auto space-y-1.5">
              <div className="font-mono-tabular font-bold text-emerald-800">
                {uiText(lang).booking.refPrefix} {submittedRef}
              </div>
              <div className="font-semibold text-slate-900">
                {providerDisplayName} — {serviceType}
              </div>
              <div>
                {t.cities[provider.location.city]} · {neighborhood} · {preferredDate} (
                {preferredTimeSlot})
              </div>
              <div className="text-slate-600">
                {paymentMethod === 'cash_on_completion'
                  ? t.paymentCashLabel
                  : t.paymentCmiLabel}
              </div>
              <div className="tabular-nums font-bold text-emerald-700 pt-1">
                {t.estimatedTotalLabel}: {formatMadCurrency(estimatedMad, lang)}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t.whatsappContactBtn}</span>
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        ) : !firebaseUser ? (
          <div className="py-8 space-y-5 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-base font-bold text-slate-900">
                {uiText(lang).booking.connectezVousPourConfirmerVotreReservation}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {cmiEscrowEnabled
                  ? uiText(lang).booking.pourSuivreVotreInterventionDiscuterEn
                  : uiText(lang).booking.pourSuivreVotreInterventionCod}
              </p>
            </div>

            <div className="max-w-md mx-auto p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
              <span className="text-slate-600">{t.estimatedTotalLabel}</span>
              <span className="font-bold tabular-nums text-slate-900">
                {formatMadCurrency(estimatedMad, lang)}
              </span>
            </div>

            {submitError && (
              <div
                role="alert"
                className="max-w-md mx-auto p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800 text-start"
              >
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              {onGoogleSignIn && (
                <button
                  type="button"
                  disabled={isSigningInInline}
                  onClick={() => {
                    void handleInlineGoogleSignIn();
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t.googleSignInBtn}</span>
                </button>
              )}
              {onOpenAuthModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuthModal();
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span>
                    {uiText(lang).booking.connexionInscriptionParEMail}
                  </span>
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>
                  {uiText(lang).booking.ouPoserUneQuestionRapideSur}
                </span>
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
            {/* Clean 3-Step Wizard Stepper */}
            <nav aria-label={uiText(lang).ux.wizardStepOf} className="space-y-2">
              <ol className="grid grid-cols-3 gap-2">
                {(
                  [
                    { step: 1 as const, label: uiText(lang).ux.wizardStep1Label },
                    { step: 2 as const, label: uiText(lang).ux.wizardStep2Label },
                    { step: 3 as const, label: uiText(lang).ux.wizardStep3Label },
                  ]
                ).map(({ step, label }) => {
                  const isCurrent = wizardStep === step;
                  const isDone = wizardStep > step;
                  return (
                    <li key={step}>
                      <button
                        type="button"
                        disabled={step > wizardStep}
                        onClick={() => {
                          if (step < wizardStep) {
                            setErrors({});
                            setWizardStep(step);
                          }
                        }}
                        aria-current={isCurrent ? 'step' : undefined}
                        data-testid={`booking-wizard-step-${step}`}
                        className={`w-full text-start px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                          isCurrent
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                            : isDone
                            ? 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50/40 cursor-pointer'
                            : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        {label}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {submissionMode === 'unverified' && (
              <div
                role="alert"
                className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-900"
              >
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <p>{uiText(lang).booking.veuillezConfirmerVotreAdresseEMail}</p>
              </div>
            )}

            {/* STEP 1: Service Selection, Problem Description & Photo Upload */}
            {wizardStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="booking-service-type"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t.serviceTypeLabel} <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="booking-service-type"
                    value={
                      selectedServiceId ? `catalog:${selectedServiceId}` : `skill:${serviceType}`
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('catalog:')) {
                        const srvId = val.slice('catalog:'.length);
                        const found =
                          catalogServices.find((s) => s.id === srvId) ||
                          (initialService?.id === srvId ? initialService : null);
                        if (found) {
                          setSelectedServiceId(found.id);
                          setServiceType(lang === 'ar' ? found.titleAr : found.titleFr);
                          return;
                        }
                      }
                      setSelectedServiceId('');
                      setServiceType(val.startsWith('skill:') ? val.slice('skill:'.length) : val);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {(catalogServices.length > 0 || initialService) && (
                      <optgroup label={uiText(lang).booking.catalogServiceSection}>
                        {(catalogServices.length > 0
                          ? catalogServices
                          : initialService
                          ? [initialService]
                          : []
                        ).map((srv) => (
                          <option key={srv.id} value={`catalog:${srv.id}`}>
                            {lang === 'ar' ? srv.titleAr : srv.titleFr} —{' '}
                            {srv.pricingModel === 'quote_required'
                              ? formatMadCurrency(provider.fixedVisitFeeMAD, lang)
                              : formatMadCurrency(srv.priceMad, lang)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label={uiText(lang).booking.generalSkillsSection}>
                      {availableServices.map((skill) => (
                        <option key={skill} value={`skill:${skill}`}>
                          {skill}
                        </option>
                      ))}
                      {!availableServices.includes(t.categories[provider.category]) && (
                        <option value={`skill:${t.categories[provider.category]}`}>
                          {t.categories[provider.category]}
                        </option>
                      )}
                    </optgroup>
                  </select>
                  {selectedCatalogService?.pricingModel === 'quote_required' && (
                    <div
                      data-testid="booking-modal-quote-only-notice"
                      className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2"
                    >
                      <p>{uiText(lang).ux.bookingModalQuoteOnlyNotice}</p>
                      {onSwitchToPostJob && (
                        <button
                          type="button"
                          data-testid="booking-modal-switch-to-quote-btn"
                          onClick={onSwitchToPostJob}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                        >
                          {uiText(lang).ux.bookingModalSwitchToQuoteBtn}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-description"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t.requestDescriptionLabel} <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="booking-description"
                    rows={3}
                    maxLength={600}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t.requestDescriptionPlaceholder}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {errors.description && (
                    <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{errors.description}</span>
                    </p>
                  )}
                </div>

                {/* Optional Problem Photo Upload */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-800 block">
                        {t.problemPhotoLabel}
                      </span>
                      <span className="text-[11px] text-slate-500">{t.problemPhotoHint}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 min-h-[38px] py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer">
                        <Camera className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{isUploadingPhoto ? '...' : uiText(lang).booking.uploadPhotoBtn}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingPhoto}
                          onChange={handlePhotoFileChange}
                          className="hidden"
                        />
                      </label>
                      {problemPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            revokePreviewObjectUrl(problemPhotoUrl);
                            setProblemPhotoUrl('');
                            setPhotoError(null);
                          }}
                          className="px-3 min-h-[38px] py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer"
                        >
                          {t.removePhotoBtn}
                        </button>
                      )}
                    </div>
                  </div>
                  {photoError && (
                    <p className="text-xs text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{photoError}</span>
                    </p>
                  )}
                  {problemPhotoUrl && (
                    <div className="pt-1 flex items-center gap-3">
                      <img
                        src={problemPhotoUrl}
                        alt={uiText(lang).booking.problemPhotoPreviewAlt}
                        className="w-16 h-16 rounded-lg object-cover border border-slate-300"
                      />
                      <span className="text-xs text-emerald-700 font-medium">
                        {uiText(lang).booking.photoJointe}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 2: Preferred Date, Time Slot & Address */}
            {wizardStep === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-date"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {t.preferredDateLabel} <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                      <input
                        id="booking-date"
                        type="date"
                        min={todayIso}
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="w-full min-h-[42px] ps-9 pe-3.5 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    {errors.preferredDate && (
                      <p className="mt-1 text-xs text-rose-600">{errors.preferredDate}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.preferredTimeSlotLabel} <span className="text-rose-600">*</span>
                      </label>
                      {isCheckingSlots && (
                        <span className="text-[11px] text-slate-500">
                          {uiText(lang).booking.slotCheckingAvailability}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {slotStatuses.map(({ slot, available, reason }) => {
                        const reasonText =
                          reason === 'day_closed'
                            ? uiText(lang).booking.slotDayClosed
                            : reason === 'date_blocked'
                            ? uiText(lang).booking.slotDateBlocked
                            : reason === 'already_booked'
                            ? uiText(lang).booking.slotAlreadyBooked
                            : null;
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={!available}
                            onClick={() => {
                              if (available) setPreferredTimeSlot(slot);
                            }}
                            className={`px-2 py-2 min-h-[42px] text-xs font-mono-tabular font-semibold rounded-lg border transition-colors flex flex-col items-center justify-center gap-0.5 ${
                              !available
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
                                : preferredTimeSlot === slot
                                ? 'bg-emerald-700 text-white border-emerald-700 cursor-pointer'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{slot.replace(' - ', '–')}</span>
                            </span>
                            {reasonText && (
                              <span className="text-[10px] font-sans font-medium no-underline text-rose-600 leading-tight">
                                {reasonText}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {!hasAnyAvailableSlot && (
                      <p className="mt-1.5 text-xs text-rose-700 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{uiText(lang).booking.slotNoneAvailable}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="booking-neighborhood"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t.neighborhoodLabel} ({t.cities[provider.location.city]}){' '}
                    <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                    <input
                      id="booking-neighborhood"
                      type="text"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      placeholder={t.neighborhoodPlaceholder}
                      className="w-full min-h-[42px] ps-9 pe-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  {errors.neighborhood && (
                    <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{errors.neighborhood}</span>
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="booking-address-pin"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t.addressPinLabel} <span className="text-rose-600">*</span>
                    </label>
                    <button
                      type="button"
                      disabled={isLocatingPin}
                      onClick={handleInsertGpsPin}
                      className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold hover:underline cursor-pointer disabled:opacity-60"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>{isLocatingPin ? t.nearMeLocating : t.useGpsPinBtn}</span>
                    </button>
                  </div>
                  <input
                    id="booking-address-pin"
                    type="text"
                    value={addressPin}
                    onChange={(e) => setAddressPin(e.target.value)}
                    placeholder={t.addressPinPlaceholder}
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {errors.addressPin && (
                    <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{errors.addressPin}</span>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 3: Recap, Contact Info, Payment & Confirm */}
            {wizardStep === 3 && (
              <div className="space-y-4">
                {/* Compact Step 1 & 2 Recap with 1-Click Edit */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {uiText(lang).ux.wizardRecapTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWizardStep(1)}
                      className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                    >
                      {uiText(lang).ux.wizardEditStep}
                    </button>
                  </div>
                  <div className="text-slate-700 font-medium">{serviceType}</div>
                  <div className="text-slate-600 tabular-nums">
                    {preferredDate} · {preferredTimeSlot} · {neighborhood} (
                    {t.cities[provider.location.city]})
                  </div>
                </div>

                {/* Client Name & Moroccan Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-client-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {t.fullNameLabel} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="booking-client-name"
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder={t.fullNamePlaceholder}
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {errors.clientName && (
                      <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{errors.clientName}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="booking-client-phone"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {t.phoneLabel} <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                      <input
                        id="booking-client-phone"
                        type="tel"
                        dir="ltr"
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        placeholder="+212661234567"
                        className="w-full min-h-[42px] ps-9 pe-3.5 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    {errors.clientPhone && (
                      <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{errors.clientPhone}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Payment Method Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.paymentMethodLabel} <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash_on_completion')}
                      className="p-3.5 rounded-xl border text-start transition-colors cursor-pointer flex items-start gap-3 bg-emerald-50/70 border-emerald-600 ring-1 ring-emerald-600"
                    >
                      <Banknote className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900">
                            {t.paymentCashLabel}
                          </span>
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · {uiText(lang).booking.n0Frais}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {t.paymentCashDesc}
                        </div>
                      </div>
                    </button>

                    <div
                      aria-disabled="true"
                      className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-start flex items-start gap-3 opacity-75 cursor-not-allowed"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-700">
                            {t.paymentCmiLabel}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            · {t.paymentCmiComingSoonBadge}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {uiText(lang).booking.activationProchaineViaPasserelleCmiCertifiee}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Persistent Compact Live Price Summary + Wizard Controls */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{t.estimatedTotalLabel}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {catalogEstimate.pricingModel === 'fixed'
                      ? uiText(lang).booking.catalogFixedPriceHint
                      : catalogEstimate.pricingModel === 'quote_required'
                      ? uiText(lang).booking.catalogQuoteVisitHint
                      : uiText(lang).booking.catalogHourlyHint}
                  </p>
                </div>
                <div className="text-base font-bold tabular-nums text-slate-900 shrink-0">
                  {formatMadCurrency(estimatedMad, lang)}
                </div>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                {wizardStep === 1 ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 min-h-[42px] text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    {t.closeBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setErrors({});
                      setWizardStep((prev) => (prev === 3 ? 2 : 1));
                    }}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[42px] text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? (
                      <ArrowRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowLeft className="w-3.5 h-3.5" />
                    )}
                    <span>{uiText(lang).ux.wizardBackBtn}</span>
                  </button>
                )}

                {wizardStep < 3 ? (
                  <button
                    type="button"
                    onClick={handleAdvanceStep}
                    data-testid="booking-wizard-next-btn"
                    className="inline-flex items-center gap-1.5 px-5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{uiText(lang).ux.wizardNextBtn}</span>
                    {lang === 'ar' ? (
                      <ArrowLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    data-testid="booking-wizard-submit-btn"
                    className="px-5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isSubmitting ? t.submittingRequestBtn : t.submitRequestBtn}
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
