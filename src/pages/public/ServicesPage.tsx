import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useLocale } from '../../app/providers/LocaleContext.tsx';
import { uiText } from '../../i18n/uiCopy.ts';
import { buildServicesPageMeta, usePageMeta } from '../../hooks/usePageMeta.ts';
import { ROUTE_PATHS, resolveCategoryFromSlug } from '../../app/routePaths.ts';
import { ProviderDiscoverySection } from '../../components/ProviderDiscoverySection.tsx';
import { NotFoundPage } from './NotFoundPage.tsx';

export const ServicesPage: React.FC = () => {
  const { lang, t, isAr } = useLocale();
  const { category: categorySlug } = useParams<{ category?: string }>();

  const resolvedCategory = categorySlug ? resolveCategoryFromSlug(categorySlug) : 'ALL';
  const categoryLabel =
    resolvedCategory && resolvedCategory !== 'ALL' ? t.categories[resolvedCategory] : undefined;

  usePageMeta(
    buildServicesPageMeta({
      lang,
      categoryLabel,
      canonicalPath: categorySlug ? `/services/${categorySlug}` : ROUTE_PATHS.SERVICES,
    })
  );

  // Unknown /services/:invalid-slug renders clean 404 instead of silently ignoring the URL
  if (categorySlug && !resolvedCategory) {
    return <NotFoundPage />;
  }

  const pageTitle = categoryLabel ?? t.servicesCatalogTitle;

  return (
    <div>
      <div className="bg-white border-b border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <nav
            aria-label={uiText(isAr).ux.breadcrumbAria}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500"
          >
            <Link to={ROUTE_PATHS.HOME} className="hover:text-emerald-700 hover:underline">
              {t.brandName}
            </Link>
            <ChevronRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
            {resolvedCategory && resolvedCategory !== 'ALL' ? (
              <>
                <Link
                  to={ROUTE_PATHS.SERVICES}
                  className="hover:text-emerald-700 hover:underline"
                >
                  {t.allServicesTab}
                </Link>
                <ChevronRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
                <span className="text-slate-900 font-semibold">
                  {t.categories[resolvedCategory]}
                </span>
              </>
            ) : (
              <span className="text-slate-900 font-semibold">{t.allServicesTab}</span>
            )}
          </nav>

          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {pageTitle}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">{t.servicesCatalogSubtitle}</p>
        </div>
      </div>

      <ProviderDiscoverySection routeCategory={resolvedCategory ?? 'ALL'} syncUrl={true} />
    </div>
  );
};
