import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Clock,
  Coins,
  FileCheck2,
  PhoneOff,
  Radio,
  ShieldCheck,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type {
  AdminModuleId,
  AdminTimeRange,
} from '../../types/admin.ts';
import type {
  LeadRecord,
  ProviderWallet,
  TopupRequest,
  WalletLedgerEntry,
} from '../../types/wallet.ts';
import type {
  LanguageCode,
  ProviderKycDocumentRecord,
  VettedProvider,
} from '../../utils/marketplace.ts';
import {
  build14DayLeadsVsUnlocksTrend,
  buildCityTradeSupplyDemand,
  computeAdminOverviewKpis,
  computeAdminSlaAlerts,
} from '../../utils/adminDashboardHelpers.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface AdminOverviewModuleProps {
  lang: LanguageCode;
  topups: TopupRequest[];
  ledger: WalletLedgerEntry[];
  leads: LeadRecord[];
  providers: VettedProvider[];
  wallets: ProviderWallet[];
  kycDocs: ProviderKycDocumentRecord[];
  onNavigateModule: (moduleId: AdminModuleId) => void;
}

export const AdminOverviewModule: React.FC<AdminOverviewModuleProps> = ({
  lang,
  topups,
  ledger,
  leads,
  providers,
  wallets,
  kycDocs,
  onNavigateModule,
}) => {
  const copy = adminText(lang).overview;
  const [range, setRange] = useState<AdminTimeRange>('30d');

  const rangeOptions: Array<{ id: AdminTimeRange; label: string }> = [
    { id: 'today', label: copy.rangeToday },
    { id: '7d', label: copy.range7d },
    { id: '30d', label: copy.range30d },
    { id: 'all', label: copy.rangeAll },
  ];

  const kpis = useMemo(
    () =>
      computeAdminOverviewKpis({
        topups,
        ledger,
        leads,
        providers,
        wallets,
        range,
      }),
    [topups, ledger, leads, providers, wallets, range]
  );

  const sla = useMemo(
    () => computeAdminSlaAlerts({ topups, kycDocs, leads }),
    [topups, kycDocs, leads]
  );

  const trend14d = useMemo(
    () => build14DayLeadsVsUnlocksTrend({ leads, ledger }),
    [leads, ledger]
  );

  const supplyDemand = useMemo(
    () => buildCityTradeSupplyDemand({ leads, providers }).slice(0, 12),
    [leads, providers]
  );

  const maxTrendValue = useMemo(
    () => Math.max(4, ...trend14d.map((p) => Math.max(p.leadsPosted, p.leadUnlocks))),
    [trend14d]
  );

  return (
    <div className="space-y-6" data-testid="admin-overview-module">
      {/* Header + Time Range Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
        </div>

        <div
          role="tablist"
          aria-label={copy.kpiPeriodAria}
          className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto"
        >
          {rangeOptions.map((opt) => {
            const active = range === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{copy.kpiRevenueTitle}</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className="text-3xl font-bold text-slate-900 tabular-nums"
              data-testid="kpi-revenue-mad"
            >
              {kpis.revenueCollectedMad.toLocaleString('fr-MA')}
            </span>
            <span className="text-xs font-medium text-slate-500">DH</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {interpolateCopy(copy.kpiRevenueSub, {
              v0: kpis.approvedTopupsCount,
              v1: kpis.proPassActiveCount,
            })}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{copy.kpiCreditsTitle}</span>
            <Coins className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className="text-3xl font-bold text-slate-900 tabular-nums"
              data-testid="kpi-net-credits"
            >
              {kpis.netCreditBurn}
            </span>
            <span className="text-xs font-medium text-slate-500">{copy.kpiCreditsUnit}</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {interpolateCopy(copy.kpiCreditsSub, {
              v0: kpis.creditsConsumed,
              v1: kpis.creditsRefunded,
              v2: kpis.refundRatePct,
            })}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{copy.kpiLeadsTitle}</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className="text-3xl font-bold text-slate-900 tabular-nums"
              data-testid="kpi-leads-published"
            >
              {kpis.leadsPublished}
            </span>
            <span className="text-xs font-semibold text-emerald-700 tabular-nums">
              {interpolateCopy(copy.kpiLeadsUnlockedPct, { v0: kpis.unlockRatePct })}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {interpolateCopy(copy.kpiLeadsSub, {
              v0: kpis.leadsUnlockedAtLeastOnce,
              v1: kpis.leadsReachedFullCap,
              v2: kpis.fullCapRatePct,
            })}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{copy.kpiProvidersTitle}</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className="text-3xl font-bold text-slate-900 tabular-nums"
              data-testid="kpi-verified-providers"
            >
              {kpis.verifiedProvidersCount}
            </span>
            <span className="text-xs font-medium text-slate-500">{copy.kpiProvidersUnit}</span>
          </div>
          <p className="mt-2 text-xs text-emerald-700 font-medium tabular-nums">
            {interpolateCopy(copy.kpiProvidersSub, { v0: kpis.availableNowProvidersCount })}
          </p>
        </div>
      </div>

      {/* Action-Required Priority Strip (SLA Cards) */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {copy.slaSectionTitle}
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Pending Top-Ups (>15m red) */}
          <button
            type="button"
            onClick={() => onNavigateModule('finance')}
            data-testid="sla-card-topups"
            className={`text-start bg-white rounded-xl p-4 border transition-colors cursor-pointer group ${
              sla.pendingTopupsOver15m > 0
                ? 'border-rose-300 bg-rose-50/40 hover:border-rose-400'
                : 'border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">{copy.slaTopupsTitle}</span>
              <Clock
                className={`w-4 h-4 ${
                  sla.pendingTopupsOver15m > 0 ? 'text-rose-600' : 'text-slate-400'
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span
                className={`text-2xl font-bold tabular-nums ${
                  sla.pendingTopupsOver15m > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {sla.pendingTopupsTotal}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:underline">
                {copy.slaTopupsCta} <ArrowRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
              </span>
            </div>
            <p
              className={`mt-1.5 text-xs tabular-nums ${
                sla.pendingTopupsOver15m > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'
              }`}
            >
              {sla.pendingTopupsOver15m > 0
                ? interpolateCopy(copy.slaTopupsLate, { v0: sla.pendingTopupsOver15m })
                : copy.slaTopupsOk}
            </p>
          </button>

          {/* Pending CIN (>24h amber) */}
          <button
            type="button"
            onClick={() => onNavigateModule('verifications')}
            data-testid="sla-card-cin"
            className={`text-start bg-white rounded-xl p-4 border transition-colors cursor-pointer group ${
              sla.pendingCinOver24h > 0
                ? 'border-amber-300 bg-amber-50/40 hover:border-amber-400'
                : 'border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">{copy.slaCinTitle}</span>
              <FileCheck2
                className={`w-4 h-4 ${
                  sla.pendingCinOver24h > 0 ? 'text-amber-600' : 'text-slate-400'
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span
                className={`text-2xl font-bold tabular-nums ${
                  sla.pendingCinOver24h > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {sla.pendingCinTotal}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:underline">
                {copy.slaCinCta} <ArrowRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
              </span>
            </div>
            <p
              className={`mt-1.5 text-xs tabular-nums ${
                sla.pendingCinOver24h > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'
              }`}
            >
              {sla.pendingCinOver24h > 0
                ? interpolateCopy(copy.slaCinLate, { v0: sla.pendingCinOver24h })
                : copy.slaCinOk}
            </p>
          </button>

          {/* Urgent 24h SOS 0-unlock (>20m) */}
          <button
            type="button"
            onClick={() => onNavigateModule('leads')}
            data-testid="sla-card-sos"
            className={`text-start bg-white rounded-xl p-4 border transition-colors cursor-pointer group ${
              sla.urgentZeroUnlockOver20m > 0
                ? 'border-rose-300 bg-rose-50/40 hover:border-rose-400'
                : 'border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">{copy.slaSosTitle}</span>
              <Zap
                className={`w-4 h-4 ${
                  sla.urgentZeroUnlockOver20m > 0 ? 'text-rose-600' : 'text-slate-400'
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span
                className={`text-2xl font-bold tabular-nums ${
                  sla.urgentZeroUnlockOver20m > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {sla.urgentZeroUnlockOver20m}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:underline">
                {copy.slaSosCta} <ArrowRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{copy.slaSosDesc}</p>
          </button>

          {/* Unreachable Phone Flags */}
          <button
            type="button"
            onClick={() => onNavigateModule('leads')}
            data-testid="sla-card-unreachable"
            className={`text-start bg-white rounded-xl p-4 border transition-colors cursor-pointer group ${
              sla.unreachableFlaggedLeads > 0
                ? 'border-amber-300 bg-amber-50/40 hover:border-amber-400'
                : 'border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                {copy.slaUnreachableTitle}
              </span>
              <PhoneOff
                className={`w-4 h-4 ${
                  sla.unreachableFlaggedLeads > 0 ? 'text-amber-600' : 'text-slate-400'
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span
                className={`text-2xl font-bold tabular-nums ${
                  sla.unreachableFlaggedLeads > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {sla.unreachableFlaggedLeads}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:underline">
                {copy.slaUnreachableCta} <ArrowRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{copy.slaUnreachableDesc}</p>
          </button>
        </div>
      </div>

      {/* Charts & Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 14-Day Leads vs Unlocks Trend */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{copy.trendTitle}</h2>
              <p className="text-xs text-slate-500">{copy.trendSubtitle}</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                {copy.legendLeads}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                {copy.legendUnlocks}
              </span>
            </div>
          </div>

          <div className="h-52 flex items-end gap-1.5 pt-4 border-b border-slate-100">
            {trend14d.map((pt) => {
              const leadsPct = Math.round((pt.leadsPosted / maxTrendValue) * 100);
              const unlocksPct = Math.round((pt.leadUnlocks / maxTrendValue) * 100);
              return (
                <div
                  key={pt.dateIso}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                  title={interpolateCopy(copy.trendTooltip, {
                    v0: pt.dateIso,
                    v1: pt.leadsPosted,
                    v2: pt.leadUnlocks,
                  })}
                >
                  <div className="w-full flex items-end justify-center gap-0.5 h-40">
                    <div
                      className="w-2.5 sm:w-3 bg-slate-300 rounded-t-xs transition-all group-hover:bg-slate-400"
                      style={{ height: `${Math.max(pt.leadsPosted > 0 ? 8 : 2, leadsPct)}%` }}
                    />
                    <div
                      className="w-2.5 sm:w-3 bg-emerald-600 rounded-t-xs transition-all group-hover:bg-emerald-700"
                      style={{ height: `${Math.max(pt.leadUnlocks > 0 ? 8 : 2, unlocksPct)}%` }}
                    />
                  </div>
                  <span className="mt-2 text-[10px] text-slate-500 tabular-nums">
                    {pt.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Supply vs Demand by City & Trade */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{copy.supplyDemandTitle}</h2>
              <p className="text-xs text-slate-500">{copy.supplyDemandSubtitle}</p>
            </div>
            <Radio className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>

          <div className="overflow-x-auto flex-1">
            {supplyDemand.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                {copy.supplyDemandEmpty}
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-start">
                    <th className="py-2 text-start font-medium">{copy.colZoneTrade}</th>
                    <th className="py-2 text-end font-medium">{copy.colLeads}</th>
                    <th className="py-2 text-end font-medium">{copy.colMaalems}</th>
                    <th className="py-2 text-end font-medium">{copy.colStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplyDemand.map((row) => {
                    const localizedRatio =
                      row.ratioLabel === 'Sous-doté'
                        ? copy.ratioUnder
                        : row.ratioLabel === 'Forte offre'
                        ? copy.ratioStrong
                        : copy.ratioBalanced;
                    return (
                      <tr key={`${row.city}-${row.trade}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pe-2">
                          <div className="font-medium text-slate-900">{row.city}</div>
                          <div className="text-xs text-slate-500">{row.trade}</div>
                        </td>
                        <td className="py-2.5 text-end font-semibold text-slate-900 tabular-nums">
                          {row.leadsCount}
                        </td>
                        <td className="py-2.5 text-end text-slate-700 tabular-nums">
                          {row.verifiedProsCount}
                          <span className="text-slate-400">
                            {' '}
                            ({row.availableNowCount} {copy.availAbbr})
                          </span>
                        </td>
                        <td className="py-2.5 text-end">
                          <span
                            className={`text-xs font-semibold ${
                              row.ratioLabel === 'Sous-doté'
                                ? 'text-rose-700'
                                : row.ratioLabel === 'Forte offre'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {row.ratioLabel === 'Sous-doté' && (
                              <AlertTriangle className="w-3 h-3 inline me-1 align-text-bottom" />
                            )}
                            {localizedRatio}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
