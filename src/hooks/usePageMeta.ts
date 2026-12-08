import { useEffect } from 'react';
import type { LanguageCode } from '../utils/marketplace.ts';

export const FALLBACK_SITE_ORIGIN = 'https://servicepro-one.vercel.app';

export interface PageMetaInput {
  title: string;
  description: string;
  canonicalPath?: string;
  ogType?: 'website' | 'profile';
  ogImage?: string;
  lang?: LanguageCode;
}

export function resolveSiteOrigin(): string {
  const envUrl = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env?.VITE_SITE_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    /^https?:\/\//i.test(window.location.origin) &&
    !window.location.origin.includes('localhost') &&
    !window.location.origin.includes('127.0.0.1')
  ) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return FALLBACK_SITE_ORIGIN;
}

export function buildCanonicalUrl(pathname: string, origin = resolveSiteOrigin()): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!pathname || pathname === '/') {
    return `${cleanOrigin}/`;
  }
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${normalizedPath}`;
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

/**
 * Updates document.title, meta description, OpenGraph, Twitter Card, and canonical URL
 * dynamically on route transitions for SEO & rich WhatsApp/social previews (AUD-P2-03, AUD-P2-05).
 */
export function usePageMeta(meta: PageMetaInput): void {
  const { title, description, canonicalPath, ogType = 'website', ogImage, lang = 'fr' } = meta;

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const effectivePath =
      canonicalPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
    const canonicalUrl = buildCanonicalUrl(effectivePath);
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();

    if (trimmedTitle) {
      document.title = trimmedTitle;
      upsertMetaTag('property', 'og:title', trimmedTitle);
      upsertMetaTag('name', 'twitter:title', trimmedTitle);
    }

    if (trimmedDesc) {
      upsertMetaTag('name', 'description', trimmedDesc);
      upsertMetaTag('property', 'og:description', trimmedDesc);
      upsertMetaTag('name', 'twitter:description', trimmedDesc);
    }

    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:locale', lang === 'ar' ? 'ar_MA' : 'fr_MA');

    if (ogImage && /^https?:\/\//i.test(ogImage)) {
      upsertMetaTag('property', 'og:image', ogImage);
      upsertMetaTag('name', 'twitter:image', ogImage);
    }

    upsertCanonicalLink(canonicalUrl);
  }, [title, description, canonicalPath, ogType, ogImage, lang]);
}

export function buildHomePageMeta(lang: LanguageCode): PageMetaInput {
  if (lang === 'ar') {
    return {
      title: 'مول الخدمة (Moul L\'Khedma) — معلمون وحرفيون موثقون بالبطاقة الوطنية في المغرب',
      description:
        'اعثر على معلم موثق بالبطاقة الوطنية قربك في المغرب: الترصيص، الكهرباء، التكييف، الصباغة، التنظيف والدعم المدرسي. أثمنة واضحة بالدرهم والدفع نقداً بعد الإنجاز (0% رسوم على الزبون).',
      canonicalPath: '/',
      lang,
    };
  }
  return {
    title: "Moul L'Khedma (مول الخدمة) — Maâlems & Artisans Vérifiés par CIN au Maroc",
    description:
      'Trouvez un Maâlem vérifié par CIN près de chez vous au Maroc : Plomberie, Électricité, Climatisation, Peinture, Ménage et Soutien Scolaire. Devis clair en MAD et paiement en espèces après intervention (0% frais client).',
    canonicalPath: '/',
    lang,
  };
}

export function buildServicesPageMeta(params: {
  lang: LanguageCode;
  categoryLabel?: string;
  canonicalPath: string;
}): PageMetaInput {
  const { lang, categoryLabel, canonicalPath } = params;
  if (lang === 'ar') {
    return {
      title: categoryLabel
        ? `${categoryLabel} في المغرب — معلمون موثقون | مول الخدمة`
        : 'دليل الخدمات والمعلمين الموثوقين في المغرب | مول الخدمة',
      description: categoryLabel
        ? `قارن معلمي ${categoryLabel} الموثقين بالبطاقة الوطنية في الدار البيضاء، الرباط، طنجة، مراكش، فاس وأكادير. عرض ثمن مجاني بالدرهم والدفع بعد الإنجاز.`
        : 'استكشف 12 تخصصاً معتمداً ومعلمين موثقين بالبطاقة الوطنية في 6 مدن مغربية. أثمنة واضحة بالدرهم بدون رسوم على الزبون.',
      canonicalPath,
      lang,
    };
  }
  return {
    title: categoryLabel
      ? `${categoryLabel} au Maroc — Maâlems Vérifiés par CIN | Moul L'Khedma`
      : "Annuaire des Services & Maâlems Vérifiés au Maroc | Moul L'Khedma",
    description: categoryLabel
      ? `Comparez les Maâlems en ${categoryLabel} vérifiés par CIN à Casablanca, Rabat, Tanger, Marrakech, Fès et Agadir. Devis gratuit en MAD et paiement après intervention (0% frais client).`
      : 'Explorez 12 métiers vérifiés par CIN dans 6 grandes villes du Maroc. Tarifs transparents en Dirhams (MAD) et paiement en espèces après intervention.',
    canonicalPath,
    lang,
  };
}

export function buildProviderProfileMeta(params: {
  lang: LanguageCode;
  providerName?: string;
  categoryLabel?: string;
  cityLabel?: string;
  quartier?: string;
  hourlyRateMAD?: number;
  photoUrl?: string;
  canonicalPath: string;
}): PageMetaInput {
  const {
    lang,
    providerName,
    categoryLabel,
    cityLabel,
    quartier,
    hourlyRateMAD,
    photoUrl,
    canonicalPath,
  } = params;

  if (!providerName) {
    return {
      title:
        lang === 'ar'
          ? 'ملف المعلم — مول الخدمة'
          : "Fiche Maâlem Vérifié — Moul L'Khedma",
      description:
        lang === 'ar'
          ? 'اكتشف ملفات المعلمين الموثقين بالبطاقة الوطنية وتقييمات الزبناء في المغرب.'
          : 'Consultez la fiche, les avis vérifiés et les tarifs en MAD de nos Maâlems au Maroc.',
      canonicalPath,
      ogType: 'profile',
      lang,
    };
  }

  const locationText = [cityLabel, quartier].filter(Boolean).join(' – ');
  const rateText = hourlyRateMAD
    ? lang === 'ar'
      ? `${hourlyRateMAD} د.م./ساعة`
      : `${hourlyRateMAD} DH/h`
    : '';

  if (lang === 'ar') {
    return {
      title: `${providerName} · ${categoryLabel || ''} ${locationText ? `(${locationText})` : ''} | مول الخدمة`.replace(
        /\s+/g,
        ' '
      ),
      description: `احجز مع ${providerName}، مختص في ${categoryLabel || 'الخدمات المنزلية'} ${locationText ? `بـ ${locationText}` : ''}${rateText ? ` ابتداءً من ${rateText}` : ''}. الدفع بعد الإنجاز بدون رسوم على الزبون.`,
      canonicalPath,
      ogType: 'profile',
      ogImage: photoUrl,
      lang,
    };
  }

  return {
    title: `${providerName} · ${categoryLabel || ''} ${locationText ? `(${locationText})` : ''} | Moul L'Khedma`.replace(
      /\s+/g,
      ' '
    ),
    description: `Réservez ${providerName}, ${categoryLabel || 'artisan qualifié'} à ${locationText || 'votre ville'}${rateText ? ` dès ${rateText}` : ''}. Devis clair en MAD et paiement en espèces après intervention (0% frais client).`,
    canonicalPath,
    ogType: 'profile',
    ogImage: photoUrl,
    lang,
  };
}

export function buildLegalPageMeta(page: 'terms' | 'privacy', lang: LanguageCode): PageMetaInput {
  if (page === 'terms') {
    return {
      title:
        lang === 'ar'
          ? 'شروط الاستخدام العامة (CGU) | مول الخدمة'
          : "Conditions Générales d'Utilisation (CGU) | Moul L'Khedma",
      description:
        lang === 'ar'
          ? 'اطلع على شروط الاستخدام العامة لمنصة مول الخدمة للخدمات المنزلية والحرفيين الموثقين في المغرب.'
          : "Consultez les Conditions Générales d'Utilisation de Moul L'Khedma : mise en relation vérifiée par CIN, devis en MAD et paiement après intervention.",
      canonicalPath: '/terms',
      lang,
    };
  }
  return {
    title:
      lang === 'ar'
        ? 'سياسة الخصوصية وحماية المعطيات (القانون 09-08) | مول الخدمة'
        : "Politique de Confidentialité (Loi 09-08) | Moul L'Khedma",
    description:
      lang === 'ar'
        ? 'سياسة حماية المعطيات الشخصية ووثائق البطاقة الوطنية وفق القانون المغربي 09-08 واللجنة الوطنية CNDP.'
        : "Politique de confidentialité et protection des données personnelles et justificatifs CIN de Moul L'Khedma conforme à la Loi 09-08 (CNDP).",
    canonicalPath: '/privacy',
    lang,
  };
}
