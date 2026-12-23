import { ApiClientError } from '@roomorah/api-client';
import type {
  MarketplaceLocationData,
  MarketplaceRoomType,
  MarketplaceSortBy,
  PgMarketplaceType,
  PublicPgListingCardData,
} from '@roomorah/shared-types';
import {
  BedDouble,
  Building2,
  MapPin,
  Search,
  Sparkles,
  Star,
  Utensils,
  Wifi,
  Wind,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Select,
  Skeleton,
  buttonClassName,
} from '../../components/ui';
import { useLocale } from '../../contexts/LocaleContext';
import { webEnv } from '../../config/env';
import { apiClient } from '../../lib/api';
import { SeoHead, buildBreadcrumbJsonLd } from '../../seo/SeoHead';

export function MarketplaceSearchPage() {
  const { stateSlug, citySlug, localitySlug } = useParams<{
    stateSlug?: string;
    citySlug?: string;
    localitySlug?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, localizedPath, formatCurrency } = useLocale();

  const [queryText, setQueryText] = useState(searchParams.get('q') ?? '');
  const [pgType, setPgType] = useState<PgMarketplaceType | ''>(
    (searchParams.get('pgType') as PgMarketplaceType) || '',
  );
  const [maxRent, setMaxRent] = useState(searchParams.get('maxRent') ?? '');
  const [roomType, setRoomType] = useState<MarketplaceRoomType | ''>(
    (searchParams.get('roomType') as MarketplaceRoomType) || '',
  );
  const [foodIncluded, setFoodIncluded] = useState(searchParams.get('food') === 'true');
  const [acAvailable, setAcAvailable] = useState(searchParams.get('ac') === 'true');
  const [wifiAvailable, setWifiAvailable] = useState(searchParams.get('wifi') === 'true');
  const [laundryAvailable, setLaundryAvailable] = useState(searchParams.get('laundry') === 'true');
  const [parkingAvailable, setParkingAvailable] = useState(searchParams.get('parking') === 'true');
  const [attachedBathroom, setAttachedBathroom] = useState(searchParams.get('bath') === 'true');
  const [availableOnly, setAvailableOnly] = useState(searchParams.get('available') === 'true');
  const [sortBy, setSortBy] = useState<MarketplaceSortBy>(
    (searchParams.get('sortBy') as MarketplaceSortBy) || 'relevance',
  );
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<readonly PublicPgListingCardData[]>([]);
  const [availableCities, setAvailableCities] = useState<
    readonly { cityName: string; citySlug: string; stateSlug: string; count: number }[]
  >([]);
  const [activeLocation, setActiveLocation] = useState<MarketplaceLocationData | null>(null);
  const [locations, setLocations] = useState<readonly MarketplaceLocationData[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadResults = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.searchMarketplaceListings({
        q: queryText.trim() || undefined,
        state: stateSlug || undefined,
        city: citySlug || searchParams.get('city') || undefined,
        locality: localitySlug || searchParams.get('locality') || undefined,
        pgType: pgType || undefined,
        maxRent: maxRent ? Number(maxRent) : undefined,
        minAvailableBeds: availableOnly ? 1 : undefined,
        foodIncluded: foodIncluded ? true : undefined,
        acAvailable: acAvailable ? true : undefined,
        wifiAvailable: wifiAvailable ? true : undefined,
        laundryAvailable: laundryAvailable ? true : undefined,
        parkingAvailable: parkingAvailable ? true : undefined,
        attachedBathroom: attachedBathroom ? true : undefined,
        roomType: roomType || undefined,
        sortBy,
        page,
        limit: 12,
      });
      setItems(Array.isArray(res?.data?.items) ? res.data.items : []);
      setAvailableCities(Array.isArray(res?.data?.availableCities) ? res.data.availableCities : []);
      setActiveLocation(res?.data?.activeLocation ?? null);
      setTotal(res?.data?.total ?? 0);
      setTotalPages(Math.max(1, res?.data?.totalPages ?? 1));
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [
    queryText,
    stateSlug,
    citySlug,
    localitySlug,
    searchParams,
    pgType,
    maxRent,
    availableOnly,
    foodIncluded,
    acAvailable,
    wifiAvailable,
    laundryAvailable,
    parkingAvailable,
    attachedBathroom,
    roomType,
    sortBy,
    page,
    t,
  ]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  useEffect(() => {
    apiClient
      .getMarketplaceLocations()
      .then((res) => {
        if (Array.isArray(res?.data?.locations)) {
          setLocations(res.data.locations.filter((l) => l.listingCount > 0));
        }
      })
      .catch(() => undefined);
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (queryText.trim()) next.set('q', queryText.trim());
    else next.delete('q');
    setSearchParams(next, { replace: true });
    setPage(1);
    void loadResults();
  };

  const resetFilters = () => {
    setQueryText('');
    setPgType('');
    setMaxRent('');
    setRoomType('');
    setFoodIncluded(false);
    setAcAvailable(false);
    setWifiAvailable(false);
    setLaundryAvailable(false);
    setParkingAvailable(false);
    setAttachedBathroom(false);
    setAvailableOnly(false);
    setSortBy('relevance');
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  const locationDisplay =
    activeLocation?.localityName ??
    activeLocation?.cityName ??
    (localitySlug
      ? localitySlug.replace(/-/g, ' ')
      : citySlug
        ? citySlug.replace(/-/g, ' ')
        : null);

  const seoTitle =
    activeLocation?.seoTitle ??
    (locationDisplay ? `PG in ${locationDisplay} — Roomorah` : t('seo.marketplace.title'));
  const seoDescription =
    activeLocation?.seoDescription ??
    (locationDisplay
      ? `Browse verified Boys, Girls, and Co-living PG accommodations in ${locationDisplay} with live available beds and transparent rent.`
      : t('seo.marketplace.description'));

  const currentBasePath = localitySlug
    ? `/pgs/in/${stateSlug}/${citySlug}/${localitySlug}`
    : citySlug
      ? `/pgs/in/${stateSlug}/${citySlug}`
      : '/pgs';

  const breadcrumbData = buildBreadcrumbJsonLd([
    { name: 'Roomorah', url: `${webEnv.siteUrl}/` },
    { name: 'PG Marketplace', url: `${webEnv.siteUrl}/pgs` },
    ...(citySlug
      ? [
          {
            name: citySlug.replace(/-/g, ' '),
            url: `${webEnv.siteUrl}/pgs/in/${stateSlug}/${citySlug}`,
          },
        ]
      : []),
    ...(localitySlug
      ? [
          {
            name: localitySlug.replace(/-/g, ' '),
            url: `${webEnv.siteUrl}/pgs/in/${stateSlug}/${citySlug}/${localitySlug}`,
          },
        ]
      : []),
  ]);

  return (
    <>
      <SeoHead
        title={seoTitle}
        description={seoDescription}
        basePath={currentBasePath}
        structuredData={breadcrumbData}
      />

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {/* Hero Search Banner */}
        <div className="rounded-3xl border border-line-subtle bg-gradient-to-br from-brand-50 via-surface-card to-tealAccent-50/40 p-6 sm:p-8 dark:from-brand-950/60 dark:via-surface-card dark:to-surface-subtle">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <Link to={localizedPath('/')} className="hover:underline">
              {t('common.backToHome')}
            </Link>
            <span>/</span>
            <Link to={localizedPath('/pgs')} className="font-semibold text-ink-primary">
              {t('nav.findPg')}
            </Link>
            {citySlug && (
              <>
                <span>/</span>
                <span className="capitalize">{citySlug.replace(/-/g, ' ')}</span>
              </>
            )}
            {localitySlug && (
              <>
                <span>/</span>
                <span className="capitalize">{localitySlug.replace(/-/g, ' ')}</span>
              </>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-ink-primary sm:text-4xl">
                {locationDisplay ? `PGs in ${locationDisplay}` : t('marketplace.title')}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
                {activeLocation?.landmarkName
                  ? `${t('marketplace.subtitle')} (${activeLocation.landmarkName})`
                  : t('marketplace.subtitle')}
              </p>
            </div>
            <Link
              to={localizedPath('/for-pg-owners')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              <Sparkles className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <span>{t('nav.forOwners')}</span>
            </Link>
          </div>

          <form onSubmit={handleSearchSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute start-3.5 top-3.5 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                aria-label={t('marketplace.searchPlaceholder')}
                placeholder={t('marketplace.searchPlaceholder')}
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                className="ps-10"
              />
            </div>
            <Button type="submit" variant="primary" data-testid="marketplace-search-btn">
              {t('marketplace.searchBtn')}
            </Button>
          </form>

          {/* Active city quick chips */}
          {(availableCities.length > 0 || locations.length > 0) && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {availableCities.map((c) => (
                <Link
                  key={`${c.stateSlug}-${c.citySlug}`}
                  to={localizedPath(`/pgs/in/${c.stateSlug}/${c.citySlug}`)}
                  className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-card px-3 py-1 text-xs font-semibold text-ink-primary hover:border-brand-500"
                >
                  <MapPin className="h-3 w-3 text-brand-600" aria-hidden="true" />
                  <span>
                    {c.cityName} ({c.count})
                  </span>
                </Link>
              ))}
              {locations
                .filter((l) => l.localitySlug && l.landmarkName)
                .map((l) => (
                  <Link
                    key={l.id}
                    to={localizedPath(`/pgs/in/${l.stateSlug}/${l.citySlug}/${l.localitySlug}`)}
                    className="inline-flex items-center gap-1 rounded-full border border-line-subtle bg-surface-subtle/60 px-3 py-1 text-xs font-medium text-ink-secondary hover:border-brand-500"
                  >
                    <span>
                      {l.localityName} • {l.landmarkName}
                    </span>
                  </Link>
                ))}
            </div>
          )}
        </div>

        {/* Filters + Results layout */}
        <div className="grid gap-6 lg:grid-cols-4">
          {/* Sidebar Filters */}
          <Card className="h-fit lg:col-span-1">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink-primary">
                  {t('marketplace.filters.title')}
                </h2>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
                >
                  {t('common.clear')}
                </button>
              </div>

              <Select
                label={t('marketplace.filters.pgType')}
                value={pgType}
                onChange={(e) => {
                  setPgType(e.target.value as PgMarketplaceType | '');
                  setPage(1);
                }}
                options={[
                  { value: '', label: t('marketplace.filters.allTypes') },
                  { value: 'boys', label: t('marketplace.filters.boys') },
                  { value: 'girls', label: t('marketplace.filters.girls') },
                  { value: 'co_living', label: t('marketplace.filters.co_living') },
                ]}
              />

              <Select
                label={t('marketplace.filters.roomType')}
                value={roomType}
                onChange={(e) => {
                  setRoomType(e.target.value as MarketplaceRoomType | '');
                  setPage(1);
                }}
                options={[
                  { value: '', label: t('marketplace.filters.allRooms') },
                  { value: 'single', label: t('marketplace.filters.single') },
                  { value: 'double', label: t('marketplace.filters.double') },
                  { value: 'triple', label: t('marketplace.filters.triple') },
                  { value: 'four_sharing', label: t('marketplace.filters.four_sharing') },
                  { value: 'dormitory', label: t('marketplace.filters.dormitory') },
                ]}
              />

              <Input
                label={t('marketplace.filters.maxBudget')}
                type="number"
                min={0}
                placeholder="12000"
                value={maxRent}
                onChange={(e) => {
                  setMaxRent(e.target.value);
                  setPage(1);
                }}
              />

              <Select
                label={t('marketplace.sort.label')}
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as MarketplaceSortBy);
                  setPage(1);
                }}
                options={[
                  { value: 'relevance', label: t('marketplace.sort.relevance') },
                  { value: 'rent_asc', label: t('marketplace.sort.rent_asc') },
                  { value: 'rent_desc', label: t('marketplace.sort.rent_desc') },
                  { value: 'newest', label: t('marketplace.sort.newest') },
                  { value: 'availability', label: t('marketplace.sort.availability') },
                ]}
              />

              <div className="space-y-2 border-t border-line-subtle pt-3 text-sm">
                {[
                  {
                    checked: availableOnly,
                    onChange: setAvailableOnly,
                    label: t('marketplace.filters.availableOnly'),
                  },
                  {
                    checked: foodIncluded,
                    onChange: setFoodIncluded,
                    label: t('marketplace.filters.foodIncluded'),
                  },
                  {
                    checked: acAvailable,
                    onChange: setAcAvailable,
                    label: t('marketplace.filters.acAvailable'),
                  },
                  {
                    checked: wifiAvailable,
                    onChange: setWifiAvailable,
                    label: t('marketplace.filters.wifiAvailable'),
                  },
                  {
                    checked: laundryAvailable,
                    onChange: setLaundryAvailable,
                    label: t('marketplace.filters.laundryAvailable'),
                  },
                  {
                    checked: parkingAvailable,
                    onChange: setParkingAvailable,
                    label: t('marketplace.filters.parkingAvailable'),
                  },
                  {
                    checked: attachedBathroom,
                    onChange: setAttachedBathroom,
                    label: t('marketplace.filters.attachedBathroom'),
                  },
                ].map((flt) => (
                  <label key={flt.label} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flt.checked}
                      onChange={(e) => {
                        flt.onChange(e.target.checked);
                        setPage(1);
                      }}
                    />
                    <span className="text-xs font-medium text-ink-primary">{flt.label}</span>
                  </label>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Listings Grid */}
          <div className="space-y-4 lg:col-span-3">
            {errorMsg && (
              <ErrorState
                title={t('marketplace.title')}
                description={errorMsg}
                retryLabel={t('common.retry')}
                onRetry={() => void loadResults()}
              />
            )}

            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton className="h-64 w-full" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                title={t('marketplace.emptyTitle')}
                description={t('marketplace.emptyDesc')}
                actionLabel={t('common.clear')}
                onAction={resetFilters}
              />
            ) : (
              <>
                <div className="grid gap-5 sm:grid-cols-2">
                  {items.map((pg) => (
                    <Card
                      key={pg.id}
                      data-testid={`pg-card-${pg.listingSlug}`}
                      className="overflow-hidden transition-shadow hover:shadow-elevated"
                    >
                      <div className="relative h-44 bg-gradient-to-br from-brand-100 via-brand-50 to-tealAccent-100 dark:from-brand-900/40 dark:via-surface-subtle dark:to-tealAccent-900/20">
                        {pg.coverPhoto ? (
                          <img
                            src={apiClient.getListingPhotoUrl(pg.id, pg.coverPhoto.id)}
                            alt={pg.coverPhoto.altText}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-brand-600/40 dark:text-brand-300/40">
                            <Building2 className="h-12 w-12" aria-hidden="true" />
                          </div>
                        )}
                        <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
                          <Badge variant="brand">{t(`marketplace.filters.${pg.pgType}`)}</Badge>
                          <Badge variant={pg.availableBeds > 0 ? 'success' : 'warning'}>
                            {pg.availableBeds > 0
                              ? t('marketplace.card.bedsAvailable', { count: pg.availableBeds })
                              : t('marketplace.card.noBeds')}
                          </Badge>
                        </div>
                      </div>

                      <CardContent className="space-y-3 p-5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-lg font-bold text-ink-primary line-clamp-1">
                              <Link
                                to={localizedPath(`/pg/${pg.fullSlug}`)}
                                className="hover:text-brand-600 dark:hover:text-brand-300"
                              >
                                {pg.title}
                              </Link>
                            </h3>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {pg.locality}, {pg.city} - {pg.pincode}
                              </span>
                            </p>
                          </div>
                          {pg.reviewCount > 0 && (
                            <Badge variant="info">
                              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                              <span>
                                {pg.averageRating.toFixed(1)} ({pg.reviewCount})
                              </span>
                            </Badge>
                          )}
                        </div>

                        <p className="text-xs text-ink-secondary line-clamp-2">{pg.description}</p>

                        <div className="flex flex-wrap gap-2 text-[11px] font-medium text-ink-secondary">
                          {pg.foodIncluded && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5">
                              <Utensils className="h-3 w-3" aria-hidden="true" />
                              {t('marketplace.filters.foodIncluded')}
                            </span>
                          )}
                          {pg.wifiAvailable && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5">
                              <Wifi className="h-3 w-3" aria-hidden="true" />
                              Wi-Fi
                            </span>
                          )}
                          {pg.acAvailable && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5">
                              <Wind className="h-3 w-3" aria-hidden="true" />
                              AC
                            </span>
                          )}
                          {pg.availableRoomTypes.map((rt) => (
                            <span
                              key={rt}
                              className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5"
                            >
                              <BedDouble className="h-3 w-3" aria-hidden="true" />
                              {t(`marketplace.filters.${rt}`)}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-3 border-t border-line-subtle pt-3">
                          <div>
                            <p className="text-lg font-extrabold text-ink-primary">
                              {formatCurrency(pg.monthlyRentMin)}
                              {pg.monthlyRentMax > pg.monthlyRentMin
                                ? ` – ${formatCurrency(pg.monthlyRentMax)}`
                                : ''}
                              <span className="text-xs font-normal text-ink-muted">
                                {' '}
                                {t('marketplace.card.perMonth')}
                              </span>
                            </p>
                          </div>
                          <Link
                            to={localizedPath(`/pg/${pg.fullSlug}`)}
                            className={buttonClassName({ variant: 'primary', size: 'sm' })}
                          >
                            {t('marketplace.card.viewDetails')}
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                <Pagination
                  currentPage={page}
                  totalPages={totalPages}
                  onPageChange={setPage}
                  previousLabel={t('common.previous')}
                  nextLabel={t('common.next')}
                  summaryText={`${page} / ${totalPages} (${total})`}
                />
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
