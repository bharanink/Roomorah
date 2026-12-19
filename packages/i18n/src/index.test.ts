import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  ar,
  bn,
  en,
  formatDate,
  formatIndianCurrency,
  formatNumber,
  getLocaleMetadata,
  getLocaleTranslationCoverage,
  gu,
  hi,
  isRtlLocale,
  ja,
  kn,
  ml,
  mr,
  orLocale,
  asLocale,
  pa,
  resolveLocale,
  ta,
  te,
  translate,
  ur,
  zh,
} from './index.js';

describe('@roomorah/i18n', () => {
  it('provides complete key parity across English, Tamil, and Hindi dictionaries', () => {
    const enKeys = Object.keys(en);
    expect(enKeys.length).toBeGreaterThan(100);

    for (const key of enKeys) {
      const typedKey = key as keyof typeof en;
      expect(ta[typedKey], `Missing Tamil translation for ${key}`).toBeTruthy();
      expect(hi[typedKey], `Missing Hindi translation for ${key}`).toBeTruthy();
    }
  });

  it('supports all 20 languages with native Unicode scripts and genuine core coverage', () => {
    expect(SUPPORTED_LOCALES.map((item) => item.code)).toEqual([
      'en',
      'ta',
      'hi',
      'te',
      'kn',
      'ml',
      'bn',
      'mr',
      'gu',
      'pa',
      'ur',
      'or',
      'as',
      'es',
      'fr',
      'de',
      'pt',
      'ar',
      'zh',
      'ja',
    ]);

    expect(ta['brand.tagline']).toMatch(/[\u0B80-\u0BFF]/);
    expect(hi['brand.tagline']).toMatch(/[\u0900-\u097F]/);
    expect(te['brand.tagline']).toMatch(/[\u0C00-\u0C7F]/);
    expect(kn['brand.tagline']).toMatch(/[\u0C80-\u0CFF]/);
    expect(ml['brand.tagline']).toMatch(/[\u0D00-\u0D7F]/);
    expect(bn['brand.tagline']).toMatch(/[\u0980-\u09FF]/);
    expect(mr['brand.tagline']).toMatch(/[\u0900-\u097F]/);
    expect(gu['brand.tagline']).toMatch(/[\u0A80-\u0AFF]/);
    expect(pa['brand.tagline']).toMatch(/[\u0A00-\u0A7F]/);
    expect(ur['brand.tagline']).toMatch(/[\u0600-\u06FF]/);
    expect(orLocale['brand.tagline']).toMatch(/[\u0B00-\u0B7F]/);
    expect(asLocale['brand.tagline']).toMatch(/[\u0980-\u09FF]/);
    expect(ar['brand.tagline']).toMatch(/[\u0600-\u06FF]/);
    expect(zh['brand.tagline']).toMatch(/[\u4E00-\u9FFF]/);
    expect(ja['brand.tagline']).toMatch(/[\u3040-\u30FF\u4E00-\u9FFF]/);

    for (const meta of SUPPORTED_LOCALES) {
      const coverage = getLocaleTranslationCoverage(meta.code);
      expect(coverage.translatedKeys).toBeGreaterThanOrEqual(70);
      expect(translate(meta.code, 'complaints.title')).toBeTruthy();
      expect(translate(meta.code, 'nav.login')).toBeTruthy();
    }
  });

  it('configures right-to-left (RTL) layout strictly for Arabic and Urdu', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('ur')).toBe(true);
    expect(getLocaleMetadata('ar').dir).toBe('rtl');
    expect(getLocaleMetadata('ur').dir).toBe('rtl');
    expect(isRtlLocale('en')).toBe(false);
    expect(isRtlLocale('ta')).toBe(false);
    expect(isRtlLocale('ja')).toBe(false);
  });

  it('falls back cleanly to English when a translation key is missing in target locale', () => {
    const partialCustom = {
      ar: {
        'nav.home': 'الرئيسية',
      },
    };

    expect(translate('ar', 'nav.home', undefined, partialCustom)).toBe('الرئيسية');
    expect(translate('ar', 'brand.tagline', undefined, partialCustom)).toBe(en['brand.tagline']);
  });

  it('resolves regional language codes and falls back unknown locales safely to English', () => {
    expect(DEFAULT_LOCALE).toBe('en');
    expect(resolveLocale('fr-FR')).toBe('fr');
    expect(resolveLocale('ar-AE')).toBe('ar');
    expect(resolveLocale('ja-JP')).toBe('ja');
    expect(resolveLocale('ta-IN')).toBe('ta');
    expect(resolveLocale('hi')).toBe('hi');
    expect(resolveLocale('zz-UNKNOWN')).toBe('en');
  });

  it('interpolates parameters cleanly without breaking sentence structure', () => {
    expect(translate('en', 'common.pageOf', { current: 2, total: 5 })).toBe('Page 2 of 5');
    expect(translate('ta', 'common.pageOf', { current: 2, total: 5 })).toBe('பக்கம் 2 / 5');
    expect(translate('hi', 'common.pageOf', { current: 2, total: 5 })).toBe('पृष्ठ 2 / 5');
    expect(translate('ar', 'common.pageOf', { current: 2, total: 5 })).toBe('صفحة 2 من 5');
  });

  it('formats Indian Rupee currency, numbers, and dates using Indian numbering', () => {
    const formatted = formatIndianCurrency(125000, 'en');
    expect(formatted).toContain('₹');
    expect(formatted).toContain('1,25,000');

    expect(formatNumber(100000, 'en')).toBe('1,00,000');
    expect(formatDate(new Date('2026-12-11T00:00:00Z'), 'en')).toContain('2026');
  });
});
