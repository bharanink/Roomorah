import { SUPPORTED_LOCALES, getLocaleMetadata } from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import {
  BriefcaseBusiness,
  Building2,
  Globe,
  Home,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import { Dropdown, Tooltip, cn, useToast } from '../ui';
import { BrandLogo } from './BrandLogo';

export function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const {
    user,
    organizations,
    activeWorkspace,
    hasPermission,
    switchOrganization,
    logout,
    logoutAll,
  } = useAuth();
  const { locale, t, switchLocale, localizedPath } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    {
      label: t('workspace.nav.dashboard'),
      to: localizedPath('/app'),
      icon: LayoutDashboard,
      visible: true,
      end: true,
    },
    {
      label: t('workspace.nav.onboarding'),
      to: localizedPath('/app/onboarding'),
      icon: Sparkles,
      visible: hasPermission('onboarding.view'),
      end: false,
    },
    {
      label: t('workspace.nav.businessProfile'),
      to: localizedPath('/app/business-profile'),
      icon: BriefcaseBusiness,
      visible: hasPermission('business_profile.view'),
      end: false,
    },
    {
      label: t('workspace.nav.properties'),
      to: localizedPath('/app/properties'),
      icon: Home,
      visible: hasPermission('properties.view'),
      end: false,
    },
    {
      label: t('workspace.nav.preferences'),
      to: localizedPath('/app/preferences'),
      icon: IndianRupee,
      visible: hasPermission('organization_preferences.view'),
      end: false,
    },
    {
      label: t('workspace.nav.organizations'),
      to: localizedPath('/app/organizations'),
      icon: Building2,
      visible: true,
      end: false,
    },
    {
      label: t('workspace.nav.team'),
      to: localizedPath('/app/team'),
      icon: Users,
      visible: hasPermission('users.view'),
      end: false,
    },
    {
      label: t('workspace.nav.settings'),
      to: localizedPath('/app/settings'),
      icon: Settings,
      visible: true,
      end: false,
    },
  ].filter((item) => item.visible);

  const activeLocaleMeta = getLocaleMetadata(locale);
  const localeOptions = SUPPORTED_LOCALES.map((item) => ({
    value: item.code,
    label: item.nativeLabel,
    description: item.code.toUpperCase(),
  }));

  const orgOptions = organizations.map((org) => ({
    value: org.id,
    label: org.name,
    description: org.roleDisplayName,
  }));

  const handleOrgSwitch = async (orgId: string) => {
    try {
      await switchOrganization(orgId);
      pushToast({
        type: 'success',
        title: t('workspace.org.switchedToast'),
      });
    } catch {
      pushToast({
        type: 'error',
        title: t('auth.sessionExpired'),
      });
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate(localizedPath('/login'));
  };

  const handleLogoutAll = async () => {
    await logoutAll();
    navigate(localizedPath('/login'));
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-ink-primary">
      <header className="sticky top-0 z-40 border-b border-line-subtle bg-surface-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? t('common.closeMenu') : t('common.openMenu')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle bg-surface-card lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <Link to={localizedPath('/app')} aria-label="Roomorah Workspace">
              <BrandLogo />
            </Link>

            {orgOptions.length > 0 && activeWorkspace && (
              <div className="hidden sm:block">
                <Dropdown
                  label={activeWorkspace.organization.name}
                  ariaLabel={t('workspace.org.switch')}
                  value={activeWorkspace.organization.id}
                  options={orgOptions}
                  onSelect={(val) => void handleOrgSwitch(val)}
                  align="left"
                  icon={
                    <Building2
                      className="h-4 w-4 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                  }
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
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
                data-testid="workspace-theme-toggle"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle bg-surface-card text-ink-primary hover:bg-surface-subtle transition-colors"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
                )}
              </button>
            </Tooltip>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-subtle bg-surface-card px-3 text-sm font-medium text-ink-primary hover:bg-surface-subtle transition-colors"
            >
              <LogOut className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span className="hidden sm:inline">{t('auth.logout')}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className="rounded-2xl border border-line-subtle bg-surface-card p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>

          {user && (
            <div className="mt-4 rounded-2xl border border-line-subtle bg-surface-card p-4">
              <p className="text-sm font-semibold text-ink-primary truncate">{user.fullName}</p>
              <p className="text-xs text-ink-muted truncate">{user.email}</p>
              <button
                type="button"
                onClick={() => void handleLogoutAll()}
                className="mt-3 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                {t('auth.logoutAll')}
              </button>
            </div>
          )}
        </aside>

        {mobileMenuOpen && (
          <div className="fixed inset-x-0 top-16 z-30 border-b border-line-subtle bg-surface-card p-4 shadow-elevated lg:hidden">
            {orgOptions.length > 0 && activeWorkspace && (
              <div className="mb-3 sm:hidden">
                <Dropdown
                  label={activeWorkspace.organization.name}
                  ariaLabel={t('workspace.org.switch')}
                  value={activeWorkspace.organization.id}
                  options={orgOptions}
                  onSelect={(val) => {
                    void handleOrgSwitch(val);
                    setMobileMenuOpen(false);
                  }}
                  align="left"
                />
              </div>
            )}
            <nav aria-label="Workspace Mobile Navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium',
                        isActive
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                          : 'text-ink-primary hover:bg-surface-subtle',
                      )
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        )}

        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
