import type { LanguageCode } from '../utils/marketplace.ts';
import type { UiCopyDictionary } from './uiCopy.fr.ts';

export type { UiCopyDictionary };

const LANGUAGE_STORAGE_KEY = 'moul_lkhedma_lang';

const loadedDictionaries: Partial<Record<LanguageCode, UiCopyDictionary>> = {};
const inflightLoads: Partial<Record<LanguageCode, Promise<UiCopyDictionary>>> = {};

// Safe deep fallback proxy so early/pre-load reads never throw TypeError
const EMPTY_NAMESPACE_PROXY: Record<string, string> = new Proxy(
  {},
  {
    get: () => '',
  }
);

const EMPTY_DICTIONARY_PROXY: UiCopyDictionary = new Proxy({} as UiCopyDictionary, {
  get: () => EMPTY_NAMESPACE_PROXY,
});

export function getInitialPreferredLanguage(): LanguageCode {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === 'ar' || saved === 'fr') {
        return saved;
      }
    } catch {
      // Ignore storage access errors in private browsing / sandboxed iframes
    }
  }
  return 'fr';
}

export function persistPreferredLanguage(lang: LanguageCode): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // Ignore storage write failures
    }
  }
}

export function isUiCopyLoaded(lang: LanguageCode): boolean {
  return Boolean(loadedDictionaries[lang]);
}

/**
 * Dynamically imports only the requested language's UI copy chunk (AUD-P2-03).
 * Ensures French users never download the Arabic dictionary and vice versa.
 */
export async function loadUiCopy(lang: LanguageCode): Promise<UiCopyDictionary> {
  const cached = loadedDictionaries[lang];
  if (cached) {
    return cached;
  }

  const inflight = inflightLoads[lang];
  if (inflight) {
    return inflight;
  }

  const promise = (
    lang === 'ar'
      ? import('./uiCopy.ar.ts').then((mod) => mod.UI_COPY_AR)
      : import('./uiCopy.fr.ts').then((mod) => mod.UI_COPY_FR)
  ).then((dict) => {
    loadedDictionaries[lang] = dict;
    delete inflightLoads[lang];
    return dict;
  });

  inflightLoads[lang] = promise;
  return promise;
}

export function uiText(langOrIsAr: LanguageCode | boolean): UiCopyDictionary {
  const target: LanguageCode = langOrIsAr === 'ar' || langOrIsAr === true ? 'ar' : 'fr';
  return (
    loadedDictionaries[target] ??
    loadedDictionaries[target === 'ar' ? 'fr' : 'ar'] ??
    EMPTY_DICTIONARY_PROXY
  );
}

export function interpolateCopy(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : ''
  );
}
