import { ApiClientError } from '@roomorah/api-client';
import type {
  MarketplaceOwnerAnalyticsData,
  MarketplaceRoomType,
  OwnerPgListingData,
  OwnerReferralData,
  PgListingStatus,
  PgMarketplaceType,
  PropertyData,
} from '@roomorah/shared-types';
import { BarChart3, ExternalLink, Gift, Globe, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
  Select,
  Skeleton,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const ROOM_TYPES: readonly MarketplaceRoomType[] = [
  'single',
  'double',
  'triple',
  'four_sharing',
  'dormitory',
];

function listingStatusBadge(status: PgListingStatus) {
  switch (status) {
    case 'published':
      return 'success' as const;
    case 'pending_review':
      return 'info' as const;
    case 'rejected':
    case 'suspended':
      return 'error' as const;
    default:
      return 'neutral' as const;
  }
}

export function OwnerMarketplacePage({
  initialTab = 'listings',
}: {
  initialTab?: 'listings' | 'analytics' | 'referrals';
}) {
  const { user, activeWorkspace, hasPermission } = useAuth();
  const { locale, t, localizedPath } = useLocale();
  const { pushToast } = useToast();

  const canManage = hasPermission('marketplace.manage');
  const canRefer = hasPermission('referrals.manage');

  const [tab, setTab] = useState<'listings' | 'analytics' | 'referrals'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [listings, setListings] = useState<readonly OwnerPgListingData[]>([]);
  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [analytics, setAnalytics] = useState<MarketplaceOwnerAnalyticsData | null>(null);
  const [referralCode, setReferralCode] = useState('');
  const [referrals, setReferrals] = useState<readonly OwnerReferralData[]>([]);

  // Publishing form state
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [pgType, setPgType] = useState<PgMarketplaceType>('co_living');
  const [addressLine, setAddressLine] = useState('');
  const [locality, setLocality] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [landmark, setLandmark] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [contactName, setContactName] = useState(user?.fullName ?? '');
  const [contactPhone, setContactPhone] = useState(user?.phoneNumber ?? '');
  const [contactEmail, setContactEmail] = useState(user?.email ?? '');
  const [monthlyRentMin, setMonthlyRentMin] = useState('7500');
  const [monthlyRentMax, setMonthlyRentMax] = useState('12000');
  const [securityDeposit, setSecurityDeposit] = useState('10000');
  const [foodIncluded, setFoodIncluded] = useState(true);
  const [wifiAvailable, setWifiAvailable] = useState(true);
  const [acAvailable, setAcAvailable] = useState(false);
  const [laundryAvailable, setLaundryAvailable] = useState(false);
  const [parkingAvailable, setParkingAvailable] = useState(false);
  const [attachedBathroom, setAttachedBathroom] = useState(false);
  const [availableRoomTypes, setAvailableRoomTypes] = useState<MarketplaceRoomType[]>([
    'single',
    'double',
  ]);
  const [facilitiesText, setFacilitiesText] = useState(
    '24x7 Power Backup, CCTV Security, Drinking Water',
  );
  const [rulesText, setRulesText] = useState('No smoking inside rooms, Visitors allowed till 8 PM');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Referral Invite form
  const [refName, setRefName] = useState('');
  const [refEmail, setRefEmail] = useState('');
  const [refPhone, setRefPhone] = useState('');
  const [sendingRef, setSendingRef] = useState(false);

  const hydrateFormFromListingOrProperty = useCallback(
    (
      propId: string,
      existingListings: readonly OwnerPgListingData[],
      props: readonly PropertyData[],
    ) => {
      const existing = existingListings.find((l) => l.propertyId === propId);
      if (existing) {
        setTitle(existing.title);
        setTagline(existing.tagline ?? '');
        setDescription(existing.description);
        setPgType(existing.pgType);
        setAddressLine(existing.addressLine);
        setLocality(existing.locality);
        setCity(existing.city);
        setStateName(existing.state);
        setPincode(existing.pincode);
        setLandmark(existing.landmark ?? '');
        setGoogleMapsUrl(existing.googleMapsUrl ?? '');
        setContactName(existing.contactName);
        setContactPhone(existing.contactPhone);
        setContactEmail(existing.contactEmail ?? '');
        setMonthlyRentMin(String(existing.monthlyRentMin));
        setMonthlyRentMax(String(existing.monthlyRentMax));
        setSecurityDeposit(String(existing.securityDeposit));
        setFoodIncluded(existing.foodIncluded);
        setWifiAvailable(existing.wifiAvailable);
        setAcAvailable(existing.acAvailable);
        setLaundryAvailable(existing.laundryAvailable);
        setParkingAvailable(existing.parkingAvailable);
        setAttachedBathroom(existing.attachedBathroom);
        setAvailableRoomTypes([...existing.availableRoomTypes]);
        setFacilitiesText(existing.facilities.join(', '));
        setRulesText(existing.rules.join('\n'));
        return;
      }

      const prop = props.find((p) => p.id === propId);
      if (prop) {
        setTitle(prop.propertyName);
        setAddressLine(prop.addressLine1);
        setLocality(prop.district || prop.city);
        setCity(prop.city);
        setStateName(prop.state);
        setPincode(prop.postalCode);
        setContactName(prop.contactPerson);
        setContactPhone(prop.contactPhone);
        setContactEmail(prop.email ?? user?.email ?? '');
        setPgType(
          prop.accommodationType === 'male'
            ? 'boys'
            : prop.accommodationType === 'female'
              ? 'girls'
              : 'co_living',
        );
      }
    },
    [user?.email],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [listRes, propRes, analyticsRes, refRes] = await Promise.all([
        apiClient.listOwnerListings(),
        apiClient.listProperties().catch(() => null),
        apiClient.getMarketplaceOwnerAnalytics().catch(() => null),
        canRefer ? apiClient.listOwnerReferrals().catch(() => null) : Promise.resolve(null),
      ]);

      const nextListings = listRes.data.listings;
      const nextProps = propRes?.data.properties ?? [];
      setListings(nextListings);
      setProperties(nextProps);
      if (analyticsRes) setAnalytics(analyticsRes.data.analytics);
      if (refRes) {
        setReferralCode(refRes.data.referralCode);
        setReferrals(refRes.data.referrals);
      }

      const defaultPropId =
        selectedPropertyId || nextListings[0]?.propertyId || nextProps[0]?.id || '';
      if (defaultPropId) {
        setSelectedPropertyId(defaultPropId);
        hydrateFormFromListingOrProperty(defaultPropId, nextListings, nextProps);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [canRefer, hydrateFormFromListingOrProperty, selectedPropertyId, t]);

  useEffect(() => {
    void loadData();
  }, [activeWorkspace?.organization.id]);

  const activeListing = listings.find((l) => l.propertyId === selectedPropertyId) ?? null;

  const handleSaveListing = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPropertyId) return;
    setSaving(true);
    try {
      const res = await apiClient.upsertOwnerListing({
        propertyId: selectedPropertyId,
        title: title.trim(),
        tagline: tagline.trim() || null,
        description: description.trim(),
        pgType,
        addressLine: addressLine.trim(),
        locality: locality.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
        landmark: landmark.trim() || null,
        googleMapsUrl: googleMapsUrl.trim() || null,
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim() || null,
        monthlyRentMin: Number(monthlyRentMin) || 0,
        monthlyRentMax: Number(monthlyRentMax) || Number(monthlyRentMin) || 0,
        securityDeposit: Number(securityDeposit) || 0,
        foodIncluded,
        wifiAvailable,
        acAvailable,
        laundryAvailable,
        parkingAvailable,
        attachedBathroom,
        availableRoomTypes,
        facilities: facilitiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        rules: rulesText
          .split(/\r?\n|,/)
          .map((s) => s.trim())
          .filter(Boolean),
        sourceLocale: locale,
      });
      pushToast({ type: 'success', title: t('marketplace.owner.saveDraftBtn') });
      setListings((prev) => {
        const idx = prev.findIndex((p) => p.id === res.data.listing.id);
        return idx >= 0
          ? prev.map((p) => (p.id === res.data.listing.id ? res.data.listing : p))
          : [res.data.listing, ...prev];
      });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePublishToggle = async (listing: OwnerPgListingData) => {
    try {
      const res =
        listing.status === 'published'
          ? await apiClient.unpublishOwnerListing(listing.id)
          : await apiClient.publishOwnerListing(listing.id);
      setListings((prev) => prev.map((l) => (l.id === listing.id ? res.data.listing : l)));
      pushToast({
        type: 'success',
        title: t(`marketplace.owner.status.${res.data.listing.status}`),
      });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    }
  };

  const handleSyncBeds = async (listingId: string) => {
    try {
      const res = await apiClient.syncOwnerListingAvailability(listingId);
      setListings((prev) => prev.map((l) => (l.id === listingId ? res.data.listing : l)));
      pushToast({ type: 'success', title: t('marketplace.owner.syncBedsBtn') });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    }
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!activeListing || !files || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      for (const file of Array.from(files)) {
        const res = await apiClient.uploadListingPhoto(activeListing.id, file, activeListing.title);
        setListings((prev) =>
          prev.map((l) =>
            l.id === activeListing.id ? { ...l, photos: [...l.photos, res.data.photo] } : l,
          ),
        );
      }
      pushToast({ type: 'success', title: 'Photo uploaded cleanly' });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!activeListing) return;
    try {
      await apiClient.deleteListingPhoto(activeListing.id, photoId);
      setListings((prev) =>
        prev.map((l) =>
          l.id === activeListing.id
            ? { ...l, photos: l.photos.filter((p) => p.id !== photoId) }
            : l,
        ),
      );
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    }
  };

  const handleCreateReferral = async (e: FormEvent) => {
    e.preventDefault();
    setSendingRef(true);
    try {
      const res = await apiClient.createOwnerReferral({
        referredName: refName.trim(),
        referredEmail: refEmail.trim(),
        referredPhone: refPhone.trim() || null,
      });
      setReferrals((prev) => [res.data.referral, ...prev]);
      setRefName('');
      setRefEmail('');
      setRefPhone('');
      pushToast({ type: 'success', title: t('referrals.inviteBtn') });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSendingRef(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('marketplace.owner.title')} — Roomorah`}
        description={t('marketplace.owner.subtitle')}
        basePath="/app/marketplace"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
              {t('marketplace.owner.title')}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('marketplace.owner.subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={localizedPath('/app/marketplace/enquiries')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              {t('workspace.nav.enquiries')}
            </Link>
            <Link
              to={localizedPath('/pgs')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              <span>{t('nav.findPg')}</span>
            </Link>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={tab === 'listings' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setTab('listings')}
          >
            {t('workspace.nav.marketplace')}
          </Button>
          <Button
            type="button"
            variant={tab === 'analytics' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setTab('analytics')}
            leftIcon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
          >
            Analytics
          </Button>
          {canRefer && (
            <Button
              type="button"
              variant={tab === 'referrals' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setTab('referrals')}
              leftIcon={<Gift className="h-4 w-4" aria-hidden="true" />}
            >
              {t('workspace.nav.referrals')}
            </Button>
          )}
        </div>

        {loading && <Skeleton className="h-72 w-full" />}
        {errorMsg && <ErrorState title={t('marketplace.owner.title')} description={errorMsg} />}

        {!loading && !errorMsg && tab === 'listings' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{t('marketplace.owner.title')}</CardTitle>
                    <CardDescription>{t('marketplace.owner.subtitle')}</CardDescription>
                  </div>
                  {activeListing && (
                    <Badge variant={listingStatusBadge(activeListing.status)}>
                      {t(`marketplace.owner.status.${activeListing.status}`)}
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent>
                <form onSubmit={(e) => void handleSaveListing(e)} className="space-y-4">
                  <Select
                    label={t('complaints.propertyLabel')}
                    value={selectedPropertyId}
                    onChange={(e) => {
                      setSelectedPropertyId(e.target.value);
                      hydrateFormFromListingOrProperty(e.target.value, listings, properties);
                    }}
                    options={properties.map((p) => ({
                      value: p.id,
                      label: `${p.propertyName} (${p.propertyCode})`,
                    }))}
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="PG Public Title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                    <Select
                      label={t('marketplace.filters.pgType')}
                      value={pgType}
                      onChange={(e) => setPgType(e.target.value as PgMarketplaceType)}
                      options={[
                        { value: 'boys', label: t('marketplace.filters.boys') },
                        { value: 'girls', label: t('marketplace.filters.girls') },
                        { value: 'co_living', label: t('marketplace.filters.co_living') },
                      ]}
                    />
                  </div>

                  <Input
                    label="Short Tagline (Optional)"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Walkable to OMR IT Corridor with Homestyle South & North Food"
                  />

                  <Textarea
                    label={t('complaints.descriptionLabel')}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={4}
                    placeholder="Describe rooms, cleanliness, food quality, nearby bus/metro access, and atmosphere..."
                    required
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label={t('quickSetup.addressLabel')}
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      required
                    />
                    <Input
                      label="Locality / Area"
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                      placeholder="Thoraipakkam"
                      required
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Input
                      label={t('quickSetup.cityLabel')}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      required
                    />
                    <Input
                      label={t('quickSetup.stateLabel')}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      required
                    />
                    <Input
                      label={t('quickSetup.postalCodeLabel')}
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Nearby Landmark / IT Park (Optional)"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Near DLF IT Park"
                    />
                    <Input
                      label="Google Maps Link (Optional)"
                      value={googleMapsUrl}
                      onChange={(e) => setGoogleMapsUrl(e.target.value)}
                      placeholder="https://maps.google.com/?q=..."
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Input
                      label="Min Monthly Rent (INR)"
                      type="number"
                      value={monthlyRentMin}
                      onChange={(e) => setMonthlyRentMin(e.target.value)}
                    />
                    <Input
                      label="Max Monthly Rent (INR)"
                      type="number"
                      value={monthlyRentMax}
                      onChange={(e) => setMonthlyRentMax(e.target.value)}
                    />
                    <Input
                      label={t('marketplace.detail.deposit')}
                      type="number"
                      value={securityDeposit}
                      onChange={(e) => setSecurityDeposit(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Input
                      label="Public Contact Name"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      required
                    />
                    <Input
                      label="Public Contact Phone"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      required
                    />
                    <Input
                      label="Public Contact Email"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    {[
                      {
                        c: foodIncluded,
                        fn: setFoodIncluded,
                        l: t('marketplace.filters.foodIncluded'),
                      },
                      {
                        c: wifiAvailable,
                        fn: setWifiAvailable,
                        l: t('marketplace.filters.wifiAvailable'),
                      },
                      {
                        c: acAvailable,
                        fn: setAcAvailable,
                        l: t('marketplace.filters.acAvailable'),
                      },
                      {
                        c: laundryAvailable,
                        fn: setLaundryAvailable,
                        l: t('marketplace.filters.laundryAvailable'),
                      },
                      {
                        c: parkingAvailable,
                        fn: setParkingAvailable,
                        l: t('marketplace.filters.parkingAvailable'),
                      },
                      {
                        c: attachedBathroom,
                        fn: setAttachedBathroom,
                        l: t('marketplace.filters.attachedBathroom'),
                      },
                    ].map((a) => (
                      <label
                        key={a.l}
                        className="flex items-center gap-2 rounded-xl border border-line-subtle p-2.5 text-xs font-medium cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={a.c}
                          onChange={(e) => a.fn(e.target.checked)}
                        />
                        <span>{a.l}</span>
                      </label>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {t('marketplace.filters.roomType')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ROOM_TYPES.map((rt) => {
                        const active = availableRoomTypes.includes(rt);
                        return (
                          <label
                            key={rt}
                            className="inline-flex items-center gap-1.5 rounded-full border border-line-subtle px-3 py-1 text-xs font-medium cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={(e) =>
                                setAvailableRoomTypes((prev) =>
                                  e.target.checked ? [...prev, rt] : prev.filter((x) => x !== rt),
                                )
                              }
                            />
                            <span>{t(`marketplace.filters.${rt}`)}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <Input
                    label="Facilities (comma-separated)"
                    value={facilitiesText}
                    onChange={(e) => setFacilitiesText(e.target.value)}
                  />
                  <Textarea
                    label="House Rules (one per line)"
                    value={rulesText}
                    onChange={(e) => setRulesText(e.target.value)}
                    rows={3}
                  />

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <Button
                        type="submit"
                        variant="primary"
                        loading={saving}
                        data-testid="save-listing-draft-btn"
                      >
                        {t('marketplace.owner.saveDraftBtn')}
                      </Button>

                      {activeListing && (
                        <>
                          <Button
                            type="button"
                            variant={activeListing.status === 'published' ? 'outline' : 'primary'}
                            data-testid="toggle-publish-listing-btn"
                            onClick={() => void handlePublishToggle(activeListing)}
                          >
                            {activeListing.status === 'published'
                              ? t('marketplace.owner.unpublishBtn')
                              : t('marketplace.owner.publishBtn')}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleSyncBeds(activeListing.id)}
                            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                          >
                            {t('marketplace.owner.syncBedsBtn')}
                          </Button>
                          <Link
                            to={localizedPath(`/pg/${activeListing.fullSlug}`)}
                            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                          >
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                            <span>{t('marketplace.owner.previewBtn')}</span>
                          </Link>
                        </>
                      )}
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>

            {/* Right Sidebar: Listing Photos & Live Inventory Status */}
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">PG Photographs</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!activeListing ? (
                    <p className="text-xs text-ink-secondary">
                      Save your listing draft first to upload PG photographs.
                    </p>
                  ) : (
                    <>
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-subtle/40 p-3 text-xs font-medium text-ink-primary hover:border-brand-500">
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {uploadingPhoto ? t('common.loading') : 'Upload PG Photo (PNG/JPEG/WebP)'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          multiple
                          className="sr-only"
                          disabled={uploadingPhoto}
                          onChange={(e) => void handlePhotoUpload(e.target.files)}
                        />
                      </label>

                      <div className="grid gap-3">
                        {activeListing.photos.map((photo) => (
                          <div
                            key={photo.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-line-subtle p-2 text-xs"
                          >
                            <span className="truncate font-medium text-ink-primary">
                              {photo.fileName} {photo.isCover ? '(Cover)' : ''}
                            </span>
                            <button
                              type="button"
                              aria-label="Delete photo"
                              onClick={() => void handleDeletePhoto(photo.id)}
                              className="rounded-lg p-1 text-red-600 hover:bg-red-50 dark:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {activeListing && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t('marketplace.detail.availabilityTitle')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t('marketplace.detail.totalBeds')}</span>
                      <span className="font-bold">{activeListing.totalBeds}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t('marketplace.detail.occupiedBeds')}</span>
                      <span className="font-bold">{activeListing.occupiedBeds}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {t('marketplace.detail.availableBeds')}
                      </span>
                      <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                        {activeListing.availableBeds}
                      </span>
                    </div>
                    <p className="pt-2 text-xs text-ink-muted break-all">
                      Public URL: /pg/{activeListing.fullSlug}
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}

        {!loading && !errorMsg && tab === 'analytics' && analytics && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">Published PGs</p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.publishedListings}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Public Page Views
                  </p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.totalViews}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Enquiries Received
                  </p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.totalEnquiries}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-ink-muted">Conversion Rate</p>
                  <p className="mt-1 text-2xl font-extrabold">{analytics.conversionRatePct}%</p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Listing Performance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {analytics.topListings.map((tl) => (
                  <div
                    key={tl.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-subtle p-3.5 text-sm"
                  >
                    <div>
                      <p className="font-bold text-ink-primary">{tl.title}</p>
                      <p className="text-xs text-ink-muted">
                        /pg/{tl.fullSlug} • {tl.availableBeds} beds available
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                      <Badge variant={listingStatusBadge(tl.status)}>
                        {t(`marketplace.owner.status.${tl.status}`)}
                      </Badge>
                      <span>{tl.viewCount} views</span>
                      <span>{tl.enquiryCount} enquiries</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {!loading && !errorMsg && tab === 'referrals' && canRefer && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('referrals.title')}</CardTitle>
                <CardDescription>{t('referrals.subtitle')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4 dark:border-brand-700/40 dark:bg-brand-950/30">
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Your Owner Referral Code
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-brand-700 dark:text-brand-300">
                    {referralCode}
                  </p>
                </div>

                <form onSubmit={(e) => void handleCreateReferral(e)} className="space-y-3">
                  <Input
                    label="PG Owner Name"
                    value={refName}
                    onChange={(e) => setRefName(e.target.value)}
                    required
                  />
                  <Input
                    label={t('enquiries.form.email')}
                    type="email"
                    value={refEmail}
                    onChange={(e) => setRefEmail(e.target.value)}
                    placeholder="fellow.owner@gmail.com"
                    required
                  />
                  <Input
                    label={t('enquiries.form.phone')}
                    value={refPhone}
                    onChange={(e) => setRefPhone(e.target.value)}
                  />
                  <Button type="submit" variant="primary" loading={sendingRef}>
                    {t('referrals.inviteBtn')}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Invited Owners ({referrals.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {referrals.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-line-subtle p-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">{r.referredName}</p>
                      <p className="text-xs text-ink-muted">{r.referredEmail}</p>
                    </div>
                    <Badge variant={r.status === 'listing_published' ? 'success' : 'brand'}>
                      {r.status}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
