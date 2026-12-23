import { ApiClientError } from '@roomorah/api-client';
import type {
  OwnerSubscriptionSummaryData,
  PromotionalCouponData,
  SaasPaymentTransactionData,
  SubscriptionPlanData,
  SuperAdminRevenueAnalyticsData,
} from '@roomorah/shared-types';
import { BarChart3, Layers, Percent, Receipt, RefreshCw, ShieldCheck } from 'lucide-react';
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
  Select,
  Skeleton,
  useToast,
} from '../../components/ui';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function SuperAdminSubscriptionsPage() {
  const { t, formatCurrency } = useLocale();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'plans' | 'subscriptions' | 'coupons' | 'transactions'>('plans');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<SuperAdminRevenueAnalyticsData | null>(null);
  const [plans, setPlans] = useState<readonly SubscriptionPlanData[]>([]);
  const [subscriptions, setSubscriptions] = useState<readonly OwnerSubscriptionSummaryData[]>([]);
  const [coupons, setCoupons] = useState<readonly PromotionalCouponData[]>([]);
  const [transactions, setTransactions] = useState<readonly SaasPaymentTransactionData[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Create plan form
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMonthly, setNewPlanMonthly] = useState('999');
  const [newPlanYearly, setNewPlanYearly] = useState('9990');
  const [newPlanMaxProps, setNewPlanMaxProps] = useState('5');

  // Create coupon form
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<'percentage' | 'fixed'>('percentage');
  const [newCouponVal, setNewCouponVal] = useState('15');
  const [newCouponDesc, setNewCouponDesc] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [anaRes, planRes, subRes, cpnRes, txRes] = await Promise.all([
        apiClient.getSuperAdminSubscriptionAnalytics(),
        apiClient.listAdminSubscriptionPlans(),
        apiClient.listAdminSubscriptions({ limit: 50 }),
        apiClient.listAdminPromotionalCoupons(),
        apiClient.listAdminSubscriptionTransactions({ limit: 50 }),
      ]);
      setAnalytics(anaRes.data.analytics);
      setPlans(planRes.data.plans);
      setSubscriptions(subRes.data.items);
      setCoupons(cpnRes.data.coupons);
      setTransactions(txRes.data.items);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    setBusyKey('create-plan');
    try {
      await apiClient.createAdminSubscriptionPlan({
        name: newPlanName.trim(),
        monthlyPriceInr: Number(newPlanMonthly),
        yearlyPriceInr: Number(newPlanYearly),
        maxProperties: newPlanMaxProps ? Number(newPlanMaxProps) : null,
      });
      pushToast({ title: 'Subscription plan created', type: 'success' });
      setNewPlanName('');
      await loadAll();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePlanActive = async (plan: SubscriptionPlanData) => {
    setBusyKey(`plan:${plan.id}`);
    try {
      await apiClient.updateAdminSubscriptionPlan(plan.id, { isActive: !plan.isActive });
      pushToast({
        title: `${plan.name} ${!plan.isActive ? 'activated' : 'deactivated'}`,
        type: 'success',
      });
      await loadAll();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleExtendSub = async (subId: string) => {
    setBusyKey(`extend:${subId}`);
    try {
      await apiClient.extendAdminSubscription(subId, {
        extendDays: 30,
        reason: 'Super Admin 30-day courtesy extension',
      });
      pushToast({ title: 'Subscription extended by 30 days', type: 'success' });
      await loadAll();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    setBusyKey('create-coupon');
    try {
      await apiClient.createAdminPromotionalCoupon({
        code: newCouponCode.trim(),
        discountType: newCouponType,
        discountValue: Number(newCouponVal),
        description: newCouponDesc.trim(),
      });
      pushToast({ title: 'Promotional coupon created', type: 'success' });
      setNewCouponCode('');
      setNewCouponDesc('');
      await loadAll();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefundTx = async (tx: SaasPaymentTransactionData) => {
    setBusyKey(`refund:${tx.id}`);
    try {
      await apiClient.refundAdminSubscriptionTransaction(tx.id, {
        reason: 'Super Admin verified refund request',
      });
      pushToast({ title: `Refund processed for ${tx.gatewayOrderId}`, type: 'success' });
      await loadAll();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !analytics) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (errorMsg && !analytics) {
    return (
      <ErrorState
        title={t('subscriptions.adminTitle')}
        description={errorMsg}
        retryLabel="Retry"
        onRetry={() => void loadAll()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SeoHead
        title={`${t('subscriptions.adminTitle')} — Roomorah`}
        description={t('subscriptions.adminSubtitle')}
        basePath="/app/admin/subscriptions"
        noindex
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-ink-primary">
            <ShieldCheck className="h-6 w-6 text-brand-600" aria-hidden="true" />
            {t('subscriptions.adminTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('subscriptions.adminSubtitle')}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadAll()}>
          <RefreshCw className="me-1.5 h-4 w-4" aria-hidden="true" />
          Refresh Metrics
        </Button>
      </div>

      {analytics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-ink-muted">MRR / ARR (INR)</p>
              <p className="mt-1 text-xl font-extrabold text-ink-primary">
                {formatCurrency(Number(analytics.mrrInr))}
              </p>
              <p className="text-xs text-ink-secondary">
                ARR: {formatCurrency(Number(analytics.arrInr))}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-ink-muted">Subscribers (Free / Paid)</p>
              <p className="mt-1 text-xl font-extrabold text-ink-primary">
                {analytics.freeSubscribers} Free / {analytics.paidSubscribers} Paid
              </p>
              <p className="text-xs text-ink-secondary">
                Conversion: {analytics.conversionRatePct}% · {analytics.activeSubscriptions} active
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-ink-muted">Owners & Properties</p>
              <p className="mt-1 text-xl font-extrabold text-ink-primary">
                {analytics.totalRegisteredOwners} Owners · {analytics.totalProperties} PGs
              </p>
              <p className="text-xs text-ink-secondary">
                {analytics.expiredSubscriptions} expired · {analytics.graceSubscriptions} grace
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-ink-muted">Payments Collected</p>
              <p className="mt-1 text-xl font-extrabold text-ink-primary">
                {formatCurrency(Number(analytics.totalCollectedRevenueInr))}
              </p>
              <p className="text-xs text-ink-secondary">
                {analytics.totalSuccessfulPayments} captured · {analytics.failedPaymentsCount}{' '}
                failed
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['plans', 'Subscription Plans', Layers],
            ['subscriptions', 'Owner Subscriptions', BarChart3],
            ['coupons', 'Promotional Coupons', Percent],
            ['transactions', 'Gateway Transactions', Receipt],
          ] as const
        ).map(([key, label, Icon]) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? 'primary' : 'outline'}
            onClick={() => setTab(key)}
          >
            <Icon className="me-1.5 h-4 w-4" aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>

      {tab === 'plans' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle as="h2">Configured SaaS Plans</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default p-3 text-sm"
                >
                  <div>
                    <p className="font-bold text-ink-primary">
                      {p.name} ({p.code}) — {formatCurrency(Number(p.monthlyPriceInr))}/mo
                    </p>
                    <p className="text-xs text-ink-muted">
                      Yearly {formatCurrency(Number(p.yearlyPriceInr))} · Properties:{' '}
                      {p.maxProperties ?? 'Unlimited'} · Staff: {p.maxStaffAccounts ?? 'Unlimited'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={p.isActive ? 'success' : 'neutral'}>
                      {p.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                    {!p.isDefaultFree && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyKey === `plan:${p.id}`}
                        onClick={() => void handleTogglePlanActive(p)}
                      >
                        {p.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2">Create Plan</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreatePlan} className="space-y-3">
                <Input
                  required
                  placeholder="Plan Name (e.g. Growth Plus)"
                  value={newPlanName}
                  onChange={(e) => setNewPlanName(e.target.value)}
                />
                <Input
                  required
                  type="number"
                  placeholder="Monthly Price (INR)"
                  value={newPlanMonthly}
                  onChange={(e) => setNewPlanMonthly(e.target.value)}
                />
                <Input
                  required
                  type="number"
                  placeholder="Yearly Price (INR)"
                  value={newPlanYearly}
                  onChange={(e) => setNewPlanYearly(e.target.value)}
                />
                <Input
                  type="number"
                  placeholder="Max PG Properties"
                  value={newPlanMaxProps}
                  onChange={(e) => setNewPlanMaxProps(e.target.value)}
                />
                <Button
                  type="submit"
                  className="w-full"
                  variant="primary"
                  loading={busyKey === 'create-plan'}
                >
                  Create Plan
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'subscriptions' && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Owner Organizations & Active Plans</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {subscriptions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default p-3 text-sm"
              >
                <div>
                  <p className="font-bold text-ink-primary">
                    {sub.organizationName} — {sub.plan.name}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Status: {sub.status} · Cycle: {sub.billingCycle} · Ends:{' '}
                    {sub.currentPeriodEnd ? sub.currentPeriodEnd.slice(0, 10) : 'No Expiry'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyKey === `extend:${sub.id}`}
                  onClick={() => void handleExtendSub(sub.id)}
                >
                  Extend +30 Days
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {tab === 'coupons' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle as="h2">Promotional Coupons</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {coupons.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default p-3 text-sm"
                >
                  <div>
                    <p className="font-bold text-ink-primary">
                      {c.code} (
                      {c.discountType === 'percentage'
                        ? `${c.discountValue}%`
                        : `₹${c.discountValue}`}{' '}
                      off)
                    </p>
                    <p className="text-xs text-ink-muted">
                      {c.description || 'Promotional offer'} · Used {c.redemptionCount} times
                    </p>
                  </div>
                  <Badge variant={c.isActive ? 'success' : 'neutral'}>
                    {c.isActive ? 'Active' : 'Disabled'}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2">Create Coupon</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateCoupon} className="space-y-3">
                <Input
                  required
                  placeholder="Code (e.g. FESTIVE25)"
                  value={newCouponCode}
                  onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                />
                <Select
                  value={newCouponType}
                  onChange={(e) => setNewCouponType(e.target.value as 'percentage' | 'fixed')}
                  options={[
                    { value: 'percentage', label: 'Percentage (%)' },
                    { value: 'fixed', label: 'Fixed INR' },
                  ]}
                />
                <Input
                  required
                  type="number"
                  placeholder="Discount Value"
                  value={newCouponVal}
                  onChange={(e) => setNewCouponVal(e.target.value)}
                />
                <Input
                  placeholder="Description"
                  value={newCouponDesc}
                  onChange={(e) => setNewCouponDesc(e.target.value)}
                />
                <Button
                  type="submit"
                  className="w-full"
                  variant="primary"
                  loading={busyKey === 'create-coupon'}
                >
                  Create Coupon
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'transactions' && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">SaaS Payment Transactions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default p-3 text-sm"
              >
                <div>
                  <p className="font-bold text-ink-primary">
                    {tx.organizationName ?? tx.organizationId} · {tx.targetPlanName} —{' '}
                    {formatCurrency(Number(tx.amount))}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Order: {tx.gatewayOrderId} · Status: {tx.status} · Verified:{' '}
                    {tx.signatureVerified ? 'Yes' : 'No'}
                  </p>
                </div>
                {tx.status === 'captured' && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyKey === `refund:${tx.id}`}
                    onClick={() => void handleRefundTx(tx)}
                  >
                    Issue Refund
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
