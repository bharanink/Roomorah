import { SUPPORTED_LOCALES } from '@roomorah/i18n';
import { Link } from 'react-router-dom';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  const { locale, t, switchLocale, localizedPath } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-line-subtle bg-surface-card">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Link to={localizedPath('/')} aria-label="Roomorah Home">
              <BrandLogo />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-secondary">
              {t('footer.description')}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {SUPPORTED_LOCALES.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => switchLocale(item.code)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    locale === item.code
                      ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                      : 'border-line-subtle text-ink-secondary hover:bg-surface-subtle'
                  }`}
                >
                  {item.nativeLabel}
                </button>
              ))}
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-lg border border-line-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary hover:bg-surface-subtle transition-colors"
              >
                {theme === 'dark' ? t('common.lightMode') : t('common.darkMode')}
              </button>
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('footer.product')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  to={localizedPath('/features')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.features')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/pg-management')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.pgManagement')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/pricing')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.pricing')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('footer.company')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  to={localizedPath('/about')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.about')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/contact')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.contact')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/help')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.help')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('footer.legal')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  to={localizedPath('/privacy-policy')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.privacy')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/terms')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.terms')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/login')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.login')}
                </Link>
              </li>
              <li>
                <Link
                  to={localizedPath('/register')}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  {t('nav.register')}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-line-subtle pt-8 sm:flex-row sm:items-center">
          <p className="text-xs text-ink-muted">{t('footer.copyright', { year })}</p>
          <p className="text-xs text-ink-muted">{t('brand.tagline')}</p>
        </div>
      </div>
    </footer>
  );
}
