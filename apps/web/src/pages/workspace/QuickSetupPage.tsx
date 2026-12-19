import { ApiClientError } from '@roomorah/api-client';
import type { FoodAvailability, RoomType } from '@roomorah/shared-types';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Home,
  ImagePlus,
  IndianRupee,
  MapPin,
  Phone,
  SkipForward,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const TOTAL_STEPS = 8;

export function QuickSetupPage() {
  const { user, activeWorkspace, restoreSession } = useAuth();
  const { t, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Track created entity IDs across steps
  const [hasBusinessProfile, setHasBusinessProfile] = useState(false);
  const [propertyId, setPropertyId] = useState<string | null>(null);

  // Step 1: PG Name
  const [pgName, setPgName] = useState('');
  const [displayName, setDisplayName] = useState('');

  // Step 2: Address & Location
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');

  // Step 3: Contact Number & Email
  const [contactPerson, setContactPerson] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  // Step 4: Photos & Facilities
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUploaded, setLogoUploaded] = useState(false);
  const [foodAvailable, setFoodAvailable] = useState<FoodAvailability>('available');
  const [wifiAvailable, setWifiAvailable] = useState(true);
  const [laundryAvailable, setLaundryAvailable] = useState(false);
  const [parkingAvailable, setParkingAvailable] = useState(false);

  // Step 5: Room Types & Beds
  const [roomNumber, setRoomNumber] = useState('101');
  const [roomType, setRoomType] = useState<RoomType>('double');
  const [bedCount, setBedCount] = useState(2);
  const [roomCreated, setRoomCreated] = useState(false);

  // Step 6: Monthly Rent
  const [monthlyRent, setMonthlyRent] = useState('8500');
  const [depositAmount, setDepositAmount] = useState('10000');
  const [rentDueDay, setRentDueDay] = useState(5);

  // Step 7: First Tenant
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [tenantEmail, setTenantEmail] = useState('');
  const [tenantAdded, setTenantAdded] = useState(false);

  useEffect(() => {
    let active = true;
    const loadExisting = async () => {
      try {
        const [onboardingRes, propsRes, prefsRes] = await Promise.all([
          apiClient.getOnboarding().catch(() => null),
          apiClient.listProperties().catch(() => null),
          apiClient.getOrganizationPreferences().catch(() => null),
        ]);

        if (!active) return;
        const bp = onboardingRes?.data.businessProfile;
        const existingProp = propsRes?.data.properties[0];
        const prefs = prefsRes?.data.preferences;
        setHasBusinessProfile(Boolean(bp));

        setPgName(
          bp?.businessName ??
            existingProp?.propertyName ??
            activeWorkspace?.organization.name ??
            '',
        );
        setDisplayName(
          bp?.displayName ?? bp?.businessName ?? activeWorkspace?.organization.name ?? '',
        );
        setAddressLine1(bp?.addressLine1 ?? existingProp?.addressLine1 ?? '');
        setCity(bp?.city ?? existingProp?.city ?? '');
        setDistrict(bp?.district ?? existingProp?.district ?? bp?.city ?? '');
        setStateName(bp?.state ?? existingProp?.state ?? '');
        setPostalCode(bp?.postalCode ?? existingProp?.postalCode ?? '');
        setContactPerson(bp?.primaryContactName ?? user?.fullName ?? '');
        setContactPhone(bp?.contactPhone ?? user?.phoneNumber ?? '');
        setContactEmail(bp?.contactEmail ?? user?.email ?? '');
        setLogoUploaded(Boolean(bp?.hasLogo));

        if (existingProp) {
          setPropertyId(existingProp.id);
        }
        if (prefs) {
          setDepositAmount(String(prefs.defaultSecurityDeposit ?? '10000'));
          setRentDueDay(prefs.rentDueDay ?? 5);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadExisting();
    return () => {
      active = false;
    };
  }, [activeWorkspace?.organization.name, user?.email, user?.fullName, user?.phoneNumber]);

  const ensureBusinessProfileAndProperty = async (): Promise<string | null> => {
    const cleanName = pgName.trim() || activeWorkspace?.organization.name || 'My PG Home';
    const cleanDisplay = displayName.trim() || cleanName;
    const cleanCity = city.trim() || 'Bengaluru';
    const cleanDistrict = district.trim() || cleanCity;
    const cleanState = stateName.trim() || 'Karnataka';
    const cleanPin = postalCode.trim() || '560001';
    const cleanAddr = addressLine1.trim() || `${cleanCity} Main Road`;
    const cleanPerson = contactPerson.trim() || user?.fullName || 'Owner';
    const cleanPhone = contactPhone.trim() || user?.phoneNumber || '9840012345';
    const cleanEmail = contactEmail.trim() || user?.email || 'owner@roomorah.in';

    const bpInput = {
      businessName: cleanName,
      displayName: cleanDisplay,
      businessType: 'pg_accommodation' as const,
      primaryContactName: cleanPerson,
      contactEmail: cleanEmail,
      contactPhone: cleanPhone,
      addressLine1: cleanAddr,
      city: cleanCity,
      district: cleanDistrict,
      state: cleanState,
      postalCode: cleanPin,
      country: 'India',
    };

    if (hasBusinessProfile) {
      await apiClient.updateBusinessProfile(bpInput);
    } else {
      await apiClient.createBusinessProfile(bpInput);
      setHasBusinessProfile(true);
    }

    if (propertyId) return propertyId;

    const codePrefix =
      cleanName
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 5)
        .toUpperCase() || 'PG';

    const createdProp = await apiClient.createProperty({
      propertyName: cleanName,
      propertyCode: `${codePrefix}01`,
      propertyType: 'pg_accommodation',
      contactPerson: cleanPerson,
      contactPhone: cleanPhone,
      email: cleanEmail,
      addressLine1: cleanAddr,
      city: cleanCity,
      district: cleanDistrict,
      state: cleanState,
      postalCode: cleanPin,
      country: 'India',
      accommodationType: 'not_specified',
    });
    const nextPropId = createdProp.data.property.id;
    setPropertyId(nextPropId);
    return nextPropId;
  };

  const handleSaveStep = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      if (step === 1) {
        if (pgName.trim().length < 2) {
          setErrorMsg(t('validation.organizationNameMin'));
          return;
        }
        if (!displayName.trim()) {
          setDisplayName(pgName.trim());
        }
      } else if (step === 2) {
        if (addressLine1.trim().length < 3) {
          setErrorMsg(t('validation.addressMin'));
          return;
        }
        if (city.trim().length < 2) {
          setErrorMsg(t('validation.cityMin'));
          return;
        }
        if (stateName.trim().length < 2) {
          setErrorMsg(t('validation.stateMin'));
          return;
        }
      } else if (step === 3) {
        if (contactPhone.trim().length < 10) {
          setErrorMsg(t('validation.phoneInvalid'));
          return;
        }
        await ensureBusinessProfileAndProperty();
      } else if (step === 4) {
        const pid = await ensureBusinessProfileAndProperty();
        if (logoFile) {
          const fd = new FormData();
          fd.append('file', logoFile);
          await apiClient.uploadBusinessLogo(fd);
          setLogoUploaded(true);
        }
        if (pid) {
          await apiClient.upsertPropertySettings(pid, {
            checkInPolicy: '12:00 PM',
            checkOutPolicy: '11:00 AM',
            receptionPhone: contactPhone.trim() || null,
            foodAvailable,
            wifiAvailable,
            laundryAvailable,
            parkingAvailable,
          });
        }
      } else if (step === 5) {
        // Defer room creation cleanly after rent amount or create default building/floor/room now
        const pid = await ensureBusinessProfileAndProperty();
        if (pid && roomNumber.trim() && !roomCreated) {
          const buildingsRes = await apiClient.listBuildings({ propertyId: pid });
          let bId = buildingsRes.data.buildings[0]?.id;
          if (!bId) {
            const b = await apiClient.createBuilding({
              propertyId: pid,
              buildingName: 'Main Block',
              buildingCode: 'BLK1',
            });
            bId = b.data.building.id;
          }
          const floorsRes = await apiClient.listFloors({ buildingId: bId });
          let fId = floorsRes.data.floors[0]?.id;
          if (!fId) {
            const fl = await apiClient.createFloor({
              propertyId: pid,
              buildingId: bId,
              floorNumber: 1,
              floorName: 'Floor 1',
            });
            fId = fl.data.floor.id;
          }
          await apiClient.createRoom({
            propertyId: pid,
            buildingId: bId,
            floorId: fId,
            roomNumber: roomNumber.trim().toUpperCase(),
            roomType,
            maxCapacity: Math.max(1, bedCount),
            initialBedsCount: Math.max(1, bedCount),
            monthlyRent: monthlyRent || '8500',
            securityDeposit: depositAmount || null,
            amenities: wifiAvailable ? ['Wi-Fi'] : [],
          });
          setRoomCreated(true);
        }
      } else if (step === 6) {
        await apiClient.upsertOrganizationPreferences({
          defaultCurrency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay,
          gracePeriodDays: 3,
          lateFeeType: 'none',
          lateFeeValue: '0',
          defaultSecurityDeposit: depositAmount || '10000',
          paymentRemindersEnabled: true,
          receiptDisplayName: displayName.trim() || pgName.trim() || 'Roomorah PG',
        });
      } else if (step === 7) {
        if (tenantName.trim().length >= 2 && tenantPhone.trim().length >= 10 && !tenantAdded) {
          const pid = await ensureBusinessProfileAndProperty();
          await apiClient.createTenant({
            propertyId: pid,
            fullName: tenantName.trim(),
            phoneNumber: tenantPhone.trim(),
            email: tenantEmail.trim() || null,
          });
          setTenantAdded(true);
        }
      } else if (step === 8) {
        await apiClient.completeOnboarding();
        await restoreSession().catch(() => undefined);
        pushToast({ type: 'success', title: t('onboarding.completedToast') });
        navigate(localizedPath('/app'), { replace: true });
        return;
      }

      if (step < TOTAL_STEPS) {
        pushToast({ type: 'success', title: t('quickSetup.savedStep') });
        setStep((prev) => prev + 1);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setSaving(false);
    }
  };

  const stepIcons = [
    Building2,
    MapPin,
    Phone,
    ImagePlus,
    Home,
    IndianRupee,
    UserPlus,
    CheckCircle2,
  ] as const;

  const CurrentIcon = stepIcons[step - 1] ?? Sparkles;
  const isOptionalStep = step >= 4 && step <= 7;

  return (
    <>
      <SeoHead
        title={`${t('quickSetup.title')} — Roomorah`}
        description={t('quickSetup.subtitle')}
        basePath="/app/quick-setup"
        noindex
      />

      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-line-subtle bg-surface-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="brand">
              {t('quickSetup.stepOf', { current: step, total: TOTAL_STEPS })}
            </Badge>
            <div className="flex gap-1.5">
              {Array.from({ length: TOTAL_STEPS }).map((_, idx) => {
                const s = idx + 1;
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={`Step ${s}`}
                    onClick={() => setStep(s)}
                    className={`h-2.5 w-6 rounded-full transition-colors ${
                      s === step ? 'bg-brand-600' : s < step ? 'bg-emerald-500' : 'bg-line-strong'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
            {t('quickSetup.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('quickSetup.subtitle')}</p>
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <Card elevated>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
                  <CurrentIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle>
                    {t(`quickSetup.step${step}.title` as Parameters<typeof t>[0])}
                  </CardTitle>
                  <CardDescription>
                    {t(`quickSetup.step${step}.desc` as Parameters<typeof t>[0])}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {errorMsg && <ErrorState title={t('quickSetup.title')} description={errorMsg} />}

              {step === 1 && (
                <div className="space-y-4">
                  <Input
                    label={t('quickSetup.pgNameLabel')}
                    value={pgName}
                    onChange={(e) => setPgName(e.target.value)}
                    placeholder="Sri Lakshmi Ladies & Gents PG"
                    required
                  />
                  <Input
                    label={t('business.displayName')}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Sri Lakshmi PG Homes"
                  />
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <Input
                    label={t('quickSetup.addressLabel')}
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder="42, 4th Cross, BTM Layout Stage 2"
                    required
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label={t('quickSetup.cityLabel')}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Bengaluru"
                      required
                    />
                    <Input
                      label={t('quickSetup.stateLabel')}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Karnataka"
                      required
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label={t('business.district')}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Bengaluru Urban"
                    />
                    <Input
                      label={t('quickSetup.postalCodeLabel')}
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="560076"
                    />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <Input
                    label={t('business.primaryContact')}
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Ramesh Kumar"
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label={t('quickSetup.phoneLabel')}
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="9840012345"
                      required
                    />
                    <Input
                      label={t('quickSetup.emailLabel')}
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="owner@gmail.com"
                    />
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-ink-primary">
                      {t('business.logoTitle')} ({t('common.optional')})
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-sm text-ink-secondary file:mr-4 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-brand-700"
                    />
                    {logoUploaded && (
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        {t('business.logoUploadedToast')}
                      </p>
                    )}
                  </div>

                  <Select
                    label={t('propSettings.foodAvailability')}
                    value={foodAvailable}
                    onChange={(e) => setFoodAvailable(e.target.value as FoodAvailability)}
                    options={[
                      { value: 'available', label: t('propSettings.food.available') },
                      {
                        value: 'not_available',
                        label: t('propSettings.food.not_available'),
                      },
                      { value: 'optional', label: t('propSettings.food.optional') },
                    ]}
                  />

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex items-center gap-2 rounded-xl border border-line-subtle p-3 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wifiAvailable}
                        onChange={(e) => setWifiAvailable(e.target.checked)}
                      />
                      <span>{t('propSettings.wifi')}</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-xl border border-line-subtle p-3 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={laundryAvailable}
                        onChange={(e) => setLaundryAvailable(e.target.checked)}
                      />
                      <span>{t('propSettings.laundry')}</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-xl border border-line-subtle p-3 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={parkingAvailable}
                        onChange={(e) => setParkingAvailable(e.target.checked)}
                      />
                      <span>{t('propSettings.parking')}</span>
                    </label>
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label={t('quickSetup.roomNumberLabel')}
                    value={roomNumber}
                    onChange={(e) => setRoomNumber(e.target.value)}
                    placeholder="101"
                  />
                  <Select
                    label={t('rooms.filters.allTypes')}
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as RoomType)}
                    options={[
                      { value: 'single', label: 'Single' },
                      { value: 'double', label: 'Double Sharing' },
                      { value: 'triple', label: 'Triple Sharing' },
                      { value: 'dormitory', label: 'Dormitory' },
                    ]}
                  />
                  <Input
                    label={t('quickSetup.bedCountLabel')}
                    type="number"
                    min={1}
                    max={20}
                    value={String(bedCount)}
                    onChange={(e) => setBedCount(Number(e.target.value) || 1)}
                  />
                </div>
              )}

              {step === 6 && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label={t('quickSetup.monthlyRentLabel')}
                    type="number"
                    min={0}
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(e.target.value)}
                  />
                  <Input
                    label={t('quickSetup.depositLabel')}
                    type="number"
                    min={0}
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                  />
                  <Input
                    label={t('quickSetup.dueDayLabel')}
                    type="number"
                    min={1}
                    max={28}
                    value={String(rentDueDay)}
                    onChange={(e) => setRentDueDay(Number(e.target.value) || 5)}
                  />
                </div>
              )}

              {step === 7 && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label={t('quickSetup.tenantNameLabel')}
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="Karthik Raja"
                  />
                  <Input
                    label={t('quickSetup.tenantPhoneLabel')}
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    placeholder="9840098400"
                  />
                  <Input
                    label={t('quickSetup.emailLabel')}
                    type="email"
                    value={tenantEmail}
                    onChange={(e) => setTenantEmail(e.target.value)}
                    placeholder="karthik@gmail.com"
                  />
                </div>
              )}

              {step === 8 && (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-700/50 dark:bg-emerald-950/20">
                  <p className="text-sm font-semibold text-ink-primary">
                    {pgName || 'Roomorah PG'}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {[addressLine1, city, stateName, postalCode].filter(Boolean).join(', ') || '—'}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {contactPerson} • {contactPhone}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    Room {roomNumber} ({bedCount} beds) • INR {monthlyRent}/month
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={step === 1 || saving}
                  onClick={() => {
                    setErrorMsg(null);
                    setStep((prev) => Math.max(1, prev - 1));
                  }}
                  leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                >
                  {t('common.back')}
                </Button>

                <div className="flex flex-wrap gap-2">
                  {isOptionalStep && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => {
                        setErrorMsg(null);
                        setStep((prev) => prev + 1);
                      }}
                      leftIcon={<SkipForward className="h-4 w-4" aria-hidden="true" />}
                    >
                      {t('common.skipStep')}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="primary"
                    loading={saving}
                    data-testid="quick-setup-next-btn"
                    onClick={() => void handleSaveStep()}
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  >
                    {step === TOTAL_STEPS
                      ? t('quickSetup.finishButton')
                      : t('quickSetup.saveContinue')}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
