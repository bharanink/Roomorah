import type { DashboardNotificationsPayload, QuickActionKey } from '@roomorah/shared-types';
import {
  Activity,
  AlertTriangle,
  Bell,
  BriefcaseBusiness,
  Building2,
  CheckCheck,
  IndianRupee,
  Info,
  Plus,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../contexts/LocaleContext';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  buttonClassName,
} from '../ui';

export function NotificationsCard({
  notifications,
  onMarkRead,
  onMarkAllRead,
}: {
  notifications: DashboardNotificationsPayload;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}) {
  const { t, localizedPath } = useLocale();

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Bell className="h-5 w-5 text-amber-500" aria-hidden="true" />
          <span>{t('dashboard.notifications.title')}</span>
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {notifications.unreadCount > 0 && (
            <>
              <Badge variant="warning">
                {t('dashboard.notifications.unreadCount', { count: notifications.unreadCount })}
              </Badge>
              <Button type="button" variant="ghost" size="sm" onClick={() => void onMarkAllRead()}>
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                <span>{t('dashboard.notifications.markAllRead')}</span>
              </Button>
            </>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {notifications.items.length === 0 ? (
          <EmptyState
            title={t('dashboard.notifications.title')}
            description={t('dashboard.notifications.empty')}
          />
        ) : (
          <ul className="space-y-3">
            {notifications.items.map((item) => (
              <li
                key={item.id}
                className={`rounded-xl border p-3.5 ${
                  item.isRead
                    ? 'border-line-subtle bg-surface-subtle/20 opacity-80'
                    : 'border-amber-300/70 bg-amber-50/40 dark:border-amber-700/40 dark:bg-amber-950/20'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {item.severity === 'warning' || item.severity === 'error' ? (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
                        aria-hidden="true"
                      />
                    ) : (
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">{item.title}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{item.message}</p>
                      {item.actionPath && (
                        <Link
                          to={localizedPath(item.actionPath)}
                          className="mt-1.5 inline-block text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
                        >
                          {t('common.learnMore')} →
                        </Link>
                      )}
                    </div>
                  </div>

                  {!item.isRead && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void onMarkRead(item.id)}
                    >
                      {t('dashboard.notifications.markRead')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function QuickActionsCard({ actions }: { actions: readonly QuickActionKey[] }) {
  const { t, localizedPath } = useLocale();

  const ACTION_META: Record<
    QuickActionKey,
    { labelKey: Parameters<typeof t>[0]; to: string; icon: typeof Plus; primary?: boolean }
  > = {
    complete_onboarding: {
      labelKey: 'dashboard.quickActions.completeOnboarding',
      to: localizedPath('/app/onboarding'),
      icon: Sparkles,
      primary: true,
    },
    add_property: {
      labelKey: 'dashboard.quickActions.addProperty',
      to: localizedPath('/app/properties/new'),
      icon: Plus,
    },
    view_properties: {
      labelKey: 'dashboard.quickActions.viewProperties',
      to: localizedPath('/app/properties'),
      icon: Building2,
    },
    edit_business_profile: {
      labelKey: 'dashboard.quickActions.editProfile',
      to: localizedPath('/app/business-profile'),
      icon: BriefcaseBusiness,
    },
    edit_preferences: {
      labelKey: 'dashboard.quickActions.editPrefs',
      to: localizedPath('/app/preferences'),
      icon: IndianRupee,
    },
    view_activity: {
      labelKey: 'dashboard.quickActions.viewActivity',
      to: '#activity-center',
      icon: Activity,
    },
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t('dashboard.quickActions.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2.5">
          {actions.map((actionKey) => {
            const meta = ACTION_META[actionKey];
            const Icon = meta.icon;
            if (meta.to.startsWith('#')) {
              return (
                <a
                  key={actionKey}
                  href={meta.to}
                  className={buttonClassName({
                    variant: 'outline',
                    size: 'sm',
                  })}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{t(meta.labelKey)}</span>
                </a>
              );
            }
            return (
              <Link
                key={actionKey}
                to={meta.to}
                className={buttonClassName({
                  variant: meta.primary ? 'primary' : 'outline',
                  size: 'sm',
                })}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{t(meta.labelKey)}</span>
              </Link>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
