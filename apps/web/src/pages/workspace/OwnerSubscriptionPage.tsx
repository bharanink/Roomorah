import { ApiClientError } from '@roomorah/api-client';
import type {
  CouponPreviewResult,
  CreateSubscriptionCheckoutResult,
  OwnerSubscriptionDashboardPayload,
  SubscriptionBillingCycle,
  SubscriptionInvoiceData,
  SubscriptionPlanData,
} from '@roomorah/shared-types';
import {
  AlertTriangle,
  Check,
  CreditCard,
  Download,
  Eye,
  FileText,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { SignatureDocumentShell } from '../../components/billing/SignatureDocumentShell';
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
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { isLocalSandboxOrder, openRazorpayStandardPopup } from '../../lib/razorpay-checkout';
import { SeoHead } from '../../seo/SeoHead';

const STATUS_BADGE_VARIANT: Record<string, 'success' | 'warning' | 'error' | 'neutral' | 'brand'> =
  {
    active: 'success',
    trialing: 'brand',
    grace_period: 'warning',
    past_due: 'warning',
    expired: 'error',
    cancelled: 'neutral',
  };

function UsageRow({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 12;
  const over = limit !== null && used > limit;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-ink-secondary">{label}</span>
        <span className={over ? 'font-bold text-rose-600' : 'font-semibold text-ink-primary'}>
          {used} / {limit === null ? 'Unlimited' : limit}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
        <div
          className={`h-full rounded-full transition-all ${
            over ? 'bg-rose-500' : pct >= 85 ? 'bg-amber-500' : 'bg-brand-600'
          }`}
          style={{ width: `${limit === null ? 24 : pct}%` }}
        />
      </div>
    </div>
  );
}

export function OwnerSubscriptionPage() {
  const { hasPermission } = useAuth();
  const { t, formatCurrency } = useLocale();
  const { pushToast } = useToast();
  const canManage = hasPermission('subscriptions.manage');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<OwnerSubscriptionDashboardPayload | null>(null);

  const [billingCycle, setBillingCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [couponCode, setCouponCode] = useState('');
  const [preferredMethod, setPreferredMethod] = useState<'upi' | 'card' | 'netbanking' | 'wallet'>(
    'upi',
  );
  const [couponPreview, setCouponPreview] = useState<CouponPreviewResult | null>(null);
  const [previewPlanCode, setPreviewPlanCode] = useState<string>('starter');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Active Razorpay checkout modal state
  const [activeCheckout, setActiveCheckout] = useState<CreateSubscriptionCheckoutResult | null>(
    null,
  );
  const [razorpayPaymentIdInput, setRazorpayPaymentIdInput] = useState('');
  const [razorpaySignatureInput, setRazorpaySignatureInput] = useState('');

  // Cancel / Downgrade modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState<SubscriptionInvoiceData | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getOwnerSubscriptionDashboard();
      setData(res.data);
      const currentCode = res.data.subscription.plan.code;
      setPreviewPlanCode(currentCode === 'free' ? 'starter' : currentCode);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleApplyCoupon = async (e: FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) return;
    setBusyAction('coupon');
    try {
      const res = await apiClient.previewSubscriptionCoupon({
        planCode: previewPlanCode,
        billingCycle,
        couponCode: couponCode.trim(),
      });
      setCouponPreview(res.data.preview);
      pushToast({
        title: `Coupon ${res.data.preview.couponCode} applied`,
        description: `Save ${formatCurrency(Number(res.data.preview.discountAmount))} on ${previewPlanCode}.`,
        type: 'success',
      });
    } catch (error) {
      setCouponPreview(null);
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartCheckout = async (plan: SubscriptionPlanData) => {
    setBusyAction(`checkout:${plan.code}`);
    try {
      const res = await apiClient.createSubscriptionCheckout({
        planCode: plan.code,
        billingCycle,
        couponCode: couponCode.trim() || undefined,
        preferredMethod,
      });
      const checkout = res.data;
      setActiveCheckout(checkout);
      setRazorpayPaymentIdInput(`pay_rzp_${Date.now()}`);
      setRazorpaySignatureInput('');
      pushToast({
        title: 'Razorpay order created',
        description: `Order ${checkout.razorpayOrder.orderId} ready for payment verification.`,
        type: 'info',
      });

      if (
        !isLocalSandboxOrder(checkout.razorpayOrder.keyId, checkout.razorpayOrder.orderId) &&
        checkout.razorpayOrder.keyId
      ) {
        await openRazorpayStandardPopup({
          keyId: checkout.razorpayOrder.keyId,
          amountPaise: checkout.razorpayOrder.amountPaise,
          currency: checkout.razorpayOrder.currency,
          orderId: checkout.razorpayOrder.orderId,
          title: 'Roomorah SaaS Subscription',
          description: `${plan.name} (${billingCycle})`,
          onSuccess: (rzpRes) => {
            void (async () => {
              setBusyAction('verify');
              try {
                const verifyRes = await apiClient.verifySubscriptionPayment({
                  razorpayOrderId: rzpRes.razorpay_order_id,
                  razorpayPaymentId: rzpRes.razorpay_payment_id,
                  razorpaySignature: rzpRes.razorpay_signature,
                  paymentMethod: preferredMethod,
                });
                pushToast({
                  title: `${verifyRes.data.subscription.plan.name} activated`,
                  type: 'success',
                });
                setActiveCheckout(null);
                setCouponPreview(null);
                await loadData();
              } catch (err) {
                pushToast({
                  title: err instanceof ApiClientError ? err.message : t('contact.form.errorDesc'),
                  type: 'error',
                });
              } finally {
                setBusyAction(null);
              }
            })();
          },
        });
      }
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateSandboxSubscription = async () => {
    if (!activeCheckout) return;
    setBusyAction('sandbox');
    try {
      const res = await apiClient.simulateSandboxSubscriptionPayment({
        razorpayOrderId: activeCheckout.razorpayOrder.orderId,
        paymentMethod: preferredMethod,
      });
      pushToast({
        title: `${res.data.subscription.plan.name} activated`,
        type: 'success',
      });
      setActiveCheckout(null);
      setCouponPreview(null);
      await loadData();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCheckout) return;
    setBusyAction('verify');
    try {
      const res = await apiClient.verifySubscriptionPayment({
        razorpayOrderId: activeCheckout.razorpayOrder.orderId,
        razorpayPaymentId: razorpayPaymentIdInput.trim(),
        razorpaySignature: razorpaySignatureInput.trim(),
        paymentMethod: preferredMethod,
      });
      pushToast({
        title: `${res.data.subscription.plan.name} activated`,
        type: 'success',
      });
      setActiveCheckout(null);
      setCouponPreview(null);
      await loadData();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateFailure = async () => {
    if (!activeCheckout) return;
    setBusyAction('fail');
    try {
      await apiClient.recordSubscriptionPaymentFailure({
        razorpayOrderId: activeCheckout.razorpayOrder.orderId,
        failureCode: 'PAYMENT_DECLINED',
        failureReason: 'Payment cancelled or declined at gateway',
      });
      pushToast({
        title: 'Payment failure recorded safely',
        type: 'info',
      });
      setActiveCheckout(null);
      await loadData();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRenew = async () => {
    setBusyAction('renew');
    try {
      const res = await apiClient.renewCurrentSubscription(preferredMethod);
      if (res.data.reactivated) {
        pushToast({ title: 'Subscription auto-continuation restored', type: 'success' });
        await loadData();
      } else if (res.data.checkout) {
        setActiveCheckout(res.data.checkout);
        setRazorpayPaymentIdInput(`pay_renew_${Date.now()}`);
      }
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDowngrade = async (targetPlanCode: string, immediate = false) => {
    setBusyAction(`downgrade:${targetPlanCode}`);
    try {
      await apiClient.downgradeSubscription({
        targetPlanCode,
        billingCycle,
        immediate,
      });
      pushToast({
        title:
          immediate || targetPlanCode === 'free'
            ? `Switched to ${targetPlanCode}`
            : `Downgrade to ${targetPlanCode} scheduled at period end`,
        type: 'success',
      });
      await loadData();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction('cancel');
    try {
      await apiClient.cancelSubscription({
        immediate: false,
        reason: cancelReason.trim() || undefined,
      });
      pushToast({
        title: 'Subscription set to cancel at period end. All PG data remains safe.',
        type: 'info',
      });
      setCancelOpen(false);
      setCancelReason('');
      await loadData();
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async (invoiceId: string, invoiceNumber: string) => {
    setBusyAction(`pdf:${invoiceId}`);
    try {
      const blob = await apiClient.downloadSubscriptionInvoicePdf(invoiceId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `roomorah-${invoiceNumber}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      pushToast({
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (errorMsg && !data) {
    return (
      <ErrorState
        title={t('subscriptions.title')}
        description={errorMsg}
        retryLabel="Retry"
        onRetry={() => void loadData()}
      />
    );
  }

  if (!data) return null;

  const {
    subscription,
    usage,
    overLimitFields,
    availablePlans,
    recentInvoices,
    recentTransactions,
  } = data;
  const currentPlan = subscription.plan;
  const currentMonthlyPrice = Number(currentPlan.monthlyPriceInr);

  return (
    <div className="space-y-6">
      <SeoHead
        title={`${t('subscriptions.title')} — Roomorah`}
        description={t('subscriptions.subtitle')}
        basePath="/app/subscription"
        noindex
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary">
            {t('subscriptions.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('subscriptions.subtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-border-default bg-surface-card p-1">
            <button
              type="button"
              onClick={() => {
                setBillingCycle('monthly');
                setCouponPreview(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                billingCycle === 'monthly'
                  ? 'bg-brand-600 text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => {
                setBillingCycle('yearly');
                setCouponPreview(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                billingCycle === 'yearly'
                  ? 'bg-brand-600 text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Yearly (Save 2 Months)
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="me-1.5 h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {(subscription.isInGracePeriod || subscription.isExpired || overLimitFields.length > 0) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">
                {subscription.isExpired
                  ? 'Your paid subscription has expired — all PG data & billing exports remain accessible.'
                  : subscription.isInGracePeriod
                    ? `Grace period active until ${subscription.gracePeriodEndsAt?.slice(0, 10) ?? ''}.`
                    : `Resource usage exceeds ${currentPlan.name} limit (${overLimitFields.join(', ')}).`}
              </p>
              <p className="mt-0.5 text-xs opacity-90">
                Renew or upgrade below to restore full plan capacity cleanly.
              </p>
            </div>
          </div>
          {canManage && !currentPlan.isDefaultFree && (
            <Button size="sm" variant="primary" onClick={() => void handleRenew()}>
              {t('subscriptions.renewBtn')}
            </Button>
          )}
        </div>
      )}

      {/* Current Subscription Summary & Usage */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t('subscriptions.currentPlan')}
                </p>
                <CardTitle as="h2" className="mt-1 flex items-center gap-2 text-xl">
                  <Sparkles className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  {currentPlan.name}
                </CardTitle>
              </div>
              <Badge variant={STATUS_BADGE_VARIANT[subscription.status] ?? 'neutral'}>
                {t(`subscriptions.status.${subscription.status}` as 'subscriptions.status.active')}
              </Badge>
            </div>
            <CardDescription>{currentPlan.tagline || currentPlan.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-surface-subtle p-3">
                <p className="text-xs text-ink-muted">Started</p>
                <p className="mt-1 font-semibold text-ink-primary">
                  {subscription.currentPeriodStart.slice(0, 10)}
                </p>
              </div>
              <div className="rounded-xl bg-surface-subtle p-3">
                <p className="text-xs text-ink-muted">Expires / Renewal Date</p>
                <p className="mt-1 font-semibold text-ink-primary">
                  {subscription.currentPeriodEnd
                    ? subscription.currentPeriodEnd.slice(0, 10)
                    : 'No Expiry'}
                </p>
              </div>
              <div className="rounded-xl bg-surface-subtle p-3">
                <p className="text-xs text-ink-muted">Remaining Time</p>
                <p className="mt-1 font-semibold text-ink-primary">
                  {subscription.remainingDays !== null
                    ? `${subscription.remainingDays} days`
                    : t('subscriptions.noExpiry')}
                </p>
              </div>
            </div>

            {subscription.pendingPlan && (
              <p className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                Scheduled plan change to {subscription.pendingPlan.name} at period end.
              </p>
            )}

            {canManage && !currentPlan.isDefaultFree && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="primary"
                  loading={busyAction === 'renew'}
                  onClick={() => void handleRenew()}
                >
                  {t('subscriptions.renewBtn')}
                </Button>
                {!subscription.cancelAtPeriodEnd && (
                  <Button size="sm" variant="outline" onClick={() => setCancelOpen(true)}>
                    {t('subscriptions.cancelBtn')}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle as="h2">{t('subscriptions.usageTitle')}</CardTitle>
            <CardDescription>Live PG inventory usage against active plan limits</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <UsageRow
              label="PG Properties"
              used={usage.propertiesCount}
              limit={currentPlan.maxProperties}
            />
            <UsageRow label="Rooms" used={usage.roomsCount} limit={currentPlan.maxRooms} />
            <UsageRow label="Beds" used={usage.bedsCount} limit={currentPlan.maxBeds} />
            <UsageRow label="Tenants" used={usage.tenantsCount} limit={currentPlan.maxTenants} />
            <UsageRow
              label="Staff Accounts"
              used={usage.staffCount}
              limit={currentPlan.maxStaffAccounts}
            />
          </CardContent>
        </Card>
      </div>

      {/* Coupon & Payment Method Controls */}
      {canManage && (
        <Card>
          <CardContent className="flex flex-wrap items-end justify-between gap-4 p-4">
            <form onSubmit={handleApplyCoupon} className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label
                  htmlFor="preview-plan-select"
                  className="mb-1 block text-xs font-semibold text-ink-secondary"
                >
                  Target Paid Plan
                </label>
                <Select
                  id="preview-plan-select"
                  value={previewPlanCode}
                  onChange={(e) => {
                    setPreviewPlanCode(e.target.value);
                    setCouponPreview(null);
                  }}
                  options={availablePlans
                    .filter((p) => !p.isDefaultFree)
                    .map((p) => ({ value: p.code, label: p.name }))}
                />
              </div>
              <div className="w-60">
                <label
                  htmlFor="sub-coupon-input"
                  className="mb-1 block text-xs font-semibold text-ink-secondary"
                >
                  Promotional Coupon
                </label>
                <Input
                  id="sub-coupon-input"
                  placeholder={t('subscriptions.couponPlaceholder')}
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                />
              </div>
              <Button type="submit" variant="outline" loading={busyAction === 'coupon'}>
                <Tag className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t('subscriptions.applyCoupon')}
              </Button>
            </form>

            <div className="w-48">
              <label
                htmlFor="sub-method-select"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Preferred Payment Method
              </label>
              <Select
                id="sub-method-select"
                value={preferredMethod}
                onChange={(e) =>
                  setPreferredMethod(e.target.value as 'upi' | 'card' | 'netbanking' | 'wallet')
                }
                options={[
                  { value: 'upi', label: 'UPI (GPay / PhonePe)' },
                  { value: 'card', label: 'Credit / Debit Card' },
                  { value: 'netbanking', label: 'Net Banking' },
                  { value: 'wallet', label: 'Wallets' },
                ]}
              />
            </div>
          </CardContent>
          {couponPreview && (
            <div className="border-t border-border-default bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
              <strong>{couponPreview.couponCode}:</strong> Subtotal{' '}
              {formatCurrency(Number(couponPreview.subtotalAmount))} − Discount{' '}
              {formatCurrency(Number(couponPreview.discountAmount))} + 18% GST{' '}
              {formatCurrency(Number(couponPreview.taxAmount))} ={' '}
              <strong>Payable {formatCurrency(Number(couponPreview.totalAmount))}</strong>
            </div>
          )}
        </Card>
      )}

      {/* Plan Comparison Cards */}
      <div>
        <h2 className="mb-3 text-lg font-bold text-ink-primary">Available Roomorah SaaS Plans</h2>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {availablePlans.map((plan) => {
            const isCurrent = plan.id === currentPlan.id;
            const planMonthly = Number(plan.monthlyPriceInr);
            const displayPrice =
              billingCycle === 'yearly' ? Number(plan.yearlyPriceInr) : planMonthly;
            const isUpgrade = planMonthly > currentMonthlyPrice;
            const isDowngrade = planMonthly < currentMonthlyPrice;

            return (
              <Card
                key={plan.id}
                elevated={plan.code === 'professional'}
                className={isCurrent ? 'border-2 border-brand-600' : ''}
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle as="h3">{plan.name}</CardTitle>
                    {isCurrent && <Badge variant="brand">Current</Badge>}
                  </div>
                  <CardDescription>{plan.tagline}</CardDescription>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-2xl font-extrabold text-ink-primary">
                      {displayPrice === 0 ? 'Free' : formatCurrency(displayPrice)}
                    </span>
                    {displayPrice > 0 && (
                      <span className="text-xs text-ink-muted">
                        / {billingCycle === 'yearly' ? 'year' : 'month'} + GST
                      </span>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-1.5 text-xs text-ink-secondary">
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      {plan.maxProperties
                        ? `Up to ${plan.maxProperties} PG properties`
                        : 'Unlimited PG properties'}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      {plan.maxBeds ? `Up to ${plan.maxBeds} beds` : 'Unlimited beds & tenants'}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      {plan.maxStaffAccounts
                        ? `Up to ${plan.maxStaffAccounts} staff accounts`
                        : 'Unlimited staff & custom RBAC'}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      {plan.featureFlags.automatedReminders
                        ? 'Automated reminders & BI analytics'
                        : plan.featureFlags.expenseManagement
                          ? 'Expenses, GST reports & emails'
                          : 'Core PG, rent & complaint tracking'}
                    </li>
                  </ul>

                  {canManage && !isCurrent && (
                    <div className="pt-2">
                      {isUpgrade || planMonthly > 0 ? (
                        <Button
                          className="w-full"
                          variant={isUpgrade ? 'primary' : 'outline'}
                          loading={busyAction === `checkout:${plan.code}`}
                          onClick={() => void handleStartCheckout(plan)}
                        >
                          <CreditCard className="me-1.5 h-4 w-4" aria-hidden="true" />
                          {isUpgrade ? t('subscriptions.upgradeBtn') : 'Switch & Pay'}
                        </Button>
                      ) : null}
                      {isDowngrade && (
                        <Button
                          className="mt-2 w-full"
                          variant="outline"
                          size="sm"
                          loading={busyAction === `downgrade:${plan.code}`}
                          onClick={() => void handleDowngrade(plan.code, plan.isDefaultFree)}
                        >
                          {t('subscriptions.downgradeBtn')} to {plan.name}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* GST Invoices & Gateway Payment History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-brand-600" aria-hidden="true" />
              {t('subscriptions.billingHistory')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentInvoices.length === 0 ? (
              <EmptyState
                title="No subscription invoices yet"
                description="Upgrade to Starter or Professional anytime to receive GST tax invoices here."
              />
            ) : (
              <div className="space-y-3">
                {recentInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ink-primary">
                        {inv.invoiceNumber} — {inv.planNameSnapshot}
                      </p>
                      <p className="text-ink-muted">
                        Total {formatCurrency(Number(inv.totalAmount))} (incl. GST{' '}
                        {formatCurrency(Number(inv.taxAmount))}) · {inv.issuedAt.slice(0, 10)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={inv.status === 'paid' ? 'success' : 'warning'}>
                        {inv.status}
                      </Badge>
                      <Button size="sm" variant="ghost" onClick={() => setPreviewInvoice(inv)}>
                        <Eye className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        Preview
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyAction === `pdf:${inv.id}`}
                        onClick={() => void handleDownloadPdf(inv.id, inv.invoiceNumber)}
                      >
                        <Download className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        PDF
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              {t('subscriptions.transactionsHistory')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentTransactions.length === 0 ? (
              <EmptyState
                title="No gateway transactions yet"
                description="Razorpay checkout attempts, captures, failures, and refunds appear here."
              />
            ) : (
              <div className="space-y-3">
                {recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ink-primary">
                        {tx.targetPlanName} ({tx.targetBillingCycle}) —{' '}
                        {formatCurrency(Number(tx.amount))}
                      </p>
                      <p className="text-ink-muted">
                        Order: {tx.gatewayOrderId}
                        {tx.gatewayPaymentId ? ` · Pay: ${tx.gatewayPaymentId}` : ''}
                      </p>
                      {tx.failureReason && <p className="text-rose-600">{tx.failureReason}</p>}
                    </div>
                    <Badge
                      variant={
                        tx.status === 'captured'
                          ? 'success'
                          : tx.status === 'failed'
                            ? 'error'
                            : 'neutral'
                      }
                    >
                      {tx.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Razorpay Server-Side Signature Verification Checkout Modal */}
      <Modal
        open={Boolean(activeCheckout)}
        onClose={() => setActiveCheckout(null)}
        title="Verify Razorpay Subscription Payment"
      >
        {activeCheckout && (
          <form onSubmit={handleVerifyPayment} className="space-y-4">
            <div className="rounded-xl bg-surface-subtle p-3 text-xs space-y-1">
              <p>
                <strong>Order ID:</strong> {activeCheckout.razorpayOrder.orderId}
              </p>
              <p>
                <strong>Invoice:</strong> {activeCheckout.invoice.invoiceNumber} —{' '}
                {formatCurrency(Number(activeCheckout.invoice.totalAmount))} (CGST{' '}
                {formatCurrency(Number(activeCheckout.invoice.cgstAmount))} + SGST{' '}
                {formatCurrency(Number(activeCheckout.invoice.sgstAmount))})
              </p>
              <p>
                <strong>Mode:</strong> {activeCheckout.razorpayOrder.mode.toUpperCase()} ·{' '}
                {preferredMethod.toUpperCase()}
              </p>
            </div>

            {isLocalSandboxOrder(
              activeCheckout.razorpayOrder.keyId,
              activeCheckout.razorpayOrder.orderId,
            ) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300/70 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="text-xs">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300">
                    Local Sandbox Mode Ready
                  </p>
                  <p className="text-emerald-700 dark:text-emerald-400">
                    Click once to complete HMAC-verified sandbox payment, activate the plan, and
                    issue your GST Tax Invoice.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={busyAction === 'sandbox'}
                  onClick={() => void handleSimulateSandboxSubscription()}
                >
                  One-Click Sandbox Pay &amp; Activate Plan
                </Button>
              </div>
            )}

            <div>
              <label
                htmlFor="rzp-pay-id"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Razorpay Payment ID
              </label>
              <Input
                id="rzp-pay-id"
                required
                value={razorpayPaymentIdInput}
                onChange={(e) => setRazorpayPaymentIdInput(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="rzp-sig-input"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Razorpay HMAC-SHA256 Signature
              </label>
              <Input
                id="rzp-sig-input"
                required
                placeholder="Paste gateway callback signature to verify on backend"
                value={razorpaySignatureInput}
                onChange={(e) => setRazorpaySignatureInput(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                loading={busyAction === 'fail'}
                onClick={() => void handleSimulateFailure()}
              >
                Mark Payment Failed
              </Button>
              <Button type="submit" variant="primary" loading={busyAction === 'verify'}>
                Verify Signature & Activate Plan
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancel Subscription Modal */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t('subscriptions.cancelBtn')}
      >
        <form onSubmit={handleCancelSubmit} className="space-y-4">
          <p className="text-sm text-ink-secondary">
            Your paid subscription will remain active until the end of the current billing period.
            No PG, tenant, or invoice data is ever deleted.
          </p>
          <div>
            <label
              htmlFor="cancel-reason-input"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Reason (Optional)
            </label>
            <Input
              id="cancel-reason-input"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Seasonal pause or changing plan"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>
              Keep Active
            </Button>
            <Button type="submit" variant="danger" loading={busyAction === 'cancel'}>
              Confirm Cancellation
            </Button>
          </div>
        </form>
      </Modal>

      {/* Branded GST Tax Invoice Preview Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={previewInvoice ? `GST Tax Invoice · ${previewInvoice.invoiceNumber}` : ''}
        size="lg"
      >
        {previewInvoice && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.print()}
                leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Print
              </Button>
              <Button
                size="sm"
                variant="primary"
                loading={busyAction === `pdf:${previewInvoice.id}`}
                onClick={() =>
                  void handleDownloadPdf(previewInvoice.id, previewInvoice.invoiceNumber)
                }
                leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Download PDF
              </Button>
            </div>

            <SignatureDocumentShell
              docKind="SUB"
              docPill="GST TAX INVOICE"
              docNumber={previewInvoice.invoiceNumber}
              sealDate={previewInvoice.issuedAt.slice(0, 10)}
              brandTitle="Roomorah Technologies"
              brandSubtitle="PG Management SaaS Platform · SAC 998314 (Cloud Software)"
              statusLabel={previewInvoice.status.toUpperCase()}
              statusVariant={previewInvoice.status === 'paid' ? 'success' : 'warning'}
              heroMetricLabel="Total Invoice (Incl. GST)"
              heroMetricValue={formatCurrency(Number(previewInvoice.totalAmount))}
              heroMetricSub={`Paid: ${formatCurrency(Number(previewInvoice.amountPaid))}`}
              accentTone="indigo"
              leftCard={{
                eyebrow: 'Supplier / Platform',
                accent: 'brand',
                title: 'Roomorah Technologies (India)',
                subtitle: 'SAC 998314 · Cloud Software & SaaS Platform',
                rows: [
                  {
                    label: 'Subscription Plan',
                    value: `${previewInvoice.planNameSnapshot} (${previewInvoice.billingCycle.toUpperCase()})`,
                  },
                  {
                    label: 'Service Period',
                    value: `${previewInvoice.periodStart.slice(0, 10)} to ${previewInvoice.periodEnd.slice(0, 10)}`,
                  },
                  {
                    label: 'Gateway Reference',
                    value: (
                      <span className="font-mono">
                        {previewInvoice.gatewayReference ?? 'Pending Verification'}
                      </span>
                    ),
                  },
                ],
              }}
              rightCard={{
                eyebrow: 'Billed Subscriber',
                accent: 'teal',
                title: previewInvoice.customerNameSnapshot,
                subtitle: previewInvoice.customerEmailSnapshot ?? 'Registered Workspace Owner',
                rows: [
                  {
                    label: 'Customer GSTIN',
                    value: previewInvoice.customerGstinSnapshot ?? 'Unregistered',
                  },
                  {
                    label: 'Issued Date',
                    value: previewInvoice.issuedAt.slice(0, 10),
                  },
                  {
                    label: 'Due Date',
                    value: previewInvoice.dueAt.slice(0, 10),
                  },
                ],
              }}
              footerNote="Computer-generated GST Tax Invoice under Indian SAC 998314. No physical signature required."
            >
              <div className="overflow-x-auto rounded-xl border border-border-default">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-surface-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-3 font-bold">Charges & GST Breakdown</th>
                      <th className="px-4 py-3 text-right font-bold">Rate / Code</th>
                      <th className="px-4 py-3 text-right font-bold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-ink-primary">
                        Roomorah {previewInvoice.planNameSnapshot} Subscription
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-ink-muted">
                        {previewInvoice.billingCycle.toUpperCase()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {formatCurrency(Number(previewInvoice.subtotalAmount))}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-emerald-700 dark:text-emerald-300">
                        Promotional / Coupon Discount
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-ink-muted">
                        CREDIT
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        -{formatCurrency(Number(previewInvoice.discountAmount))}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-ink-primary">Taxable Value</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-ink-muted">
                        SAC 998314
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {formatCurrency(Number(previewInvoice.taxableAmount))}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-ink-secondary">Central GST (CGST)</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-ink-muted">
                        {previewInvoice.cgstRatePercent}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {formatCurrency(Number(previewInvoice.cgstAmount))}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-ink-secondary">State GST (SGST)</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-ink-muted">
                        {previewInvoice.sgstRatePercent}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {formatCurrency(Number(previewInvoice.sgstAmount))}
                      </td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-950 text-white">
                      <td className="px-4 py-3 font-extrabold uppercase tracking-wider text-indigo-200">
                        Total SaaS Tax Invoice
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-300">
                        GST{' '}
                        {Number(previewInvoice.cgstRatePercent) +
                          Number(previewInvoice.sgstRatePercent)}
                        %
                      </td>
                      <td className="px-4 py-3 text-right text-base font-extrabold">
                        {formatCurrency(Number(previewInvoice.totalAmount))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </SignatureDocumentShell>
          </div>
        )}
      </Modal>
    </div>
  );
}
