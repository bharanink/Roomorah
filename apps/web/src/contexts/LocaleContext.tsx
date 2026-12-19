import {
  DEFAULT_LOCALE,
  formatDate,
  formatIndianCurrency,
  formatNumber,
  getLocaleMetadata,
  resolveLocale,
  translate,
  type TranslationKey,
} from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { buildLocalizedPath, extractLocaleFromPathname } from '../seo/routes';

const LOCALE_STORAGE_KEY = 'roomorah-locale';

interface LocaleContextValue {
  locale: SupportedLocale;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  switchLocale: (next: SupportedLocale) => void;
  localizedPath: (basePath: string) => string;
  formatCurrency: (amount: number) => string;
  formatNumber: (value: number) => string;
  formatDate: (date: Date | string | number) => string;
}

export const LocaleContext = createContext<LocaleContextValue | null>(null);

export function readStoredLocale(): SupportedLocale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  try {
    return resolveLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  const parsed = extractLocaleFromPathname(location.pathname);
  const activeLocale: SupportedLocale = parsed.locale ?? 'en';

  useEffect(() => {
    const meta = getLocaleMetadata(activeLocale);
    document.documentElement.lang = meta.bcp47;
    document.documentElement.dir = meta.dir;
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, activeLocale);
    } catch {
      // Ignore storage restrictions
    }
  }, [activeLocale]);

  const switchLocale = useCallback(
    (next: SupportedLocale) => {
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore storage restrictions
      }
      const targetPath = buildLocalizedPath(parsed.basePath, next);
      navigate(`${targetPath}${location.search}${location.hash}`);
    },
    [location.hash, location.search, navigate, parsed.basePath],
  );

  const localizedPath = useCallback(
    (basePath: string) => buildLocalizedPath(basePath, activeLocale),
    [activeLocale],
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(activeLocale, key, params),
    [activeLocale],
  );

  const formatCurrency = useCallback(
    (amount: number) => formatIndianCurrency(amount, activeLocale),
    [activeLocale],
  );

  const formatNum = useCallback(
    (value: number) => formatNumber(value, activeLocale),
    [activeLocale],
  );

  const formatDt = useCallback(
    (date: Date | string | number) => formatDate(date, activeLocale),
    [activeLocale],
  );

  return (
    <LocaleContext.Provider
      value={{
        locale: activeLocale,
        t,
        switchLocale,
        localizedPath,
        formatCurrency,
        formatNumber: formatNum,
        formatDate: formatDt,
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return ctx;
}
