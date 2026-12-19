import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_LOCALE,
  formatIndianCurrency,
  getLocaleMetadata,
  resolveLocale,
  translate,
  type TranslationKey,
} from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const MOBILE_LOCALE_KEY = 'roomorah-mobile-locale';

interface MobileLocaleContextValue {
  locale: SupportedLocale;
  dir: 'ltr' | 'rtl';
  setLocale: (next: SupportedLocale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  formatCurrency: (amount: number) => string;
}

const MobileLocaleContext = createContext<MobileLocaleContextValue | null>(null);

export function MobileLocaleProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale?: SupportedLocale;
}) {
  const [locale, setLocaleState] = useState<SupportedLocale>(initialLocale ?? DEFAULT_LOCALE);

  useEffect(() => {
    if (initialLocale) return;
    let active = true;
    AsyncStorage.getItem(MOBILE_LOCALE_KEY)
      .then((saved) => {
        if (active && saved) {
          setLocaleState(resolveLocale(saved));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialLocale]);

  const setLocale = useCallback((next: SupportedLocale) => {
    const resolved = resolveLocale(next);
    setLocaleState(resolved);
    AsyncStorage.setItem(MOBILE_LOCALE_KEY, resolved).catch(() => {});
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  const formatCurrency = useCallback(
    (amount: number) => formatIndianCurrency(amount, locale),
    [locale],
  );

  const localeMeta = getLocaleMetadata(locale);

  return (
    <MobileLocaleContext.Provider
      value={{ locale, dir: localeMeta.dir, setLocale, t, formatCurrency }}
    >
      {children}
    </MobileLocaleContext.Provider>
  );
}

export function useMobileLocale(): MobileLocaleContextValue {
  const ctx = useContext(MobileLocaleContext);
  if (!ctx) {
    throw new Error('useMobileLocale must be used within MobileLocaleProvider');
  }
  return ctx;
}
