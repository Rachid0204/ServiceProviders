import {
  CREDIT_PACKS,
  MAX_LEAD_UNLOCKS,
  PRO_PASS_CONFIG,
  STAGE1_PAYMENT_INSTRUCTIONS,
  WELCOME_BONUS_CREDITS,
  isProPassActive,
  normalizeWhatsAppDigits,
} from '../config/pricing.ts';
import type {
  AdminModuleId,
  AdminOverviewKpis,
  AdminQuickSearchResult,
  AdminRole,
  AdminSlaAlerts,
  AdminTimeRange,
  AdminWalletLedgerRow,
  CityTradeSupplyDemandRow,
  DailyLeadUnlockPoint,
  SystemConfigBundle,
} from '../types/admin.ts';
import type {
  LeadRecord,
  ProviderWallet,
  TopupRequest,
  WalletLedgerEntry,
} from '../types/wallet.ts';
import type {
  MoroccanCity,
  ProviderKycDocumentRecord,
  ServiceCategory,
  UserProfileRecord,
  VettedProvider,
} from './marketplace.ts';

export type AdminPermissionAction =
  | 'view_overview'
  | 'manage_verifications'
  | 'manage_topups'
  | 'adjust_wallets'
  | 'refund_leads'
  | 'manage_leads'
  | 'manage_users'
  | 'manage_pro_pass'
  | 'manage_support'
  | 'manage_settings'
  | 'view_audit_logs';

const MODULE_ACCESS_BY_ROLE: Record<AdminRole, readonly AdminModuleId[]> = {
  super_admin: [
    'overview',
    'verifications',
    'finance',
    'leads',
    'users',
    'support',
    'settings',
    'audit-logs',
  ],
  ops: ['overview', 'verifications', 'leads', 'users', 'support', 'audit-logs'],
  finance: ['overview', 'finance', 'users', 'audit-logs'],
};

const ACTION_ACCESS_BY_ROLE: Record<AdminRole, readonly AdminPermissionAction[]> = {
  super_admin: [
    'view_overview',
    'manage_verifications',
    'manage_topups',
    'adjust_wallets',
    'refund_leads',
    'manage_leads',
    'manage_users',
    'manage_pro_pass',
    'manage_support',
    'manage_settings',
    'view_audit_logs',
  ],
  ops: [
    'view_overview',
    'manage_verifications',
    'refund_leads',
    'manage_leads',
    'manage_users',
    'manage_support',
    'view_audit_logs',
  ],
  finance: [
    'view_overview',
    'manage_topups',
    'adjust_wallets',
    'refund_leads',
    'manage_pro_pass',
    'view_audit_logs',
  ],
};

export function normalizeAdminRole(value: unknown): AdminRole | null {
  if (value === 'super_admin' || value === 'ops' || value === 'finance') {
    return value;
  }
  return null;
}

export function canAccessAdminModule(
  role: AdminRole | null | undefined,
  moduleId: AdminModuleId
): boolean {
  if (!role) return false;
  return MODULE_ACCESS_BY_ROLE[role].includes(moduleId);
}

export function canPerformAdminAction(
  role: AdminRole | null | undefined,
  action: AdminPermissionAction
): boolean {
  if (!role) return false;
  return ACTION_ACCESS_BY_ROLE[role].includes(action);
}

export function getAllowedAdminModules(
  role: AdminRole | null | undefined
): readonly AdminModuleId[] {
  if (!role) return [];
  return MODULE_ACCESS_BY_ROLE[role];
}

export function getRangeStartMs(range: AdminTimeRange, nowMs = Date.now()): number {
  if (range === 'all') return 0;
  if (range === 'today') {
    const d = new Date(nowMs);
    d.setUTCHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (range === '7d') return nowMs - 7 * 24 * 60 * 60 * 1000;
  return nowMs - 30 * 24 * 60 * 60 * 1000;
}

export function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const trimmed = iso.trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}:00Z`
    : trimmed;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

export function isWithinAdminRange(
  iso: string | null | undefined,
  range: AdminTimeRange,
  nowMs = Date.now()
): boolean {
  if (range === 'all') return true;
  const ms = parseIsoMs(iso);
  if (!ms) return false;
  return ms >= getRangeStartMs(range, nowMs);
}

export function computeAdminOverviewKpis(params: {
  topups: TopupRequest[];
  ledger: WalletLedgerEntry[];
  leads: LeadRecord[];
  providers: VettedProvider[];
  wallets: ProviderWallet[];
  range: AdminTimeRange;
  nowMs?: number;
}): AdminOverviewKpis {
  const nowMs = params.nowMs ?? Date.now();
  const { range } = params;

  const approvedTopups = params.topups.filter(
    (t) => t.status === 'approved' && isWithinAdminRange(t.reviewedAtIso || t.createdAtIso, range, nowMs)
  );
  const topupRevenueMad = approvedTopups.reduce((sum, t) => sum + Number(t.amountMAD || 0), 0);

  const activeProPassWallets = params.wallets.filter((w) =>
    isProPassActive(w.proPassExpiresAtIso, nowMs)
  );
  const proPassRevenueMad = activeProPassWallets.length * PRO_PASS_CONFIG.priceMad;

  const rangedLedger = params.ledger.filter((e) => isWithinAdminRange(e.createdAtIso, range, nowMs));
  const creditsConsumed = rangedLedger
    .filter((e) => e.type === 'lead_unlock')
    .reduce((sum, e) => sum + Math.abs(Number(e.amount || 0)), 0);
  const creditsRefunded = rangedLedger
    .filter((e) => e.type === 'refund')
    .reduce((sum, e) => sum + Math.max(0, Number(e.amount || 0)), 0);

  const netCreditBurn = Math.max(0, creditsConsumed - creditsRefunded);
  const refundRatePct =
    creditsConsumed > 0 ? Math.round((creditsRefunded / creditsConsumed) * 1000) / 10 : 0;

  const rangedLeads = params.leads.filter((l) => isWithinAdminRange(l.createdAtIso, range, nowMs));
  const leadsPublished = rangedLeads.length;
  const leadsUnlockedAtLeastOnce = rangedLeads.filter((l) => l.unlockedCount >= 1).length;
  const leadsReachedFullCap = rangedLeads.filter(
    (l) => l.unlockedCount >= (l.maxUnlocks || MAX_LEAD_UNLOCKS)
  ).length;
  const unlockRatePct =
    leadsPublished > 0 ? Math.round((leadsUnlockedAtLeastOnce / leadsPublished) * 1000) / 10 : 0;
  const fullCapRatePct =
    leadsPublished > 0 ? Math.round((leadsReachedFullCap / leadsPublished) * 1000) / 10 : 0;

  const verifiedProvidersCount = params.providers.filter((p) => p.verifiedBadge).length;
  const availableNowProvidersCount = params.providers.filter(
    (p) => p.verifiedBadge && p.isAvailableNow
  ).length;

  return {
    revenueCollectedMad: topupRevenueMad + proPassRevenueMad,
    approvedTopupsCount: approvedTopups.length,
    proPassActiveCount: activeProPassWallets.length,
    creditsConsumed,
    creditsRefunded,
    netCreditBurn,
    refundRatePct,
    leadsPublished,
    leadsUnlockedAtLeastOnce,
    unlockRatePct,
    leadsReachedFullCap,
    fullCapRatePct,
    verifiedProvidersCount,
    availableNowProvidersCount,
  };
}

export function computeAdminSlaAlerts(params: {
  topups: TopupRequest[];
  kycDocs: ProviderKycDocumentRecord[];
  leads: LeadRecord[];
  nowMs?: number;
}): AdminSlaAlerts {
  const nowMs = params.nowMs ?? Date.now();
  const pendingTopups = params.topups.filter((t) => t.status === 'pending');
  const pendingTopupsOver15m = pendingTopups.filter((t) => {
    const ms = parseIsoMs(t.createdAtIso);
    return ms > 0 && nowMs - ms > 15 * 60 * 1000;
  }).length;

  const pendingCin = params.kycDocs.filter(
    (k) => k.status === 'submitted' || k.status === 'under_review'
  );
  const pendingCinOver24h = pendingCin.filter((k) => {
    const ms = parseIsoMs(k.submittedAtIso);
    return ms > 0 && nowMs - ms > 24 * 60 * 60 * 1000;
  }).length;

  const urgentZeroUnlockOver20m = params.leads.filter((l) => {
    if (l.status !== 'open' || l.urgency !== 'urgent' || l.unlockedCount > 0) return false;
    const ms = parseIsoMs(l.createdAtIso);
    return ms > 0 && nowMs - ms > 20 * 60 * 1000;
  }).length;

  const unreachableFlaggedLeads = params.leads.filter(
    (l) =>
      l.status !== 'refunded' &&
      (l.unreachableFlags?.length ?? 0) > 0 &&
      (l.refundedUids?.length ?? 0) < l.unlockedBy.length
  ).length;

  return {
    pendingTopupsTotal: pendingTopups.length,
    pendingTopupsOver15m,
    pendingCinTotal: pendingCin.length,
    pendingCinOver24h,
    urgentZeroUnlockOver20m,
    unreachableFlaggedLeads,
  };
}

export function build14DayLeadsVsUnlocksTrend(params: {
  leads: LeadRecord[];
  ledger: WalletLedgerEntry[];
  nowMs?: number;
}): DailyLeadUnlockPoint[] {
  const nowMs = params.nowMs ?? Date.now();
  const days: DailyLeadUnlockPoint[] = [];
  const byDay = new Map<string, DailyLeadUnlockPoint>();

  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    const dateIso = d.toISOString().slice(0, 10);
    const label = `${dateIso.slice(8, 10)}/${dateIso.slice(5, 7)}`;
    const point: DailyLeadUnlockPoint = {
      dateIso,
      label,
      leadsPosted: 0,
      leadUnlocks: 0,
    };
    days.push(point);
    byDay.set(dateIso, point);
  }

  for (const lead of params.leads) {
    const dayKey = lead.createdAtIso.slice(0, 10);
    const bucket = byDay.get(dayKey);
    if (bucket) bucket.leadsPosted += 1;
  }

  for (const entry of params.ledger) {
    if (entry.type !== 'lead_unlock') continue;
    const dayKey = entry.createdAtIso.slice(0, 10);
    const bucket = byDay.get(dayKey);
    if (bucket) bucket.leadUnlocks += 1;
  }

  return days;
}

export function buildCityTradeSupplyDemand(params: {
  leads: LeadRecord[];
  providers: VettedProvider[];
}): CityTradeSupplyDemandRow[] {
  const map = new Map<string, CityTradeSupplyDemandRow>();

  const ensureRow = (city: MoroccanCity, trade: ServiceCategory): CityTradeSupplyDemandRow => {
    const key = `${city}::${trade}`;
    let row = map.get(key);
    if (!row) {
      row = {
        city,
        trade,
        leadsCount: 0,
        verifiedProsCount: 0,
        availableNowCount: 0,
        ratioLabel: 'Équilibré',
      };
      map.set(key, row);
    }
    return row;
  };

  for (const lead of params.leads) {
    ensureRow(lead.city, lead.trade).leadsCount += 1;
  }
  for (const prov of params.providers) {
    if (!prov.verifiedBadge) continue;
    const row = ensureRow(prov.location.city, prov.category);
    row.verifiedProsCount += 1;
    if (prov.isAvailableNow) row.availableNowCount += 1;
  }

  const rows = Array.from(map.values()).map((row) => {
    let ratioLabel: CityTradeSupplyDemandRow['ratioLabel'] = 'Équilibré';
    if (row.leadsCount > 0 && row.verifiedProsCount < Math.max(2, Math.ceil(row.leadsCount / 2))) {
      ratioLabel = 'Sous-doté';
    } else if (row.verifiedProsCount >= Math.max(3, row.leadsCount * 2)) {
      ratioLabel = 'Forte offre';
    }
    return { ...row, ratioLabel };
  });

  return rows.sort((a, b) => {
    if (a.ratioLabel === 'Sous-doté' && b.ratioLabel !== 'Sous-doté') return -1;
    if (a.ratioLabel !== 'Sous-doté' && b.ratioLabel === 'Sous-doté') return 1;
    return b.leadsCount - a.leadsCount || a.verifiedProsCount - b.verifiedProsCount;
  });
}

export function formatWalletLedgerCsv(rows: AdminWalletLedgerRow[]): string {
  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'ID',
    'Date',
    'Code Maâlem',
    'Maâlem',
    'UID',
    'Type',
    'Crédits',
    'Référence',
    'Clé Idempotence',
    'Note',
  ];

  const lines = [headers.map(escapeCsv).join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.createdAtIso,
        row.artisanRefCode,
        row.providerName,
        row.uid,
        row.type,
        row.amount,
        row.referenceId,
        row.idempotencyKey,
        row.note,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function runAdminGlobalQuickSearch(params: {
  query: string;
  providers: VettedProvider[];
  users: UserProfileRecord[];
  walletsByUid: Map<string, ProviderWallet>;
  leads: LeadRecord[];
  topups: TopupRequest[];
  role: AdminRole | null;
}): AdminQuickSearchResult[] {
  if (!params.role) return [];
  const q = params.query.trim().toLowerCase();
  if (q.length < 2) return [];
  const results: AdminQuickSearchResult[] = [];

  for (const prov of params.providers) {
    const wallet = params.walletsByUid.get(prov.uid);
    const refCode = wallet?.artisanRefCode || '';
    const match =
      prov.fullNameFr.toLowerCase().includes(q) ||
      prov.fullNameAr.toLowerCase().includes(q) ||
      (prov.phone || '').toLowerCase().includes(q) ||
      refCode.toLowerCase().includes(q) ||
      prov.uid.toLowerCase().includes(q);
    if (match) {
      results.push({
        id: `prov-${prov.uid}`,
        kind: 'provider',
        title: prov.fullNameFr,
        subtitle: `${prov.category} · ${prov.location.city} · ${prov.phone || '—'}`,
        codeOrRef: refCode || prov.uid.slice(0, 8),
        targetModule: canAccessAdminModule(params.role, 'users') ? 'users' : 'overview',
        targetEntityId: prov.uid,
      });
    }
  }

  for (const user of params.users) {
    if (results.some((r) => r.targetEntityId === user.uid)) continue;
    const match =
      user.fullName.toLowerCase().includes(q) ||
      user.phone.toLowerCase().includes(q) ||
      user.uid.toLowerCase().includes(q);
    if (match) {
      results.push({
        id: `usr-${user.uid}`,
        kind: 'client',
        title: user.fullName,
        subtitle: `${user.city} · ${user.phone}`,
        codeOrRef: user.uid.slice(0, 8),
        targetModule: canAccessAdminModule(params.role, 'users') ? 'users' : 'overview',
        targetEntityId: user.uid,
      });
    }
  }

  if (canAccessAdminModule(params.role, 'leads')) {
    for (const lead of params.leads) {
      const match =
        lead.id.toLowerCase().includes(q) ||
        lead.jobRef.toLowerCase().includes(q) ||
        lead.title.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        lead.neighborhood.toLowerCase().includes(q);
      if (match) {
        results.push({
          id: `lead-${lead.id}`,
          kind: 'lead',
          title: lead.title,
          subtitle: `${lead.trade} · ${lead.city} (${lead.neighborhood}) · ${lead.unlockedCount}/${lead.maxUnlocks}`,
          codeOrRef: `#${lead.jobRef}`,
          targetModule: 'leads',
          targetEntityId: lead.id,
        });
      }
    }
  }

  if (canAccessAdminModule(params.role, 'finance')) {
    for (const topup of params.topups) {
      const match =
        topup.id.toLowerCase().includes(q) ||
        topup.artisanRefCode.toLowerCase().includes(q) ||
        (topup.providerName || '').toLowerCase().includes(q);
      if (match) {
        results.push({
          id: `topup-${topup.id}`,
          kind: 'topup',
          title: `${topup.providerName || topup.artisanRefCode} — ${topup.amountMAD} DH`,
          subtitle: `${topup.method.toUpperCase()} · +${topup.creditsToGrant} cr · ${topup.status}`,
          codeOrRef: topup.artisanRefCode,
          targetModule: 'finance',
          targetEntityId: topup.id,
        });
      }
    }
  }

  return results.slice(0, 12);
}

export function buildAdminCinWhatsAppUrl(params: {
  phone: string;
  providerName: string;
  artisanRefCode: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  rejectionNote?: string;
}): string {
  const digits = normalizeWhatsAppDigits(params.phone);
  const message =
    params.decision === 'approved'
      ? `Salam Maâlem ${params.providerName} ! Votre CIN est vérifiée sur Moul L'Khedma. Votre code Maâlem est ${params.artisanRefCode} et nous avons crédité vos +3 Crédits Pack Découverte gratuits pour débloquer vos premiers clients.`
      : `Salam Maâlem ${params.providerName}, votre dossier CIN sur Moul L'Khedma nécessite une mise à jour (${params.rejectionReason || 'Document illisible'}${params.rejectionNote ? ` — ${params.rejectionNote}` : ''}). Vous pouvez renvoyer une photo claire depuis votre espace Vérification CIN.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildAdminSosNudgeWhatsAppUrl(params: {
  phone: string;
  providerName: string;
  lead: Pick<LeadRecord, 'jobRef' | 'trade' | 'city' | 'neighborhood' | 'title' | 'creditCost'>;
}): string {
  const digits = normalizeWhatsAppDigits(params.phone);
  const message = `Salam Maâlem ${params.providerName} ! Demande URGENTE 24h (#${params.lead.jobRef}) en ${params.lead.trade} à ${params.lead.city} (${params.lead.neighborhood}) : "${params.lead.title}". Coût : ${params.lead.creditCost} crédit(s), 0/3 artisans pour l'instant. Ouvrez votre espace Moul L'Khedma pour débloquer le contact.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function getDefaultSystemConfigBundle(): SystemConfigBundle {
  return {
    pricing: {
      packs: CREDIT_PACKS.map((p) => ({
        id: p.id,
        labelFr:
          p.id === 'depart'
            ? 'Pack Départ'
            : p.id === 'artisan'
            ? 'Pack Artisan'
            : 'Pack Équipe',
        labelAr:
          p.id === 'depart'
            ? 'باقة البداية'
            : p.id === 'artisan'
            ? 'باقة المعلم'
            : 'باقة الفريق',
        priceMad: p.priceMad,
        credits: p.credits,
        popular: p.popular,
      })),
      welcomeBonusCredits: WELCOME_BONUS_CREDITS,
      maxLeadUnlocks: MAX_LEAD_UNLOCKS,
      proPassMonthlyPriceMad: PRO_PASS_CONFIG.priceMad,
      proPassMonthlyCredits: PRO_PASS_CONFIG.monthlyCredits,
      leadCosts: {
        smallRepairMaxMad: 300,
        smallRepairCredits: 1,
        standardCredits: 2,
        urgentLowMaxMad: 599,
        urgentLowCredits: 2,
        urgentHighCredits: 3,
        largeProjectMinMad: 2000,
        largeProjectCredits: 5,
      },
    },
    topup_instructions: {
      bankName: STAGE1_PAYMENT_INSTRUCTIONS.bankName,
      beneficiaryName: STAGE1_PAYMENT_INSTRUCTIONS.beneficiaryName,
      rib: STAGE1_PAYMENT_INSTRUCTIONS.rib,
      cashplusBeneficiary: STAGE1_PAYMENT_INSTRUCTIONS.cashplusBeneficiary,
      wafacashBeneficiary: STAGE1_PAYMENT_INSTRUCTIONS.wafacashBeneficiary,
      supportWhatsAppPhone: STAGE1_PAYMENT_INSTRUCTIONS.defaultSupportWhatsAppPhone,
    },
    catalog: {
      trades: [
        { id: 'Plomberie', nameFr: 'Plomberie', nameAr: 'السباكة', darijaSynonyms: ['plombier', 'robini', 'fuites', 'chauf-eau', 'trass'], active: true },
        { id: 'Électricité', nameFr: 'Électricité', nameAr: 'الكهرباء', darijaSynonyms: ['tricien', 'daw', 'disjoncteur', 'tableau', 'prise'], active: true },
        { id: 'Peinture', nameFr: 'Peinture', nameAr: 'الصباغة', darijaSynonyms: ['sbagha', 'sabagh', 'tadelakt', 'khayal', 'enduit'], active: true },
        { id: 'Climatisation', nameFr: 'Climatisation', nameAr: 'التكييف', darijaSynonyms: ['clim', 'climatiseur', 'gaz', 'split', 'inverter'], active: true },
        { id: 'Menuiserie', nameFr: 'Menuiserie', nameAr: 'النجارة', darijaSynonyms: ['najar', 'bois', 'aluminium', 'porte', 'placard'], active: true },
        { id: 'Serrurerie', nameFr: 'Serrurerie', nameAr: 'الأقفال', darijaSynonyms: ['sarout', 'serrure', 'clé', 'porte bloquée', 'hadad'], active: true },
        { id: 'Électroménager', nameFr: 'Électroménager', nameAr: 'الأجهزة المنزلية', darijaSynonyms: ['machine à laver', 'frigo', 'tallaja', 'four', 'lave-vaisselle'], active: true },
        { id: 'Ménage', nameFr: 'Ménage', nameAr: 'التنظيف', darijaSynonyms: ['femme de ménage', 'nettoyage', 'grand ménage', 'tapis'], active: true },
        { id: 'Maçonnerie', nameFr: 'Maçonnerie', nameAr: 'البناء', darijaSynonyms: ['bennay', 'zellige', 'carrelage', 'gebs', 'étanchéité'], active: true },
        { id: 'Jardinage', nameFr: 'Jardinage', nameAr: 'البستنة', darijaSynonyms: ['jardinier', 'gazon', 'taille', 'arrosage'], active: true },
        { id: 'Déménagement', nameFr: 'Déménagement', nameAr: 'نقل الأثاث', darijaSynonyms: ['honda', 'camion', 'transport', 'meubles', 'rahil'], active: true },
        { id: 'Soutien Scolaire', nameFr: 'Soutien Scolaire', nameAr: 'الدعم المدرسي', darijaSynonyms: ['cours particuliers', 'maths', 'bac', 'français', 'anglais'], active: true },
      ],
      cities: [
        { id: 'Casablanca', nameFr: 'Casablanca', nameAr: 'الدار البيضاء', quartiers: ['Maârif', 'Anfa', 'Gauthier', 'Bourgogne', 'Ain Diab', 'Sidi Maârouf', 'Hay Hassani', 'Californie'], active: true },
        { id: 'Rabat', nameFr: 'Rabat', nameAr: 'الرباط', quartiers: ['Agdal', 'Hay Riad', 'Hassan', 'Souissi', 'Océan', 'Yacoub El Mansour'], active: true },
        { id: 'Marrakech', nameFr: 'Marrakech', nameAr: 'مراكش', quartiers: ['Guéliz', 'Hivernage', 'Targa', 'Semlalia', 'Médina', 'Massira'], active: true },
        { id: 'Tangier', nameFr: 'Tanger', nameAr: 'طنجة', quartiers: ['Malabata', 'Centre Ville', 'Iberia', 'Marchane', 'Boukhalef'], active: true },
        { id: 'Fes', nameFr: 'Fès', nameAr: 'فاس', quartiers: ['Ville Nouvelle', 'Atlas', 'Narjiss', 'Route Imouzzer', 'Saiss'], active: true },
        { id: 'Agadir', nameFr: 'Agadir', nameAr: 'أكادير', quartiers: ['Talborjt', 'Sonaba', 'Founty', 'Hay Salam', 'Dakhla'], active: true },
      ],
    },
    feature_flags: {
      publicProviderCountThreshold: 10,
      enableProPass: false,
      enableAutomatedCardGateway: false,
      requireClientPhoneOtp: false,
    },
  };
}
