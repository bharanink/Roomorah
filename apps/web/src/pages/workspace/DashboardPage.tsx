import { Building2, CheckCircle2, MailWarning, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonClassName,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { SeoHead } from '../../seo/SeoHead';

export function DashboardPage() {
  const { user, activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();

  const orgName = activeWorkspace?.organization.name ?? 'Roomorah';

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app"
        noindex
      />

      <div className="space-y-6">
        <div className="rounded-2xl border border-line-subtle bg-surface-card p-6">
          <Badge variant="brand">{activeWorkspace?.role.displayName ?? ''}</Badge>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
            {t('workspace.dashboard.title', { orgName })}
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">{t('workspace.dashboard.subtitle')}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader>
              <CardDescription>{t('workspace.org.label')}</CardDescription>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2
                  className="h-4 w-4 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                <span>{orgName}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link
                to={localizedPath('/app/organizations')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                {t('workspace.org.switch')}
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>{t('workspace.dashboard.roleLabel')}</CardDescription>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-tealAccent-600" aria-hidden="true" />
                <span>{activeWorkspace?.role.displayName}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {hasPermission('users.view') && (
                <Link
                  to={localizedPath('/app/team')}
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  {t('workspace.nav.team')}
                </Link>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>{t('workspace.dashboard.emailStatus')}</CardDescription>
              <CardTitle className="flex items-center gap-2 text-base">
                {user?.emailVerifiedAt ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    <span>{t('workspace.dashboard.verified')}</span>
                  </>
                ) : (
                  <>
                    <MailWarning className="h-4 w-4 text-amber-500" aria-hidden="true" />
                    <span>{t('workspace.dashboard.unverified')}</span>
                  </>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!user?.emailVerifiedAt && (
                <Link
                  to={localizedPath('/verify-email')}
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  {t('auth.verify.submit')}
                </Link>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{t('workspace.dashboard.permissionsTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {activeWorkspace?.permissions.map((perm) => (
                <Badge key={perm} variant="neutral">
                  {perm}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
