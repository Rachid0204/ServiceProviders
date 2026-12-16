import {
  DEFAULT_CATEGORY_IMAGE,
  type ServiceCategory,
  type VettedProvider,
} from '../utils/marketplace.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import {
  decodeFirestoreDocumentFields,
  resolveFirestoreRestConfig,
} from './firestoreRestClient.ts';

export const DEFAULT_SITE_ORIGIN = 'https://servicepro-one.vercel.app';
export const DEFAULT_OG_IMAGE_PATH = '/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg';

const SOCIAL_CRAWLER_UA_RE =
  /(WhatsApp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|TelegramBot|Slackbot|Discordbot|Applebot|Googlebot|bingbot|Pinterestbot|Embedly|SkypeUriPreview|Viber)/i;

const SAFE_PROVIDER_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface DynamicOgMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'profile';
  imageUrl: string;
  imageAlt: string;
  jsonLd?: Record<string, unknown>;
}

export interface CategoryOgDefinition {
  category: ServiceCategory;
  slug: string;
  titleFr: string;
  titleAr: string;
  descriptionFr: string;
  imagePath: string;
}

export const CATEGORY_OG_DEFINITIONS: Record<string, CategoryOgDefinition> = {
  plumbing: {
    category: 'Plomberie',
    slug: 'plumbing',
    titleFr: 'Plomberie au Maroc — Plombiers & Maâlems Vérifiés par CIN',
    titleAr: 'الترصيص الصحي والسباكة بالمغرب',
    descriptionFr:
      'Trouvez un plombier vérifié par CIN au Maroc (fuites, chauffe-eau, débouchage, sanitaires). Devis clair en MAD et paiement après intervention.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Plomberie,
  },
  electricity: {
    category: 'Électricité',
    slug: 'electricity',
    titleFr: 'Électricité au Maroc — Électriciens Vérifiés par CIN',
    titleAr: 'الكهرباء المنزلية بالمغرب',
    descriptionFr:
      'Électriciens bâtiment vérifiés par CIN au Maroc (tableaux Schneider, dépannage coupure, LED, interphonie). Devis clair en MAD, 0% frais client.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Électricité,
  },
  painting: {
    category: 'Peinture',
    slug: 'painting',
    titleFr: 'Peinture & Décoration au Maroc — Peintres Vérifiés par CIN',
    titleAr: 'الصباغة والديكور بالمغرب',
    descriptionFr:
      'Peintres décorateurs vérifiés par CIN au Maroc (acrylique sans odeur, enduit lisse, Khayal, anti-humidité). Devis gratuit en Dirhams (MAD).',
    imagePath: DEFAULT_CATEGORY_IMAGE.Peinture,
  },
  tutoring: {
    category: 'Soutien Scolaire',
    slug: 'tutoring',
    titleFr: 'Soutien Scolaire au Maroc — Professeurs Vérifiés par CIN',
    titleAr: 'الدعم المدرسي بالمغرب',
    descriptionFr:
      'Cours particuliers à domicile au Maroc avec professeurs vérifiés par CIN (Maths, Physique, BIOF, Mission, Bac). Tarifs transparents en MAD.',
    imagePath: DEFAULT_CATEGORY_IMAGE['Soutien Scolaire'],
  },
  cleaning: {
    category: 'Ménage',
    slug: 'cleaning',
    titleFr: 'Ménage & Nettoyage au Maroc — Équipes Vérifiées par CIN',
    titleAr: 'التنظيف المنزلي بالمغرب',
    descriptionFr:
      'Ménage résidentiel, nettoyage vapeur de salons marocains et fin de chantier par des équipes vérifiées par CIN au Maroc. Devis clair en MAD.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Ménage,
  },
  hvac: {
    category: 'Climatisation',
    slug: 'hvac',
    titleFr: 'Climatisation & Froid au Maroc — Frigoristes Vérifiés par CIN',
    titleAr: 'تكييف الهواء والتبريد بالمغرب',
    descriptionFr:
      'Installation Split Inverter, recharge gaz R32/R410A et nettoyage clim par des techniciens vérifiés par CIN au Maroc. Tarifs clairs en MAD.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Climatisation,
  },
  carpentry: {
    category: 'Menuiserie',
    slug: 'carpentry',
    titleFr: 'Menuiserie Bois & Aluminium au Maroc — Artisans Vérifiés par CIN',
    titleAr: 'النجارة والألمنيوم بالمغرب',
    descriptionFr:
      'Menuisiers bois, aluminium et PVC vérifiés par CIN au Maroc : portes, placards sur mesure, cuisines équipées et volets roulants. Devis en MAD.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Menuiserie,
  },
  locksmith: {
    category: 'Serrurerie',
    slug: 'locksmith',
    titleFr: 'Serrurerie 24/7 au Maroc — Serruriers Vérifiés par CIN',
    titleAr: 'إصلاح الأقفال والحدادة بالمغرب',
    descriptionFr:
      'Ouverture de porte claquée, changement de cylindre haute sécurité et blindage par des serruriers vérifiés par CIN au Maroc. Devis en MAD.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Serrurerie,
  },
  'appliance-repair': {
    category: 'Électroménager',
    slug: 'appliance-repair',
    titleFr: 'Réparation Électroménager au Maroc — Techniciens Vérifiés par CIN',
    titleAr: 'إصلاح الأجهزة المنزلية بالمغرب',
    descriptionFr:
      'Dépannage machine à laver, réfrigérateur, four et lave-vaisselle toutes marques par des techniciens vérifiés par CIN au Maroc.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Électroménager,
  },
  gardening: {
    category: 'Jardinage',
    slug: 'gardening',
    titleFr: 'Jardinage & Espaces Verts au Maroc — Jardiniers Vérifiés par CIN',
    titleAr: 'البستنة والعناية بالحدائق بالمغرب',
    descriptionFr:
      'Taille de haies et palmiers, entretien gazon et arrosage automatique par des jardiniers vérifiés par CIN au Maroc. Tarifs transparents en MAD.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Jardinage,
  },
  moving: {
    category: 'Déménagement',
    slug: 'moving',
    titleFr: 'Déménagement au Maroc — Équipes & Transport Vérifiés par CIN',
    titleAr: 'نقل الأثاث والرحيل بالمغرب',
    descriptionFr:
      'Déménagement appartement, villa et transport inter-villes au Maroc avec emballage sécurisé et montage mobilier par des pros vérifiés par CIN.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Déménagement,
  },
  masonry: {
    category: 'Maçonnerie',
    slug: 'masonry',
    titleFr: 'Maçonnerie, Carrelage & Plâtre au Maroc — Maâlems Vérifiés par CIN',
    titleAr: 'البناء والزليج والجبص بالمغرب',
    descriptionFr:
      'Pose carrelage et zellige, faux plafond plâtre, étanchéité terrasse et rénovation par des maâlems maçons vérifiés par CIN au Maroc.',
    imagePath: DEFAULT_CATEGORY_IMAGE.Maçonnerie,
  },
};

const CATEGORY_SLUG_ALIASES: Record<string, string> = {
  plumbing: 'plumbing',
  plomberie: 'plumbing',
  electricity: 'electricity',
  electrical: 'electricity',
  electricite: 'electricity',
  painting: 'painting',
  peinture: 'painting',
  tutoring: 'tutoring',
  'soutien-scolaire': 'tutoring',
  soutien: 'tutoring',
  cleaning: 'cleaning',
  menage: 'cleaning',
  hvac: 'hvac',
  ac: 'hvac',
  climatisation: 'hvac',
  carpentry: 'carpentry',
  menuiserie: 'carpentry',
  locksmith: 'locksmith',
  serrurerie: 'locksmith',
  'appliance-repair': 'appliance-repair',
  appliances: 'appliance-repair',
  electromenager: 'appliance-repair',
  gardening: 'gardening',
  jardinage: 'gardening',
  moving: 'moving',
  demenagement: 'moving',
  masonry: 'masonry',
  maconnerie: 'masonry',
};

export function isSocialCrawlerUserAgent(userAgent?: string | null): boolean {
  if (!userAgent || typeof userAgent !== 'string') return false;
  return SOCIAL_CRAWLER_UA_RE.test(userAgent);
}

export function escapeHtmlAttr(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlText(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function serializeJsonLdSafely(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function normalizeSiteOrigin(origin?: string): string {
  const trimmed = (origin || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_SITE_ORIGIN;
}

export function resolveSafeOgImageUrl(rawUrl: string | undefined, origin: string): string {
  const safeOrigin = normalizeSiteOrigin(origin);
  const candidate = (rawUrl || '').trim();
  if (!candidate || candidate.length > 2048) {
    return `${safeOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  }
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      return `${safeOrigin}${DEFAULT_OG_IMAGE_PATH}`;
    }
  }
  if (candidate.startsWith('/') && !candidate.startsWith('//') && !/[\r\n"'<>]/.test(candidate)) {
    return `${safeOrigin}${candidate}`;
  }
  return `${safeOrigin}${DEFAULT_OG_IMAGE_PATH}`;
}

function normalizeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '-');
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function resolveCategoryOgMeta(categorySlug: string, origin = DEFAULT_SITE_ORIGIN): DynamicOgMeta | null {
  const safeOrigin = normalizeSiteOrigin(origin);
  const canonicalSlug = CATEGORY_SLUG_ALIASES[normalizeSlug(categorySlug)];
  if (!canonicalSlug) return null;
  const def = CATEGORY_OG_DEFINITIONS[canonicalSlug];
  if (!def) return null;

  const canonicalUrl = `${safeOrigin}/services/${def.slug}`;
  const imageUrl = resolveSafeOgImageUrl(def.imagePath, safeOrigin);

  return {
    title: `${def.titleFr} | Moul L'Khedma`,
    description: def.descriptionFr,
    canonicalUrl,
    ogType: 'website',
    imageUrl,
    imageAlt: `${def.category} — Artisans et Maâlems vérifiés par CIN au Maroc`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: def.titleFr,
      alternateName: def.titleAr,
      serviceType: def.category,
      description: def.descriptionFr,
      url: canonicalUrl,
      image: imageUrl,
      areaServed: {
        '@type': 'Country',
        name: 'Morocco',
      },
      provider: {
        '@type': 'Organization',
        name: "Moul L'Khedma (مول الخدمة)",
        url: safeOrigin,
      },
    },
  };
}

export interface ProviderOgSourceData {
  id: string;
  fullNameFr?: string;
  fullNameAr?: string;
  category?: string;
  bioFr?: string;
  hourlyRateMAD?: number;
  ratingAvg?: number;
  reviewCount?: number;
  verifiedBadge?: boolean;
  cinStatus?: string;
  ofpptVerified?: boolean;
  city?: string;
  quartier?: string;
  imageUrl?: string;
}

export type PublicProviderFetcher = (providerId: string) => Promise<ProviderOgSourceData | null>;

export async function fetchPublicProviderFromFirestore(
  providerId: string
): Promise<ProviderOgSourceData | null> {
  if (!SAFE_PROVIDER_ID_RE.test(providerId)) return null;
  try {
    const cfg = resolveFirestoreRestConfig();
    const docUrl =
      `${cfg.baseOrigin || 'https://firestore.googleapis.com'}/v1/projects/` +
      `${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}` +
      `/documents/providers/${encodeURIComponent(providerId)}`;

    const res = await fetch(docUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;

    const json = (await res.json()) as { fields?: Record<string, unknown> };
    const data = decodeFirestoreDocumentFields(json.fields);
    const location =
      data.location && typeof data.location === 'object'
        ? (data.location as Record<string, unknown>)
        : null;
    const portfolioImages = Array.isArray(data.portfolioImages)
      ? data.portfolioImages.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : [];
    const portfolioGallery = Array.isArray(data.portfolioGallery)
      ? data.portfolioGallery
      : [];
    const firstGalleryImg =
      portfolioGallery.length > 0 &&
      portfolioGallery[0] &&
      typeof portfolioGallery[0] === 'object' &&
      typeof (portfolioGallery[0] as Record<string, unknown>).imageUrl === 'string'
        ? String((portfolioGallery[0] as Record<string, unknown>).imageUrl)
        : undefined;

    const avatarCandidate =
      (typeof data.avatarUrl === 'string' && data.avatarUrl) ||
      portfolioImages[0] ||
      firstGalleryImg ||
      undefined;

    return {
      id: providerId,
      fullNameFr: typeof data.fullNameFr === 'string' ? data.fullNameFr : undefined,
      fullNameAr: typeof data.fullNameAr === 'string' ? data.fullNameAr : undefined,
      category: typeof data.category === 'string' ? data.category : undefined,
      bioFr: typeof data.bioFr === 'string' ? data.bioFr : undefined,
      hourlyRateMAD: typeof data.hourlyRateMAD === 'number' ? data.hourlyRateMAD : undefined,
      ratingAvg: typeof data.ratingAvg === 'number' ? data.ratingAvg : undefined,
      reviewCount: typeof data.reviewCount === 'number' ? data.reviewCount : undefined,
      verifiedBadge: Boolean(data.verifiedBadge),
      cinStatus: typeof data.cinStatus === 'string' ? data.cinStatus : undefined,
      ofpptVerified: Boolean(data.ofpptVerified),
      city: typeof location?.city === 'string' ? location.city : undefined,
      quartier: typeof location?.quartier === 'string' ? location.quartier : undefined,
      imageUrl: avatarCandidate,
    };
  } catch {
    return null;
  }
}

function mapSeededProviderToOgSource(p: VettedProvider): ProviderOgSourceData {
  return {
    id: p.id,
    fullNameFr: p.fullNameFr,
    fullNameAr: p.fullNameAr,
    category: p.category,
    bioFr: p.bioFr,
    hourlyRateMAD: p.hourlyRateMAD,
    ratingAvg: p.ratingAvg,
    reviewCount: p.reviewCount,
    verifiedBadge: p.verifiedBadge,
    cinStatus: p.cinStatus || (p.cinVerified ? 'verified' : undefined),
    ofpptVerified: p.ofpptVerified,
    city: p.location.city,
    quartier: p.location.quartier,
    imageUrl: p.portfolioImages?.[0] || DEFAULT_CATEGORY_IMAGE[p.category],
  };
}

export function buildProviderOgMetaFromRecord(
  provider: ProviderOgSourceData,
  origin = DEFAULT_SITE_ORIGIN
): DynamicOgMeta {
  const safeOrigin = normalizeSiteOrigin(origin);
  const name = (provider.fullNameFr || provider.fullNameAr || 'Maâlem Vérifié').trim().slice(0, 80);
  const category = (provider.category || 'Services à domicile').trim().slice(0, 48);
  const city = (provider.city || 'Maroc').trim().slice(0, 48);
  const quartier = (provider.quartier || '').trim().slice(0, 64);
  const locationLabel = quartier ? `${quartier}, ${city}` : city;
  const isCinVerified = provider.cinStatus === 'verified' || provider.verifiedBadge === true;

  const titleParts = [`${name} — ${category} à ${city}`];
  if (isCinVerified) titleParts.push('CIN Vérifiée');
  titleParts.push("Moul L'Khedma");
  const title = titleParts.join(' | ');

  const metaBits: string[] = [];
  if (typeof provider.ratingAvg === 'number' && provider.ratingAvg > 0) {
    const reviewsPart =
      typeof provider.reviewCount === 'number' && provider.reviewCount > 0
        ? ` (${provider.reviewCount} avis)`
        : '';
    metaBits.push(`Note ${provider.ratingAvg.toFixed(1)}/5${reviewsPart}`);
  }
  if (typeof provider.hourlyRateMAD === 'number' && provider.hourlyRateMAD > 0) {
    metaBits.push(`Dès ${Math.round(provider.hourlyRateMAD)} DH/h`);
  }
  if (isCinVerified) metaBits.push('Identité CIN vérifiée');
  if (provider.ofpptVerified) metaBits.push('Diplôme OFPPT');

  const bioSnippet = (provider.bioFr || '').replace(/\s+/g, ' ').trim().slice(0, 150);
  const summaryPrefix = `${category} à ${locationLabel}${metaBits.length > 0 ? ` · ${metaBits.join(' · ')}` : ''}.`;
  const description = bioSnippet ? `${summaryPrefix} ${bioSnippet}` : `${summaryPrefix} Devis clair en MAD et paiement après intervention sur Moul L'Khedma.`;

  const fallbackCategoryImage =
    (DEFAULT_CATEGORY_IMAGE as Record<string, string>)[category] || DEFAULT_OG_IMAGE_PATH;
  const imageUrl = resolveSafeOgImageUrl(provider.imageUrl || fallbackCategoryImage, safeOrigin);
  const canonicalUrl = `${safeOrigin}/providers/${encodeURIComponent(provider.id)}`;

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name,
    description,
    url: canonicalUrl,
    image: imageUrl,
    address: {
      '@type': 'PostalAddress',
      addressLocality: city,
      ...(quartier ? { streetAddress: quartier } : {}),
      addressCountry: 'MA',
    },
    ...(typeof provider.hourlyRateMAD === 'number' && provider.hourlyRateMAD > 0
      ? { priceRange: `${Math.round(provider.hourlyRateMAD)} MAD/h` }
      : {}),
    ...(typeof provider.ratingAvg === 'number' &&
    provider.ratingAvg > 0 &&
    typeof provider.reviewCount === 'number' &&
    provider.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(provider.ratingAvg.toFixed(1)),
            reviewCount: Math.round(provider.reviewCount),
          },
        }
      : {}),
  };

  return {
    title,
    description: description.slice(0, 260),
    canonicalUrl,
    ogType: 'profile',
    imageUrl,
    imageAlt: `${name} — ${category} à ${locationLabel} sur Moul L'Khedma`,
    jsonLd,
  };
}

export async function resolveProviderOgMeta(
  providerId: string,
  origin = DEFAULT_SITE_ORIGIN,
  fetcher: PublicProviderFetcher = fetchPublicProviderFromFirestore
): Promise<DynamicOgMeta> {
  const safeOrigin = normalizeSiteOrigin(origin);
  if (SAFE_PROVIDER_ID_RE.test(providerId)) {
    const remoteProvider = await fetcher(providerId);
    if (remoteProvider && (remoteProvider.fullNameFr || remoteProvider.fullNameAr)) {
      return buildProviderOgMetaFromRecord(remoteProvider, safeOrigin);
    }
    const allowDemoFallback =
      process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_PROVIDERS === 'true';
    const seeded = allowDemoFallback
      ? VETTED_PROVIDERS.find((p) => p.id === providerId || p.uid === providerId)
      : undefined;
    if (seeded) {
      return buildProviderOgMetaFromRecord(mapSeededProviderToOgSource(seeded), safeOrigin);
    }
  }

  return {
    title: "Profil Maâlem Vérifié | Moul L'Khedma (مول الخدمة)",
    description:
      "Consultez les avis clients, tarifs en Dirhams (MAD) et disponibilités des Maâlems vérifiés par CIN au Maroc sur Moul L'Khedma.",
    canonicalUrl: `${safeOrigin}/services`,
    ogType: 'website',
    imageUrl: `${safeOrigin}${DEFAULT_OG_IMAGE_PATH}`,
    imageAlt: "Moul L'Khedma — Maâlems vérifiés par CIN au Maroc",
  };
}

function replaceMetaTag(
  html: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): string {
  const escapedVal = escapeHtmlAttr(content);
  const pattern = new RegExp(
    `<meta\\s+[^>]*${attrName}=["']${attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'i'
  );
  const replacement = `<meta ${attrName}="${attrValue}" content="${escapedVal}" />`;
  if (pattern.test(html)) {
    return html.replace(pattern, () => replacement);
  }
  return html.replace('</head>', () => `    ${replacement}\n  </head>`);
}

export function injectOpenGraphMeta(html: string, meta: DynamicOgMeta): string {
  let out = html;

  const escapedTitleText = escapeHtmlText(meta.title);
  if (/<title>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapedTitleText}</title>`);
  } else {
    out = out.replace('</head>', () => `    <title>${escapedTitleText}</title>\n  </head>`);
  }

  const canonicalTag = `<link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(out)) {
    out = out.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, () => canonicalTag);
  } else {
    out = out.replace('</head>', () => `    ${canonicalTag}\n  </head>`);
  }

  out = replaceMetaTag(out, 'name', 'description', meta.description);
  out = replaceMetaTag(out, 'property', 'og:type', meta.ogType);
  out = replaceMetaTag(out, 'property', 'og:url', meta.canonicalUrl);
  out = replaceMetaTag(out, 'property', 'og:title', meta.title);
  out = replaceMetaTag(out, 'property', 'og:description', meta.description);
  out = replaceMetaTag(out, 'property', 'og:image', meta.imageUrl);
  out = replaceMetaTag(out, 'property', 'og:image:alt', meta.imageAlt);
  out = replaceMetaTag(out, 'name', 'twitter:title', meta.title);
  out = replaceMetaTag(out, 'name', 'twitter:description', meta.description);
  out = replaceMetaTag(out, 'name', 'twitter:image', meta.imageUrl);

  if (meta.jsonLd) {
    const jsonLdTag = `<script type="application/ld+json">${serializeJsonLdSafely(meta.jsonLd)}</script>`;
    if (/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i.test(out)) {
      out = out.replace(
        /<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i,
        () => jsonLdTag
      );
    } else {
      out = out.replace('</head>', () => `    ${jsonLdTag}\n  </head>`);
    }
  }

  return out;
}
