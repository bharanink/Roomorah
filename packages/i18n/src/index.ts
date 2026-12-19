import { ALL_SUPPORTED_LOCALES, type SupportedLocale } from '@roomorah/shared-types';
import { ar } from './locales/ar.js';
import { asLocale } from './locales/as.js';
import { bn } from './locales/bn.js';
import { de } from './locales/de.js';
import { en, type TranslationKey } from './locales/en.js';
import { es } from './locales/es.js';
import { fr } from './locales/fr.js';
import { gu } from './locales/gu.js';
import { hi } from './locales/hi.js';
import { ja } from './locales/ja.js';
import { kn } from './locales/kn.js';
import { ml } from './locales/ml.js';
import { mr } from './locales/mr.js';
import { orLocale } from './locales/or.js';
import { pa } from './locales/pa.js';
import { pt } from './locales/pt.js';
import { ta } from './locales/ta.js';
import { te } from './locales/te.js';
import { ur } from './locales/ur.js';
import { zh } from './locales/zh.js';

export type { TranslationKey } from './locales/en.js';

export interface LocaleMetadata {
  code: SupportedLocale;
  bcp47: string;
  dir: 'ltr' | 'rtl';
  nativeLabel: string;
  englishLabel: string;
  scriptFontHint: string;
}

export const DEFAULT_LOCALE: SupportedLocale = 'en';

export const SUPPORTED_LOCALES: readonly LocaleMetadata[] = [
  {
    code: 'en',
    bcp47: 'en-IN',
    dir: 'ltr',
    nativeLabel: 'English',
    englishLabel: 'English',
    scriptFontHint: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
  },
  {
    code: 'ta',
    bcp47: 'ta-IN',
    dir: 'ltr',
    nativeLabel: 'தமிழ்',
    englishLabel: 'Tamil',
    scriptFontHint: 'Noto Sans Tamil, Latha, system-ui, sans-serif',
  },
  {
    code: 'hi',
    bcp47: 'hi-IN',
    dir: 'ltr',
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    scriptFontHint: 'Noto Sans Devanagari, Kohinoor Devanagari, system-ui, sans-serif',
  },
  {
    code: 'te',
    bcp47: 'te-IN',
    dir: 'ltr',
    nativeLabel: 'తెలుగు',
    englishLabel: 'Telugu',
    scriptFontHint: 'Noto Sans Telugu, system-ui, sans-serif',
  },
  {
    code: 'kn',
    bcp47: 'kn-IN',
    dir: 'ltr',
    nativeLabel: 'ಕನ್ನಡ',
    englishLabel: 'Kannada',
    scriptFontHint: 'Noto Sans Kannada, system-ui, sans-serif',
  },
  {
    code: 'ml',
    bcp47: 'ml-IN',
    dir: 'ltr',
    nativeLabel: 'മലയാളം',
    englishLabel: 'Malayalam',
    scriptFontHint: 'Noto Sans Malayalam, system-ui, sans-serif',
  },
  {
    code: 'bn',
    bcp47: 'bn-IN',
    dir: 'ltr',
    nativeLabel: 'বাংলা',
    englishLabel: 'Bengali',
    scriptFontHint: 'Noto Sans Bengali, system-ui, sans-serif',
  },
  {
    code: 'mr',
    bcp47: 'mr-IN',
    dir: 'ltr',
    nativeLabel: 'मराठी',
    englishLabel: 'Marathi',
    scriptFontHint: 'Noto Sans Devanagari, system-ui, sans-serif',
  },
  {
    code: 'gu',
    bcp47: 'gu-IN',
    dir: 'ltr',
    nativeLabel: 'ગુજરાતી',
    englishLabel: 'Gujarati',
    scriptFontHint: 'Noto Sans Gujarati, system-ui, sans-serif',
  },
  {
    code: 'pa',
    bcp47: 'pa-IN',
    dir: 'ltr',
    nativeLabel: 'ਪੰਜਾਬੀ',
    englishLabel: 'Punjabi',
    scriptFontHint: 'Noto Sans Gurmukhi, system-ui, sans-serif',
  },
  {
    code: 'ur',
    bcp47: 'ur-IN',
    dir: 'rtl',
    nativeLabel: 'اردو',
    englishLabel: 'Urdu',
    scriptFontHint: 'Noto Sans Arabic, Jameel Noori Nastaleeq, system-ui, sans-serif',
  },
  {
    code: 'or',
    bcp47: 'or-IN',
    dir: 'ltr',
    nativeLabel: 'ଓଡ଼ିଆ',
    englishLabel: 'Odia',
    scriptFontHint: 'Noto Sans Oriya, system-ui, sans-serif',
  },
  {
    code: 'as',
    bcp47: 'as-IN',
    dir: 'ltr',
    nativeLabel: 'অসমীয়া',
    englishLabel: 'Assamese',
    scriptFontHint: 'Noto Sans Bengali, system-ui, sans-serif',
  },
  {
    code: 'es',
    bcp47: 'es-ES',
    dir: 'ltr',
    nativeLabel: 'Español',
    englishLabel: 'Spanish',
    scriptFontHint: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
  },
  {
    code: 'fr',
    bcp47: 'fr-FR',
    dir: 'ltr',
    nativeLabel: 'Français',
    englishLabel: 'French',
    scriptFontHint: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
  },
  {
    code: 'de',
    bcp47: 'de-DE',
    dir: 'ltr',
    nativeLabel: 'Deutsch',
    englishLabel: 'German',
    scriptFontHint: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
  },
  {
    code: 'pt',
    bcp47: 'pt-PT',
    dir: 'ltr',
    nativeLabel: 'Português',
    englishLabel: 'Portuguese',
    scriptFontHint: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
  },
  {
    code: 'ar',
    bcp47: 'ar-AE',
    dir: 'rtl',
    nativeLabel: 'العربية',
    englishLabel: 'Arabic',
    scriptFontHint: 'Noto Sans Arabic, Cairo, system-ui, sans-serif',
  },
  {
    code: 'zh',
    bcp47: 'zh-CN',
    dir: 'ltr',
    nativeLabel: '简体中文',
    englishLabel: 'Chinese (Simplified)',
    scriptFontHint: 'Noto Sans SC, PingFang SC, Microsoft YaHei, system-ui, sans-serif',
  },
  {
    code: 'ja',
    bcp47: 'ja-JP',
    dir: 'ltr',
    nativeLabel: '日本語',
    englishLabel: 'Japanese',
    scriptFontHint: 'Noto Sans JP, Hiragino Sans, Yu Gothic, system-ui, sans-serif',
  },
] as const;

export type TranslationDictionary = Partial<Record<TranslationKey, string>>;

const dictionaries: Record<SupportedLocale, TranslationDictionary> = {
  en,
  ta,
  hi,
  te,
  kn,
  ml,
  bn,
  mr,
  gu,
  pa,
  ur,
  or: orLocale,
  as: asLocale,
  es,
  fr,
  de,
  pt,
  ar,
  zh,
  ja,
};

const SUPPORTED_SET = new Set<string>(ALL_SUPPORTED_LOCALES);

export function isSupportedLocale(value: string | undefined | null): value is SupportedLocale {
  return typeof value === 'string' && SUPPORTED_SET.has(value);
}

export function isRtlLocale(locale: SupportedLocale): boolean {
  return locale === 'ar' || locale === 'ur';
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

export function getLocaleTranslationCoverage(locale: SupportedLocale): {
  translatedKeys: number;
  totalKeys: number;
  percentage: number;
  fallbackKeysCount: number;
} {
  const allKeys = Object.keys(en) as TranslationKey[];
  const dict = dictionaries[locale] ?? en;
  let translatedKeys = 0;
  for (const key of allKeys) {
    if (typeof dict[key] === 'string' && dict[key]!.trim().length > 0) {
      translatedKeys += 1;
    }
  }
  const totalKeys = allKeys.length;
  return {
    translatedKeys,
    totalKeys,
    percentage: Math.round((translatedKeys / totalKeys) * 100),
    fallbackKeysCount: totalKeys - translatedKeys,
  };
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

export {
  en,
  ta,
  hi,
  te,
  kn,
  ml,
  bn,
  mr,
  gu,
  pa,
  ur,
  orLocale,
  asLocale,
  es,
  fr,
  de,
  pt,
  ar,
  zh,
  ja,
};
