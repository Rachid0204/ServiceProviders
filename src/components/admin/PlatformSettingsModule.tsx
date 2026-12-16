import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Save, Server } from 'lucide-react';
import type {
  AdminRole,
  SystemConfigBundle,
  SystemConfigSectionId,
} from '../../types/admin.ts';
import type { LanguageCode } from '../../utils/marketplace.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface PlatformSettingsModuleProps {
  lang: LanguageCode;
  adminRole: AdminRole | null;
  config: SystemConfigBundle;
  isBusy: boolean;
  onSaveSection: (
    section: SystemConfigSectionId,
    data: Record<string, unknown>,
    reason?: string
  ) => Promise<unknown>;
}

export const PlatformSettingsModule: React.FC<PlatformSettingsModuleProps> = ({
  lang,
  adminRole,
  config,
  isBusy,
  onSaveSection,
}) => {
  const copy = adminText(lang).settings;
  const layoutCopy = adminText(lang).layout;
  const [activeTab, setActiveTab] = useState<SystemConfigSectionId>('pricing');

  const [pricingDraft, setPricingDraft] = useState(config.pricing);
  const [topupDraft, setTopupDraft] = useState(config.topup_instructions);
  const [catalogDraft, setCatalogDraft] = useState(config.catalog);
  const [flagsDraft, setFlagsDraft] = useState(config.feature_flags);
  const [infraStatus, setInfraStatus] = useState<{
    whatsappConfigured: boolean;
    phoneOtpReady: boolean;
    cardGatewayEnabled: boolean;
  }>({
    whatsappConfigured: false,
    phoneOtpReady: false,
    cardGatewayEnabled: false,
  });

  useEffect(() => {
    setPricingDraft(config.pricing);
    setTopupDraft(config.topup_instructions);
    setCatalogDraft(config.catalog);
    setFlagsDraft(config.feature_flags);
  }, [config]);

  useEffect(() => {
    if (adminRole !== 'super_admin' || typeof fetch !== 'function') return;
    let cancelled = false;
    void Promise.all([
      fetch('/api/whatsapp/status')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/wallet/gateway-status')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([wa, gw]) => {
      if (cancelled) return;
      const waData = wa as { configured?: boolean; phoneOtpReady?: boolean } | null;
      const gwData = gw as { enabled?: boolean } | null;
      setInfraStatus({
        whatsappConfigured: Boolean(waData?.configured),
        phoneOtpReady: Boolean(waData?.phoneOtpReady),
        cardGatewayEnabled: Boolean(gwData?.enabled),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [adminRole]);

  if (adminRole !== 'super_admin') {
    const roleLabel =
      adminRole === 'ops'
        ? layoutCopy.roleOps
        : adminRole === 'finance'
        ? layoutCopy.roleFinance
        : layoutCopy.roleUnassigned;
    return (
      <div
        className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2"
        data-testid="settings-super-admin-only"
      >
        <Lock className="w-6 h-6 text-slate-400 mx-auto" />
        <h2 className="text-sm font-bold text-slate-900">{copy.superAdminOnlyTitle}</h2>
        <p className="text-xs text-slate-500">
          {interpolateCopy(copy.superAdminOnlyBody, { v0: roleLabel })}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="admin-settings-module">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {copy.subtitlePrefix} <span className="font-mono">system_config/*</span>{' '}
            {copy.subtitleSuffix}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(
            [
              { id: 'pricing', label: copy.tabPricing },
              { id: 'topup_instructions', label: copy.tabTopup },
              { id: 'catalog', label: copy.tabCatalog },
              { id: 'feature_flags', label: copy.tabFlags },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                activeTab === t.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Infrastructure Readiness Status Strip */}
      <div
        data-testid="admin-infra-readiness-strip"
        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <Server className="w-4 h-4 text-emerald-700" />
          <span>{copy.infraStripTitle}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            {
              id: 'whatsapp',
              label: copy.infraWhatsappLabel,
              ready: infraStatus.whatsappConfigured,
              badge: infraStatus.whatsappConfigured
                ? copy.infraReadyBadge
                : copy.infraFallbackBadge,
            },
            {
              id: 'otp',
              label: copy.infraOtpLabel,
              ready: infraStatus.phoneOtpReady && flagsDraft.requireClientPhoneOtp,
              badge:
                infraStatus.phoneOtpReady && flagsDraft.requireClientPhoneOtp
                  ? copy.infraReadyBadge
                  : copy.infraFallbackBadge,
            },
            {
              id: 'psp',
              label: copy.infraCardPspLabel,
              ready: infraStatus.cardGatewayEnabled && flagsDraft.enableAutomatedCardGateway,
              badge:
                infraStatus.cardGatewayEnabled && flagsDraft.enableAutomatedCardGateway
                  ? copy.infraReadyBadge
                  : copy.infraFallbackBadge,
            },
            {
              id: 'geofence',
              label: copy.infraGeoFenceLabel,
              ready: catalogDraft.cities.some((c) => c.active !== false),
              badge: interpolateCopy(copy.infraActiveCitiesValue, {
                v0: catalogDraft.cities.filter((c) => c.active !== false).length,
                v1: catalogDraft.cities.length,
              }),
            },
          ].map((item) => (
            <div
              key={item.id}
              data-testid={`infra-card-${item.id}`}
              className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 ${
                item.ready
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <span className="text-[11px] font-medium text-slate-700 truncate">{item.label}</span>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                  item.ready ? 'text-emerald-800' : 'text-amber-800'
                }`}
              >
                {item.ready ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span>{item.badge}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Section 1: Pricing & Packs */}
      {activeTab === 'pricing' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {pricingDraft.packs.map((pack, idx) => (
              <div key={pack.id} className="p-3.5 rounded-lg border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-900">
                  {pack.labelFr} <span className="text-slate-400">({pack.id})</span>
                </div>
                <label className="block text-xs text-slate-600">
                  {copy.priceDhLabel}
                  <input
                    type="number"
                    value={pack.priceMad}
                    onChange={(e) => {
                      const next = [...pricingDraft.packs];
                      next[idx] = { ...pack, priceMad: Number(e.target.value) || 0 };
                      setPricingDraft({ ...pricingDraft, packs: next });
                    }}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
                <label className="block text-xs text-slate-600">
                  {copy.creditsGrantedLabel}
                  <input
                    type="number"
                    value={pack.credits}
                    onChange={(e) => {
                      const next = [...pricingDraft.packs];
                      next[idx] = { ...pack, credits: Number(e.target.value) || 0 };
                      setPricingDraft({ ...pricingDraft, packs: next });
                    }}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <label className="text-xs text-slate-700">
              {copy.welcomeBonusLabel}
              <input
                type="number"
                value={pricingDraft.welcomeBonusCredits}
                onChange={(e) =>
                  setPricingDraft({ ...pricingDraft, welcomeBonusCredits: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-700">
              {copy.maxUnlocksLabel}
              <input
                type="number"
                value={pricingDraft.maxLeadUnlocks}
                onChange={(e) =>
                  setPricingDraft({ ...pricingDraft, maxLeadUnlocks: Number(e.target.value) || 3 })
                }
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-700">
              {copy.proPassPriceLabel}
              <input
                type="number"
                value={pricingDraft.proPassMonthlyPriceMad}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    proPassMonthlyPriceMad: Number(e.target.value) || 199,
                  })
                }
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-700">
              {copy.proPassCreditsLabel}
              <input
                type="number"
                value={pricingDraft.proPassMonthlyCredits}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    proPassMonthlyCredits: Number(e.target.value) || 15,
                  })
                }
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void onSaveSection(
                  'pricing',
                  pricingDraft as unknown as Record<string, unknown>,
                  copy.pricingAuditReason
                )
              }
              data-testid="save-pricing-config-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{copy.savePricingBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Section 2: Stage 1 RIB / CashPlus / Wafacash */}
      {activeTab === 'topup_instructions' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-xs font-medium text-slate-700">
              {copy.bankNameLabel}
              <input
                type="text"
                value={topupDraft.bankName}
                onChange={(e) => setTopupDraft({ ...topupDraft, bankName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              {copy.beneficiaryLabel}
              <input
                type="text"
                value={topupDraft.beneficiaryName}
                onChange={(e) => setTopupDraft({ ...topupDraft, beneficiaryName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 md:col-span-2">
              {copy.ribLabel}
              <input
                type="text"
                dir="ltr"
                value={topupDraft.rib}
                onChange={(e) => setTopupDraft({ ...topupDraft, rib: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              {copy.cashplusLabel}
              <input
                type="text"
                value={topupDraft.cashplusBeneficiary}
                onChange={(e) =>
                  setTopupDraft({ ...topupDraft, cashplusBeneficiary: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              {copy.wafacashLabel}
              <input
                type="text"
                value={topupDraft.wafacashBeneficiary}
                onChange={(e) =>
                  setTopupDraft({ ...topupDraft, wafacashBeneficiary: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              {copy.supportWhatsappLabel}
              <input
                type="text"
                dir="ltr"
                value={topupDraft.supportWhatsAppPhone}
                onChange={(e) =>
                  setTopupDraft({ ...topupDraft, supportWhatsAppPhone: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void onSaveSection(
                  'topup_instructions',
                  topupDraft as unknown as Record<string, unknown>,
                  copy.topupAuditReason
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{copy.saveTopupBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Section 3: Bilingual Catalog (Trades FR/AR + Darija Synonyms + Cities/Quartiers) */}
      {activeTab === 'catalog' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3">
              {copy.tradesSectionTitle}
            </h2>
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pe-1">
              {catalogDraft.trades.map((trade, idx) => (
                <div
                  key={trade.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 border border-slate-200 rounded-lg text-xs"
                >
                  <div className="md:col-span-3 font-semibold text-slate-900">
                    {trade.nameFr} <span className="text-slate-400">· {trade.nameAr}</span>
                  </div>
                  <div className="md:col-span-7">
                    <input
                      type="text"
                      value={trade.darijaSynonyms.join(', ')}
                      onChange={(e) => {
                        const nextTrades = [...catalogDraft.trades];
                        nextTrades[idx] = {
                          ...trade,
                          darijaSynonyms: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        setCatalogDraft({ ...catalogDraft, trades: nextTrades });
                      }}
                      placeholder={copy.darijaPlaceholder}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                    />
                  </div>
                  <label className="md:col-span-2 inline-flex items-center justify-end gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trade.active}
                      onChange={(e) => {
                        const nextTrades = [...catalogDraft.trades];
                        nextTrades[idx] = { ...trade, active: e.target.checked };
                        setCatalogDraft({ ...catalogDraft, trades: nextTrades });
                      }}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span className="text-xs text-slate-600">{copy.activeLabel}</span>
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">
              {copy.citiesSectionTitle}
            </h2>
            <div className="space-y-2.5">
              {catalogDraft.cities.map((city, idx) => (
                <div
                  key={city.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 border border-slate-200 rounded-lg text-xs"
                >
                  <div className="md:col-span-3 font-semibold text-slate-900">
                    {city.nameFr} <span className="text-slate-400">· {city.nameAr}</span>
                  </div>
                  <div className="md:col-span-7">
                    <input
                      type="text"
                      value={city.quartiers.join(', ')}
                      onChange={(e) => {
                        const nextCities = [...catalogDraft.cities];
                        nextCities[idx] = {
                          ...city,
                          quartiers: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        setCatalogDraft({ ...catalogDraft, cities: nextCities });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                    />
                  </div>
                  <label className="md:col-span-2 inline-flex items-center justify-end gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={city.active}
                      onChange={(e) => {
                        const nextCities = [...catalogDraft.cities];
                        nextCities[idx] = { ...city, active: e.target.checked };
                        setCatalogDraft({ ...catalogDraft, cities: nextCities });
                      }}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span className="text-xs text-slate-600">{copy.activeLabel}</span>
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void onSaveSection(
                  'catalog',
                  catalogDraft as unknown as Record<string, unknown>,
                  copy.catalogAuditReason
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{copy.saveCatalogBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Section 4: Feature Flags & Thresholds */}
      {activeTab === 'feature_flags' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="p-3.5 rounded-lg border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {copy.thresholdTitle}
                </div>
                <div className="text-xs text-slate-500">
                  {copy.thresholdDesc}
                </div>
              </div>
              <input
                type="number"
                value={flagsDraft.publicProviderCountThreshold}
                onChange={(e) =>
                  setFlagsDraft({
                    ...flagsDraft,
                    publicProviderCountThreshold: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-20 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-end tabular-nums"
              />
            </label>

            {(
              [
                {
                  key: 'enableProPass',
                  title: copy.flagProPassTitle,
                  desc: copy.flagProPassDesc,
                },
                {
                  key: 'enableAutomatedCardGateway',
                  title: copy.flagCardTitle,
                  desc: copy.flagCardDesc,
                },
                {
                  key: 'requireClientPhoneOtp',
                  title: copy.flagOtpTitle,
                  desc: copy.flagOtpDesc,
                },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="p-3.5 rounded-lg border border-slate-200 flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                  <div className="text-xs text-slate-500">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={flagsDraft[item.key]}
                  onChange={(e) =>
                    setFlagsDraft({ ...flagsDraft, [item.key]: e.target.checked })
                  }
                  className="rounded border-slate-300 text-emerald-600 h-4 w-4 shrink-0"
                />
              </label>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void onSaveSection(
                  'feature_flags',
                  flagsDraft as unknown as Record<string, unknown>,
                  copy.flagsAuditReason
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{copy.saveFlagsBtn}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
