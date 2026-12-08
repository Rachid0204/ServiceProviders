import React, { createContext, use, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { TRANSLATIONS, type Translations } from '../../i18n/translations.ts';
import {
  getInitialPreferredLanguage,
  isUiCopyLoaded,
  loadUiCopy,
  persistPreferredLanguage,
} from '../../i18n/uiCopy.ts';
import type { LanguageCode } from '../../utils/marketplace.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface LocaleContextValue {
  lang: LanguageCode;
  t: Translations;
  isAr: boolean;
  setLang: (next: LanguageCode) => void;
  toggleLanguage: () => void;
}

export const LocaleContext = createContext<LocaleContextValue | null>(null);

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (ctx) return ctx;
  // Backward compatibility ONLY when rendered inside legacy MarketplaceContext.Provider tests.
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      lang: legacy.lang,
      t: legacy.t,
      isAr: legacy.isAr,
      setLang: legacy.setLang,
      toggleLanguage: legacy.toggleLanguage,
    };
  }
  throw new Error('useLocale must be used inside LocaleProvider');
}

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LanguageCode>(() => getInitialPreferredLanguage());
  const [copyVersion, setCopyVersion] = useState(0);
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  // Ensure active language's UI copy chunk is loaded on mount & whenever lang changes
  useEffect(() => {
    let active = true;
    if (!isUiCopyLoaded(lang)) {
      void loadUiCopy(lang).then(() => {
        if (active) {
          setCopyVersion((v) => v + 1);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [lang]);

  // Synchronize document direction, lang attribute, and persisted preference for FR (LTR) / AR (RTL)
  useEffect(() => {
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', lang);
    persistPreferredLanguage(lang);
  }, [lang]);

  const setLang = useCallback((next: LanguageCode) => {
    if (isUiCopyLoaded(next)) {
      setLangState(next);
      return;
    }
    void loadUiCopy(next).then(() => {
      setLangState(next);
      setCopyVersion((v) => v + 1);
    });
  }, []);

  const toggleLanguage = useCallback(() => {
    const next: LanguageCode = lang === 'fr' ? 'ar' : 'fr';
    setLang(next);
  }, [lang, setLang]);

  const value = useMemo<LocaleContextValue>(
    () => ({ lang, t, isAr, setLang, toggleLanguage }),
    // copyVersion ensures subscribers re-render once an async language chunk resolves
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, t, isAr, setLang, toggleLanguage, copyVersion]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};
