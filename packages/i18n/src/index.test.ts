import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  en,
  formatDate,
  formatIndianCurrency,
  formatNumber,
  hi,
  resolveLocale,
  ta,
  translate,
} from './index.js';

describe('@roomorah/i18n', () => {
  it('provides complete key parity across English, Tamil, and Hindi dictionaries', () => {
    const enKeys = Object.keys(en);
    expect(enKeys.length).toBeGreaterThan(80);

    for (const key of enKeys) {
      const typedKey = key as keyof typeof en;
      expect(ta[typedKey], `Missing Tamil translation for ${key}`).toBeTruthy();
      expect(hi[typedKey], `Missing Hindi translation for ${key}`).toBeTruthy();
    }
  });

  it('contains valid Tamil and Devanagari Unicode scripts', () => {
    expect(ta['brand.tagline']).toMatch(/[\u0B80-\u0BFF]/);
    expect(hi['brand.tagline']).toMatch(/[\u0900-\u097F]/);
  });

  it('falls back to English when a translation key is missing in target locale', () => {
    const partialCustom = {
      ta: {
        'nav.home': 'முகப்பு',
      },
    };

    expect(translate('ta', 'nav.home', undefined, partialCustom)).toBe('முகப்பு');
    expect(translate('ta', 'brand.tagline', undefined, partialCustom)).toBe(en['brand.tagline']);
  });

  it('resolves unknown locales safely to default English locale', () => {
    expect(DEFAULT_LOCALE).toBe('en');
    expect(resolveLocale('fr-FR')).toBe('en');
    expect(resolveLocale('ta-IN')).toBe('ta');
    expect(resolveLocale('hi')).toBe('hi');
    expect(SUPPORTED_LOCALES.map((item) => item.code)).toEqual(['en', 'ta', 'hi']);
  });

  it('interpolates parameters cleanly without breaking sentence structure', () => {
    expect(translate('en', 'common.pageOf', { current: 2, total: 5 })).toBe('Page 2 of 5');
    expect(translate('ta', 'common.pageOf', { current: 2, total: 5 })).toBe('பக்கம் 2 / 5');
    expect(translate('hi', 'common.pageOf', { current: 2, total: 5 })).toBe('पृष्ठ 2 / 5');
  });

  it('formats Indian Rupee currency, numbers, and dates using Indian numbering', () => {
    const formatted = formatIndianCurrency(125000, 'en');
    expect(formatted).toContain('₹');
    expect(formatted).toContain('1,25,000');

    expect(formatNumber(100000, 'en')).toBe('1,00,000');
    expect(formatDate(new Date('2026-12-11T00:00:00Z'), 'en')).toContain('2026');
  });
});
