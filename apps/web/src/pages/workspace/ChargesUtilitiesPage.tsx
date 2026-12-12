import type {
  AdditionalChargeCategoryData,
  AdditionalChargeData,
  ChargeRecurrence,
  ChargeScope,
  PropertyData,
  RoomData,
  TenantData,
  UtilityAllocationMethod,
  UtilityMeterData,
  UtilityReadingData,
  UtilityType,
} from '@roomorah/shared-types';
import { ArrowLeft, Plus, Trash2, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

function currentPeriodKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 7);
}

function todayIso(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function ChargesUtilitiesPage() {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { selectedPropertyId } = useWorkspaceFilter();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [rooms, setRooms] = useState<readonly RoomData[]>([]);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);
  const [categories, setCategories] = useState<readonly AdditionalChargeCategoryData[]>([]);
  const [charges, setCharges] = useState<readonly AdditionalChargeData[]>([]);
  const [meters, setMeters] = useState<readonly UtilityMeterData[]>([]);
  const [readings, setReadings] = useState<readonly UtilityReadingData[]>([]);

  // Charge Modal
  const [chargeOpen, setChargeOpen] = useState(false);
  const [chgPropId, setChgPropId] = useState(selectedPropertyId || '');
  const [chgCatKey, setChgCatKey] = useState('food');
  const [chgDesc, setChgDesc] = useState('');
  const [chgScope, setChgScope] = useState<ChargeScope>('per_tenant');
  const [chgRecurrence, setChgRecurrence] = useState<ChargeRecurrence>('one_time');
  const [chgAmount, setChgAmount] = useState('');
  const [chgPeriodKey, setChgPeriodKey] = useState(currentPeriodKey);
  const [chgTenantId, setChgTenantId] = useState('');
  const [chgAutoInclude, setChgAutoInclude] = useState(true);

  // Meter Modal
  const [meterOpen, setMeterOpen] = useState(false);
  const [meterPropId, setMeterPropId] = useState(selectedPropertyId || '');
  const [meterRoomId, setMeterRoomId] = useState('');
  const [meterNum, setMeterNum] = useState('');
  const [meterName, setMeterName] = useState('');
  const [meterType, setMeterType] = useState<UtilityType>('electricity');
  const [meterSplit, setMeterSplit] = useState<UtilityAllocationMethod>('per_bed');
  const [meterRate, setMeterRate] = useState('8.50');

  // Reading Modal
  const [readingOpen, setReadingOpen] = useState(false);
  const [readingMeterId, setReadingMeterId] = useState('');
  const [readingPeriod, setReadingPeriod] = useState(currentPeriodKey);
  const [readingDate, setReadingDate] = useState(todayIso);
  const [prevReading, setPrevReading] = useState('');
  const [currReading, setCurrReading] = useState('');
  const [isCorrection, setIsCorrection] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');

  const canManage = hasPermission('billing.charges.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [propRes, roomRes, tenRes, chgRes, readRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listRooms({ propertyId: selectedPropertyId || undefined, limit: 100 }),
        apiClient.listTenants({ status: 'active', limit: 100 }),
        apiClient.listAdditionalCharges({ propertyId: selectedPropertyId || undefined }),
        apiClient.listUtilityReadings({ propertyId: selectedPropertyId || undefined }),
      ]);

      setProperties(propRes.data.properties);
      setRooms(roomRes.data.items);
      setTenants(tenRes.data.items);
      setCategories(chgRes.data.categories);
      setCharges(chgRes.data.charges);
      setMeters(readRes.data.meters);
      setReadings(readRes.data.readings);
      if (!chgPropId && propRes.data.properties[0]) setChgPropId(propRes.data.properties[0].id);
      if (!meterPropId && propRes.data.properties[0]) setMeterPropId(propRes.data.properties[0].id);
      if (!readingMeterId && readRes.data.meters[0]) {
        setReadingMeterId(readRes.data.meters[0].id);
        setPrevReading(readRes.data.meters[0].latestReading ?? '0.00');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [chgPropId, meterPropId, readingMeterId, selectedPropertyId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiClient.createAdditionalCharge({
        propertyId: chgPropId || null,
        categoryKey: chgCatKey,
        description: chgDesc,
        chargeScope: chgScope,
        recurrence: chgRecurrence,
        amount: chgAmount,
        billingPeriodKey: chgPeriodKey,
        tenantId: chgTenantId || null,
        includeInMonthlyInvoice: chgAutoInclude,
      });
      pushToast({ type: 'success', title: t('billing.charges.createdToast') });
      setChargeOpen(false);
      setChgDesc('');
      setChgAmount('');
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCharge = async (chargeId: string) => {
    try {
      await apiClient.deleteAdditionalCharge(chargeId);
      pushToast({ type: 'success', title: t('billing.charges.deletedToast') });
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    }
  };

  const handleCreateMeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meterPropId) return;
    setSubmitting(true);
    try {
      await apiClient.createUtilityMeter({
        propertyId: meterPropId,
        roomId: meterRoomId || null,
        meterNumber: meterNum,
        meterName,
        utilityType: meterType,
        allocationMethod: meterSplit,
        unitRate: meterRate,
      });
      pushToast({ type: 'success', title: t('utilities.meterCreatedToast') });
      setMeterOpen(false);
      setMeterNum('');
      setMeterName('');
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readingMeterId) return;
    setSubmitting(true);
    try {
      await apiClient.createUtilityReading({
        meterId: readingMeterId,
        billingPeriodKey: readingPeriod,
        readingDate,
        previousReading: prevReading || undefined,
        currentReading: currReading,
        isCorrection,
        correctionReason: isCorrection ? correctionReason : null,
      });
      pushToast({ type: 'success', title: t('utilities.readingSavedToast') });
      setReadingOpen(false);
      setCurrReading('');
      setIsCorrection(false);
      setCorrectionReason('');
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('billing.charges.title')} — Roomorah`}
        description={t('billing.charges.subtitle')}
        basePath="/app/billing/charges"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath('/app/billing')}
            className={buttonClassName({ variant: 'outline', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('billing.nav.dashboard')}</span>
          </Link>

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMeterOpen(true)}
                leftIcon={<Zap className="h-4 w-4" aria-hidden="true" />}
              >
                {t('utilities.addMeter')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={meters.length === 0}
                onClick={() => setReadingOpen(true)}
              >
                {t('utilities.recordReading')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setChargeOpen(true)}
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                {t('billing.charges.addBtn')}
              </Button>
            </div>
          )}
        </div>

        {loading && <Skeleton className="h-48" />}
        {!loading && error && (
          <ErrorState
            title={t('billing.charges.title')}
            description={error}
            retryLabel={t('common.retry')}
            onRetry={() => void loadData()}
          />
        )}

        {!loading && !error && (
          <>
            {/* Section 1: Additional Charges */}
            <Card>
              <CardHeader>
                <CardTitle>{t('billing.charges.title')}</CardTitle>
                <CardDescription>{t('billing.charges.subtitle')}</CardDescription>
              </CardHeader>
              <CardContent>
                {charges.length === 0 ? (
                  <EmptyState
                    title={t('billing.charges.title')}
                    description={t('billing.charges.empty')}
                  />
                ) : (
                  <Table
                    caption={t('billing.charges.title')}
                    rows={charges}
                    rowKey={(ch) => ch.id}
                    columns={[
                      {
                        key: 'cat',
                        header: t('billing.charges.category'),
                        render: (ch) => <Badge variant="brand">{ch.categoryKey}</Badge>,
                      },
                      {
                        key: 'desc',
                        header: t('billing.charges.description'),
                        render: (ch) => (
                          <div>
                            <p className="font-medium text-ink-primary">{ch.description}</p>
                            <p className="text-xs text-ink-muted">
                              {ch.tenantName ?? ch.propertyName ?? 'Organization'} ·{' '}
                              {ch.billingPeriodKey} ({ch.recurrence})
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'amt',
                        header: t('billing.charges.amount'),
                        align: 'right',
                        render: (ch) => (
                          <span className="font-semibold">{formatCurrency(Number(ch.amount))}</span>
                        ),
                      },
                      {
                        key: 'status',
                        header: t('common.status'),
                        render: (ch) => (
                          <Badge
                            variant={
                              ch.status === 'billed'
                                ? 'success'
                                : ch.status === 'cancelled'
                                  ? 'neutral'
                                  : 'warning'
                            }
                          >
                            {ch.status}
                          </Badge>
                        ),
                      },
                      {
                        key: 'actions',
                        header: t('common.actions'),
                        align: 'right',
                        render: (ch) =>
                          canManage && ch.status === 'pending' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label={t('common.delete')}
                              onClick={() => void handleDeleteCharge(ch.id)}
                            >
                              <Trash2 className="h-4 w-4 text-rose-500" aria-hidden="true" />
                            </Button>
                          ) : null,
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>

            {/* Section 2: Utility Meters & Readings */}
            <Card>
              <CardHeader>
                <CardTitle>{t('utilities.title')}</CardTitle>
                <CardDescription>{t('utilities.subtitle')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {meters.length === 0 ? (
                  <EmptyState title={t('utilities.title')} description={t('utilities.empty')} />
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {meters.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-brand-600">
                              {m.meterNumber}
                            </span>
                            <Badge variant="brand">{m.utilityType}</Badge>
                          </div>
                          <p className="font-semibold text-ink-primary">{m.meterName}</p>
                          <p className="text-xs text-ink-muted">
                            {m.propertyName} {m.roomNumber ? `· Room ${m.roomNumber}` : ''}
                          </p>
                          <p className="text-xs text-ink-secondary">
                            {formatCurrency(Number(m.unitRate))}/unit · {m.allocationMethod} ·
                            Latest: {m.latestReading ?? '0.00'}
                          </p>
                        </div>
                      ))}
                    </div>

                    {readings.length > 0 && (
                      <Table
                        caption={t('utilities.title')}
                        rows={readings}
                        rowKey={(r) => r.id}
                        columns={[
                          {
                            key: 'meter',
                            header: t('utilities.meterLabel'),
                            render: (r) => (
                              <div>
                                <p className="font-semibold">{r.meterName}</p>
                                <p className="text-xs text-ink-muted">
                                  {formatDate(r.readingDate)} ({r.billingPeriodKey})
                                </p>
                              </div>
                            ),
                          },
                          {
                            key: 'readings',
                            header: `${t('utilities.prevReading')} → ${t('utilities.currReading')}`,
                            render: (r) => (
                              <span className="font-mono text-xs">
                                {r.previousReading} → {r.currentReading} ({r.unitsConsumed} u)
                              </span>
                            ),
                          },
                          {
                            key: 'total',
                            header: t('utilities.totalAmount'),
                            align: 'right',
                            render: (r) => (
                              <span className="font-bold">
                                {formatCurrency(Number(r.totalCharge))}
                              </span>
                            ),
                          },
                          {
                            key: 'allocs',
                            header: t('utilities.splitMethod'),
                            render: (r) => (
                              <span className="text-xs text-ink-secondary">
                                {r.allocationMethod} ({r.allocations.length} shares)
                              </span>
                            ),
                          },
                        ]}
                      />
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Add Charge Modal */}
      <Modal
        open={chargeOpen}
        onClose={() => setChargeOpen(false)}
        title={t('billing.charges.addBtn')}
      >
        <form onSubmit={(e) => void handleCreateCharge(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={t('billing.charges.category')}
              value={chgCatKey}
              onChange={(e) => setChgCatKey(e.target.value)}
              options={
                categories.length > 0
                  ? categories.map((c) => ({ value: c.categoryKey, label: c.displayName }))
                  : [
                      { value: 'food', label: 'Food' },
                      { value: 'electricity', label: 'Electricity' },
                      { value: 'water', label: 'Water' },
                      { value: 'laundry', label: 'Laundry' },
                      { value: 'wifi', label: 'Wi-Fi' },
                      { value: 'maintenance', label: 'Maintenance' },
                      { value: 'cleaning', label: 'Cleaning' },
                      { value: 'parking', label: 'Parking' },
                      { value: 'other', label: 'Other' },
                    ]
              }
            />
            <Select
              label={t('billing.charges.frequency')}
              value={chgRecurrence}
              onChange={(e) => setChgRecurrence(e.target.value as ChargeRecurrence)}
              options={[
                { value: 'one_time', label: 'One-Time' },
                { value: 'recurring', label: 'Recurring Monthly' },
              ]}
            />
            <Select
              label={t('billing.charges.chargeType')}
              value={chgScope}
              onChange={(e) => setChgScope(e.target.value as ChargeScope)}
              options={[
                { value: 'per_tenant', label: 'Per Tenant' },
                { value: 'fixed', label: 'Fixed' },
                { value: 'per_bed', label: 'Per Bed' },
              ]}
            />
            <Input
              label={t('billing.charges.amount')}
              value={chgAmount}
              onChange={(e) => setChgAmount(e.target.value)}
              placeholder="1500.00"
              required
            />
            <Select
              label={t('billing.invoices.tenant')}
              value={chgTenantId}
              onChange={(e) => setChgTenantId(e.target.value)}
              options={[
                { value: '', label: t('common.all') },
                ...tenants.map((ten) => ({
                  value: ten.id,
                  label: `${ten.fullName} (${ten.tenantCode})`,
                })),
              ]}
            />
            <Input
              label={t('billing.invoices.period')}
              value={chgPeriodKey}
              onChange={(e) => setChgPeriodKey(e.target.value)}
              required
            />
          </div>
          <Input
            label={t('billing.charges.description')}
            value={chgDesc}
            onChange={(e) => setChgDesc(e.target.value)}
            required
          />
          <label className="flex items-center gap-2 text-sm text-ink-primary">
            <input
              type="checkbox"
              checked={chgAutoInclude}
              onChange={(e) => setChgAutoInclude(e.target.checked)}
            />
            <span>{t('billing.charges.autoInclude')}</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setChargeOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={submitting} loading={submitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Meter Modal */}
      <Modal open={meterOpen} onClose={() => setMeterOpen(false)} title={t('utilities.addMeter')}>
        <form onSubmit={(e) => void handleCreateMeter(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={t('dashboard.topNav.propertyFilter')}
              value={meterPropId}
              onChange={(e) => setMeterPropId(e.target.value)}
              options={properties.map((p) => ({ value: p.id, label: p.propertyName }))}
            />
            <Select
              label="Room (Optional)"
              value={meterRoomId}
              onChange={(e) => setMeterRoomId(e.target.value)}
              options={[
                { value: '', label: 'Shared Property Meter' },
                ...rooms
                  .filter((r) => !meterPropId || r.propertyId === meterPropId)
                  .map((r) => ({ value: r.id, label: `Room ${r.roomNumber}` })),
              ]}
            />
            <Input
              label="Meter Number"
              value={meterNum}
              onChange={(e) => setMeterNum(e.target.value)}
              placeholder="EB-101"
              required
            />
            <Input
              label={t('utilities.meterLabel')}
              value={meterName}
              onChange={(e) => setMeterName(e.target.value)}
              placeholder="Room 101 Submeter"
              required
            />
            <Select
              label={t('utilities.utilityType')}
              value={meterType}
              onChange={(e) => setMeterType(e.target.value as UtilityType)}
              options={[
                { value: 'electricity', label: 'Electricity' },
                { value: 'water', label: 'Water' },
                { value: 'gas', label: 'Gas' },
              ]}
            />
            <Select
              label={t('utilities.splitMethod')}
              value={meterSplit}
              onChange={(e) => setMeterSplit(e.target.value as UtilityAllocationMethod)}
              options={[
                { value: 'per_bed', label: 'Per Bed' },
                { value: 'equal', label: 'Equal Distribution' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
          </div>
          <Input
            label={t('utilities.unitRate')}
            value={meterRate}
            onChange={(e) => setMeterRate(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMeterOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={submitting} loading={submitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Reading Modal */}
      <Modal
        open={readingOpen}
        onClose={() => setReadingOpen(false)}
        title={t('utilities.recordReading')}
      >
        <form onSubmit={(e) => void handleCreateReading(e)} className="space-y-4">
          <Select
            label={t('utilities.meterLabel')}
            value={readingMeterId}
            onChange={(e) => {
              const id = e.target.value;
              setReadingMeterId(id);
              const found = meters.find((m) => m.id === id);
              setPrevReading(found?.latestReading ?? '0.00');
            }}
            options={meters.map((m) => ({
              value: m.id,
              label: `${m.meterName} (${m.meterNumber})`,
            }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t('billing.invoices.period')}
              value={readingPeriod}
              onChange={(e) => setReadingPeriod(e.target.value)}
              required
            />
            <Input
              label={t('utilities.readingDate')}
              type="date"
              value={readingDate}
              onChange={(e) => setReadingDate(e.target.value)}
              required
            />
            <Input
              label={t('utilities.prevReading')}
              value={prevReading}
              onChange={(e) => setPrevReading(e.target.value)}
              required
            />
            <Input
              label={t('utilities.currReading')}
              value={currReading}
              onChange={(e) => setCurrReading(e.target.value)}
              required
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-primary">
            <input
              type="checkbox"
              checked={isCorrection}
              onChange={(e) => setIsCorrection(e.target.checked)}
            />
            <span>{t('utilities.isCorrection')}</span>
          </label>
          {isCorrection && (
            <Input
              label={t('utilities.correctionReason')}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              required
            />
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReadingOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={submitting} loading={submitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
