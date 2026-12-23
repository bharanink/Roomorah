import type { SupportedLocale } from '@roomorah/shared-types';
import { isSupportedLocale } from '@roomorah/i18n';

export interface PublicRouteConfig {
  id:
    | 'home'
    | 'pgs'
    | 'for-pg-owners'
    | 'for-tenants'
    | 'features'
    | 'pg-management'
    | 'pricing'
    | 'about'
    | 'contact'
    | 'help'
    | 'login'
    | 'register'
    | 'forgot-password'
    | 'reset-password'
    | 'verify-email'
    | 'privacy-policy'
    | 'terms';
  path: string;
  titleKey:
    | 'seo.home.title'
    | 'seo.marketplace.title'
    | 'seo.forOwners.title'
    | 'seo.forTenants.title'
    | 'seo.features.title'
    | 'seo.pgManagement.title'
    | 'seo.pricing.title'
    | 'seo.about.title'
    | 'seo.contact.title'
    | 'seo.help.title'
    | 'seo.login.title'
    | 'seo.register.title'
    | 'seo.forgotPassword.title'
    | 'seo.resetPassword.title'
    | 'seo.verifyEmail.title'
    | 'seo.privacy.title'
    | 'seo.terms.title';
  descriptionKey:
    | 'seo.home.description'
    | 'seo.marketplace.description'
    | 'seo.forOwners.description'
    | 'seo.forTenants.description'
    | 'seo.features.description'
    | 'seo.pgManagement.description'
    | 'seo.pricing.description'
    | 'seo.about.description'
    | 'seo.contact.description'
    | 'seo.help.description'
    | 'seo.login.description'
    | 'seo.register.description'
    | 'seo.forgotPassword.description'
    | 'seo.resetPassword.description'
    | 'seo.verifyEmail.description'
    | 'seo.privacy.description'
    | 'seo.terms.description';
  indexable: boolean;
  includeInSitemap: boolean;
}

export const PUBLIC_ROUTES: readonly PublicRouteConfig[] = [
  {
    id: 'home',
    path: '/',
    titleKey: 'seo.home.title',
    descriptionKey: 'seo.home.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'pgs',
    path: '/pgs',
    titleKey: 'seo.marketplace.title',
    descriptionKey: 'seo.marketplace.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'for-pg-owners',
    path: '/for-pg-owners',
    titleKey: 'seo.forOwners.title',
    descriptionKey: 'seo.forOwners.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'for-tenants',
    path: '/for-tenants',
    titleKey: 'seo.forTenants.title',
    descriptionKey: 'seo.forTenants.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'features',
    path: '/features',
    titleKey: 'seo.features.title',
    descriptionKey: 'seo.features.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'pg-management',
    path: '/pg-management',
    titleKey: 'seo.pgManagement.title',
    descriptionKey: 'seo.pgManagement.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'pricing',
    path: '/pricing',
    titleKey: 'seo.pricing.title',
    descriptionKey: 'seo.pricing.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'about',
    path: '/about',
    titleKey: 'seo.about.title',
    descriptionKey: 'seo.about.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'contact',
    path: '/contact',
    titleKey: 'seo.contact.title',
    descriptionKey: 'seo.contact.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'help',
    path: '/help',
    titleKey: 'seo.help.title',
    descriptionKey: 'seo.help.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'login',
    path: '/login',
    titleKey: 'seo.login.title',
    descriptionKey: 'seo.login.description',
    indexable: false,
    includeInSitemap: false,
  },
  {
    id: 'register',
    path: '/register',
    titleKey: 'seo.register.title',
    descriptionKey: 'seo.register.description',
    indexable: false,
    includeInSitemap: false,
  },
  {
    id: 'forgot-password',
    path: '/forgot-password',
    titleKey: 'seo.forgotPassword.title',
    descriptionKey: 'seo.forgotPassword.description',
    indexable: false,
    includeInSitemap: false,
  },
  {
    id: 'reset-password',
    path: '/reset-password',
    titleKey: 'seo.resetPassword.title',
    descriptionKey: 'seo.resetPassword.description',
    indexable: false,
    includeInSitemap: false,
  },
  {
    id: 'verify-email',
    path: '/verify-email',
    titleKey: 'seo.verifyEmail.title',
    descriptionKey: 'seo.verifyEmail.description',
    indexable: false,
    includeInSitemap: false,
  },
  {
    id: 'privacy-policy',
    path: '/privacy-policy',
    titleKey: 'seo.privacy.title',
    descriptionKey: 'seo.privacy.description',
    indexable: true,
    includeInSitemap: true,
  },
  {
    id: 'terms',
    path: '/terms',
    titleKey: 'seo.terms.title',
    descriptionKey: 'seo.terms.description',
    indexable: true,
    includeInSitemap: true,
  },
] as const;

export function buildLocalizedPath(basePath: string, locale: SupportedLocale): string {
  const normalizedBase = basePath === '/' ? '/' : basePath.replace(/\/+$/, '');
  if (locale === 'en') {
    return normalizedBase;
  }
  return normalizedBase === '/' ? `/${locale}` : `/${locale}${normalizedBase}`;
}

export function extractLocaleFromPathname(pathname: string): {
  locale: SupportedLocale | null;
  basePath: string;
} {
  const clean = pathname === '' ? '/' : pathname;
  const segments = clean.split('/').filter(Boolean);
  const first = segments[0];
  if (isSupportedLocale(first) && first !== 'en') {
    const rest = `/${segments.slice(1).join('/')}`;
    return {
      locale: first,
      basePath: rest === '/' ? '/' : rest,
    };
  }
  if (first === 'en') {
    const rest = `/${segments.slice(1).join('/')}`;
    return {
      locale: 'en',
      basePath: rest === '/' ? '/' : rest,
    };
  }
  return {
    locale: null,
    basePath: clean === '/' ? '/' : clean.replace(/\/+$/, ''),
  };
}
