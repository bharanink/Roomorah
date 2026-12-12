import type { DashboardActivityPayload } from '@roomorah/shared-types';
import { Activity } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Pagination,
  Select,
  Skeleton,
} from '../ui';

const ACTION_OPTIONS = [
  'BUSINESS_PROFILE_CREATED',
  'BUSINESS_PROFILE_UPDATED',
  'PROPERTY_CREATED',
  'PROPERTY_UPDATED',
  'PROPERTY_STATUS_CHANGED',
  'PROPERTY_SETTINGS_UPDATED',
  'ORGANIZATION_PREFERENCES_UPDATED',
  'ONBOARDING_COMPLETED',
  'MEMBER_ROLE_UPDATED',
] as const;

export function ActivityCenterCard({
  propertyId,
  organizationId,
  refreshToken = 0,
}: {
  propertyId?: string;
  organizationId: string;
  refreshToken?: number;
}) {
  const { t, formatDate } = useLocale();
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [data, setData] = useState<DashboardActivityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [propertyId, organizationId, actionFilter]);

  const loadActivity = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getDashboardActivity({
        propertyId: propertyId || undefined,
        action: actionFilter || undefined,
        page,
        limit: 6,
      });
      setData(res.data);
    } catch {
      setErrorMsg(t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, actionFilter, page, t]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity, organizationId, refreshToken]);

  return (
    <Card id="activity-center">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <span>{t('dashboard.activity.title')}</span>
          </CardTitle>
          <CardDescription>{t('dashboard.activity.subtitle')}</CardDescription>
        </div>

        <div className="w-56">
          <Select
            aria-label={t('dashboard.activity.filterAll')}
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            options={[
              { value: '', label: t('dashboard.activity.filterAll') },
              ...ACTION_OPTIONS.map((a) => ({
                value: a,
                label: a.replace(/_/g, ' '),
              })),
            ]}
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {loading && <Skeleton className="h-44 w-full" />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('dashboard.activity.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadActivity()}
          />
        )}

        {!loading && !errorMsg && data && data.items.length === 0 && (
          <EmptyState
            title={t('dashboard.activity.emptyTitle')}
            description={t('dashboard.activity.emptyDesc')}
          />
        )}

        {!loading && !errorMsg && data && data.items.length > 0 && (
          <>
            <ul className="divide-y divide-line-subtle">
              {data.items.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">{item.action.replace(/_/g, ' ')}</Badge>
                      {item.propertyName && <Badge variant="neutral">{item.propertyName}</Badge>}
                    </div>
                    <time dateTime={item.createdAt} className="text-xs text-ink-muted">
                      {formatDate(item.createdAt)}
                    </time>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-secondary">
                    {t('dashboard.activity.actor', { actor: item.actorName })}
                  </p>
                </li>
              ))}
            </ul>

            {data.totalPages > 1 && (
              <Pagination
                currentPage={data.page}
                totalPages={data.totalPages}
                onPageChange={(next) => setPage(next)}
                previousLabel={t('common.previous')}
                nextLabel={t('common.next')}
                summaryText={t('common.pageOf', {
                  current: data.page,
                  total: data.totalPages,
                })}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
