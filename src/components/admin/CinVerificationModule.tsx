import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ExternalLink,
  Maximize2,
  MessageCircle,
  RotateCw,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CIN_REJECTION_REASONS,
  type CinRejectionReasonCode,
} from '../../types/admin.ts';
import type { ProviderWallet } from '../../types/wallet.ts';
import type {
  LanguageCode,
  ProviderKycDocumentRecord,
} from '../../utils/marketplace.ts';
import type { AdminProviderExtended } from '../../hooks/useAdminConsoleData.ts';
import { generateArtisanRefCode } from '../../config/pricing.ts';
import { buildAdminCinWhatsAppUrl } from '../../utils/adminDashboardHelpers.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface CinVerificationModuleProps {
  lang: LanguageCode;
  providers: AdminProviderExtended[];
  kycDocuments: ProviderKycDocumentRecord[];
  walletsByUid: Map<string, ProviderWallet>;
  isBusy: boolean;
  onApproveCin: (
    providerUid: string,
    options?: { ofpptVerified?: boolean; reason?: string }
  ) => Promise<unknown>;
  onRejectCin: (
    providerUid: string,
    rejectionReason: string,
    rejectionNote?: string
  ) => Promise<unknown>;
  onToggleOfpptBadge: (providerUid: string, nextValue: boolean) => Promise<unknown>;
  onLogDocumentViewed: (record: ProviderKycDocumentRecord, docLabel: string) => void;
}

type QueueTab = 'pending' | 'verified' | 'rejected';
type ActiveDocKind = 'front' | 'back' | 'diploma';

interface MergedCinDossier {
  uid: string;
  provider?: AdminProviderExtended;
  kyc?: ProviderKycDocumentRecord;
  wallet?: ProviderWallet;
  artisanRefCode: string;
  queueStatus: QueueTab;
  fullName: string;
  phone: string;
  city: string;
  quartier: string;
  trade: string;
  ofpptVerified: boolean;
  submittedAtIso: string;
  rejectionReason?: string;
}

export const CinVerificationModule: React.FC<CinVerificationModuleProps> = ({
  lang,
  providers,
  kycDocuments,
  walletsByUid,
  isBusy,
  onApproveCin,
  onRejectCin,
  onToggleOfpptBadge,
  onLogDocumentViewed,
}) => {
  const copy = adminText(lang).cin;
  const [activeTab, setActiveTab] = useState<QueueTab>('pending');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [activeDocKind, setActiveDocKind] = useState<ActiveDocKind>('front');
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [fullscreenUrl, setFullscreenUrl] = useState<string | null>(null);
  const [grantOfpptOnApprove, setGrantOfpptOnApprove] = useState<boolean>(false);
  const [showRejectForm, setShowRejectForm] = useState<boolean>(false);
  const [rejectionReason, setRejectionReason] = useState<CinRejectionReasonCode>('Photo floue');
  const [rejectionNote, setRejectionNote] = useState<string>('');

  const rejectionReasonLabel = (reason: CinRejectionReasonCode): string => {
    switch (reason) {
      case 'Photo floue':
        return copy.reasonBlurry;
      case 'Document expiré':
        return copy.reasonExpired;
      case 'Nom non conforme':
        return copy.reasonMismatch;
      case 'Document incomplet':
        return copy.reasonMissingBack;
      default:
        return copy.reasonInvalid;
    }
  };

  const dossiers = useMemo<MergedCinDossier[]>(() => {
    const provByUid = new Map(providers.map((p) => [p.uid, p]));
    const kycByUid = new Map(kycDocuments.map((k) => [k.uid, k]));
    const uidSet = new Set<string>([...provByUid.keys(), ...kycByUid.keys()]);

    const list: MergedCinDossier[] = [];
    for (const uid of uidSet) {
      const provider = provByUid.get(uid);
      const kyc = kycByUid.get(uid);
      const wallet = walletsByUid.get(uid);

      let queueStatus: QueueTab = 'pending';
      if (kyc?.status === 'verified' || provider?.verifiedBadge || provider?.cinStatus === 'verified') {
        queueStatus = 'verified';
      } else if (
        kyc?.status === 'rejected' ||
        kyc?.status === 'resubmission_required' ||
        provider?.cinStatus === 'rejected'
      ) {
        queueStatus = 'rejected';
      }

      list.push({
        uid,
        provider,
        kyc,
        wallet,
        artisanRefCode: wallet?.artisanRefCode || generateArtisanRefCode(uid),
        queueStatus,
        fullName:
          (lang === 'ar' ? provider?.fullNameAr : provider?.fullNameFr) ||
          provider?.fullNameFr ||
          `Maâlem ${uid.slice(0, 8)}`,
        phone: provider?.phone || '',
        city: provider?.location.city || 'Casablanca',
        quartier: provider?.location.quartier || 'Centre',
        trade: provider?.category || 'Plomberie',
        ofpptVerified: Boolean(provider?.ofpptVerified),
        submittedAtIso: kyc?.submittedAtIso || '',
        rejectionReason: kyc?.rejectionReason || provider?.cinRejectionReason,
      });
    }

    return list.sort((a, b) => (b.submittedAtIso || '').localeCompare(a.submittedAtIso || ''));
  }, [providers, kycDocuments, walletsByUid, lang]);

  const counts = useMemo(
    () => ({
      pending: dossiers.filter((d) => d.queueStatus === 'pending').length,
      verified: dossiers.filter((d) => d.queueStatus === 'verified').length,
      rejected: dossiers.filter((d) => d.queueStatus === 'rejected').length,
    }),
    [dossiers]
  );

  const filtered = useMemo(
    () => dossiers.filter((d) => d.queueStatus === activeTab),
    [dossiers, activeTab]
  );

  const selected = useMemo(() => {
    if (selectedUid) {
      const found = filtered.find((d) => d.uid === selectedUid);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [filtered, selectedUid]);

  const activeImageUrl = useMemo(() => {
    if (!selected?.kyc) return null;
    if (activeDocKind === 'front') return selected.kyc.cinFrontUrl || null;
    if (activeDocKind === 'back') return selected.kyc.cinBackUrl || null;
    return selected.kyc.certificateUrl || selected.kyc.businessLicenseUrl || null;
  }, [selected, activeDocKind]);

  const handleSelectDossier = (dossier: MergedCinDossier) => {
    setSelectedUid(dossier.uid);
    setActiveDocKind('front');
    setZoom(1);
    setRotation(0);
    setShowRejectForm(false);
    setRejectionNote('');
    setGrantOfpptOnApprove(dossier.ofpptVerified);
    if (dossier.kyc) {
      onLogDocumentViewed(dossier.kyc, 'CIN Recto');
    }
  };

  const handleDocSwitch = (kind: ActiveDocKind) => {
    setActiveDocKind(kind);
    setZoom(1);
    setRotation(0);
    if (selected?.kyc) {
      const label = kind === 'front' ? 'CIN Recto' : kind === 'back' ? 'CIN Verso' : 'Diplôme OFPPT/ISTA';
      onLogDocumentViewed(selected.kyc, label);
    }
  };

  const handleApprove = async () => {
    if (!selected) return;
    try {
      await onApproveCin(selected.uid, {
        ofpptVerified: grantOfpptOnApprove || selected.ofpptVerified,
        reason: copy.approvalAuditReason,
      });
    } catch {
      // Error toast is surfaced by useAdminConsoleData
    }
  };

  const handleConfirmReject = async () => {
    if (!selected) return;
    try {
      await onRejectCin(selected.uid, rejectionReason, rejectionNote.trim() || undefined);
      setShowRejectForm(false);
      setRejectionNote('');
    } catch {
      // Error toast is surfaced by useAdminConsoleData
    }
  };

  const whatsappUrl = selected?.phone
    ? buildAdminCinWhatsAppUrl({
        phone: selected.phone,
        providerName: selected.fullName,
        artisanRefCode: selected.artisanRefCode,
        decision: selected.queueStatus === 'rejected' ? 'rejected' : 'approved',
        rejectionReason: selected.rejectionReason,
      })
    : null;

  return (
    <div className="space-y-5" data-testid="admin-verifications-module">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(
            [
              { id: 'pending', label: interpolateCopy(copy.tabPending, { v0: counts.pending }) },
              { id: 'verified', label: interpolateCopy(copy.tabVerified, { v0: counts.verified }) },
              { id: 'rejected', label: interpolateCopy(copy.tabRejected, { v0: counts.rejected }) },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setSelectedUid(null);
                setShowRejectForm(false);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                activeTab === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split-Screen Inspection Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Queue List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[720px]">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between">
            <span>{interpolateCopy(copy.dossiersHeader, { v0: filtered.length })}</span>
            <span className="text-xs font-normal text-slate-400">{copy.cndpTracked}</span>
          </div>

          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">{copy.emptyTab}</div>
            ) : (
              filtered.map((item) => {
                const isSelected = selected?.uid === item.uid;
                return (
                  <button
                    key={item.uid}
                    type="button"
                    onClick={() => handleSelectDossier(item)}
                    className={`w-full text-start px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {item.fullName}
                      </span>
                      <span className="text-xs font-mono text-slate-500 shrink-0">
                        {item.artisanRefCode}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600 truncate">
                      {item.trade} · {item.city} ({item.quartier})
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                      <span>{item.kyc?.cinNumberMasked || copy.noAttachment}</span>
                      <span>{item.submittedAtIso ? item.submittedAtIso.slice(0, 16) : '—'}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Split-Screen Inspection Panel */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {!selected ? (
            <div className="p-12 text-center text-sm text-slate-500">{copy.selectPrompt}</div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x rtl:xl:divide-x-reverse divide-slate-200">
              {/* Left: Interactive Document Viewer */}
              <div className="xl:col-span-7 p-4 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="inline-flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
                    {(
                      [
                        { id: 'front', label: copy.docFront },
                        { id: 'back', label: copy.docBack },
                        { id: 'diploma', label: copy.docDiploma },
                      ] as const
                    ).map((docBtn) => (
                      <button
                        key={docBtn.id}
                        type="button"
                        onClick={() => handleDocSwitch(docBtn.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          activeDocKind === docBtn.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {docBtn.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                      aria-label={copy.zoomOutAria}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                      aria-label={copy.zoomInAria}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      aria-label={copy.rotateAria}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    {activeImageUrl && (
                      <button
                        type="button"
                        onClick={() => setFullscreenUrl(activeImageUrl)}
                        aria-label={copy.fullscreenAria}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative bg-slate-900 rounded-lg h-80 flex items-center justify-center overflow-hidden">
                  {activeImageUrl ? (
                    <img
                      src={activeImageUrl}
                      alt={`${activeDocKind} — ${selected.fullName}`}
                      className="max-h-full max-w-full object-contain transition-transform duration-150"
                      style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                    />
                  ) : (
                    <div className="text-center px-6">
                      <p className="text-xs font-medium text-slate-300">
                        {activeDocKind === 'diploma'
                          ? copy.noDiplomaUploaded
                          : copy.noCinUploaded}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {copy.cinMaskedLabel} {selected.kyc?.cinNumberMasked || copy.notProvided}
                  </span>
                  <span className="tabular-nums">
                    {interpolateCopy(copy.zoomLabel, {
                      v0: Math.round(zoom * 100),
                      v1: rotation,
                    })}
                  </span>
                </div>
              </div>

              {/* Right: Artisan Details & Verification Actions */}
              <div className="xl:col-span-5 p-4 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">{selected.fullName}</h2>
                      <span className="text-xs font-mono font-semibold text-emerald-700">
                        {selected.artisanRefCode}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {selected.trade} · {selected.city} ({selected.quartier})
                    </p>
                  </div>

                  <dl className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs border-t border-b border-slate-100 py-3">
                    <div>
                      <dt className="text-slate-500">{copy.phoneLabel}</dt>
                      <dd className="font-medium text-slate-900 tabular-nums mt-0.5" dir="ltr">
                        {selected.phone || copy.phoneNotProvided}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{copy.walletBalanceLabel}</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {selected.wallet?.balance ?? 0} {copy.creditsUnit}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{copy.welcomeBonusLabel}</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {selected.wallet?.welcomeBonusClaimed
                          ? copy.alreadyCredited
                          : copy.eligibleOnApprove}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{copy.dossierStatusLabel}</dt>
                      <dd className="font-semibold mt-0.5">
                        {selected.queueStatus === 'verified' ? (
                          <span className="text-emerald-700">{copy.statusVerified}</span>
                        ) : selected.queueStatus === 'rejected' ? (
                          <span className="text-rose-700">{copy.statusRejected}</span>
                        ) : (
                          <span className="text-amber-700">{copy.statusPending}</span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {selected.rejectionReason && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      <span className="font-semibold">{copy.previousReason}</span>
                      {selected.rejectionReason}
                    </div>
                  )}

                  {/* Independent OFPPT / ISTA Diploma Toggle */}
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{copy.ofpptTitle}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{copy.ofpptDesc}</p>
                    </div>
                    {selected.queueStatus === 'verified' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onToggleOfpptBadge(selected.uid, !selected.ofpptVerified)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer shrink-0 ${
                          selected.ofpptVerified
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {selected.ofpptVerified ? copy.activeBtn : copy.activateBtn}
                      </button>
                    ) : (
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={grantOfpptOnApprove}
                          onChange={(e) => setGrantOfpptOnApprove(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>{copy.grantCheckbox}</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  {showRejectForm ? (
                    <div className="space-y-2.5 p-3 rounded-lg bg-rose-50/70 border border-rose-200">
                      <label className="block text-xs font-semibold text-rose-900">
                        {copy.rejectReasonLabel}
                        <select
                          value={rejectionReason}
                          onChange={(e) =>
                            setRejectionReason(e.target.value as CinRejectionReasonCode)
                          }
                          className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          {CIN_REJECTION_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {rejectionReasonLabel(r)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-rose-900">
                        {copy.rejectNoteLabel}
                        <textarea
                          rows={2}
                          value={rejectionNote}
                          onChange={(e) => setRejectionNote(e.target.value)}
                          placeholder={copy.rejectNotePlaceholder}
                          className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        />
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmReject()}
                          className="flex-1 px-3 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {copy.confirmReject}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRejectForm(false)}
                          className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          {copy.cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {selected.queueStatus !== 'verified' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleApprove()}
                          data-testid="approve-cin-btn"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{copy.approveBtn}</span>
                        </button>
                      )}
                      {selected.queueStatus !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setShowRejectForm(true)}
                          data-testid="reject-cin-btn"
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>{copy.rejectBtn}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{interpolateCopy(copy.notifyWhatsapp, { v0: selected.phone })}</span>
                      <ExternalLink className="w-3 h-3 text-slate-400 rtl:-scale-x-100" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {fullscreenUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setFullscreenUrl(null)}
        >
          <button
            type="button"
            onClick={() => setFullscreenUrl(null)}
            aria-label={copy.closeFullscreenAria}
            className="absolute top-4 end-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={fullscreenUrl}
            alt={copy.lightboxAlt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[92vw] object-contain rounded-lg"
          />
        </div>
      )}
    </div>
  );
};
