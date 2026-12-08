import React, { useMemo, useState } from 'react';
import {
  Search,
  Calendar,
  MessageSquare,
  RotateCcw,
  Star,
  Eye,
  XCircle,
  Clock,
  CheckCircle2,
  AlertCircle,
  Compass,
  Loader2,
} from 'lucide-react';
import {
  canTransitionBookingStatus,
  formatMadCurrency,
  type BookingRecord,
  type BookingStatus,
  type LanguageCode,
  type VettedProvider,
} from '../../utils/marketplace.ts';
import type { Translations } from '../../i18n/translations.ts';
import {
  computeClientBookingHistorySummary,
  filterAndSortBookingHistory,
  type BookingHistoryFilter,
  type BookingHistorySort,
} from '../../utils/profileLogic.ts';
import { uiText } from '../../i18n/uiCopy.ts';
import { CompactBookingStepper } from '../BookingTimeline.tsx';
import { useToast } from '../ToastProvider.tsx';

interface ClientBookingHistorySectionProps {
  clientUid: string;
  bookings: BookingRecord[];
  allProviders: VettedProvider[];
  lang: LanguageCode;
  t: Translations;
  onExploreServices: () => void;
  onOpenDetail: (booking: BookingRecord) => void;
  onOpenChat: (booking: BookingRecord) => void;
  onOpenReschedule: (booking: BookingRecord) => void;
  onOpenCancel: (booking: BookingRecord) => void;
  onOpenReview: (booking: BookingRecord) => void;
  onRebookProvider: (provider: VettedProvider) => void;
  onCompleteBooking?: (booking: BookingRecord) => Promise<boolean | void> | void;
}

export const ClientBookingHistorySection: React.FC<ClientBookingHistorySectionProps> = ({
  clientUid,
  bookings,
  allProviders,
  lang,
  t,
  onExploreServices,
  onOpenDetail,
  onOpenChat,
  onOpenReschedule,
  onOpenCancel,
  onOpenReview,
  onRebookProvider,
  onCompleteBooking,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).profile;
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<BookingHistoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<BookingHistorySort>('newest');
  const [completingBookingId, setCompletingBookingId] = useState<string | null>(null);

  const handleCompleteBooking = async (booking: BookingRecord) => {
    if (!onCompleteBooking || completingBookingId) return;
    setCompletingBookingId(booking.id);
    try {
      const result = await onCompleteBooking(booking);
      if (result === false) {
        showToast(uiText(isAr).booking.impossibleDeMettreAJourLe, 'error');
        return;
      }
      showToast(uiText(isAr).ux.toastStatusCompleted, 'success');
    } catch {
      showToast(uiText(isAr).booking.impossibleDeMettreAJourLe, 'error');
    } finally {
      setCompletingBookingId(null);
    }
  };

  const summary = useMemo(
    () => computeClientBookingHistorySummary(bookings, clientUid),
    [bookings, clientUid]
  );

  const filteredBookings = useMemo(
    () =>
      filterAndSortBookingHistory(bookings, clientUid, {
        statusFilter,
        searchQuery,
        sortBy,
      }),
    [bookings, clientUid, statusFilter, searchQuery, sortBy]
  );

  const providersById = useMemo(() => {
    const map = new Map<string, VettedProvider>();
    for (const p of allProviders) {
      map.set(p.id, p);
    }
    return map;
  }, [allProviders]);

  const getStatusPresentation = (status: BookingStatus) => {
    switch (status) {
      case 'pending':
        return { label: t.statusPending, tone: 'text-amber-700', Icon: Clock };
      case 'accepted':
        return { label: t.statusAccepted, tone: 'text-emerald-700', Icon: CheckCircle2 };
      case 'in_progress':
        return { label: t.statusInProgress, tone: 'text-sky-700', Icon: Clock };
      case 'completed':
        return { label: t.statusCompleted, tone: 'text-emerald-800', Icon: CheckCircle2 };
      case 'reviewed':
        return { label: t.statusReviewed, tone: 'text-slate-700', Icon: Star };
      case 'cancelled':
      default:
        return { label: t.statusCancelled, tone: 'text-rose-700', Icon: AlertCircle };
    }
  };

  const filterButtons: Array<{ id: BookingHistoryFilter; label: string; count: number }> = [
    { id: 'all', label: copy.filtreToutes, count: summary.total },
    { id: 'active', label: copy.filtreActives, count: summary.activeCount },
    { id: 'completed', label: copy.filtreTerminees, count: summary.completedCount },
    { id: 'cancelled', label: copy.filtreAnnulees, count: summary.cancelledCount },
  ];

  const hasActiveFilters = statusFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <section
      aria-labelledby="profile-bookings-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-slate-200 space-y-1">
        <h2 id="profile-bookings-heading" className="text-base font-bold text-slate-900">
          {copy.historiqueTitre}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">{copy.historiqueSubtitle}</p>
      </div>

      {/* Single-elevation 4-column summary strip (hairline dividers, tabular-nums) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200 border-b border-slate-200 bg-slate-50/60">
        <div className="p-4">
          <div className="text-xs text-slate-500">{copy.kpiTotalReservations}</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">{summary.total}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{copy.kpiEnCours}</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700">
            {summary.activeCount}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{copy.kpiTerminees}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-bold tabular-nums text-slate-900">
              {summary.completedCount}
            </span>
            {summary.pendingReviewsCount > 0 && (
              <span className="text-xs font-medium text-amber-700 tabular-nums">
                · {summary.pendingReviewsCount} {copy.avisEnAttente}
              </span>
            )}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{copy.kpiTotalDepense}</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">
            {formatMadCurrency(summary.totalSpentMad, lang)}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="p-4 sm:px-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="group"
          aria-label={copy.historiqueTitre}
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
        >
          {filterButtons.map((btn) => {
            const active = statusFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setStatusFilter(btn.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {btn.label}{' '}
                <span className="tabular-nums text-slate-400 font-normal">({btn.count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.rechercherReservationPlaceholder}
              aria-label={copy.rechercherReservationPlaceholder}
              className="w-full min-h-[40px] ps-9 pe-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as BookingHistorySort)}
            aria-label={copy.triPlusRecentes}
            className="min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
          >
            <option value="newest">{copy.triPlusRecentes}</option>
            <option value="oldest">{copy.triPlusAnciennes}</option>
            <option value="amount_desc">{copy.triMontantDecroissant}</option>
          </select>
        </div>
      </div>

      {/* Booking Rows or Empty State */}
      {filteredBookings.length === 0 ? (
        <div className="p-8 sm:p-12 text-center space-y-4">
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {hasActiveFilters ? copy.aucuneReservationFiltre : copy.aucuneReservationHistorique}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setSearchQuery('');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[40px] text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{copy.reinitialiserFiltres}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onExploreServices}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[40px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <Compass className="w-4 h-4" />
              <span>{copy.explorerLesMaalems}</span>
            </button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-slate-200">
          {filteredBookings.map((booking) => {
            const statusMeta = getStatusPresentation(booking.status);
            const StatusIcon = statusMeta.Icon;
            const matchedProvider = providersById.get(booking.providerId);
            const canModify = booking.status === 'pending' || booking.status === 'accepted';
            const canComplete =
              Boolean(onCompleteBooking) &&
              canTransitionBookingStatus(booking.status, 'completed', 'client');
            const canReview = booking.status === 'completed';
            const canRebook =
              Boolean(matchedProvider) &&
              (booking.status === 'completed' ||
                booking.status === 'reviewed' ||
                booking.status === 'cancelled');

            return (
              <li
                key={booking.id}
                className="p-4 sm:px-6 hover:bg-slate-50/70 transition-colors flex flex-col gap-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="font-mono tabular-nums font-semibold text-slate-500">
                        {booking.bookingRef}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${statusMeta.tone}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{statusMeta.label}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {booking.preferredDate} ({booking.preferredTimeSlot})
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      {booking.serviceType}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{booking.providerName}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>
                        {t.cities[booking.city]} ({booking.neighborhood})
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>
                        {booking.paymentMethod === 'cmi_escrow'
                          ? t.paymentCmiLabel
                          : t.paymentCashLabel}
                      </span>
                    </div>
                  </div>

                  <div className="text-start sm:text-end shrink-0">
                    <div className="text-sm font-bold tabular-nums text-slate-900">
                      {formatMadCurrency(booking.estimatedMad, lang)}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {booking.createdAtIso}
                    </div>
                  </div>
                </div>

                <CompactBookingStepper booking={booking} lang={lang} />

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenDetail(booking)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{copy.voirDetails}</span>
                  </button>

                  {booking.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onOpenChat(booking)}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{copy.discuter}</span>
                    </button>
                  )}

                  {canModify && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenReschedule(booking)}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{copy.reprogrammer}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCancel(booking)}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{copy.annuler}</span>
                      </button>
                    </>
                  )}

                  {canComplete && (
                    <button
                      type="button"
                      disabled={completingBookingId === booking.id}
                      onClick={() => void handleCompleteBooking(booking)}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {completingBookingId === booking.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {completingBookingId === booking.id
                          ? uiText(isAr).booking.updatingStatus
                          : uiText(isAr).booking.clientConfirmCompletionBtn}
                      </span>
                    </button>
                  )}

                  {canReview && (
                    <button
                      type="button"
                      onClick={() => onOpenReview(booking)}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>{copy.laisserUnAvis}</span>
                    </button>
                  )}

                  {canRebook && matchedProvider && (
                    <button
                      type="button"
                      onClick={() => onRebookProvider(matchedProvider)}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{copy.reserverANouveau}</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
