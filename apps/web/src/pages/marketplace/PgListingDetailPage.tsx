import { ApiClientError } from '@roomorah/api-client';
import type {
  MarketplaceRoomType,
  PublicPgListingDetailData,
  ReviewEligibilityPayload,
} from '@roomorah/shared-types';
import {
  BedDouble,
  CheckCircle2,
  ExternalLink,
  Flag,
  MapPin,
  Phone,
  Share2,
  Star,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { webEnv } from '../../config/env';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead, buildBreadcrumbJsonLd } from '../../seo/SeoHead';

export function PgListingDetailPage() {
  const {
    stateSlug = '',
    citySlug = '',
    localitySlug = '',
    listingSlug = '',
  } = useParams<{
    stateSlug: string;
    citySlug: string;
    localitySlug: string;
    listingSlug: string;
  }>();
  const { status: authStatus } = useAuth();
  const { locale, t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();

  const [listing, setListing] = useState<PublicPgListingDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Public Enquiry Form
  const [visitorName, setVisitorName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [moveInDate, setMoveInDate] = useState('');
  const [preferredRoomType, setPreferredRoomType] = useState<'any' | MarketplaceRoomType>('any');
  const [occupantsCount, setOccupantsCount] = useState(1);
  const [message, setMessage] = useState('');
  const [submittingEnq, setSubmittingEnq] = useState(false);
  const [enquiryReceipt, setEnquiryReceipt] = useState<string | null>(null);
  const [enquiryError, setEnquiryError] = useState<string | null>(null);

  // Verified Tenant Reviews
  const [eligibility, setEligibility] = useState<ReviewEligibilityPayload | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Report Listing Modal
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [repName, setRepName] = useState('');
  const [repEmail, setRepEmail] = useState('');
  const [repReason, setRepReason] = useState('');
  const [reporting, setReporting] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getPublicListingDetail(
        stateSlug,
        citySlug,
        localitySlug,
        listingSlug,
      );
      setListing(res.data.listing);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('seo.notFound.description'));
    } finally {
      setLoading(false);
    }
  }, [stateSlug, citySlug, localitySlug, listingSlug, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!listing || authStatus !== 'authenticated') {
      setEligibility(null);
      return;
    }
    apiClient
      .getReviewEligibility(listing.id)
      .then((res) => setEligibility(res.data))
      .catch(() => setEligibility(null));
  }, [listing, authStatus]);

  const handleEnquirySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!listing) return;
    setEnquiryError(null);
    if (message.trim().length < 5) {
      setEnquiryError(t('validation.enquiryMessageMin'));
      return;
    }
    setSubmittingEnq(true);
    try {
      const res = await apiClient.submitPublicEnquiry(listing.id, {
        visitorName: visitorName.trim(),
        visitorEmail: visitorEmail.trim(),
        visitorPhone: visitorPhone.trim(),
        preferredMoveInDate: moveInDate || null,
        preferredRoomType,
        occupantsCount,
        message: message.trim(),
        sourceLocale: locale,
      });
      setEnquiryReceipt(res.data.enquiryCode);
      setMessage('');
      pushToast({
        type: 'success',
        title: t('marketplace.detail.enquirySuccess', { code: res.data.enquiryCode }),
      });
    } catch (error) {
      setEnquiryError(
        error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      );
    } finally {
      setSubmittingEnq(false);
    }
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!listing) return;
    if (reviewTitle.trim().length < 3 || reviewComment.trim().length < 10) {
      pushToast({ type: 'error', title: t('validation.reviewCommentMin') });
      return;
    }
    setSubmittingReview(true);
    try {
      await apiClient.createListingReview(listing.id, {
        rating: reviewRating,
        title: reviewTitle.trim(),
        commentText: reviewComment.trim(),
      });
      setReviewTitle('');
      setReviewComment('');
      pushToast({ type: 'success', title: t('reviews.submittedModerationToast') });
      const eligRes = await apiClient.getReviewEligibility(listing.id);
      setEligibility(eligRes.data);
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      pushToast({ type: 'success', title: t('marketplace.detail.shareCopied') });
    } catch {
      pushToast({ type: 'info', title: window.location.href });
    }
  };

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!listing) return;
    setReporting(true);
    try {
      await apiClient.reportPublicListing(listing.id, {
        reporterName: repName.trim(),
        reporterEmail: repEmail.trim(),
        reason: repReason.trim(),
      });
      setReportModalOpen(false);
      setRepReason('');
      pushToast({ type: 'success', title: t('common.submit') });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setReporting(false);
    }
  };

  const canonicalPath = `/pg/${stateSlug}/${citySlug}/${localitySlug}/${listingSlug}`;

  const structuredData = listing
    ? [
        buildBreadcrumbJsonLd([
          { name: 'Roomorah', url: `${webEnv.siteUrl}/` },
          { name: 'PG Marketplace', url: `${webEnv.siteUrl}/pgs` },
          {
            name: listing.city,
            url: `${webEnv.siteUrl}/pgs/in/${listing.stateSlug}/${listing.citySlug}`,
          },
          { name: listing.title, url: `${webEnv.siteUrl}${canonicalPath}` },
        ]),
        {
          '@context': 'https://schema.org',
          '@type': 'LodgingBusiness',
          name: listing.title,
          description: listing.description,
          address: {
            '@type': 'PostalAddress',
            streetAddress: listing.addressLine,
            addressLocality: listing.locality,
            addressRegion: listing.state,
            postalCode: listing.pincode,
            addressCountry: 'IN',
          },
          telephone: listing.contactPhone,
          ...(listing.reviewCount > 0
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: listing.averageRating,
                  reviewCount: listing.reviewCount,
                },
              }
            : {}),
        },
      ]
    : undefined;

  return (
    <>
      <SeoHead
        title={
          listing
            ? `${listing.title} in ${listing.locality}, ${listing.city} — Roomorah`
            : 'PG Details — Roomorah'
        }
        description={listing ? listing.description.slice(0, 155) : t('seo.marketplace.description')}
        basePath={canonicalPath}
        noindex={!listing}
        structuredData={structuredData}
      />

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {loading && <Skeleton className="h-96 w-full" />}

        {errorMsg && (
          <ErrorState
            title={t('marketplace.title')}
            description={errorMsg}
            retryLabel={t('common.back')}
            onRetry={() => void loadDetail()}
          />
        )}

        {listing && (
          <>
            {/* Breadcrumb & Top Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav
                aria-label="Breadcrumb"
                className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted"
              >
                <Link to={localizedPath('/pgs')} className="hover:underline">
                  {t('nav.findPg')}
                </Link>
                <span>/</span>
                <Link
                  to={localizedPath(`/pgs/in/${listing.stateSlug}/${listing.citySlug}`)}
                  className="hover:underline"
                >
                  {listing.city}
                </Link>
                <span>/</span>
                <Link
                  to={localizedPath(
                    `/pgs/in/${listing.stateSlug}/${listing.citySlug}/${listing.localitySlug}`,
                  )}
                  className="hover:underline"
                >
                  {listing.locality}
                </Link>
                <span>/</span>
                <span className="font-semibold text-ink-primary">{listing.title}</span>
              </nav>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleShare()}
                  leftIcon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                >
                  {t('marketplace.detail.shareBtn')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setReportModalOpen(true)}
                  leftIcon={<Flag className="h-4 w-4" aria-hidden="true" />}
                >
                  {t('marketplace.detail.reportBtn')}
                </Button>
              </div>
            </div>

            {/* Photos & Overview Grid */}
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                {listing.photos.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {listing.photos.map((photo) => (
                      <div
                        key={photo.id}
                        className="overflow-hidden rounded-2xl border border-line-subtle bg-surface-subtle aspect-video"
                      >
                        <img
                          src={apiClient.getListingPhotoUrl(listing.id, photo.id)}
                          alt={photo.altText}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">{t(`marketplace.filters.${listing.pgType}`)}</Badge>
                      <Badge variant={listing.availableBeds > 0 ? 'success' : 'warning'}>
                        {listing.availableBeds > 0
                          ? t('marketplace.card.bedsAvailable', { count: listing.availableBeds })
                          : t('marketplace.card.noBeds')}
                      </Badge>
                      {listing.reviewCount > 0 && (
                        <Badge variant="info">
                          <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>
                            {listing.averageRating.toFixed(1)} ({listing.reviewCount})
                          </span>
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="mt-3 text-2xl sm:text-3xl">{listing.title}</CardTitle>
                    {listing.tagline && (
                      <p className="text-sm font-medium text-ink-secondary">{listing.tagline}</p>
                    )}
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {listing.addressLine}, {listing.locality}, {listing.city}, {listing.state} -{' '}
                        {listing.pincode}
                      </span>
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="flex flex-wrap items-center gap-6 rounded-2xl border border-line-subtle bg-surface-subtle/50 p-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          Monthly Rent
                        </p>
                        <p className="text-2xl font-extrabold text-ink-primary">
                          {formatCurrency(listing.monthlyRentMin)}
                          {listing.monthlyRentMax > listing.monthlyRentMin
                            ? ` – ${formatCurrency(listing.monthlyRentMax)}`
                            : ''}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          {t('marketplace.detail.deposit')}
                        </p>
                        <p className="text-lg font-bold text-ink-primary">
                          {formatCurrency(listing.securityDeposit)}
                        </p>
                      </div>
                      {listing.googleMapsUrl && (
                        <a
                          href={listing.googleMapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonClassName({ variant: 'outline', size: 'sm' })}
                        >
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                          <span>{t('marketplace.detail.mapBtn')}</span>
                        </a>
                      )}
                    </div>

                    <p className="whitespace-pre-line text-sm leading-relaxed text-ink-primary">
                      {listing.description}
                    </p>
                  </CardContent>
                </Card>

                {/* Live Availability Breakdown */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <BedDouble className="h-5 w-5 text-brand-600" aria-hidden="true" />
                      <span>{t('marketplace.detail.availabilityTitle')}</span>
                    </CardTitle>
                    <CardDescription>
                      {t('marketplace.detail.lastUpdated')}:{' '}
                      {formatDate(listing.availabilityUpdatedAt)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl bg-surface-subtle/60 p-3.5">
                        <p className="text-xs text-ink-muted">
                          {t('marketplace.detail.totalBeds')}
                        </p>
                        <p
                          className="mt-1 text-xl font-bold text-ink-primary"
                          data-testid="detail-total-beds"
                        >
                          {listing.totalBeds}
                        </p>
                      </div>
                      <div className="rounded-xl bg-surface-subtle/60 p-3.5">
                        <p className="text-xs text-ink-muted">
                          {t('marketplace.detail.occupiedBeds')}
                        </p>
                        <p
                          className="mt-1 text-xl font-bold text-ink-primary"
                          data-testid="detail-occupied-beds"
                        >
                          {listing.occupiedBeds}
                        </p>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 p-3.5 dark:bg-emerald-950/30">
                        <p className="text-xs text-emerald-700 dark:text-emerald-300">
                          {t('marketplace.detail.availableBeds')}
                        </p>
                        <p
                          className="mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-300"
                          data-testid="detail-available-beds"
                        >
                          {listing.availableBeds}
                        </p>
                      </div>
                    </div>

                    {listing.roomAvailability.length > 0 && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {listing.roomAvailability.map((ra) => (
                          <div
                            key={ra.roomType}
                            className="flex items-center justify-between rounded-xl border border-line-subtle p-3 text-sm"
                          >
                            <div>
                              <p className="font-semibold text-ink-primary">
                                {t(`marketplace.filters.${ra.roomType}`)}
                              </p>
                              <p className="text-xs text-ink-muted">
                                {formatCurrency(ra.monthlyRentMin)} / month
                              </p>
                            </div>
                            <Badge variant={ra.availableBeds > 0 ? 'success' : 'neutral'}>
                              {ra.availableBeds} / {ra.totalBeds}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Facilities & House Rules */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">
                      {t('marketplace.detail.facilitiesTitle')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {listing.foodIncluded && (
                        <Badge variant="success">{t('marketplace.filters.foodIncluded')}</Badge>
                      )}
                      {listing.wifiAvailable && <Badge variant="info">Wi-Fi</Badge>}
                      {listing.acAvailable && (
                        <Badge variant="info">{t('marketplace.filters.acAvailable')}</Badge>
                      )}
                      {listing.laundryAvailable && (
                        <Badge variant="neutral">{t('marketplace.filters.laundryAvailable')}</Badge>
                      )}
                      {listing.parkingAvailable && (
                        <Badge variant="neutral">{t('marketplace.filters.parkingAvailable')}</Badge>
                      )}
                      {listing.attachedBathroom && (
                        <Badge variant="neutral">{t('marketplace.filters.attachedBathroom')}</Badge>
                      )}
                      {listing.facilities.map((fac) => (
                        <Badge key={fac} variant="neutral">
                          {fac}
                        </Badge>
                      ))}
                    </div>

                    {listing.rules.length > 0 && (
                      <div className="border-t border-line-subtle pt-4">
                        <h3 className="text-sm font-semibold text-ink-primary">
                          {t('marketplace.detail.rulesTitle')}
                        </h3>
                        <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink-secondary">
                          {listing.rules.map((rule) => (
                            <li key={rule}>{rule}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Verified Tenant Reviews */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Star className="h-5 w-5 text-amber-500" aria-hidden="true" />
                      <span>{t('reviews.title')}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {listing.reviews.length === 0 ? (
                      <p className="text-sm text-ink-muted">—</p>
                    ) : (
                      <div className="space-y-3">
                        {listing.reviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="rounded-xl border border-line-subtle bg-surface-subtle/30 p-4 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-ink-primary">
                                  {rev.reviewerName}
                                </span>
                                {rev.isVerifiedStay && (
                                  <Badge variant="success">{t('reviews.verifiedBadge')}</Badge>
                                )}
                              </div>
                              <Badge variant="info">{rev.rating} / 5 ★</Badge>
                            </div>
                            <p className="text-sm font-bold text-ink-primary">{rev.title}</p>
                            <p className="text-sm text-ink-secondary">{rev.commentText}</p>
                            {rev.ownerResponse && (
                              <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3 text-xs dark:border-brand-700/40 dark:bg-brand-950/30">
                                <span className="font-bold text-brand-700 dark:text-brand-300">
                                  Owner Response:{' '}
                                </span>
                                <span className="text-ink-primary">{rev.ownerResponse}</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {eligibility?.eligible && !eligibility.existingReview && (
                      <form
                        onSubmit={(e) => void handleReviewSubmit(e)}
                        className="space-y-3 border-t border-line-subtle pt-4"
                      >
                        <h3 className="text-sm font-bold text-ink-primary">
                          {t('reviews.submitBtn')}
                        </h3>
                        <Select
                          label="Rating"
                          value={String(reviewRating)}
                          onChange={(e) => setReviewRating(Number(e.target.value))}
                          options={[5, 4, 3, 2, 1].map((n) => ({
                            value: String(n),
                            label: `${n} ★`,
                          }))}
                        />
                        <Input
                          label={t('complaints.titleLabel')}
                          value={reviewTitle}
                          onChange={(e) => setReviewTitle(e.target.value)}
                          placeholder="Clean rooms & supportive warden"
                          required
                        />
                        <Textarea
                          label={t('complaints.descriptionLabel')}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          rows={3}
                          required
                        />
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          loading={submittingReview}
                        >
                          {t('reviews.submitBtn')}
                        </Button>
                      </form>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Sticky Right Column: Contact & Direct Enquiry Form */}
              <div className="space-y-6">
                <Card elevated>
                  <CardHeader>
                    <CardTitle className="text-lg">
                      {t('marketplace.detail.enquiryTitle')}
                    </CardTitle>
                    <CardDescription>{t('marketplace.detail.enquiryDesc')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {enquiryReceipt ? (
                      <div
                        role="status"
                        data-testid="enquiry-receipt-banner"
                        className="rounded-xl border border-emerald-300 bg-[var(--status-success-bg)] p-4 text-sm text-[var(--status-success-fg)] space-y-2"
                      >
                        <div className="flex items-center gap-2 font-bold">
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                          <span>
                            {t('marketplace.detail.enquirySuccess', { code: enquiryReceipt })}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={(e) => void handleEnquirySubmit(e)} className="space-y-3">
                        {enquiryError && (
                          <ErrorState
                            title={t('marketplace.detail.enquiryTitle')}
                            description={enquiryError}
                          />
                        )}
                        <Input
                          label={t('enquiries.form.name')}
                          value={visitorName}
                          onChange={(e) => setVisitorName(e.target.value)}
                          required
                        />
                        <Input
                          label={t('enquiries.form.email')}
                          type="email"
                          placeholder="name@gmail.com"
                          value={visitorEmail}
                          onChange={(e) => setVisitorEmail(e.target.value)}
                          required
                        />
                        <Input
                          label={t('enquiries.form.phone')}
                          value={visitorPhone}
                          onChange={(e) => setVisitorPhone(e.target.value)}
                          placeholder="9840012345"
                          required
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input
                            label={t('enquiries.form.moveInDate')}
                            type="date"
                            value={moveInDate}
                            onChange={(e) => setMoveInDate(e.target.value)}
                          />
                          <Input
                            label={t('enquiries.form.occupants')}
                            type="number"
                            min={1}
                            max={10}
                            value={String(occupantsCount)}
                            onChange={(e) => setOccupantsCount(Number(e.target.value) || 1)}
                          />
                        </div>
                        <Select
                          label={t('marketplace.filters.roomType')}
                          value={preferredRoomType}
                          onChange={(e) =>
                            setPreferredRoomType(e.target.value as 'any' | MarketplaceRoomType)
                          }
                          options={[
                            { value: 'any', label: t('marketplace.filters.allRooms') },
                            { value: 'single', label: t('marketplace.filters.single') },
                            { value: 'double', label: t('marketplace.filters.double') },
                            { value: 'triple', label: t('marketplace.filters.triple') },
                            { value: 'four_sharing', label: t('marketplace.filters.four_sharing') },
                          ]}
                        />
                        <Textarea
                          label={t('enquiries.form.message')}
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          rows={3}
                          required
                        />
                        <Button
                          type="submit"
                          variant="primary"
                          className="w-full"
                          data-testid="submit-pg-enquiry-btn"
                          loading={submittingEnq}
                        >
                          {t('enquiries.form.submit')}
                        </Button>
                      </form>
                    )}

                    <div className="border-t border-line-subtle pt-4 text-sm space-y-1.5">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                        {t('marketplace.detail.contactTitle')}
                      </p>
                      <p className="font-semibold text-ink-primary">{listing.contactName}</p>
                      <p className="flex items-center gap-1.5 text-ink-secondary">
                        <Phone className="h-4 w-4 text-brand-600" aria-hidden="true" />
                        <span>{listing.contactPhone}</span>
                      </p>
                      {listing.contactEmail && (
                        <p className="text-xs text-ink-muted">{listing.contactEmail}</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Similar Listings */}
            {listing.similarListings.length > 0 && (
              <div className="space-y-4 pt-4">
                <h2 className="text-xl font-bold text-ink-primary">
                  {t('marketplace.detail.similarTitle')}
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {listing.similarListings.map((sim) => (
                    <Card key={sim.id}>
                      <CardContent className="space-y-2 p-4">
                        <Badge variant="brand">{t(`marketplace.filters.${sim.pgType}`)}</Badge>
                        <h3 className="text-sm font-bold text-ink-primary line-clamp-1">
                          <Link
                            to={localizedPath(`/pg/${sim.fullSlug}`)}
                            className="hover:underline"
                          >
                            {sim.title}
                          </Link>
                        </h3>
                        <p className="text-xs text-ink-muted">{sim.locality}</p>
                        <p className="text-sm font-bold text-ink-primary">
                          {formatCurrency(sim.monthlyRentMin)} / mo
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <Modal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title={t('marketplace.detail.reportBtn')}
      >
        <form onSubmit={(e) => void handleReportSubmit(e)} className="space-y-3">
          <Input
            label={t('enquiries.form.name')}
            value={repName}
            onChange={(e) => setRepName(e.target.value)}
            required
          />
          <Input
            label={t('enquiries.form.email')}
            type="email"
            value={repEmail}
            onChange={(e) => setRepEmail(e.target.value)}
            required
          />
          <Textarea
            label="Reason"
            value={repReason}
            onChange={(e) => setRepReason(e.target.value)}
            rows={3}
            required
          />
          <Button type="submit" variant="primary" className="w-full" loading={reporting}>
            {t('common.submit')}
          </Button>
        </form>
      </Modal>
    </>
  );
}
