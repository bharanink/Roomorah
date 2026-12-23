import { ApiClientError } from '@roomorah/api-client';
import type {
  MarketplaceAdminAnalyticsData,
  OwnerPgListingData,
  PgListingReportItem,
  PgListingReviewData,
} from '@roomorah/shared-types';
import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Skeleton,
  useToast,
} from '../../components/ui';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function MarketplaceAdminPage() {
  const { t } = useLocale();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'listings' | 'reviews' | 'reports' | 'locations'>('listings');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<MarketplaceAdminAnalyticsData | null>(null);
  const [listings, setListings] = useState<readonly OwnerPgListingData[]>([]);
  const [reviews, setReviews] = useState<readonly PgListingReviewData[]>([]);
  const [reports, setReports] = useState<readonly PgListingReportItem[]>([]);

  // Location creation form
  const [stateName, setStateName] = useState('');
  const [cityName, setCityName] = useState('');
  const [localityName, setLocalityName] = useState('');
  const [landmarkName, setLandmarkName] = useState('');
  const [savingLoc, setSavingLoc] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [anaRes, listRes, revRes, repRes] = await Promise.all([
        apiClient.getMarketplaceAdminAnalytics(),
        apiClient.listAdminListings({ limit: 50 }),
        apiClient.listAdminReviews({ limit: 50 }),
        apiClient.listAdminListingReports(),
      ]);
      setAnalytics(anaRes.data.analytics);
      setListings(listRes.data.items);
      setReviews(revRes.data.items);
      setReports(repRes.data.reports);
    } catch (error) {
      setErrorMsg(
        error instanceof ApiClientError ? error.message : t('workspace.unauthorized.subtitle'),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleModerateListing = async (
    listingId: string,
    action: 'approve' | 'reject' | 'suspend' | 'reinstate',
  ) => {
    try {
      await apiClient.moderateAdminListing(listingId, { action });
      pushToast({ type: 'success', title: `Listing ${action}d` });
      await loadAll();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    }
  };

  const handleModerateReview = async (reviewId: string, action: 'approve' | 'reject' | 'flag') => {
    try {
      await apiClient.moderateAdminReview(reviewId, { action });
      pushToast({ type: 'success', title: `Review ${action}d` });
      await loadAll();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    }
  };

  const handleResolveReport = async (reportId: string, status: 'reviewed' | 'dismissed') => {
    try {
      await apiClient.resolveAdminListingReport(reportId, status);
      pushToast({ type: 'success', title: `Report ${status}` });
      await loadAll();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    }
  };

  const handleAddLocation = async (e: FormEvent) => {
    e.preventDefault();
    setSavingLoc(true);
    try {
      await apiClient.createAdminMarketplaceLocation({
        stateName: stateName.trim(),
        cityName: cityName.trim(),
        localityName: localityName.trim() || null,
        landmarkName: landmarkName.trim() || null,
      });
      setStateName('');
      setCityName('');
      setLocalityName('');
      setLandmarkName('');
      pushToast({ type: 'success', title: 'Marketplace city hub created' });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSavingLoc(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('adminMarketplace.title')} — Roomorah`}
        description={t('adminMarketplace.subtitle')}
        basePath="/app/marketplace/admin"
        noindex
      />

      <div className="space-y-6">
        <div className="rounded-2xl border border-line-subtle bg-surface-card p-6">
          <div className="flex items-center gap-2 text-brand-600 dark:text-brand-400">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-bold uppercase tracking-wider">Platform Admin</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
            {t('adminMarketplace.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('adminMarketplace.subtitle')}</p>
        </div>

        {loading && <Skeleton className="h-64 w-full" />}
        {errorMsg && <ErrorState title={t('adminMarketplace.title')} description={errorMsg} />}

        {!loading && !errorMsg && analytics && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">Published PGs</p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.totalPublishedListings}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Registered PG Owners
                  </p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.totalRegisteredOwners}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Total Public Views
                  </p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.totalPublicViews}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Platform Enquiries
                  </p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.totalEnquiries}</p>
                </CardContent>
              </Card>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant={tab === 'listings' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setTab('listings')}
              >
                Listings ({listings.length})
              </Button>
              <Button
                variant={tab === 'reviews' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setTab('reviews')}
              >
                Reviews ({reviews.length})
              </Button>
              <Button
                variant={tab === 'reports' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setTab('reports')}
              >
                Listing Reports ({reports.length})
              </Button>
              <Button
                variant={tab === 'locations' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setTab('locations')}
              >
                Cities & Hubs
              </Button>
            </div>

            {tab === 'listings' && (
              <div className="space-y-3">
                {listings.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="font-bold text-ink-primary">{item.title}</h2>
                          <Badge variant={item.status === 'published' ? 'success' : 'warning'}>
                            {item.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-ink-muted">
                          {item.locality}, {item.city} • {item.availableBeds} available beds
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void handleModerateListing(item.id, 'approve')}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleModerateListing(item.id, 'reject')}
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handleModerateListing(item.id, 'suspend')}
                        >
                          Suspend
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {tab === 'reviews' && (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <Card key={rev.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-ink-primary">{rev.title}</span>
                          <Badge variant="info">{rev.rating} ★</Badge>
                          <Badge variant={rev.status === 'published' ? 'success' : 'warning'}>
                            {rev.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-ink-secondary">{rev.commentText}</p>
                        <p className="text-xs text-ink-muted">
                          By {rev.reviewerName} • {rev.listingTitle}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void handleModerateReview(rev.id, 'approve')}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handleModerateReview(rev.id, 'reject')}
                        >
                          Reject
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {tab === 'reports' && (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <Card key={rep.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div>
                        <p className="font-bold text-ink-primary">{rep.listingTitle}</p>
                        <p className="text-xs text-ink-secondary">{rep.reason}</p>
                        <p className="text-xs text-ink-muted">
                          {rep.reporterName} ({rep.reporterEmail}) • Status: {rep.status}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleResolveReport(rep.id, 'reviewed')}
                        >
                          Mark Reviewed
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleResolveReport(rep.id, 'dismissed')}
                        >
                          Dismiss
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {tab === 'locations' && (
              <Card>
                <CardHeader>
                  <CardTitle>Add Marketplace City / IT Hub</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => void handleAddLocation(e)}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <Input
                      label={t('quickSetup.stateLabel')}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      required
                    />
                    <Input
                      label={t('quickSetup.cityLabel')}
                      value={cityName}
                      onChange={(e) => setCityName(e.target.value)}
                      required
                    />
                    <Input
                      label="Locality (Optional)"
                      value={localityName}
                      onChange={(e) => setLocalityName(e.target.value)}
                    />
                    <Input
                      label="Landmark / IT Park / College (Optional)"
                      value={landmarkName}
                      onChange={(e) => setLandmarkName(e.target.value)}
                    />
                    <div className="sm:col-span-2">
                      <Button type="submit" variant="primary" loading={savingLoc}>
                        Add SEO Location Hub
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
