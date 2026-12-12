import type {
  BillingCycleType,
  BillingDiscountData,
  BillingDiscountType,
  BillingLateFeeType,
  LateFeePolicyData,
  LateFeeRecordData,
  PropertyData,
  ProrationMethod,
  RentRevisionHistoryItem,
  RentSettingScopeType,
  TenantData,
} from '@roomorah/shared-types';
import { ArrowLeft, Percent, Scale, Settings, ShieldAlert } from 'lucide-react';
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
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

function currentPeriodKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 7);
}

export function BillingConfigPage() {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);
  const [revisions, setRevisions] = useState<readonly RentRevisionHistoryItem[]>([]);
  const [discounts, setDiscounts] = useState<readonly BillingDiscountData[]>([]);
  const [policies, setPolicies] = useState<readonly LateFeePolicyData[]>([]);
  const [lateFeeRecords, setLateFeeRecords] = useState<readonly LateFeeRecordData[]>([]);

  // Rent Hierarchy Form
  const [scopeType, setScopeType] = useState<RentSettingScopeType>('organization');
  const [scopePropId, setScopePropId] = useState('');
  const [monthlyRent, setMonthlyRent] = useState('9000.00');
  const [prorationMethod, setProrationMethod] = useState<ProrationMethod>('actual_days');
  const [taxRatePercent, setTaxRatePercent] = useState('0.00');
  const [taxLabel, setTaxLabel] = useState('GST');
  const [maxDiscountPercent, setMaxDiscountPercent] = useState('25.00');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('5000.00');
  const [autoGenerateEnabled, setAutoGenerateEnabled] = useState(true);
  const [autoIncludeRecurringCharges, setAutoIncludeRecurringCharges] = useState(true);
  const [allowOverpaymentCredit, setAllowOverpaymentCredit] = useState(false);

  // Billing Cycle Form
  const [cycleType, setCycleType] = useState<BillingCycleType>('calendar_month');
  const [cyclePeriodKey, setCyclePeriodKey] = useState(currentPeriodKey);
  const [cycleStart, setCycleStart] = useState(`${currentPeriodKey()}-01`);
  const [cycleEnd, setCycleEnd] = useState(`${currentPeriodKey()}-30`);
  const [cycleGenDate, setCycleGenDate] = useState(`${currentPeriodKey()}-01`);
  const [cycleDueDate, setCycleDueDate] = useState(`${currentPeriodKey()}-05`);

  // Discount Form
  const [discTenantId, setDiscTenantId] = useState('');
  const [discType, setDiscType] = useState<BillingDiscountType>('fixed');
  const [discValue, setDiscValue] = useState('500.00');
  const [discReason, setDiscReason] = useState('');

  // Late Fee Policy & Waive Modal
  const [lfPolicyName, setLfPolicyName] = useState('Standard PG Late Fee');
  const [lfType, setLfType] = useState<Exclude<BillingLateFeeType, 'none'>>('fixed');
  const [lfValue, setLfValue] = useState('200.00');
  const [lfGrace, setLfGrace] = useState('3');
  const [waiveId, setWaiveId] = useState<string | null>(null);
  const [waiveReason, setWaiveReason] = useState('');

  const canManageSettings = hasPermission('billing.settings.manage');
  const canManageDiscounts = hasPermission('billing.discounts.manage');
  const canManageLateFees = hasPermission('billing.latefees.manage');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [propsRes, tenRes, settingsRes, discRes, lfRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listTenants({ status: 'active', limit: 100 }),
        apiClient.getRentSettings({ scopeType }),
        apiClient.listBillingDiscounts(),
        apiClient.listLateFees(),
      ]);
      setProperties(propsRes.data.properties);
      setTenants(tenRes.data.items);
      if (!discTenantId && tenRes.data.items[0]) {
        setDiscTenantId(tenRes.data.items[0].id);
      }
      setRevisions(settingsRes.data.revisionHistory);
      const eff = settingsRes.data.effectiveSetting;
      if (eff) {
        if (eff.monthlyRent) setMonthlyRent(eff.monthlyRent);
        setProrationMethod(eff.prorationMethod);
        setTaxRatePercent(eff.taxRatePercent);
        setTaxLabel(eff.taxLabel ?? 'GST');
        setMaxDiscountPercent(eff.maxDiscountPercent);
        setMaxDiscountAmount(eff.maxDiscountAmount ?? '');
        setAutoGenerateEnabled(eff.autoGenerateEnabled);
        setAutoIncludeRecurringCharges(eff.autoIncludeRecurringCharges);
        setAllowOverpaymentCredit(Boolean(eff.allowOverpaymentCredit));
      }
      setDiscounts(discRes.data.discounts);
      setPolicies(lfRes.data.policies);
      setLateFeeRecords(lfRes.data.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [discTenantId, scopeType, t]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSaveRentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.upsertRentSettings({
        scopeType,
        propertyId: scopeType === 'property' ? scopePropId || null : null,
        monthlyRent: monthlyRent || null,
        prorationMethod,
        taxRatePercent,
        taxLabel: taxLabel || null,
        maxDiscountPercent,
        maxDiscountAmount: maxDiscountAmount || null,
        autoGenerateEnabled,
        autoIncludeRecurringCharges,
        allowOverpaymentCredit,
      });
      pushToast({ type: 'success', title: t('rent.config.savedToast') });
      await loadConfig();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.upsertBillingCycle({
        propertyId: scopePropId || null,
        cycleName: `Cycle ${cyclePeriodKey}`,
        cycleType,
        billingPeriodKey: cyclePeriodKey,
        periodStart: cycleStart,
        periodEnd: cycleEnd,
        generationDate: cycleGenDate,
        dueDate: cycleDueDate,
      });
      pushToast({ type: 'success', title: t('rent.cycles.savedToast') });
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discTenantId) return;
    setSaving(true);
    try {
      await apiClient.createBillingDiscount({
        tenantId: discTenantId,
        discountType: discType,
        value: discValue,
        reason: discReason,
      });
      pushToast({ type: 'success', title: t('billing.discounts.createdToast') });
      setDiscReason('');
      await loadConfig();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLateFeePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.upsertLateFeePolicy({
        policyName: lfPolicyName,
        feeType: lfType,
        feeValue: lfValue,
        gracePeriodDays: Number.parseInt(lfGrace, 10) || 3,
      });
      pushToast({ type: 'success', title: t('billing.lateFees.policySavedToast') });
      await loadConfig();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSaving(false);
    }
  };

  const handleEvaluateLateFees = async () => {
    setSaving(true);
    try {
      const res = await apiClient.applyLateFees();
      pushToast({
        type: 'success',
        title: `${t('billing.lateFees.appliedToast')} (${res.data.appliedCount})`,
      });
      await loadConfig();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSaving(false);
    }
  };

  const handleWaiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiveId) return;
    setSaving(true);
    try {
      await apiClient.waiveLateFee(waiveId, waiveReason);
      pushToast({ type: 'success', title: t('billing.lateFees.waivedToast') });
      setWaiveId(null);
      setWaiveReason('');
      await loadConfig();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('rent.config.title')} — Roomorah`}
        description={t('rent.config.subtitle')}
        basePath="/app/billing/config"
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
        </div>

        {loading && <Skeleton className="h-48" />}
        {!loading && error && (
          <ErrorState
            title={t('rent.config.title')}
            description={error}
            retryLabel={t('common.retry')}
            onRetry={() => void loadConfig()}
          />
        )}

        {!loading && !error && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Rent Hierarchy & Tax Settings */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>{t('rent.config.title')}</span>
                </CardTitle>
                <CardDescription>{t('rent.config.subtitle')}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleSaveRentSettings(e)} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      label={t('rent.config.scope')}
                      value={scopeType}
                      onChange={(e) => setScopeType(e.target.value as RentSettingScopeType)}
                      options={[
                        { value: 'organization', label: 'Organization Default' },
                        { value: 'property', label: 'Property Override' },
                      ]}
                    />
                    {scopeType === 'property' && (
                      <Select
                        label={t('dashboard.topNav.propertyFilter')}
                        value={scopePropId}
                        onChange={(e) => setScopePropId(e.target.value)}
                        options={[
                          { value: '', label: 'Select Property' },
                          ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                        ]}
                      />
                    )}
                    <Input
                      label={t('rent.config.monthlyRent')}
                      value={monthlyRent}
                      onChange={(e) => setMonthlyRent(e.target.value)}
                    />
                    <Select
                      label={t('rent.config.prorationMethod')}
                      value={prorationMethod}
                      onChange={(e) => setProrationMethod(e.target.value as ProrationMethod)}
                      options={[
                        { value: 'actual_days', label: t('rent.config.prorationActual') },
                        { value: 'fixed_30', label: t('rent.config.prorationFixed30') },
                      ]}
                    />
                    <Input
                      label={t('rent.config.taxRate')}
                      value={taxRatePercent}
                      onChange={(e) => setTaxRatePercent(e.target.value)}
                    />
                    <Input
                      label={t('rent.config.taxLabel')}
                      value={taxLabel}
                      onChange={(e) => setTaxLabel(e.target.value)}
                    />
                    <Input
                      label={t('rent.config.maxDiscountPercent')}
                      value={maxDiscountPercent}
                      onChange={(e) => setMaxDiscountPercent(e.target.value)}
                    />
                    <Input
                      label={t('rent.config.maxDiscountAmount')}
                      value={maxDiscountAmount}
                      onChange={(e) => setMaxDiscountAmount(e.target.value)}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={autoGenerateEnabled}
                      onChange={(e) => setAutoGenerateEnabled(e.target.checked)}
                    />
                    <span>{t('rent.config.autoGenerate')}</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={autoIncludeRecurringCharges}
                      onChange={(e) => setAutoIncludeRecurringCharges(e.target.checked)}
                    />
                    <span>{t('rent.config.autoRecurringCharges')}</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={allowOverpaymentCredit}
                      onChange={(e) => setAllowOverpaymentCredit(e.target.checked)}
                    />
                    <span>{t('payments.collect.allowOverpay')}</span>
                  </label>
                  {canManageSettings && (
                    <Button type="submit" disabled={saving} loading={saving}>
                      {t('rent.config.saveBtn')}
                    </Button>
                  )}
                </form>

                {revisions.length > 0 && (
                  <div className="mt-6 border-t border-line-subtle pt-4">
                    <p className="text-xs font-bold uppercase text-ink-muted">Revision History</p>
                    <div className="mt-2 space-y-1.5 text-xs text-ink-secondary">
                      {revisions.slice(0, 4).map((r) => (
                        <div key={r.id} className="flex justify-between">
                          <span>
                            {r.scopeType}: {r.previousMonthlyRent ?? '—'} →{' '}
                            {r.newMonthlyRent ?? '—'}
                          </span>
                          <span>{formatDate(r.effectiveFrom)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Billing Cycle Schedules */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>{t('rent.cycles.title')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleSaveCycle(e)} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      label={t('rent.cycles.cycleType')}
                      value={cycleType}
                      onChange={(e) => setCycleType(e.target.value as BillingCycleType)}
                      options={[
                        { value: 'calendar_month', label: 'Calendar Month' },
                        { value: 'fixed_monthly_date', label: 'Fixed Monthly Date' },
                        { value: 'custom', label: 'Custom Period' },
                      ]}
                    />
                    <Input
                      label={t('billing.invoices.period')}
                      value={cyclePeriodKey}
                      onChange={(e) => setCyclePeriodKey(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.generate.periodStart')}
                      type="date"
                      value={cycleStart}
                      onChange={(e) => setCycleStart(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.generate.periodEnd')}
                      type="date"
                      value={cycleEnd}
                      onChange={(e) => setCycleEnd(e.target.value)}
                      required
                    />
                    <Input
                      label="Generation Date"
                      type="date"
                      value={cycleGenDate}
                      onChange={(e) => setCycleGenDate(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.invoices.dueDate')}
                      type="date"
                      value={cycleDueDate}
                      onChange={(e) => setCycleDueDate(e.target.value)}
                      required
                    />
                  </div>
                  {canManageSettings && (
                    <Button type="submit" disabled={saving} loading={saving}>
                      {t('rent.cycles.saveBtn')}
                    </Button>
                  )}
                </form>
              </CardContent>
            </Card>

            {/* Discounts Management */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Percent className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  <span>{t('billing.discounts.title')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {canManageDiscounts && (
                  <form onSubmit={(e) => void handleCreateDiscount(e)} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select
                        label={t('billing.invoices.tenant')}
                        value={discTenantId}
                        onChange={(e) => setDiscTenantId(e.target.value)}
                        options={tenants.map((ten) => ({ value: ten.id, label: ten.fullName }))}
                      />
                      <Select
                        label={t('billing.discounts.kind')}
                        value={discType}
                        onChange={(e) => setDiscType(e.target.value as BillingDiscountType)}
                        options={[
                          { value: 'fixed', label: 'Fixed (INR)' },
                          { value: 'percentage', label: 'Percentage (%)' },
                          { value: 'promotional', label: 'Promotional' },
                          { value: 'owner_adjustment', label: 'Owner Approved' },
                        ]}
                      />
                    </div>
                    <Input
                      label={t('billing.discounts.value')}
                      value={discValue}
                      onChange={(e) => setDiscValue(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.discounts.reason')}
                      value={discReason}
                      onChange={(e) => setDiscReason(e.target.value)}
                      required
                    />
                    <Button type="submit" disabled={saving || !discTenantId} loading={saving}>
                      {t('billing.discounts.addBtn')}
                    </Button>
                  </form>
                )}

                {discounts.length > 0 && (
                  <Table
                    caption={t('billing.discounts.title')}
                    rows={discounts.slice(0, 8)}
                    rowKey={(d) => d.id}
                    columns={[
                      {
                        key: 'tenant',
                        header: t('billing.invoices.tenant'),
                        render: (d) => <span className="font-medium">{d.tenantName}</span>,
                      },
                      {
                        key: 'val',
                        header: t('billing.discounts.value'),
                        render: (d) => (
                          <span className="text-xs">
                            {d.discountType === 'percentage'
                              ? `${d.value}%`
                              : formatCurrency(Number(d.value))}
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: t('common.status'),
                        render: (d) => <Badge variant="brand">{d.status}</Badge>,
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>

            {/* Late Fee Policies & Waivers */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldAlert className="h-5 w-5 text-rose-600" aria-hidden="true" />
                    <span>{t('billing.lateFees.title')}</span>
                  </CardTitle>
                </div>
                {canManageLateFees && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void handleEvaluateLateFees()}
                  >
                    {t('billing.lateFees.applyBtn')}
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {canManageLateFees && (
                  <form onSubmit={(e) => void handleCreateLateFeePolicy(e)} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label="Policy Name"
                        value={lfPolicyName}
                        onChange={(e) => setLfPolicyName(e.target.value)}
                        required
                      />
                      <Select
                        label={t('billing.discounts.kind')}
                        value={lfType}
                        onChange={(e) =>
                          setLfType(e.target.value as Exclude<BillingLateFeeType, 'none'>)
                        }
                        options={[
                          { value: 'fixed', label: 'Fixed Fee' },
                          { value: 'daily', label: 'Daily Per-Day Fee' },
                          { value: 'percentage', label: 'Percentage of Balance' },
                          { value: 'one_time', label: 'One-Time Fee' },
                        ]}
                      />
                      <Input
                        label={t('billing.discounts.value')}
                        value={lfValue}
                        onChange={(e) => setLfValue(e.target.value)}
                        required
                      />
                      <Input
                        label={t('prefs.gracePeriod')}
                        value={lfGrace}
                        onChange={(e) => setLfGrace(e.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" disabled={saving} loading={saving}>
                      {t('billing.lateFees.addPolicyBtn')}
                    </Button>
                  </form>
                )}

                {policies.length > 0 && (
                  <p className="text-xs text-ink-muted">
                    Active policies:{' '}
                    {policies.map((p) => `${p.policyName} (${p.feeType})`).join(', ')}
                  </p>
                )}

                {lateFeeRecords.length > 0 && (
                  <Table
                    caption={t('billing.lateFees.title')}
                    rows={lateFeeRecords.slice(0, 8)}
                    rowKey={(r) => r.id}
                    columns={[
                      {
                        key: 'inv',
                        header: t('billing.invoices.number'),
                        render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span>,
                      },
                      {
                        key: 'amt',
                        header: t('billing.charges.amount'),
                        align: 'right',
                        render: (r) => formatCurrency(Number(r.amount)),
                      },
                      {
                        key: 'status',
                        header: t('common.status'),
                        render: (r) => (
                          <Badge variant={r.status === 'waived' ? 'success' : 'error'}>
                            {r.status}
                          </Badge>
                        ),
                      },
                      {
                        key: 'action',
                        header: t('common.actions'),
                        render: (r) =>
                          canManageLateFees && r.status === 'applied' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setWaiveId(r.id)}
                            >
                              {t('billing.lateFees.waiveBtn')}
                            </Button>
                          ) : null,
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Waive Late Fee Modal */}
      <Modal
        open={Boolean(waiveId)}
        onClose={() => setWaiveId(null)}
        title={t('billing.lateFees.waiveBtn')}
      >
        <form onSubmit={(e) => void handleWaiveSubmit(e)} className="space-y-4">
          <Textarea
            label={t('billing.adjust.reason')}
            value={waiveReason}
            onChange={(e) => setWaiveReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setWaiveId(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving} loading={saving}>
              {t('billing.lateFees.waiveBtn')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
