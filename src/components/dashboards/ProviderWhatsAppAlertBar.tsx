import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ExternalLink,
  MapPin,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Send,
  X,
} from 'lucide-react';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import {
  formatMadCurrency,
  maskMoroccanPhone,
  type LanguageCode,
  type VettedProvider,
} from '../../utils/marketplace.ts';
import type { LeadAlertRecord } from '../../utils/whatsappLeadAlerts.ts';
import {
  formatProviderServiceZonesSummary,
  hasConfiguredServiceZones,
} from '../../utils/serviceZones.ts';
import type { TestWhatsAppAlertResult } from '../../hooks/useLeadAlerts.ts';
import type { Translations } from '../../i18n/translations.ts';

interface ProviderWhatsAppAlertBarProps {
  lang: LanguageCode;
  t: Translations;
  ownProvider: VettedProvider;
  leadAlerts: LeadAlertRecord[];
  openJobIds: Set<string>;
  onToggleWhatsappAlerts?: (provider: VettedProvider) => Promise<void> | void;
  onTestWhatsappAlert?: (provider: VettedProvider) => Promise<TestWhatsAppAlertResult>;
  onJumpToLead: (jobId: string) => void;
}

export const ProviderWhatsAppAlertBar: React.FC<ProviderWhatsAppAlertBarProps> = ({
  lang,
  t,
  ownProvider,
  leadAlerts,
  openJobIds,
  onToggleWhatsappAlerts,
  onTestWhatsappAlert,
  onJumpToLead,
}) => {
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;
  const isAlertsActive = ownProvider.whatsappAlertsOptIn !== false;
  const maskedPhone = maskMoroccanPhone(ownProvider.phone) || ownProvider.phone;

  const [isToggling, setIsToggling] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testPreview, setTestPreview] = useState<TestWhatsAppAlertResult | null>(null);

  const recentAlerts = leadAlerts.slice(0, 4);

  const handleToggle = async () => {
    if (!onToggleWhatsappAlerts || isToggling) return;
    setIsToggling(true);
    try {
      await onToggleWhatsappAlerts(ownProvider);
    } finally {
      setIsToggling(false);
    }
  };

  const handleTest = async () => {
    if (!onTestWhatsappAlert || isTesting) return;
    setIsTesting(true);
    try {
      const result = await onTestWhatsappAlert(ownProvider);
      setTestPreview(result);
    } finally {
      setIsTesting(false);
    }
  };

  const getStatusLabel = (status: LeadAlertRecord['deliveryStatus']) => {
    switch (status) {
      case 'sent':
        return ux.whatsappAlertsStatusSent;
      case 'opened':
        return ux.whatsappAlertsStatusOpened;
      case 'quoted':
        return ux.whatsappAlertsStatusQuoted;
      default:
        return ux.whatsappAlertsStatusQueued;
    }
  };

  return (
    <section
      data-testid="provider-whatsapp-alert-bar"
      aria-label={ux.whatsappAlertsTitle}
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 shadow-2xs transition-colors ${
        isAlertsActive
          ? 'bg-emerald-50/60 border-emerald-200'
          : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isAlertsActive
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-200 text-slate-600'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">{ux.whatsappAlertsTitle}</h2>
              <span
                data-testid="whatsapp-alert-status-badge"
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  isAlertsActive
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : 'bg-slate-200/80 text-slate-700 border-slate-300'
                }`}
              >
                <BellRing className="w-3 h-3" />
                <span>
                  {isAlertsActive ? ux.whatsappAlertsActiveBadge : ux.whatsappAlertsPausedBadge}
                </span>
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {hasConfiguredServiceZones(ownProvider)
                ? interpolateCopy(ux.whatsappAlertsBarZonesSubtitle, {
                    v0: t.categories[ownProvider.category],
                    v1: t.cities[ownProvider.location.city],
                    v2: formatProviderServiceZonesSummary(ownProvider, lang, 3),
                    v3: maskedPhone,
                  })
                : interpolateCopy(ux.whatsappAlertsBarSubtitle, {
                    v0: t.categories[ownProvider.category],
                    v1: t.cities[ownProvider.location.city],
                    v2: ownProvider.location.quartier,
                    v3: maskedPhone,
                  })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onTestWhatsappAlert && (
            <button
              type="button"
              data-testid="whatsapp-alert-test-btn"
              disabled={isTesting}
              onClick={() => {
                void handleTest();
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 rtl:-scale-x-100" />
              <span>{isTesting ? ux.whatsappAlertsTestSending : ux.whatsappAlertsTestBtn}</span>
            </button>
          )}

          {onToggleWhatsappAlerts && (
            <button
              type="button"
              data-testid="whatsapp-alert-toggle-btn"
              disabled={isToggling}
              aria-pressed={isAlertsActive}
              onClick={() => {
                void handleToggle();
              }}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                isAlertsActive
                  ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  : 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
              }`}
            >
              {isAlertsActive ? (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>{ux.whatsappAlertsTogglePause}</span>
                </>
              ) : (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>{ux.whatsappAlertsToggleEnable}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Interactive WhatsApp Alert Test Preview */}
      {testPreview && (
        <div
          data-testid="whatsapp-alert-test-preview"
          className="bg-white border border-emerald-200 rounded-xl p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {testPreview.deliveryStatus === 'sent'
                  ? ux.whatsappAlertsTestSentLive
                  : ux.whatsappAlertsTestPreviewTitle}
              </span>
            </div>
            <button
              type="button"
              aria-label={t.closeBtn}
              onClick={() => setTestPreview(null)}
              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <pre
            dir={isAr ? 'rtl' : 'ltr'}
            className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-emerald-50/60 border border-emerald-100 rounded-lg p-3 leading-relaxed"
          >
            {testPreview.messagePreview}
          </pre>
          {testPreview.whatsappDeeplink && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <a
                href={testPreview.whatsappDeeplink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{ux.whatsappAlertsOpenInWa}</span>
                <ExternalLink className="w-3 h-3 rtl:-scale-x-100" />
              </a>
            </div>
          )}
        </div>
      )}

      {/* Recent Incoming Neighborhood Lead Alerts */}
      {recentAlerts.length > 0 && (
        <div className="pt-3 border-t border-emerald-200/70 space-y-2">
          <div className="text-xs font-bold text-slate-800">
            {ux.whatsappAlertsRecentTitle} ({leadAlerts.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {recentAlerts.map((alert) => {
              const isOpenLead = openJobIds.has(alert.jobId);
              return (
                <div
                  key={alert.id}
                  data-testid={`lead-alert-item-${alert.jobId}`}
                  className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${
                          alert.matchScope === 'neighborhood'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {alert.matchScope === 'neighborhood'
                          ? ux.whatsappAlertsMatchNeighborhood
                          : ux.whatsappAlertsMatchCity}
                      </span>
                      <span className="text-slate-500 font-medium">
                        {getStatusLabel(alert.deliveryStatus)}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 truncate">{alert.jobTitle}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-amber-600" />
                        <span>{alert.neighborhood}</span>
                      </span>
                      <span>·</span>
                      <span className="font-mono-tabular font-semibold text-emerald-800">
                        {formatMadCurrency(alert.budgetMad, lang)}
                      </span>
                    </div>
                  </div>
                  {isOpenLead && (
                    <button
                      type="button"
                      data-testid={`lead-alert-jump-${alert.jobId}`}
                      onClick={() => onJumpToLead(alert.jobId)}
                      className="shrink-0 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                    >
                      {ux.whatsappAlertsViewAndQuoteBtn}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
