import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { interpolateCopy, uiText } from '../i18n/uiCopy.ts';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  TIME_SLOTS,
  formatMadCurrency,
  generateJobPostIds,
  getTodayIsoDate,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
  type TimeSlot,
  type UserProfileRecord,
  type VettedProvider,
} from '../utils/marketplace.ts';
import { findSosAvailableProviders } from '../utils/sosExpressLane.ts';
import {
  TRADE_META,
  getTradeShortLabel,
  shouldShowRawProviderCount,
} from '../utils/tradeMeta.ts';
import {
  validatePostJobStep,
  type PostJobWizardStep,
} from '../utils/uxHelpers.ts';
import type { Translations } from '../i18n/translations.ts';
import type { CreateJobPostPayload } from '../hooks/useJobPosts.ts';
import type { LeadAlertDispatchSummary } from '../utils/whatsappLeadAlerts.ts';
import {
  revokePreviewObjectUrl,
  uploadMarketplacePhoto,
  validateImageFile,
} from '../utils/storageUpload.ts';
import { mapProfileSaveError } from '../utils/authHelpers.ts';
import { PhoneOtpVerificationBox } from './PhoneOtpVerificationBox.tsx';
import type { CatalogSystemConfig } from '../types/admin.ts';
import { getActiveCities, getActiveTrades } from '../utils/catalogHelpers.ts';
import { CLIENT_SEGMENTS, type ClientSegment } from '../utils/marketplace.ts';

const MAX_PROBLEM_PHOTOS = 3;

interface StagedProblemPhoto {
  file: File;
  previewUrl: string;
}

interface PostJobModalProps {
  lang: LanguageCode;
  t: Translations;
  firebaseUser: User | null;
  userProfile: UserProfileRecord | null;
  providers?: VettedProvider[];
  initialCategory?: ServiceCategory;
  initialCity?: MoroccanCity;
  initialUrgency?: JobUrgency;
  requireClientPhoneOtp?: boolean;
  catalog?: CatalogSystemConfig | null;
  onBookSosProviderDirectly?: (provider: VettedProvider) => void;
  onCreateJobPost: (payload: CreateJobPostPayload) => Promise<string>;
  lastLeadAlertDispatch?: LeadAlertDispatchSummary | null;
  onClearLastLeadAlertDispatch?: () => void;
  onClose: () => void;
}

export const PostJobModal: React.FC<PostJobModalProps> = ({
  lang,
  t,
  firebaseUser,
  userProfile,
  providers,
  initialCategory,
  initialCity,
  initialUrgency,
  requireClientPhoneOtp = false,
  catalog = null,
  onBookSosProviderDirectly,
  onCreateJobPost,
  lastLeadAlertDispatch,
  onClearLastLeadAlertDispatch,
  onClose,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr);
  const ux = copy.ux;
  const sosCopy = copy.sosExpress;
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const preGeneratedIds = useMemo(() => generateJobPostIds(), []);
  const activeTrades = useMemo(() => getActiveTrades(catalog), [catalog]);
  const activeCities = useMemo(() => getActiveCities(catalog), [catalog]);

  const [step, setStep] = useState<PostJobWizardStep>(1);
  const [clientName, setClientName] = useState(
    userProfile?.fullName ?? firebaseUser?.displayName ?? ''
  );
  const [clientPhone, setClientPhone] = useState(userProfile?.phone ?? '+2126');
  const [clientSegment, setClientSegment] = useState<ClientSegment>(
    userProfile?.clientSegment ?? 'household'
  );
  const [verifiedPhoneE164, setVerifiedPhoneE164] = useState<string | null>(
    firebaseUser?.phoneNumber ?? null
  );

  useEffect(() => {
    let cancelled = false;
    if (!firebaseUser) {
      setVerifiedPhoneE164(null);
      return;
    }
    if (firebaseUser.phoneNumber) {
      setVerifiedPhoneE164(firebaseUser.phoneNumber);
      return;
    }
    if (typeof firebaseUser.getIdTokenResult !== 'function') {
      return;
    }
    void firebaseUser
      .getIdTokenResult()
      .then((res) => {
        if (cancelled) return;
        const claim = res?.claims?.phoneVerifiedE164;
        if (typeof claim === 'string' && claim.startsWith('+212')) {
          setVerifiedPhoneE164(claim);
        }
      })
      .catch(() => {
        // user can verify inline via OTP box
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ServiceCategory>(() => {
    const preferred = initialCategory ?? 'Plomberie';
    return activeTrades.includes(preferred) ? preferred : activeTrades[0] ?? 'Plomberie';
  });
  const [city, setCity] = useState<MoroccanCity>(() => {
    const preferred = initialCity ?? userProfile?.city ?? 'Casablanca';
    return activeCities.includes(preferred) ? preferred : activeCities[0] ?? 'Casablanca';
  });
  const [neighborhood, setNeighborhood] = useState(userProfile?.neighborhood ?? '');
  const [budgetMad, setBudgetMad] = useState<number>(300);
  const [urgency, setUrgency] = useState<JobUrgency>(initialUrgency ?? 'urgent');
  const [preferredDate, setPreferredDate] = useState(todayIso);
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<TimeSlot>('09:00 - 12:00');
  const [description, setDescription] = useState('');
  const [stagedPhotos, setStagedPhotos] = useState<StagedProblemPhoto[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdJobRef, setCreatedJobRef] = useState<string | null>(null);

  const sosMatch = useMemo(
    () =>
      findSosAvailableProviders({
        providers: providers ?? [],
        city,
        category,
        neighborhood,
        excludeUid: firebaseUser?.uid ?? null,
        maxPreview: 3,
      }),
    [providers, city, category, neighborhood, firebaseUser?.uid]
  );

  const stagedPhotosRef = useRef<StagedProblemPhoto[]>([]);
  stagedPhotosRef.current = stagedPhotos;

  const onClearLastLeadAlertDispatchRef = useRef(onClearLastLeadAlertDispatch);
  onClearLastLeadAlertDispatchRef.current = onClearLastLeadAlertDispatch;

  useEffect(() => {
    onClearLastLeadAlertDispatchRef.current?.();
    return () => {
      stagedPhotosRef.current.forEach((item) => revokePreviewObjectUrl(item.previewUrl));
    };
  }, []);

  const handleCloseModal = () => {
    onClearLastLeadAlertDispatch?.();
    onClose();
  };

  const activeAlertSummary =
    createdJobRef &&
    lastLeadAlertDispatch &&
    (lastLeadAlertDispatch.jobId === preGeneratedIds.jobId ||
      lastLeadAlertDispatch.jobRef === createdJobRef)
      ? lastLeadAlertDispatch
      : null;

  const urgencyOptions: Array<{
    id: JobUrgency;
    title: string;
    desc: string;
    Icon: typeof Zap;
  }> = [
    {
      id: 'urgent',
      title: ux.postJobUrgencyTodayTitle,
      desc: ux.postJobUrgencyTodayDesc,
      Icon: Zap,
    },
    {
      id: 'this_week',
      title: ux.postJobUrgencyWeekTitle,
      desc: ux.postJobUrgencyWeekDesc,
      Icon: Calendar,
    },
    {
      id: 'flexible',
      title: ux.postJobUrgencyPlannedTitle,
      desc: ux.postJobUrgencyPlannedDesc,
      Icon: Clock,
    },
  ];

  const wizardSteps: Array<{ id: PostJobWizardStep; label: string }> = [
    { id: 1, label: ux.postJobStep1Label },
    { id: 2, label: ux.postJobStep2Label },
    { id: 3, label: ux.postJobStep3Label },
  ];

  const buildValidationInput = () => ({
    category,
    title,
    description,
    urgency,
    city,
    neighborhood,
    budgetMad,
    preferredDate,
    todayIso,
    preferredTimeSlot,
    clientName,
    clientPhone,
  });

  const handleNextStep = () => {
    setSubmitError(null);
    const check = validatePostJobStep(step, buildValidationInput(), lang);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    setStep((prev) => (prev < 3 ? ((prev + 1) as PostJobWizardStep) : prev));
  };

  const handlePrevStep = () => {
    setErrors({});
    setSubmitError(null);
    setStep((prev) => (prev > 1 ? ((prev - 1) as PostJobWizardStep) : prev));
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setPhotoError(null);

    const remainingSlots = MAX_PROBLEM_PHOTOS - stagedPhotos.length;
    if (remainingSlots <= 0) {
      setPhotoError(ux.postJobPhotosMaxReached);
      e.target.value = '';
      return;
    }

    const candidates = files.slice(0, remainingSlots);
    const newlyStaged: StagedProblemPhoto[] = [];
    let firstError: string | null = null;

    for (const file of candidates) {
      const check = validateImageFile(file, lang);
      if (!check.valid) {
        if (!firstError) {
          firstError = check.error ?? copy.common.impossibleDeTeleverserLaPhoto;
        }
        continue;
      }
      newlyStaged.push({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (newlyStaged.length > 0) {
      setStagedPhotos((prev) => [...prev, ...newlyStaged].slice(0, MAX_PROBLEM_PHOTOS));
    }
    if (firstError) {
      setPhotoError(firstError);
    }
    e.target.value = '';
  };

  const handleRemovePhoto = (indexToRemove: number) => {
    setStagedPhotos((prev) => {
      const removed = prev[indexToRemove];
      if (removed) revokePreviewObjectUrl(removed.previewUrl);
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
    setPhotoError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || createdJobRef) return;
    setSubmitError(null);

    if (step < 3) {
      handleNextStep();
      return;
    }

    const step1Check = validatePostJobStep(1, buildValidationInput(), lang);
    if (!step1Check.valid) {
      setErrors(step1Check.errors);
      setStep(1);
      return;
    }

    const step2Check = validatePostJobStep(2, buildValidationInput(), lang);
    if (!step2Check.valid) {
      setErrors(step2Check.errors);
      setStep(2);
      return;
    }

    const step3Check = validatePostJobStep(3, buildValidationInput(), lang);
    if (!step3Check.valid) {
      setErrors(step3Check.errors);
      setStep(3);
      return;
    }

    if (requireClientPhoneOtp && verifiedPhoneE164 !== step3Check.normalizedPhone) {
      setErrors({ clientPhone: copy.booking.otpRequiredError });
      setStep(3);
      return;
    }

    setErrors({});
    setPhotoError(null);
    setIsSubmitting(true);
    try {
      const uploadedUrls: string[] = [];
      if (stagedPhotos.length > 0) {
        setIsUploadingPhoto(true);
        try {
          for (const staged of stagedPhotos) {
            const res = await uploadMarketplacePhoto({
              file: staged.file,
              scope: 'jobPosts',
              entityId: preGeneratedIds.jobId,
              userId: firebaseUser?.uid ?? null,
              lang,
            });
            uploadedUrls.push(res.url);
          }
        } finally {
          setIsUploadingPhoto(false);
        }
      }

      const ref = await onCreateJobPost({
        jobId: preGeneratedIds.jobId,
        jobRef: preGeneratedIds.jobRef,
        clientName: clientName.trim(),
        clientPhone: step3Check.normalizedPhone,
        clientSegment,
        title: title.trim(),
        category,
        city,
        neighborhood: neighborhood.trim(),
        description: description.trim(),
        budgetMad: Math.round(budgetMad),
        urgency,
        preferredDate,
        preferredTimeSlot,
        problemPhotoUrl: uploadedUrls[0] || undefined,
        problemPhotoUrls: uploadedUrls.length > 0 ? uploadedUrls : undefined,
      });
      setCreatedJobRef(ref);
    } catch (err) {
      setSubmitError(mapProfileSaveError(err, lang));
    } finally {
      setIsSubmitting(false);
    }
  };

  const SelectedTradeIcon = TRADE_META[category].icon;
  const selectedUrgencyObj =
    urgencyOptions.find((u) => u.id === urgency) ?? urgencyOptions[0];
  const NextArrow = isAr ? ChevronLeft : ChevronRight;
  const BackArrow = isAr ? ChevronRight : ChevronLeft;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-job-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-5 sm:p-7 shadow-xl my-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{copy.booking.recevezDesDevisDeMaalems}</span>
            </div>
            <h2 id="post-job-modal-title" className="text-lg sm:text-xl font-bold text-slate-900">
              {copy.booking.publierUnBesoinUneMission}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {copy.booking.decrivezVotreBesoinEtVotreBudget}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label={t.closeBtn}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdJobRef ? (
          <div className="py-6 text-center space-y-5">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-slate-900">
                {copy.booking.votreAnnonceEstEnLigne}
              </h3>
              <p className="text-xs font-mono-tabular font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 inline-block px-3 py-1 rounded-full">
                {createdJobRef}
              </p>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed pt-1">
                {copy.booking.votreBesoinEstDesormaisVisiblePar}
              </p>
            </div>

            {activeAlertSummary && (
              <div
                data-testid="post-job-whatsapp-alerts-card"
                className="text-start bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3"
              >
                {activeAlertSummary.totalMatched > 0 ? (
                  <>
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                        <BellRing className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-bold text-slate-900">
                          {interpolateCopy(ux.whatsappAlertsClientSummaryTitle, {
                            v0: activeAlertSummary.totalMatched,
                          })}
                        </p>
                        {activeAlertSummary.expressLaneActive &&
                          (activeAlertSummary.availableNowMatches ?? 0) > 0 && (
                            <p
                              data-testid="post-job-confirm-sos-express"
                              className="text-[11px] font-semibold text-amber-800 flex items-center gap-1"
                            >
                              <Zap className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {shouldShowRawProviderCount(
                                  activeAlertSummary.availableNowMatches ?? 0
                                )
                                  ? interpolateCopy(sosCopy.confirmExpressCount, {
                                      v0: activeAlertSummary.availableNowMatches ?? 0,
                                    })
                                  : sosCopy.confirmExpressQualitative}
                              </span>
                            </p>
                          )}
                        {activeAlertSummary.neighborhoodMatches > 0 && (
                          <p className="text-[11px] font-semibold text-emerald-800">
                            {interpolateCopy(ux.whatsappAlertsClientNeighborhoodCount, {
                              v0: activeAlertSummary.neighborhoodMatches,
                            })}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {activeAlertSummary.gatewayConfigured && activeAlertSummary.sentCount > 0
                            ? ux.whatsappAlertsClientGatewayLive
                            : ux.whatsappAlertsClientGatewayQueued}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {activeAlertSummary.results.slice(0, 4).map((recipient) => (
                        <div
                          key={recipient.providerId}
                          className="bg-white border border-emerald-100 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {recipient.providerName}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px]">
                              {recipient.expressLane && (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                  <Zap className="w-3 h-3 shrink-0" />
                                  <span>{sosCopy.confirmRecipientExpressTag}</span>
                                </span>
                              )}
                              {recipient.expressLane && (
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                              )}
                              <span
                                className={`font-semibold ${
                                  recipient.matchScope === 'neighborhood'
                                    ? 'text-emerald-800'
                                    : 'text-slate-700'
                                }`}
                              >
                                {recipient.matchScope === 'neighborhood'
                                  ? ux.whatsappAlertsMatchNeighborhood
                                  : ux.whatsappAlertsMatchCity}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-slate-500">
                                {recipient.deliveryStatus === 'sent'
                                  ? ux.whatsappAlertsStatusSent
                                  : ux.whatsappAlertsStatusQueued}
                              </span>
                            </div>
                          </div>

                          {recipient.whatsappDeeplink && (
                            <a
                              href={recipient.whatsappDeeplink}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`post-job-wa-link-${recipient.providerId}`}
                              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors shrink-0"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>{ux.whatsappAlertsClientSendWaBtn}</span>
                              <ExternalLink className="w-3 h-3 rtl:-scale-x-100" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {ux.whatsappAlertsClientNoMatch}
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCloseModal}
              className="px-6 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              {copy.booking.voirDansMonTableauDeBord}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="pt-4 space-y-5">
            {/* 3-Step Visual Progress Bar */}
            <nav
              aria-label={ux.wizardStepOf}
              data-testid="post-job-wizard-stepper"
              className="grid grid-cols-3 gap-2"
            >
              {wizardSteps.map((s) => {
                const isActive = step === s.id;
                const isCompleted = step > s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={s.id > step}
                    onClick={() => {
                      if (s.id < step) {
                        setErrors({});
                        setStep(s.id);
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 min-h-[44px] rounded-xl text-xs font-semibold border transition-colors ${
                      isActive
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : isCompleted
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                        : 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
                    }`}
                  >
                    {isCompleted && <Check className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">{s.label}</span>
                  </button>
                );
              })}
            </nav>

            {submitError && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* STEP 1: Pick Trade Icon + Brief Problem Summary */}
            {step === 1 && (
              <div data-testid="post-job-step-1" className="space-y-4">
                <p
                  data-testid="post-job-quote-cap-banner"
                  className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5"
                >
                  {ux.postJobQuoteCapBanner}
                </p>
                <div>
                  <label className="block text-xs font-bold text-slate-900 mb-2">
                    {ux.postJobPickTradeTitle} <span className="text-rose-600">*</span>
                  </label>
                  <div
                    data-testid="post-job-trade-grid"
                    className="grid grid-cols-3 sm:grid-cols-4 gap-2"
                  >
                    {activeTrades.map((cat) => {
                      const TradeIcon = TRADE_META[cat].icon;
                      const selected = category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          data-testid={`post-job-trade-${cat}`}
                          aria-pressed={selected}
                          onClick={() => setCategory(cat)}
                          className={`flex flex-col items-center justify-center gap-1.5 p-2.5 min-h-[70px] rounded-xl border text-center transition-colors cursor-pointer ${
                            selected
                              ? 'bg-emerald-50 border-emerald-700 text-emerald-900 ring-1 ring-emerald-700'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-slate-50'
                          }`}
                        >
                          <TradeIcon
                            className={`w-5 h-5 ${
                              selected ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          />
                          <span className="text-[11px] font-semibold leading-tight line-clamp-2">
                            {getTradeShortLabel(cat, lang)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {errors.category && (
                    <p className="text-xs text-rose-600 mt-1">{errors.category}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="post-job-title-input"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {copy.booking.titreDuBesoin} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="post-job-title-input"
                    data-testid="post-job-title-input"
                    type="text"
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={copy.booking.exReparationFuiteSousEvierPose}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {errors.title && (
                    <p className="text-xs text-rose-600 mt-1">{errors.title}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="post-job-description-input"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t.requestDescriptionLabel} <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="post-job-description-input"
                    data-testid="post-job-description-input"
                    rows={3}
                    maxLength={800}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t.requestDescriptionPlaceholder}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {errors.description && (
                    <p className="text-xs text-rose-600 mt-1">{errors.description}</p>
                  )}
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {copy.booking.segmentLabel}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {CLIENT_SEGMENTS.map((seg) => {
                      const activeSeg = clientSegment === seg;
                      const label =
                        seg === 'household'
                          ? copy.booking.segmentHousehold
                          : seg === 'airbnb_host'
                          ? copy.booking.segmentAirbnb
                          : seg === 'syndic'
                          ? copy.booking.segmentSyndic
                          : copy.booking.segmentBusiness;
                      return (
                        <button
                          key={seg}
                          type="button"
                          data-testid={`post-job-segment-${seg}`}
                          aria-pressed={activeSeg}
                          onClick={() => setClientSegment(seg)}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            activeSeg
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Urgency + City & Neighborhood + 1-3 Problem Photos + Budget/Schedule */}
            {step === 2 && (
              <div data-testid="post-job-step-2" className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-900 mb-2">
                    {copy.booking.niveauDUrgence} <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {urgencyOptions.map((u) => {
                      const UrgencyIcon = u.Icon;
                      const selected = urgency === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          data-testid={`post-job-urgency-${u.id}`}
                          aria-pressed={selected}
                          onClick={() => setUrgency(u.id)}
                          className={`p-3 min-h-[64px] rounded-xl border text-start flex items-start gap-2.5 transition-colors cursor-pointer ${
                            selected
                              ? u.id === 'urgent'
                                ? 'bg-amber-50 border-amber-600 text-amber-950 ring-1 ring-amber-600'
                                : 'bg-emerald-50 border-emerald-700 text-emerald-950 ring-1 ring-emerald-700'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <UrgencyIcon
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              selected
                                ? u.id === 'urgent'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                                : 'text-slate-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-snug">{u.title}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {u.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live SOS Dépannage Express Lane: pairs Urgent 24h directly with "Disponible maintenant" artisans in selected city */}
                {urgency === 'urgent' && providers !== undefined && (
                  <div
                    data-testid="post-job-sos-express-panel"
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      sosMatch.availableInCityTrade.length > 0
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <Zap
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            sosMatch.availableInCityTrade.length > 0
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            {interpolateCopy(sosCopy.panelTitle, { v0: t.cities[city] })}
                          </p>
                          {sosMatch.availableInCityTrade.length > 0 ? (
                            <p
                              data-testid="post-job-sos-online-count"
                              className="text-[11px] font-semibold text-amber-900 tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5"
                            >
                              <span>
                                {shouldShowRawProviderCount(sosMatch.availableInCityTrade.length)
                                  ? interpolateCopy(sosCopy.onlineCountLabel, {
                                      v0: sosMatch.availableInCityTrade.length,
                                    })
                                  : sosCopy.onlineAvailableQualitative}
                              </span>
                              {sosMatch.fastestResponseMinutes !== null && (
                                <>
                                  <span aria-hidden="true" className="text-amber-400">
                                    ·
                                  </span>
                                  <span>
                                    {interpolateCopy(sosCopy.fastestResponseLabel, {
                                      v0: sosMatch.fastestResponseMinutes,
                                    })}
                                  </span>
                                </>
                              )}
                              {sosMatch.availableInNeighborhoodCount > 0 && (
                                <>
                                  <span aria-hidden="true" className="text-amber-400">
                                    ·
                                  </span>
                                  <span className="text-emerald-800">
                                    {shouldShowRawProviderCount(
                                      sosMatch.availableInNeighborhoodCount
                                    )
                                      ? interpolateCopy(sosCopy.neighborhoodMatchNote, {
                                          v0: sosMatch.availableInNeighborhoodCount,
                                        })
                                      : sosCopy.neighborhoodMatchQualitative}
                                  </span>
                                </>
                              )}
                            </p>
                          ) : (
                            <p
                              data-testid="post-job-sos-empty-notice"
                              className="text-[11px] font-medium text-slate-700 mt-0.5"
                            >
                              {interpolateCopy(sosCopy.emptyTitle, {
                                v0: getTradeShortLabel(category, lang),
                                v1: t.cities[city],
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {sosMatch.previewProviders.length > 0 ? (
                      <>
                        <ul
                          data-testid="post-job-sos-providers-list"
                          className="divide-y divide-amber-200/70 border-t border-amber-200/70"
                        >
                          {sosMatch.previewProviders.map((provider) => {
                            const displayName = isAr
                              ? provider.fullNameAr || provider.fullNameFr
                              : provider.fullNameFr;
                            return (
                              <li
                                key={provider.id}
                                data-testid={`post-job-sos-provider-${provider.id}`}
                                className="py-2 flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {displayName}
                                  </div>
                                  <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                                    <span>{provider.location.quartier}</span>
                                    <span aria-hidden="true" className="text-slate-300">
                                      ·
                                    </span>
                                    <span className="font-medium text-emerald-800">
                                      ~{provider.responseMinutes} min
                                    </span>
                                    <span aria-hidden="true" className="text-slate-300">
                                      ·
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 text-slate-700">
                                      <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                      {provider.ratingAvg.toFixed(1)}
                                    </span>
                                    {provider.verifiedBadge && (
                                      <>
                                        <span aria-hidden="true" className="text-slate-300">
                                          ·
                                        </span>
                                        <span className="inline-flex items-center gap-0.5 text-emerald-800 font-medium">
                                          <ShieldCheck className="w-3 h-3" />
                                          {sosCopy.verifiedLabel}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {onBookSosProviderDirectly && (
                                  <button
                                    type="button"
                                    data-testid={`post-job-sos-direct-book-${provider.id}`}
                                    onClick={() => onBookSosProviderDirectly(provider)}
                                    className="px-2.5 min-h-[34px] text-[11px] font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {sosCopy.directBookBtn}
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        <p className="text-[11px] text-slate-700 leading-relaxed">
                          {sosCopy.dispatchPriorityHint}
                        </p>
                      </>
                    ) : (
                      <div className="space-y-1 text-[11px] text-slate-600 leading-relaxed">
                        <p>{interpolateCopy(sosCopy.emptyBody, { v0: t.cities[city] })}</p>
                        {sosMatch.availableInCityAnyTradeCount > 0 && (
                          <p className="font-medium text-slate-700 tabular-nums">
                            {shouldShowRawProviderCount(sosMatch.availableInCityAnyTradeCount)
                              ? interpolateCopy(sosCopy.emptyOtherTradesHint, {
                                  v0: sosMatch.availableInCityAnyTradeCount,
                                  v1: t.cities[city],
                                })
                              : interpolateCopy(sosCopy.emptyOtherTradesQualitative, {
                                  v0: t.cities[city],
                                })}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="post-job-city-select"
                      className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        {t.cityLabel} <span className="text-rose-600">*</span>
                      </span>
                    </label>
                    <select
                      id="post-job-city-select"
                      value={city}
                      onChange={(e) => setCity(e.target.value as MoroccanCity)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      {activeCities.map((c) => (
                        <option key={c} value={c}>
                          {t.cities[c]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="post-job-neighborhood-input"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {t.neighborhoodLabel} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="post-job-neighborhood-input"
                      data-testid="post-job-neighborhood-input"
                      type="text"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      placeholder={t.neighborhoodPlaceholder}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {errors.neighborhood && (
                      <p className="text-xs text-rose-600 mt-1">{errors.neighborhood}</p>
                    )}
                  </div>
                </div>

                {/* Optional 1-3 Problem Photos */}
                <div
                  data-testid="post-job-photo-section"
                  className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>{ux.postJobPhotosLabel}</span>
                      </span>
                      <p className="text-[11px] text-slate-600 mt-0.5">{ux.postJobPhotosHint}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono-tabular font-semibold text-slate-600">
                        {stagedPhotos.length}/{MAX_PROBLEM_PHOTOS}
                      </span>
                      {stagedPhotos.length < MAX_PROBLEM_PHOTOS && (
                        <label className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 cursor-pointer">
                          <Camera className="w-3.5 h-3.5" />
                          <span>
                            {isUploadingPhoto ? copy.common.upload : ux.postJobAddPhotoBtn}
                          </span>
                          <input
                            type="file"
                            data-testid="post-job-photo-input"
                            accept="image/*"
                            multiple
                            disabled={isUploadingPhoto || isSubmitting}
                            onChange={handlePhotoUpload}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {photoError && <p className="text-xs text-rose-600">{photoError}</p>}

                  {stagedPhotos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2.5 pt-1">
                      {stagedPhotos.map((staged, idx) => (
                        <div
                          key={`${staged.previewUrl}-${idx}`}
                          className="relative aspect-4/3 rounded-lg overflow-hidden border border-slate-200 bg-white"
                        >
                          <img
                            src={staged.previewUrl}
                            alt={`${copy.booking.photo} ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            aria-label={t.removePhotoBtn}
                            onClick={() => handleRemovePhoto(idx)}
                            className="absolute top-1 end-1 w-7 h-7 rounded-md bg-slate-900/75 text-white inline-flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Budget + Date + Time Slot */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="post-job-budget-input"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {copy.booking.budgetEstimeDh} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="post-job-budget-input"
                      type="number"
                      min={50}
                      max={100000}
                      step={10}
                      value={budgetMad}
                      onChange={(e) => setBudgetMad(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {errors.budgetMad && (
                      <p className="text-xs text-rose-600 mt-1">{errors.budgetMad}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="post-job-date-input"
                      className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1"
                    >
                      <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{t.preferredDateLabel}</span>
                    </label>
                    <input
                      id="post-job-date-input"
                      type="date"
                      min={todayIso}
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {errors.preferredDate && (
                      <p className="text-xs text-rose-600 mt-1">{errors.preferredDate}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="post-job-slot-select"
                      className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1"
                    >
                      <Clock className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{t.preferredTimeSlotLabel}</span>
                    </label>
                    <select
                      id="post-job-slot-select"
                      value={preferredTimeSlot}
                      onChange={(e) => setPreferredTimeSlot(e.target.value as TimeSlot)}
                      className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      {TIME_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Confirm Phone Number for WhatsApp/SMS Alerts + Recap */}
            {step === 3 && (
              <div data-testid="post-job-step-3" className="space-y-4">
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      {ux.postJobPhoneConfirmTitle}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {ux.postJobPhoneConfirmHint}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="post-job-name-input"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {t.fullNameLabel} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="post-job-name-input"
                      data-testid="post-job-name-input"
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder={t.fullNamePlaceholder}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {errors.clientName && (
                      <p className="text-xs text-rose-600 mt-1">{errors.clientName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="post-job-phone-input"
                      className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        {t.phoneLabel} <span className="text-rose-600">*</span>
                      </span>
                    </label>
                    <input
                      id="post-job-phone-input"
                      data-testid="post-job-phone-input"
                      type="tel"
                      dir="ltr"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="+212661234567"
                      className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {errors.clientPhone && (
                      <p className="text-xs text-rose-600 mt-1">{errors.clientPhone}</p>
                    )}
                  </div>
                </div>

                {requireClientPhoneOtp && (
                  <PhoneOtpVerificationBox
                    phone={clientPhone}
                    lang={lang}
                    firebaseUser={firebaseUser}
                    verifiedPhoneE164={verifiedPhoneE164}
                    onPhoneVerified={setVerifiedPhoneE164}
                  />
                )}

                {/* Compact Visual Summary Card */}
                <div
                  data-testid="post-job-summary-card"
                  className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{ux.postJobSummaryTitle}</span>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                    >
                      {ux.wizardEditStep}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-slate-900 font-semibold">
                    <SelectedTradeIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{t.categories[category]}</span>
                    <span className="text-slate-400">·</span>
                    <span className="truncate">{title}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                    <span>{selectedUrgencyObj.title}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.cities[city]} – {neighborhood}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular font-semibold text-emerald-800">
                      {formatMadCurrency(budgetMad, lang)}
                    </span>
                    {stagedPhotos.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-medium">
                          {interpolateCopy(ux.postJobAttachedPhotosCount, {
                            v0: stagedPhotos.length,
                          })}
                        </span>
                      </>
                    )}
                  </div>
                  {urgency === 'urgent' && providers !== undefined && (
                    <div
                      data-testid="post-job-summary-sos-lane"
                      className="pt-2 border-t border-slate-200 flex items-center gap-1.5 text-[11px] font-semibold text-amber-900"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        {sosMatch.availableInCityTrade.length > 0
                          ? shouldShowRawProviderCount(sosMatch.availableInCityTrade.length)
                            ? interpolateCopy(sosCopy.summaryExpressActive, {
                                v0: sosMatch.availableInCityTrade.length,
                                v1: t.cities[city],
                              })
                            : interpolateCopy(sosCopy.summaryExpressActiveQualitative, {
                                v0: t.cities[city],
                              })
                          : interpolateCopy(sosCopy.summaryExpressFallback, {
                              v0: t.cities[city],
                            })}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Wizard Action Bar */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              {step === 1 ? (
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 min-h-[44px] text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {copy.common.annuler}
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="post-job-back-btn"
                  onClick={handlePrevStep}
                  className="inline-flex items-center gap-1 px-4 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <BackArrow className="w-4 h-4" />
                  <span>{ux.wizardBackBtn}</span>
                </button>
              )}

              {step < 3 ? (
                <button
                  type="button"
                  data-testid="post-job-next-btn"
                  onClick={handleNextStep}
                  className="inline-flex items-center gap-1.5 px-6 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  <span>{ux.wizardNextBtn}</span>
                  <NextArrow className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  data-testid="post-job-submit-btn"
                  disabled={isSubmitting || isUploadingPhoto}
                  className="px-6 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isUploadingPhoto
                    ? copy.common.upload
                    : isSubmitting
                    ? copy.common.publication
                    : copy.booking.publierMonBesoin}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
