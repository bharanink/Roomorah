import { SUPPORTED_LOCALES, getLocaleMetadata } from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import { Globe, Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import { Dropdown, Tooltip, buttonClassName, cn } from '../ui';
import { BrandLogo } from './BrandLogo';

export function Navbar() {
  const { status } = useAuth();
  const { locale, t, switchLocale, localizedPath } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const navItems = [
    { label: t('nav.findPg'), to: localizedPath('/pgs') },
    { label: t('nav.forOwners'), to: localizedPath('/for-pg-owners') },
    { label: t('nav.features'), to: localizedPath('/features') },
    { label: t('nav.pricing'), to: localizedPath('/pricing') },
    { label: t('nav.help'), to: localizedPath('/help') },
    { label: t('nav.contact'), to: localizedPath('/contact') },
  ];

  const activeLocaleMeta = getLocaleMetadata(locale);
  const localeOptions = SUPPORTED_LOCALES.map((item) => ({
    value: item.code,
    label: item.nativeLabel,
    description: item.code.toUpperCase(),
  }));

  return (
    <header className="sticky top-0 z-40 border-b border-line-subtle bg-surface-card/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to={localizedPath('/')} className="shrink-0" aria-label="Roomorah Home">
          <BrandLogo />
        </Link>

        <nav aria-label="Primary Navigation" className="hidden lg:flex lg:items-center lg:gap-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden lg:flex lg:items-center lg:gap-2.5">
          <Dropdown
            label={activeLocaleMeta.nativeLabel}
            ariaLabel={t('common.selectLanguage')}
            value={locale}
            options={localeOptions}
            onSelect={(val) => switchLocale(val as SupportedLocale)}
            icon={<Globe className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
          />

          <Tooltip content={theme === 'dark' ? t('common.lightMode') : t('common.darkMode')}>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t('common.toggleTheme')}
              data-testid="theme-toggle"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle bg-surface-card text-ink-primary hover:bg-surface-subtle transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
              )}
            </button>
          </Tooltip>

          {status === 'authenticated' ? (
            <Link
              to={localizedPath('/app')}
              className={buttonClassName({ variant: 'primary', size: 'sm' })}
            >
              {t('workspace.nav.dashboard')}
            </Link>
          ) : (
            <>
              <Link
                to={localizedPath('/login')}
                className={buttonClassName({ variant: 'ghost', size: 'sm' })}
              >
                {t('nav.login')}
              </Link>
              <Link
                to={localizedPath('/register')}
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                {t('common.getStarted')}
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t('common.toggleTheme')}
            data-testid="theme-toggle-mobile"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle bg-surface-card text-ink-primary"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? t('common.closeMenu') : t('common.openMenu')}
            data-testid="mobile-menu-toggle"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle bg-surface-card text-ink-primary"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          data-testid="mobile-nav-drawer"
          className="border-t border-line-subtle bg-surface-card px-4 py-4 lg:hidden"
        >
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2.5 text-sm font-medium',
                    isActive
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                      : 'text-ink-primary hover:bg-surface-subtle',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="mt-4 flex flex-col gap-3 border-t border-line-subtle pt-4">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="mobile-navbar-language"
                className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                {t('common.language')}
              </label>
              <select
                id="mobile-navbar-language"
                aria-label={t('common.selectLanguage')}
                value={locale}
                onChange={(e) => switchLocale(e.target.value as SupportedLocale)}
                className="max-w-[12rem] rounded-lg border border-line-strong bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-ink-primary"
              >
                {SUPPORTED_LOCALES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.nativeLabel} ({item.code.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Link
                to={localizedPath('/login')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                {t('nav.login')}
              </Link>
              <Link
                to={localizedPath('/register')}
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                {t('common.getStarted')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
