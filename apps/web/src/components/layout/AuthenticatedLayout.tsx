import { SUPPORTED_LOCALES, getLocaleMetadata } from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import {
  BedDouble,
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckCheck,
  CreditCard,
  FileBarChart2,
  Gift,
  Globe,
  HelpCircle,
  Home,
  Inbox,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  Moon,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { AppErrorBoundary, Dropdown, Spinner, Tooltip, cn, useToast } from '../ui';
import { BrandLogo } from './BrandLogo';

export function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const {
    user,
    organizations,
    activeWorkspace,
    hasPermission,
    switchOrganization,
    updatePreferences,
    logout,
    logoutAll,
  } = useAuth();
  const { locale, t, switchLocale, localizedPath } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const {
    selectedPropertyId,
    setSelectedPropertyId,
    globalSearch,
    setGlobalSearch,
    propertyOptions,
    notifications,
    setNotifications,
  } = useWorkspaceFilter();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);

  const navItems = [
    {
      label: t('workspace.nav.overview'),
      to: localizedPath('/app'),
      icon: LayoutDashboard,
      visible: true,
      end: true,
    },
    {
      label: t('workspace.nav.properties'),
      to: localizedPath('/app/properties'),
      icon: Home,
      visible: hasPermission('properties.view'),
      end: false,
    },
    {
      label: t('workspace.nav.roomsBeds'),
      to: localizedPath('/app/rooms'),
      icon: BedDouble,
      visible: hasPermission('rooms.view'),
      end: false,
    },
    {
      label: t('workspace.nav.tenants'),
      to: localizedPath('/app/tenants'),
      icon: UserCheck,
      visible: hasPermission('tenants.view'),
      end: false,
    },
    {
      label: t('workspace.nav.allocations'),
      to: localizedPath('/app/allocations'),
      icon: CalendarClock,
      visible: hasPermission('allocations.view'),
      end: false,
    },
    {
      label: t('workspace.nav.rent'),
      to: localizedPath('/app/billing'),
      icon: Receipt,
      visible: hasPermission('billing.view'),
      end: false,
    },
    {
      label: t('workspace.nav.payments'),
      to: localizedPath('/app/payments'),
      icon: CreditCard,
      visible: hasPermission('payments.view'),
      end: false,
    },
    {
      label: t('workspace.nav.complaints'),
      to: localizedPath('/app/complaints'),
      icon: MessageSquareWarning,
      visible:
        hasPermission('complaints.view') ||
        hasPermission('complaints.create') ||
        hasPermission('complaints.manage'),
      end: false,
    },
    {
      label: t('workspace.nav.expenses'),
      to: localizedPath('/app/expenses'),
      icon: Wallet,
      visible: hasPermission('expenses.view') || hasPermission('maintenance.manage'),
      end: false,
    },
    {
      label: t('workspace.nav.staff'),
      to: localizedPath('/app/staff'),
      icon: Users,
      visible: hasPermission('staff.view') || hasPermission('staff.manage'),
      end: false,
    },
    {
      label: t('workspace.nav.reports'),
      to: localizedPath('/app/reports'),
      icon: FileBarChart2,
      visible: hasPermission('reports.view'),
      end: false,
    },
    {
      label: t('workspace.nav.marketplace'),
      to: localizedPath('/app/marketplace'),
      icon: Store,
      visible: hasPermission('marketplace.view') || hasPermission('marketplace.manage'),
      end: true,
    },
    {
      label: t('workspace.nav.enquiries'),
      to: localizedPath('/app/marketplace/enquiries'),
      icon: Inbox,
      visible: hasPermission('enquiries.view'),
      end: false,
    },
    {
      label: t('workspace.nav.referrals'),
      to: localizedPath('/app/marketplace/referrals'),
      icon: Gift,
      visible: hasPermission('referrals.manage'),
      end: false,
    },
    {
      label: t('workspace.nav.marketplaceAdmin'),
      to: localizedPath('/app/marketplace/admin'),
      icon: ShieldCheck,
      visible: hasPermission('marketplace.admin'),
      end: false,
    },
    {
      label: t('workspace.nav.subscription'),
      to: localizedPath('/app/subscription'),
      icon: Sparkles,
      visible: hasPermission('subscriptions.view'),
      end: false,
    },
    {
      label: t('workspace.nav.adminSubscriptions'),
      to: localizedPath('/app/admin/subscriptions'),
      icon: IndianRupee,
      visible: hasPermission('subscriptions.admin'),
      end: false,
    },
    {
      label: t('workspace.nav.quickSetup'),
      to: localizedPath('/app/quick-setup'),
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
      label: t('workspace.nav.onboarding'),
      to: localizedPath('/app/onboarding'),
      icon: Sparkles,
      visible: hasPermission('onboarding.view'),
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
    {
      label: t('workspace.nav.publicWebsite'),
      to: localizedPath('/'),
      icon: Globe,
      visible: true,
      end: true,
    },
    {
      label: t('workspace.nav.helpSupport'),
      to: localizedPath('/help'),
      icon: HelpCircle,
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
      setSelectedPropertyId('');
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

  const handlePropertyFilterChange = async (propertyId: string) => {
    setSelectedPropertyId(propertyId);
    try {
      await apiClient.updateDashboardPreferences({
        selectedPropertyId: propertyId ? propertyId : null,
      });
    } catch {
      // Allow UI filtering even when preference persistence cannot complete
    }
  };

  const refreshNotifications = useCallback(async () => {
    if (!activeWorkspace?.organization.id) return;
    setNotifLoading(true);
    try {
      const res = await apiClient.getMemberNotifications();
      if (res?.data && Array.isArray(res.data.items)) {
        setNotifications(res.data);
      }
    } catch {
      // Background sync stays non-blocking across test harnesses and cold-start retries
    } finally {
      setNotifLoading(false);
    }
  }, [activeWorkspace?.organization.id, setNotifications]);

  useEffect(() => {
    void refreshNotifications();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshNotifications();
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [refreshNotifications]);

  const handleMarkNotifRead = async (id: string) => {
    try {
      const res = await apiClient.markMemberNotificationRead(id);
      if (notifications) {
        setNotifications({
          items: notifications.items.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
          unreadCount: res.data.unreadCount,
        });
      }
    } catch {
      // Ignore transient errors
    }
  };

  const handleMarkAllNotifRead = async () => {
    try {
      await apiClient.markAllMemberNotificationsRead();
      if (notifications) {
        setNotifications({
          items: notifications.items.map((n) => ({ ...n, isRead: true })),
          unreadCount: 0,
        });
      }
    } catch {
      // Ignore transient errors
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

  const unreadCount = notifications?.unreadCount ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-ink-primary">
      <header className="sticky top-0 z-40 border-b border-line-subtle bg-surface-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? t('common.closeMenu') : t('common.openMenu')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line-subtle bg-surface-card lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <Link to={localizedPath('/app')} aria-label="Roomorah Workspace" className="shrink-0">
              <BrandLogo hideTextOnMobile />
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

            {hasPermission('owner_dashboard.view') && propertyOptions.length > 0 && (
              <div className="hidden xl:block">
                <select
                  aria-label={t('dashboard.topNav.propertyFilter')}
                  value={selectedPropertyId}
                  onChange={(e) => void handlePropertyFilterChange(e.target.value)}
                  className="h-9 rounded-lg border border-line-subtle bg-surface-card px-3 text-sm font-medium text-ink-primary hover:bg-surface-subtle transition-colors"
                >
                  <option value="">{t('dashboard.topNav.allProperties')}</option>
                  {propertyOptions.map((prop) => (
                    <option key={prop.id} value={prop.id}>
                      {prop.propertyName} ({prop.propertyCode})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {hasPermission('owner_dashboard.view') && (
              <div className="relative hidden md:block">
                <Search
                  className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label={t('dashboard.topNav.searchPlaceholder')}
                  placeholder={t('dashboard.topNav.searchPlaceholder')}
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  className="h-9 w-48 rounded-lg border border-line-subtle bg-surface-card ps-8 pe-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-brand-500"
                />
              </div>
            )}

            <div className="relative">
              <button
                type="button"
                aria-label={t('dashboard.topNav.notifications')}
                aria-expanded={notifDrawerOpen}
                data-testid="navbar-notifications-btn"
                onClick={() => {
                  const nextOpen = !notifDrawerOpen;
                  setNotifDrawerOpen(nextOpen);
                  if (nextOpen) {
                    void refreshNotifications();
                  }
                }}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle bg-surface-card text-ink-primary hover:bg-surface-subtle transition-colors"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    data-testid="navbar-unread-badge"
                    className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white"
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifDrawerOpen && (
                <div
                  data-testid="navbar-notifications-drawer"
                  className="absolute end-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line-subtle bg-surface-elevated p-4 shadow-elevated"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink-primary">
                      {t('dashboard.notifications.title')}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={t('dashboard.notifications.refresh')}
                        onClick={() => void refreshNotifications()}
                        className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle"
                      >
                        <RefreshCw className={cn('h-3.5 w-3.5', notifLoading && 'animate-spin')} />
                      </button>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          aria-label={t('dashboard.notifications.markAllRead')}
                          onClick={() => void handleMarkAllNotifRead()}
                          className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={t('common.close')}
                        onClick={() => setNotifDrawerOpen(false)}
                        className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
                    {notifLoading && !notifications ? (
                      <div className="py-4 text-center">
                        <Spinner label={t('common.loading')} />
                      </div>
                    ) : !notifications || notifications.items.length === 0 ? (
                      <p className="text-xs text-ink-secondary">
                        {t('dashboard.notifications.empty')}
                      </p>
                    ) : (
                      notifications.items.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            'rounded-xl border p-2.5 text-xs',
                            n.isRead
                              ? 'border-line-subtle bg-surface-card opacity-80'
                              : 'border-amber-300/70 bg-amber-50/40 dark:border-amber-700/40 dark:bg-amber-950/20',
                          )}
                        >
                          <p className="font-semibold text-ink-primary">{n.title}</p>
                          <p className="mt-0.5 text-ink-secondary">{n.message}</p>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            {n.actionPath && (
                              <Link
                                to={localizedPath(n.actionPath)}
                                onClick={() => setNotifDrawerOpen(false)}
                                className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
                              >
                                {t('common.learnMore')}
                              </Link>
                            )}
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => void handleMarkNotifRead(n.id)}
                                className="font-semibold text-ink-muted hover:text-ink-primary"
                              >
                                {t('dashboard.notifications.markRead')}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Dropdown
              label={activeLocaleMeta.nativeLabel}
              ariaLabel={t('common.selectLanguage')}
              value={locale}
              options={localeOptions}
              onSelect={(val) => {
                const next = val as SupportedLocale;
                switchLocale(next);
                if (user) {
                  void updatePreferences({ preferredLanguage: next }).catch(() => undefined);
                }
              }}
              icon={<Globe className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
            />

            <Tooltip content={theme === 'dark' ? t('common.lightMode') : t('common.darkMode')}>
              <button
                type="button"
                onClick={() => {
                  const nextTheme = theme === 'dark' ? 'light' : 'dark';
                  toggleTheme();
                  if (user) {
                    void updatePreferences({ preferredTheme: nextTheme }).catch(() => undefined);
                  }
                }}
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
        <aside className="hidden w-64 shrink-0 lg:block">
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
              <Link
                to={localizedPath('/app/settings')}
                className="block text-sm font-semibold text-ink-primary truncate hover:underline"
              >
                {user.fullName}
              </Link>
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
          <div className="fixed inset-x-0 top-16 z-30 max-h-[calc(100vh-4rem)] overflow-y-auto border-b border-line-subtle bg-surface-card p-4 shadow-elevated lg:hidden">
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
          <AppErrorBoundary homeHref={localizedPath('/app')}>{children}</AppErrorBoundary>
        </main>
      </div>
    </div>
  );
}
