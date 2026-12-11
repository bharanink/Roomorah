import { SUPPORTED_LOCALES, getLocaleMetadata } from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import { useEffect } from 'react';
import { webEnv } from '../config/env';
import { useLocale } from '../contexts/LocaleContext';
import { buildLocalizedPath } from './routes';

export interface SeoHeadProps {
  title: string;
  description: string;
  basePath: string;
  noindex?: boolean;
  structuredData?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function upsertMeta(selector: string, attrs: Record<string, string>, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    el.setAttribute('data-roomorah-seo', 'true');
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(
  rel: string,
  href: string,
  extraAttrs: Record<string, string> = {},
): HTMLLinkElement {
  const selectorParts = [`link[rel="${rel}"]`];
  for (const [k, v] of Object.entries(extraAttrs)) {
    selectorParts.push(`[${k}="${v}"]`);
  }
  let el = document.head.querySelector<HTMLLinkElement>(selectorParts.join(''));
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    for (const [k, v] of Object.entries(extraAttrs)) {
      el.setAttribute(k, v);
    }
    el.setAttribute('data-roomorah-seo', 'true');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
  return el;
}

export function buildCanonicalUrl(basePath: string, locale: SupportedLocale): string {
  const localized = buildLocalizedPath(basePath, locale);
  return `${webEnv.siteUrl}${localized === '/' ? '/' : localized}`;
}

export function SeoHead({
  title,
  description,
  basePath,
  noindex = false,
  structuredData,
}: SeoHeadProps) {
  const { locale } = useLocale();
  const localeMeta = getLocaleMetadata(locale);

  useEffect(() => {
    document.title = title;

    const canonicalUrl = buildCanonicalUrl(basePath, locale);
    const ogImageUrl = `${webEnv.siteUrl}/og-preview.svg`;

    upsertMeta('meta[name="description"]', { name: 'description' }, description);
    upsertMeta(
      'meta[name="robots"]',
      { name: 'robots' },
      noindex ? 'noindex, nofollow' : 'index, follow',
    );

    // Open Graph
    upsertMeta('meta[property="og:type"]', { property: 'og:type' }, 'website');
    upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name' }, 'Roomorah');
    upsertMeta('meta[property="og:title"]', { property: 'og:title' }, title);
    upsertMeta('meta[property="og:description"]', { property: 'og:description' }, description);
    upsertMeta('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
    upsertMeta('meta[property="og:image"]', { property: 'og:image' }, ogImageUrl);
    upsertMeta(
      'meta[property="og:locale"]',
      { property: 'og:locale' },
      localeMeta.bcp47.replace('-', '_'),
    );

    // Twitter Card
    upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card' }, 'summary_large_image');
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, title);
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description' }, description);
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image' }, ogImageUrl);

    // Canonical
    upsertLink('canonical', canonicalUrl);

    // Multilingual hreflang alternates (only for indexable public pages)
    document.head
      .querySelectorAll('link[rel="alternate"][data-roomorah-seo="true"]')
      .forEach((node) => node.remove());

    if (!noindex && basePath !== '/404') {
      for (const item of SUPPORTED_LOCALES) {
        upsertLink('alternate', buildCanonicalUrl(basePath, item.code), {
          hreflang: item.code,
        });
      }
      upsertLink('alternate', buildCanonicalUrl(basePath, 'en'), {
        hreflang: 'x-default',
      });
    }

    // Structured data JSON-LD
    document.head
      .querySelectorAll('script[type="application/ld+json"][data-roomorah-seo="true"]')
      .forEach((node) => node.remove());

    if (structuredData) {
      const payloads = Array.isArray(structuredData) ? structuredData : [structuredData];
      for (const item of payloads) {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-roomorah-seo', 'true');
        script.textContent = JSON.stringify(item);
        document.head.appendChild(script);
      }
    }
  }, [basePath, description, locale, localeMeta.bcp47, noindex, structuredData, title]);

  return null;
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Roomorah',
    url: webEnv.siteUrl,
    logo: `${webEnv.siteUrl}/favicon.svg`,
    description:
      'Smart PG management SaaS platform designed for Indian Paying Guest owners and property operators.',
    areaServed: 'IN',
  };
}

export function buildSoftwareAppJsonLd(description: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Roomorah',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, Android, iOS',
    description,
    url: webEnv.siteUrl,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: '999',
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; url: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildFaqPageJsonLd(
  items: Array<{ question: string; answer: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}
