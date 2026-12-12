import { ApiClientError } from '@roomorah/api-client';
import type {
  AvailabilityBedSlot,
  BuildingData,
  FloorData,
  PropertyData,
  RoomData,
  TenantData,
} from '@roomorah/shared-types';
import { ArrowLeft, ArrowRight, BedDouble, CheckCircle2, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { SeoHead } from '../../seo/SeoHead';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';

function getTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function AllocationWizardPage() {
  const { t, formatCurrency, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [buildings, setBuildings] = useState<readonly BuildingData[]>([]);
  const [floors, setFloors] = useState<readonly FloorData[]>([]);
  const [rooms, setRooms] = useState<readonly RoomData[]>([]);
  const [bedSlots, setBedSlots] = useState<readonly AvailabilityBedSlot[]>([]);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);

  const [propertyId, setPropertyId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [bedId, setBedId] = useState(searchParams.get('bedId') ?? '');
  const [tenantId, setTenantId] = useState(searchParams.get('tenantId') ?? '');
  const [tenantSearch, setTenantSearch] = useState('');

  const [startDate, setStartDate] = useState(getTodayIso());
  const [expectedEndDate, setExpectedEndDate] = useState('');
  const [agreedMonthlyRent, setAgreedMonthlyRent] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('0.00');
  const [initialStatus, setInitialStatus] = useState<'confirmed' | 'reserved'>('confirmed');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const [propsRes, availRes, tenantsRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.getAvailabilityOverview(),
        apiClient.listTenants({ status: 'active', limit: 50 }),
      ]);
      setProperties(propsRes.data.properties);
      setBedSlots(availRes.data.beds);
      setTenants(tenantsRes.data.items.filter((item) => !item.currentAllocation));

      const preselectedBed = availRes.data.beds.find((b) => b.bedId === bedId);
      if (preselectedBed) {
        setPropertyId(preselectedBed.propertyId);
        setRoomId(preselectedBed.roomId);
        setAgreedMonthlyRent(preselectedBed.monthlyRent);
        setSecurityDeposit(preselectedBed.securityDeposit ?? '0.00');
      } else if (propsRes.data.properties[0]) {
        setPropertyId(propsRes.data.properties[0].id);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [bedId, t]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (!propertyId) {
      setBuildings([]);
      setRooms([]);
      return;
    }
    void Promise.all([
      apiClient.listBuildings({ propertyId }),
      apiClient.listRooms({ propertyId, limit: 50 }),
    ]).then(([bRes, rRes]) => {
      setBuildings(bRes.data.buildings);
      setRooms(rRes.data.items);
    });
  }, [propertyId]);

  useEffect(() => {
    if (!buildingId) {
      setFloors([]);
      return;
    }
    void apiClient.listFloors({ propertyId, buildingId }).then((res) => {
      setFloors(res.data.floors);
    });
  }, [propertyId, buildingId]);

  const filteredRooms = useMemo(
    () =>
      rooms.filter(
        (r) =>
          (!buildingId || r.buildingId === buildingId) &&
          (!floorId || r.floorId === floorId) &&
          r.status === 'active',
      ),
    [rooms, buildingId, floorId],
  );

  const visibleBeds = useMemo(
    () =>
      bedSlots.filter(
        (b) => (!propertyId || b.propertyId === propertyId) && (!roomId || b.roomId === roomId),
      ),
    [bedSlots, propertyId, roomId],
  );

  const availableBedsCount = useMemo(
    () => visibleBeds.filter((b) => b.currentStatus === 'available').length,
    [visibleBeds],
  );

  const filteredTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter(
      (ten) =>
        ten.fullName.toLowerCase().includes(q) ||
        ten.tenantCode.toLowerCase().includes(q) ||
        ten.phoneNumber.includes(q),
    );
  }, [tenants, tenantSearch]);

  const selectedBed = bedSlots.find((b) => b.bedId === bedId) ?? null;
  const selectedTenant = tenants.find((item) => item.id === tenantId) ?? null;

  const handleSelectBed = (slot: AvailabilityBedSlot) => {
    if (slot.currentStatus !== 'available') return;
    setBedId(slot.bedId);
    setAgreedMonthlyRent(slot.monthlyRent);
    setSecurityDeposit(slot.securityDeposit ?? '0.00');
  };

  const handleConfirm = async () => {
    if (!bedId || !tenantId || !startDate || !agreedMonthlyRent) {
      setErrorMsg(t('validation.bedIdInvalid'));
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.createAllocation({
        tenantId,
        bedId,
        startDate,
        expectedEndDate: expectedEndDate || null,
        agreedMonthlyRent,
        securityDeposit: securityDeposit || '0.00',
        initialStatus,
        specialInstructions: specialInstructions || null,
      });
      pushToast({ type: 'success', title: t('allocations.createdToast') });
      navigate(localizedPath(`/app/allocations/${res.data.allocation.id}`));
    } catch (error) {
      const msg = error instanceof ApiClientError ? error.message : t('common.offlineDescription');
      setErrorMsg(msg);
      pushToast({ type: 'error', title: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('allocations.wizard.title')} | Roomorah`}
        description={t('allocations.subtitle')}
        basePath="/app/allocations/new"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to={localizedPath('/app/allocations')}
              className={buttonClassName({ variant: 'ghost', size: 'sm' })}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('allocations.title')}</span>
            </Link>
            <h1 className="text-2xl font-extrabold text-ink-primary">
              {t('allocations.wizard.title')}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {([1, 2, 3, 4] as const).map((num) => (
              <Badge
                key={num}
                variant={step === num ? 'brand' : step > num ? 'success' : 'neutral'}
              >
                {t(`allocations.wizard.step${num}`)}
              </Badge>
            ))}
          </div>
        </div>

        {loading && <Skeleton className="h-72 w-full" />}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-danger-500/40 bg-danger-500/10 px-4 py-3 text-sm text-danger-600 dark:text-danger-400"
          >
            {errorMsg}
          </div>
        )}

        {!loading && step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>{t('allocations.wizard.step1')}</CardTitle>
              <CardDescription>{t('allocations.wizard.selectBed')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Select
                  label={t('allocations.wizard.selectProperty')}
                  value={propertyId}
                  onChange={(e) => {
                    setPropertyId(e.target.value);
                    setBuildingId('');
                    setFloorId('');
                    setRoomId('');
                    setBedId('');
                  }}
                  options={[
                    { value: '', label: t('dashboard.topNav.allProperties') },
                    ...properties.map((p) => ({
                      value: p.id,
                      label: `${p.propertyName} (${p.propertyCode})`,
                    })),
                  ]}
                />
                <Select
                  label={t('allocations.wizard.selectBuilding')}
                  value={buildingId}
                  onChange={(e) => {
                    setBuildingId(e.target.value);
                    setFloorId('');
                    setRoomId('');
                  }}
                  options={[
                    { value: '', label: t('common.all') },
                    ...buildings.map((b) => ({
                      value: b.id,
                      label: `${b.buildingName} (${b.buildingCode})`,
                    })),
                  ]}
                />
                <Select
                  label={t('allocations.wizard.selectFloor')}
                  value={floorId}
                  onChange={(e) => {
                    setFloorId(e.target.value);
                    setRoomId('');
                  }}
                  options={[
                    { value: '', label: t('common.all') },
                    ...floors.map((f) => ({
                      value: f.id,
                      label: `${f.floorName} (${f.floorNumber})`,
                    })),
                  ]}
                />
                <Select
                  label={t('allocations.wizard.selectRoom')}
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  options={[
                    { value: '', label: t('common.all') },
                    ...filteredRooms.map((r) => ({
                      value: r.id,
                      label: `${r.roomNumber} · ${r.roomType}`,
                    })),
                  ]}
                />
              </div>

              {visibleBeds.length === 0 || availableBedsCount === 0 ? (
                <EmptyState
                  icon={<BedDouble className="h-7 w-7" />}
                  title={t('allocations.wizard.noAvailableBeds')}
                  description={t('allocations.subtitle')}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleBeds.map((slot) => {
                    const isAvailable = slot.currentStatus === 'available';
                    const isSelected = bedId === slot.bedId;
                    return (
                      <button
                        key={slot.bedId}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => handleSelectBed(slot)}
                        className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                          isSelected
                            ? 'border-brand-600 bg-brand-50/70 ring-2 ring-brand-500/30 dark:bg-brand-950/30'
                            : isAvailable
                              ? 'border-line-subtle bg-surface-card hover:border-brand-400'
                              : 'cursor-not-allowed border-line-subtle bg-surface-subtle/60 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-ink-primary">
                              {slot.roomNumber} · {slot.bedLabel}
                            </p>
                            <p className="text-xs text-ink-secondary">
                              {slot.propertyName} · {slot.buildingName} · {slot.floorName}
                            </p>
                          </div>
                          <Badge
                            variant={
                              slot.currentStatus === 'available'
                                ? 'success'
                                : slot.currentStatus === 'occupied'
                                  ? 'brand'
                                  : 'warning'
                            }
                          >
                            {t(`beds.status.${slot.currentStatus}` as const)}
                          </Badge>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-xs">
                          <span className="font-mono text-ink-muted">{slot.bedCode}</span>
                          <span className="font-semibold text-ink-primary">
                            {formatCurrency(Number(slot.monthlyRent))}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end">
                <Button type="button" disabled={!bedId} onClick={() => setStep(2)}>
                  <span>{t('common.next')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>{t('allocations.wizard.step2')}</CardTitle>
              <CardDescription>{t('allocations.wizard.selectTenant')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                label={t('common.search')}
                value={tenantSearch}
                onChange={(e) => setTenantSearch(e.target.value)}
                placeholder={t('tenants.filters.searchPlaceholder')}
              />

              {filteredTenants.length === 0 ? (
                <EmptyState
                  icon={<UserCheck className="h-7 w-7" />}
                  title={t('allocations.wizard.noEligibleTenants')}
                  description={t('tenants.subtitle')}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredTenants.map((tenant) => {
                    const isSelected = tenantId === tenant.id;
                    return (
                      <button
                        key={tenant.id}
                        type="button"
                        onClick={() => setTenantId(tenant.id)}
                        className={`rounded-2xl border p-4 text-left transition ${
                          isSelected
                            ? 'border-brand-600 bg-brand-50/70 ring-2 ring-brand-500/30 dark:bg-brand-950/30'
                            : 'border-line-subtle bg-surface-card hover:border-brand-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-ink-primary">{tenant.fullName}</p>
                            <p className="font-mono text-xs text-ink-muted">{tenant.tenantCode}</p>
                          </div>
                          <Badge variant="success">
                            {t(`tenants.status.${tenant.status}` as const)}
                          </Badge>
                        </div>
                        <p className="mt-2 text-xs text-ink-secondary">
                          {tenant.phoneNumber}{' '}
                          {tenant.propertyName ? `· ${tenant.propertyName}` : ''}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t('common.previous')}</span>
                </Button>
                <Button type="button" disabled={!tenantId} onClick={() => setStep(3)}>
                  <span>{t('common.next')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle>{t('allocations.wizard.step3')}</CardTitle>
              <CardDescription>{t('allocations.wizard.depositNote')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  type="date"
                  label={t('allocations.wizard.startDate')}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
                <Input
                  type="date"
                  label={t('allocations.wizard.expectedEndDate')}
                  value={expectedEndDate}
                  onChange={(e) => setExpectedEndDate(e.target.value)}
                />
                <Input
                  label={t('allocations.wizard.agreedMonthlyRent')}
                  value={agreedMonthlyRent}
                  onChange={(e) => setAgreedMonthlyRent(e.target.value)}
                  required
                />
                <Input
                  label={t('allocations.wizard.securityDeposit')}
                  value={securityDeposit}
                  onChange={(e) => setSecurityDeposit(e.target.value)}
                />
                <Select
                  label={t('allocations.wizard.initialStatus')}
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as 'confirmed' | 'reserved')}
                  options={[
                    { value: 'confirmed', label: t('allocations.status.confirmed') },
                    { value: 'reserved', label: t('allocations.status.reserved') },
                  ]}
                />
              </div>

              <Textarea
                label={t('allocations.wizard.specialInstructions')}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                rows={3}
              />

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t('common.previous')}</span>
                </Button>
                <Button type="button" onClick={() => setStep(4)}>
                  <span>{t('common.next')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && step === 4 && (
          <Card>
            <CardHeader>
              <CardTitle>{t('allocations.wizard.reviewSummary')}</CardTitle>
              <CardDescription>{t('allocations.wizard.depositNote')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 rounded-2xl border border-line-subtle bg-surface-subtle/50 p-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-ink-muted">
                    {t('allocations.wizard.selectBed')}
                  </p>
                  <p className="mt-1 text-sm font-bold text-ink-primary">
                    {selectedBed
                      ? `${selectedBed.propertyName} · ${selectedBed.roomNumber} · ${selectedBed.bedLabel}`
                      : '—'}
                  </p>
                  <p className="font-mono text-xs text-ink-secondary">{selectedBed?.bedCode}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink-muted">
                    {t('allocations.wizard.selectTenant')}
                  </p>
                  <p className="mt-1 text-sm font-bold text-ink-primary">
                    {selectedTenant?.fullName ?? '—'}
                  </p>
                  <p className="font-mono text-xs text-ink-secondary">
                    {selectedTenant?.tenantCode}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink-muted">
                    {t('allocations.wizard.startDate')}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink-primary">
                    {startDate} {expectedEndDate ? `-> ${expectedEndDate}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink-muted">
                    {t('allocations.wizard.agreedMonthlyRent')}
                  </p>
                  <p className="mt-1 text-sm font-bold text-brand-600 dark:text-brand-400">
                    {formatCurrency(Number(agreedMonthlyRent || 0))} / mo · Deposit{' '}
                    {formatCurrency(Number(securityDeposit || 0))}
                  </p>
                </div>
              </div>

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(3)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t('common.previous')}</span>
                </Button>
                <Button type="button" loading={submitting} onClick={() => void handleConfirm()}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t('allocations.wizard.confirmBtn')}</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
