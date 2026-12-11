import type { OnboardingStatePayload } from '@roomorah/shared-types';
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Home,
  IndianRupee,
  MailWarning,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function DashboardPage() {
  const { user, activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();
  const [onboardingState, setOnboardingState] = useState<OnboardingStatePayload | null>(null);

  const canViewOnboarding = hasPermission('onboarding.view');

  useEffect(() => {
    if (!canViewOnboarding) {
      setOnboardingState(null);
      return;
    }

    let cancelled = false;
    apiClient
      .getOnboarding()
      .then((res) => {
        if (!cancelled) {
          setOnboardingState(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOnboardingState(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [canViewOnboarding, activeWorkspace?.organization.id]);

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
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand">{activeWorkspace?.role.displayName ?? ''}</Badge>
            {onboardingState?.progress.isCompleted && (
              <Badge variant="success">{t('workspace.dashboard.onboardingDone')}</Badge>
            )}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
            {t('workspace.dashboard.title', { orgName })}
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">{t('workspace.dashboard.subtitle')}</p>
        </div>

        {onboardingState && !onboardingState.progress.isCompleted && (
          <Card className="border-brand-500/40 bg-brand-50/50 dark:bg-brand-950/30">
            <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Sparkles
                  className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-base font-semibold text-ink-primary">
                    {t('workspace.dashboard.onboardingIncompleteTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {t('workspace.dashboard.onboardingIncompleteDesc', {
                      step: onboardingState.progress.currentStep,
                    })}
                  </p>
                </div>
              </div>
              <Link
                to={localizedPath('/app/onboarding')}
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                <span>{t('workspace.dashboard.resumeOnboarding')}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>
        )}

        {(hasPermission('business_profile.view') ||
          hasPermission('properties.view') ||
          hasPermission('organization_preferences.view')) && (
          <div className="grid gap-4 sm:grid-cols-3">
            {hasPermission('business_profile.view') && (
              <Card>
                <CardHeader>
                  <CardDescription>{t('workspace.nav.businessProfile')}</CardDescription>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <BriefcaseBusiness
                      className="h-4 w-4 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                    <span>
                      {onboardingState?.businessProfile?.displayName ?? t('business.title')}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Link
                    to={localizedPath('/app/business-profile')}
                    className={buttonClassName({ variant: 'outline', size: 'sm' })}
                  >
                    {t('workspace.nav.businessProfile')}
                  </Link>
                </CardContent>
              </Card>
            )}

            {hasPermission('properties.view') && (
              <Card>
                <CardHeader>
                  <CardDescription>{t('workspace.nav.properties')}</CardDescription>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Home className="h-4 w-4 text-tealAccent-600" aria-hidden="true" />
                    <span>
                      {onboardingState
                        ? `${onboardingState.properties.length}`
                        : t('properties.title')}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Link
                    to={localizedPath('/app/properties')}
                    className={buttonClassName({ variant: 'outline', size: 'sm' })}
                  >
                    {t('workspace.nav.properties')}
                  </Link>
                </CardContent>
              </Card>
            )}

            {hasPermission('organization_preferences.view') && (
              <Card>
                <CardHeader>
                  <CardDescription>{t('workspace.nav.preferences')}</CardDescription>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <IndianRupee className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    <span>
                      {onboardingState?.organizationPreferences?.receiptDisplayName ??
                        t('prefs.title')}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Link
                    to={localizedPath('/app/preferences')}
                    className={buttonClassName({ variant: 'outline', size: 'sm' })}
                  >
                    {t('workspace.nav.preferences')}
                  </Link>
                </CardContent>
              </Card>
            )}
          </div>
        )}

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
