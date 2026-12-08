import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MessageCircle,
  Camera,
  X,
  CheckCircle2,
  AlertTriangle,
  FileWarning,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { uiText } from '../../i18n/uiCopy.ts';
import { useLocale } from '../../app/providers/LocaleContext.tsx';
import { useAuthSession } from '../../app/providers/AuthSessionContext.tsx';
import { useBookingsDomain } from '../../app/providers/BookingsContext.tsx';
import { useInboxNotifications } from '../../app/providers/InboxNotificationsContext.tsx';
import { useProvidersDomain } from '../../app/providers/ProvidersContext.tsx';
import { useDisputes } from '../../hooks/useDisputes.ts';
import {
  DISPUTE_REASONS,
  type DisputeReason,
} from '../../utils/marketplace.ts';
import { uploadMarketplacePhoto } from '../../utils/storageUpload.ts';
import { QuoteAgreementCard } from '../../components/QuoteAgreementCard.tsx';
import {
  buildSupportWhatsAppUrl,
  getSupportStatusLabel,
  simplifySupportStatus,
} from '../../utils/supportHelpers.ts';

function getReasonLabel(reason: DisputeReason, isAr: boolean): string {
  switch (reason) {
    case 'quality_issue':
      return uiText(isAr).disputes.qualiteDuTravailNonConforme;
    case 'no_show':
      return uiText(isAr).disputes.absenceAuRendezVousNoShow;
    case 'pricing_mismatch':
      return uiText(isAr).disputes.ecartParRapportAuDevisTarif;
    case 'property_damage':
      return uiText(isAr).disputes.dommageMaterielConstate;
    case 'payment_issue':
      return uiText(isAr).disputes.incidentDeReglementOuRecu;
    default:
      return uiText(isAr).common.autreMotif;
  }
}

export const DisputesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const preselectedBookingId = searchParams.get('bookingId') ?? '';

  const { lang, t, isAr } = useLocale();
  const { firebaseUser, authReady, isVerified, userProfile } = useAuthSession();
  const { bookings } = useBookingsDomain();
  const inbox = useInboxNotifications();
  const { systemSettings, isProviderAccount } = useProvidersDomain();

  const isDefaultNoop = Boolean(
    (inbox.openDispute as { __isDefaultNoop?: boolean } | undefined)?.__isDefaultNoop
  );
  const usesExternalContext =
    Boolean(inbox.openDispute) && (!isDefaultNoop || (inbox.disputes?.length ?? 0) > 0);
  const liveDisputesApi = useDisputes(
    firebaseUser,
    authReady,
    isVerified,
    lang,
    isProviderAccount,
    !usesExternalContext
  );
  const disputes = usesExternalContext ? inbox.disputes : liveDisputesApi.disputes;
  const openDispute = usesExternalContext ? inbox.openDispute : liveDisputesApi.openDispute;

  const copy = uiText(isAr).disputes;

  const eligibleBookings = useMemo(
    () => bookings.filter((b) => !b.id.startsWith('booking-demo-')),
    [bookings]
  );

  const bookingsById = useMemo(
    () => new Map(bookings.map((b) => [b.id, b])),
    [bookings]
  );

  const [selectedBookingId, setSelectedBookingId] = useState(preselectedBookingId);
  const [reason, setReason] = useState<DisputeReason>('quality_issue');
  const [description, setDescription] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedBooking = useMemo(
    () => eligibleBookings.find((b) => b.id === selectedBookingId) ?? null,
    [eligibleBookings, selectedBookingId]
  );

  useEffect(() => {
    if (preselectedBookingId) {
      setSelectedBookingId(preselectedBookingId);
    }
  }, [preselectedBookingId]);

  useEffect(() => {
    if (!preselectedBookingId && !selectedBookingId && eligibleBookings.length > 0) {
      setSelectedBookingId(eligibleBookings[0].id);
    }
  }, [preselectedBookingId, eligibleBookings, selectedBookingId]);

  const directWhatsAppUrl = useMemo(
    () =>
      buildSupportWhatsAppUrl({
        supportPhone: systemSettings?.supportWhatsAppPhone,
        lang,
        booking: selectedBooking,
        userName: userProfile?.fullName || firebaseUser?.displayName || undefined,
        issueSummary: selectedBooking ? getReasonLabel(reason, isAr) : undefined,
      }),
    [
      systemSettings?.supportWhatsAppPhone,
      lang,
      selectedBooking,
      userProfile?.fullName,
      firebaseUser?.displayName,
      reason,
      isAr,
    ]
  );

  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || evidenceUrls.length >= 4) return;
    setErrorMsg(null);
    setIsUploading(true);
    try {
      const result = await uploadMarketplacePhoto({
        file,
        scope: 'disputes',
        entityId: selectedBookingId || `draft-${Date.now()}`,
        userId: firebaseUser?.uid ?? null,
        lang,
      });
      setEvidenceUrls((prev) => [...prev, result.url].slice(0, 4));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : copy.impossibleDeTeleverserLeJustificatif
      );
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const booking = eligibleBookings.find((b) => b.id === selectedBookingId);
    if (!booking) {
      setErrorMsg(copy.veuillezSelectionnerUneReservationExistante);
      return;
    }

    setIsSubmitting(true);
    try {
      await openDispute({
        booking,
        reason,
        description,
        evidenceUrls,
      });
      setDescription('');
      setEvidenceUrls([]);
      setSuccessMsg(t.disputesSuccessNotice);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : copy.impossibleDOuvrirLeLitige
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
    >
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          {t.disputesTitle}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{t.disputesSubtitle}</p>
      </div>

      {/* Primary Fast Path: Direct WhatsApp Support */}
      <section
        data-testid="disputes-whatsapp-card"
        className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <MessageCircle className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2>{copy.whatsappSupportTitle}</h2>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            {copy.whatsappSupportDesc}
          </p>
          {selectedBooking && (
            <p className="text-xs text-slate-600 tabular-nums pt-0.5">
              <span>{copy.whatsappBookingHint}</span>{' '}
              <span className="font-semibold text-slate-900">
                #{selectedBooking.bookingRef}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{selectedBooking.serviceType}</span>
            </p>
          )}
        </div>

        {directWhatsAppUrl && (
          <a
            data-testid="disputes-whatsapp-support-btn"
            href={directWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>{copy.whatsappSupportBtn}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80 rtl:-scale-x-100" />
          </a>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Simple Issue-Report Form linked to Booking ID */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FileWarning className="w-5 h-5 text-slate-700 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">{t.disputesOpenBtn}</h2>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form
            data-testid="disputes-issue-form"
            onSubmit={(e) => {
              void handleSubmit(e);
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="support-booking-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {copy.reservationConcernee}
              </label>
              <select
                id="support-booking-select"
                data-testid="disputes-booking-select"
                value={selectedBookingId}
                onChange={(e) => setSelectedBookingId(e.target.value)}
                disabled={eligibleBookings.length === 0}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {eligibleBookings.length === 0 ? (
                  <option value="">{copy.aucuneReservationDisponible}</option>
                ) : (
                  eligibleBookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      #{b.bookingRef} — {b.serviceType} ({b.preferredDate})
                    </option>
                  ))
                )}
              </select>
            </div>

            {selectedBooking?.quoteAgreement && (
              <QuoteAgreementCard
                agreement={selectedBooking.quoteAgreement}
                lang={lang}
                variant="full"
                showDisputeEvidenceBanner
              />
            )}

            <div>
              <label
                htmlFor="support-reason-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {copy.motifDuLitige}
              </label>
              <select
                id="support-reason-select"
                data-testid="disputes-reason-select"
                value={reason}
                onChange={(e) => setReason(e.target.value as DisputeReason)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {DISPUTE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {getReasonLabel(r, isAr)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="support-description-textarea"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {copy.descriptionDetaillee}
              </label>
              <textarea
                id="support-description-textarea"
                data-testid="disputes-description-input"
                rows={4}
                required
                minLength={15}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={copy.expliquezPrecisementLaSituationDatesTravaux}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  {t.disputesEvidenceLabel}
                </span>
                <label
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors ${
                    isUploading || evidenceUrls.length >= 4
                      ? 'opacity-50 pointer-events-none'
                      : ''
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{isUploading ? '...' : copy.joindrePhoto}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      void handleEvidenceUpload(e);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {evidenceUrls.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {evidenceUrls.map((url, idx) => (
                    <div key={url} className="relative">
                      <img
                        src={url}
                        alt={`Photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEvidenceUrls((prev) => prev.filter((u) => u !== url))
                        }
                        aria-label={t.removePhotoBtn}
                        className="absolute -top-1.5 -end-1.5 p-0.5 rounded-full bg-rose-600 text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              data-testid="disputes-submit-btn"
              disabled={isSubmitting || isUploading || eligibleBookings.length === 0}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t.disputesSubmitBtn}
            </button>
          </form>
        </section>

        {/* Right: Lightweight Submitted Issue Reports */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {copy.mesDossiersDeMediation}{' '}
              <span className="text-slate-500 font-medium tabular-nums">
                ({disputes.length})
              </span>
            </h2>
          </div>

          {disputes.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ShieldCheck className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {t.disputesEmpty}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {disputes.map((d) => {
                const simplifiedStatus = simplifySupportStatus(d.status);
                const statusLabel = getSupportStatusLabel(d.status, lang);
                const linkedBooking = bookingsById.get(d.bookingId);
                const followUpUrl = buildSupportWhatsAppUrl({
                  supportPhone: systemSettings?.supportWhatsAppPhone,
                  lang,
                  booking: linkedBooking,
                  bookingRefFallback: d.bookingRef,
                  userName: userProfile?.fullName || firebaseUser?.displayName || undefined,
                  issueSummary: getReasonLabel(d.reason, isAr),
                });

                return (
                  <li key={d.id} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">
                          <span className="tabular-nums">#{d.bookingRef}</span>
                          <span aria-hidden="true" className="text-slate-400">
                            {' '}
                            ·{' '}
                          </span>
                          <span>{getReasonLabel(d.reason, isAr)}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                          <span
                            data-testid={`dispute-status-${d.id}`}
                            className={
                              simplifiedStatus === 'resolved'
                                ? 'font-semibold text-emerald-700'
                                : 'font-semibold text-amber-700'
                            }
                          >
                            {statusLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {d.createdAtIso.slice(0, 10)}
                          </span>
                        </div>
                      </div>

                      {followUpUrl && (
                        <a
                          href={followUpUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{copy.whatsappFollowUpBtn}</span>
                        </a>
                      )}
                    </div>

                    {linkedBooking?.quoteAgreement && (
                      <QuoteAgreementCard
                        agreement={linkedBooking.quoteAgreement}
                        lang={lang}
                        variant="compact"
                        showDisputeEvidenceBanner
                      />
                    )}

                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {d.description}
                    </p>

                    {d.evidenceUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {d.evidenceUrls.map((url, idx) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block"
                          >
                            <img
                              src={url}
                              alt={`Photo ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-lg object-cover border border-slate-200 hover:opacity-90"
                            />
                          </a>
                        ))}
                      </div>
                    )}

                    {d.resolutionSummary && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800">
                        <span className="font-semibold text-slate-900">
                          {copy.decisionDeMediation}
                        </span>
                        <span>{d.resolutionSummary}</span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
