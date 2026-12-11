import type { SupportedLocale } from '@roomorah/shared-types';
import { en, type TranslationKey } from './locales/en.js';
import { hi } from './locales/hi.js';
import { ta } from './locales/ta.js';

export type { TranslationKey } from './locales/en.js';

export interface LocaleMetadata {
  code: SupportedLocale;
  bcp47: string;
  nativeLabel: string;
  englishLabel: string;
  scriptFontHint: string;
}

export const DEFAULT_LOCALE: SupportedLocale = 'en';

export const SUPPORTED_LOCALES: readonly LocaleMetadata[] = [
  {
    code: 'en',
    bcp47: 'en-IN',
    nativeLabel: 'English',
    englishLabel: 'English',
    scriptFontHint: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
  },
  {
    code: 'ta',
    bcp47: 'ta-IN',
    nativeLabel: 'தமிழ்',
    englishLabel: 'Tamil',
    scriptFontHint: 'Noto Sans Tamil, Latha, system-ui, sans-serif',
  },
  {
    code: 'hi',
    bcp47: 'hi-IN',
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    scriptFontHint: 'Noto Sans Devanagari, Kohinoor Devanagari, system-ui, sans-serif',
  },
] as const;

export type TranslationDictionary = Partial<Record<TranslationKey, string>>;

const dictionaries: Record<SupportedLocale, TranslationDictionary> = {
  en,
  ta,
  hi,
};

export function isSupportedLocale(value: string | undefined | null): value is SupportedLocale {
  return value === 'en' || value === 'ta' || value === 'hi';
}

export function resolveLocale(value: string | undefined | null): SupportedLocale {
  if (!value) return DEFAULT_LOCALE;
  const normalized = value.toLowerCase().split('-')[0];
  return isSupportedLocale(normalized) ? normalized : DEFAULT_LOCALE;
}

export function getLocaleMetadata(locale: SupportedLocale): LocaleMetadata {
  return SUPPORTED_LOCALES.find((item) => item.code === locale) ?? SUPPORTED_LOCALES[0]!;
}

export function getDictionary(locale: SupportedLocale): Record<TranslationKey, string> {
  const target = dictionaries[locale] ?? en;
  return { ...en, ...target };
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, token: string) => {
    const replacement = params[token];
    return replacement !== undefined ? String(replacement) : `{{${token}}}`;
  });
}

/**
 * Translates a key in the active locale with automatic fallback to English.
 * Supports overriding dictionaries for testing fallback behavior.
 */
export function translate(
  locale: SupportedLocale | string,
  key: TranslationKey,
  params?: Record<string, string | number>,
  customDictionaries?: Partial<Record<SupportedLocale, TranslationDictionary>>,
): string {
  const safeLocale = resolveLocale(locale);
  const activeDict = customDictionaries?.[safeLocale] ?? dictionaries[safeLocale];
  const fallbackDict = customDictionaries?.en ?? en;

  const rawTemplate = activeDict?.[key] ?? fallbackDict[key] ?? en[key] ?? key;
  return interpolate(rawTemplate, params);
}

export function formatIndianCurrency(
  amount: number,
  locale: SupportedLocale = DEFAULT_LOCALE,
): string {
  const { bcp47 } = getLocaleMetadata(locale);
  return new Intl.NumberFormat(bcp47, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(value: number, locale: SupportedLocale = DEFAULT_LOCALE): string {
  const { bcp47 } = getLocaleMetadata(locale);
  return new Intl.NumberFormat(bcp47).format(value);
}

export function formatDate(
  date: Date | string | number,
  locale: SupportedLocale = DEFAULT_LOCALE,
  options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  },
): string {
  const { bcp47 } = getLocaleMetadata(locale);
  const parsed = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(bcp47, options).format(parsed);
}

export { en, ta, hi };
