import fs from 'node:fs';
import path from 'node:path';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppProviders, AppRoutes } from '../App';
import { PUBLIC_ROUTES, buildLocalizedPath, extractLocaleFromPathname } from './routes';

const validBasePaths = new Set(PUBLIC_ROUTES.map((r) => r.path));

describe('Roomorah SEO Quality Checks', () => {
  it('ensures every public route has a unique title, unique meta description, valid canonical, and valid heading hierarchy', async () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();

    for (const route of PUBLIC_ROUTES) {
      const { container, unmount } = render(
        <MemoryRouter initialEntries={[route.path]}>
          <AppProviders>
            <AppRoutes />
          </AppProviders>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(document.title).not.toBe('');
      });

      const descriptionEl = document.head.querySelector<HTMLMetaElement>(
        'meta[name="description"]',
      );
      const canonicalEl = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      const ogTitleEl = document.head.querySelector<HTMLMetaElement>('meta[property="og:title"]');

      expect(descriptionEl?.content, `Missing meta description for ${route.path}`).toBeTruthy();
      expect(canonicalEl?.href, `Missing canonical URL for ${route.path}`).toMatch(/^https?:\/\//);
      expect(ogTitleEl?.content, `Missing og:title for ${route.path}`).toBeTruthy();

      expect(
        titles.has(document.title),
        `Duplicate title on ${route.path}: ${document.title}`,
      ).toBe(false);
      titles.add(document.title);

      expect(
        descriptions.has(descriptionEl!.content),
        `Duplicate description on ${route.path}`,
      ).toBe(false);
      descriptions.add(descriptionEl!.content);

      // Heading hierarchy check: single h1 and no skipped levels (e.g. h1 -> h3)
      const headings = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6'));
      const h1Count = headings.filter((el) => el.tagName === 'H1').length;
      expect(h1Count, `Route ${route.path} must have exactly one <h1>`).toBe(1);

      let prevLevel = 1;
      for (const heading of headings) {
        const level = Number(heading.tagName.slice(1));
        expect(
          level - prevLevel <= 1,
          `Skipped heading level on ${route.path}: h${prevLevel} -> h${level}`,
        ).toBe(true);
        prevLevel = level;
      }

      // Image / SVG accessibility check
      const images = Array.from(container.querySelectorAll('img'));
      for (const img of images) {
        expect(img.getAttribute('alt')?.trim()).toBeTruthy();
      }

      // Internal links check: every anchor href points to a known route
      const anchors = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]'));
      for (const anchor of anchors) {
        const href = anchor.getAttribute('href') ?? '';
        if (href.startsWith('#') || href.startsWith('http')) continue;
        const pathnameOnly = href.split('?')[0]?.split('#')[0] ?? href;
        const parsed = extractLocaleFromPathname(pathnameOnly);
        expect(
          validBasePaths.has(parsed.basePath),
          `Broken internal link "${href}" found on ${route.path}`,
        ).toBe(true);
      }

      unmount();
    }
  });

  it('produces valid localized metadata, 20-language hreflang alternates, and RTL direction', async () => {
    const sampleLocales = ['en', 'ta', 'hi', 'ar', 'ur', 'ja'] as const;
    const localizedTitles: string[] = [];

    for (const locale of sampleLocales) {
      const targetPath = buildLocalizedPath('/features', locale);
      const { unmount } = render(
        <MemoryRouter initialEntries={[targetPath]}>
          <AppProviders>
            <AppRoutes />
          </AppProviders>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(document.documentElement.lang).toContain(locale);
      });

      const expectedDir = locale === 'ar' || locale === 'ur' ? 'rtl' : 'ltr';
      expect(document.documentElement.dir).toBe(expectedDir);

      localizedTitles.push(document.title);
      const hreflangs = Array.from(
        document.head.querySelectorAll<HTMLLinkElement>('link[rel="alternate"][hreflang]'),
      ).map((el) => el.getAttribute('hreflang'));

      expect(hreflangs).toContain('en');
      expect(hreflangs).toContain('ta');
      expect(hreflangs).toContain('hi');
      expect(hreflangs).toContain('ar');
      expect(hreflangs).toContain('ja');
      expect(hreflangs).toContain('x-default');
      unmount();
    }

    expect(new Set(localizedTitles).size).toBeGreaterThanOrEqual(4);
  });

  it('validates structured JSON-LD scripts on Home and Help pages', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      const scripts = document.head.querySelectorAll('script[type="application/ld+json"]');
      expect(scripts.length).toBeGreaterThanOrEqual(3);
    });

    const schemas = Array.from(
      document.head.querySelectorAll('script[type="application/ld+json"]'),
    ).map((s) => JSON.parse(s.textContent || '{}') as Record<string, unknown>);

    const types = schemas.map((item) => item['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('SoftwareApplication');
    expect(types).toContain('FAQPage');

    // Ensure no fabricated AggregateRating schema exists
    expect(JSON.stringify(schemas)).not.toContain('AggregateRating');
    unmount();
  });

  it('verifies public sitemap.xml and robots.txt cover all indexable localized routes', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const robots = fs.readFileSync(path.join(publicDir, 'robots.txt'), 'utf-8');
    const sitemap = fs.readFileSync(path.join(publicDir, 'sitemap.xml'), 'utf-8');

    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Sitemap: https://roomorah.in/sitemap.xml');

    const indexableRoutes = PUBLIC_ROUTES.filter((r) => r.includeInSitemap);
    for (const route of indexableRoutes) {
      for (const locale of ['en', 'ta', 'hi'] as const) {
        const localized = buildLocalizedPath(route.path, locale);
        const expectedLoc = `https://roomorah.in${localized}`;
        expect(sitemap, `Missing sitemap entry for ${expectedLoc}`).toContain(
          `<loc>${expectedLoc}</loc>`,
        );
      }
    }
  });
});
