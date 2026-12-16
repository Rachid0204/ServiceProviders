import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  type MoroccanCity,
  type ServiceCategory,
} from './marketplace/types.ts';
import type { CatalogSystemConfig, CityCatalogItem, TradeCatalogItem } from '../types/admin.ts';

export const DEFAULT_DARIJA_SYNONYMS_BY_TRADE: Record<ServiceCategory, string[]> = {
  Plomberie: [
    'plombier',
    'qadus',
    'robini',
    'fuit',
    'fuite',
    'chaufage',
    'chauffe-eau',
    'tuyau',
    'قادوس',
    'روبيني',
    'شوفو',
    'بلومبيي',
    'تسيير الما',
  ],
  Électricité: [
    'electricien',
    'trisyan',
    'dow',
    'prise',
    'tableau',
    'disjoncteur',
    'تريسيان',
    'ضو',
    'تريسيتي',
    'كابل',
  ],
  Peinture: ['peintre', 'sbagh', 'sabagh', 'sbagha', 'صباغ', 'سباغ', 'صباغة'],
  'Soutien Scolaire': ['cours', 'prof', 'sway3', 'taalim', 'bac', 'math', 'سوايع', 'دروس', 'أستاذ', 'تعليم'],
  Ménage: ['menage', 'femme de menage', 'nettoyage', 'takhmal', 'جفاف', 'تخمال', 'تنظيف', 'ميناج'],
  Climatisation: ['clim', 'climatiseur', 'froid', 'split', 'gaz', 'كليم', 'مكيف', 'كليماتيزور'],
  Menuiserie: ['menuisier', 'najjar', 'njjar', 'bois', 'porte', 'alu', 'aluminium', 'نجار', 'خشب', 'ألمنيوم'],
  Serrurerie: ['serrurier', 'sarout', 'qfel', 'cle', 'porte bloquee', 'ساروت', 'قفل', 'مفتاح'],
  Électroménager: [
    'electromenager',
    'machina',
    'tllaja',
    'machine a laver',
    'frigo',
    'تلاجة',
    'صابون',
    'ماكينة الصابون',
    'فران',
  ],
  Jardinage: ['jardinier', 'jarda', 'gazon', 'taille', 'جردة', 'جاردينيي', 'غرس'],
  Déménagement: ['demenagement', 'transport', 'honda', 'camion', 'rhil', 'رحيل', 'ترحيل', 'هوندا'],
  Maçonnerie: ['macon', 'bennay', 'zlayji', 'carrelage', 'gabs', 'platre', 'بناي', 'زلايجي', 'زليج', 'جبص'],
};

const CITY_LABELS: Record<MoroccanCity, { fr: string; ar: string; quartiers: string[] }> = {
  Casablanca: { fr: 'Casablanca', ar: 'الدار البيضاء', quartiers: ['Maârif', 'Anfa', 'Gauthier', 'Ain Diab', 'Bourgogne'] },
  Rabat: { fr: 'Rabat', ar: 'الرباط', quartiers: ['Agdal', 'Hassan', 'Hay Riad', 'Souissi'] },
  Marrakech: { fr: 'Marrakech', ar: 'مراكش', quartiers: ['Guéliz', 'Hivernage', 'Targa', 'Médina'] },
  Tangier: { fr: 'Tanger', ar: 'طنجة', quartiers: ['Malabata', 'Centre Ville', 'Iberia', 'Val Fleuri'] },
  Fes: { fr: 'Fès', ar: 'فاس', quartiers: ['Ville Nouvelle', 'Champ de Course', 'Narjiss'] },
  Agadir: { fr: 'Agadir', ar: 'أكادير', quartiers: ['Talborjt', 'Hay Mohammadi', 'Founty'] },
};

const TRADE_LABELS_AR: Record<ServiceCategory, string> = {
  Plomberie: 'السباكة',
  Électricité: 'الكهرباء',
  Peinture: 'الصباغة',
  'Soutien Scolaire': 'الدعم المدرسي',
  Ménage: 'التنظيف المنزلي',
  Climatisation: 'التكييف والتبريد',
  Menuiserie: 'النجارة',
  Serrurerie: 'الأقفال والمفاتيح',
  Électroménager: 'إصلاح الأجهزة المنزلية',
  Jardinage: 'البستنة',
  Déménagement: 'نقل الأثاث والرحيل',
  Maçonnerie: 'البناء والزليج',
};

export function buildDefaultCatalogConfig(): CatalogSystemConfig {
  const trades: TradeCatalogItem[] = SERVICE_CATEGORIES.map((id) => ({
    id,
    nameFr: id,
    nameAr: TRADE_LABELS_AR[id],
    darijaSynonyms: [...DEFAULT_DARIJA_SYNONYMS_BY_TRADE[id]],
    active: true,
  }));

  const cities: CityCatalogItem[] = MOROCCAN_CITIES.map((id) => ({
    id,
    nameFr: CITY_LABELS[id].fr,
    nameAr: CITY_LABELS[id].ar,
    quartiers: [...CITY_LABELS[id].quartiers],
    active: true,
  }));

  return { trades, cities };
}

export function getActiveCities(catalog?: CatalogSystemConfig | null): MoroccanCity[] {
  if (!catalog || !Array.isArray(catalog.cities) || catalog.cities.length === 0) {
    return [...MOROCCAN_CITIES];
  }
  const active = catalog.cities
    .filter((c) => c.active !== false && MOROCCAN_CITIES.includes(c.id))
    .map((c) => c.id);
  return active.length > 0 ? active : [...MOROCCAN_CITIES];
}

export function getActiveTrades(catalog?: CatalogSystemConfig | null): ServiceCategory[] {
  if (!catalog || !Array.isArray(catalog.trades) || catalog.trades.length === 0) {
    return [...SERVICE_CATEGORIES];
  }
  const active = catalog.trades
    .filter((t) => t.active !== false && SERVICE_CATEGORIES.includes(t.id))
    .map((t) => t.id);
  return active.length > 0 ? active : [...SERVICE_CATEGORIES];
}

export function isCityActiveInCatalog(
  city: MoroccanCity,
  catalog?: CatalogSystemConfig | null
): boolean {
  if (!catalog || !Array.isArray(catalog.cities) || catalog.cities.length === 0) {
    return true;
  }
  const entry = catalog.cities.find((c) => c.id === city);
  if (!entry) return true;
  return entry.active !== false;
}

export function normalizeDarijaToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function matchesDarijaOrTradeQuery(
  category: ServiceCategory,
  rawQuery: string,
  catalog?: CatalogSystemConfig | null
): boolean {
  const normQuery = normalizeDarijaToken(rawQuery);
  if (normQuery.length < 2) return false;

  const catalogTrade = catalog?.trades?.find((t) => t.id === category);
  const terms = [
    category,
    TRADE_LABELS_AR[category],
    ...(catalogTrade?.nameFr ? [catalogTrade.nameFr] : []),
    ...(catalogTrade?.nameAr ? [catalogTrade.nameAr] : []),
    ...(DEFAULT_DARIJA_SYNONYMS_BY_TRADE[category] || []),
    ...(Array.isArray(catalogTrade?.darijaSynonyms) ? catalogTrade.darijaSynonyms : []),
  ];

  const normalizedTerms = terms.map(normalizeDarijaToken).filter((t) => t.length >= 2);
  if (normalizedTerms.some((term) => term.includes(normQuery) || normQuery.includes(term))) {
    return true;
  }

  const queryTokens = normQuery.split(/\s+/).filter((tok) => tok.length >= 3);
  if (queryTokens.length <= 1) return false;

  return queryTokens.some((tok) =>
    normalizedTerms.some((term) => term.includes(tok) || tok.includes(term))
  );
}
