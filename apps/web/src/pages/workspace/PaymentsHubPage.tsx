import type {
  InvoiceData,
  PaymentData,
  PaymentMethod,
  PaymentReceiptData,
  PaymentReconciliationData,
  PaymentRefundData,
  PaymentReminderData,
  PaymentReminderLogData,
  PaymentReportsSummaryData,
  PaymentStatus,
  PropertyData,
  RazorpayOrderData,
  ReconciliationSource,
  ReconciliationStatus,
  TenantData,
} from '@roomorah/shared-types';
import {
  ArrowUpRight,
  BarChart3,
  BellRing,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileCheck2,
  GitCompare,
  IndianRupee,
  Printer,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { isLocalSandboxOrder, openRazorpayStandardPopup } from '../../lib/razorpay-checkout';
import { SeoHead } from '../../seo/SeoHead';

export type PaymentsHubTab =
  'dashboard' | 'collect' | 'history' | 'receipts' | 'refunds' | 'reconciliation' | 'reminders';

const PAYMENT_STATUS_BADGE: Record<
  PaymentStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error'
> = {
  initiated: 'neutral',
  pending: 'warning',
  successful: 'success',
  failed: 'error',
  reversed: 'neutral',
  partially_refunded: 'warning',
  refunded: 'brand',
};

const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'upi',
  'bank_transfer',
  'neft',
  'rtgs',
  'imps',
  'cheque',
  'payment_gateway',
  'other',
];

const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'initiated',
  'pending',
  'successful',
  'failed',
  'reversed',
  'partially_refunded',
  'refunded',
];

export function PaymentsHubPage({ initialTab = 'dashboard' }: { initialTab?: PaymentsHubTab }) {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<PaymentsHubTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);
  const [summary, setSummary] = useState<PaymentReportsSummaryData | null>(null);
  const [payments, setPayments] = useState<readonly PaymentData[]>([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [paymentsTotalPages, setPaymentsTotalPages] = useState(1);

  const [receipts, setReceipts] = useState<readonly PaymentReceiptData[]>([]);
  const [refunds, setRefunds] = useState<readonly PaymentRefundData[]>([]);
  const [reconciliations, setReconciliations] = useState<readonly PaymentReconciliationData[]>([]);
  const [unmatchedPayments, setUnmatchedPayments] = useState<readonly PaymentData[]>([]);
  const [reminders, setReminders] = useState<readonly PaymentReminderData[]>([]);
  const [reminderLogs, setReminderLogs] = useState<readonly PaymentReminderLogData[]>([]);

  // Dashboard & History filters
  const [propertyFilter, setPropertyFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | ''>('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | ''>('');

  // Collection state
  const [collectTenantId, setCollectTenantId] = useState(searchParams.get('tenantId') ?? '');
  const [tenantInvoices, setTenantInvoices] = useState<readonly InvoiceData[]>([]);
  const [collectInvoiceId, setCollectInvoiceId] = useState(searchParams.get('invoiceId') ?? '');
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>('cash');
  const [collectCustomLabel, setCollectCustomLabel] = useState('');
  const [collectTxRef, setCollectTxRef] = useState('');
  const [collectNotes, setCollectNotes] = useState('');
  const [collectAllowOverpay, setCollectAllowOverpay] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);

  // Razorpay online checkout state
  const [activeOrder, setActiveOrder] = useState<RazorpayOrderData | null>(null);
  const [rzpPaymentId, setRzpPaymentId] = useState('');
  const [rzpSignature, setRzpSignature] = useState('');

  // Reconciliation form
  const [recPaymentId, setRecPaymentId] = useState('');
  const [recSource, setRecSource] = useState<ReconciliationSource>('upi_utr');
  const [recRef, setRecRef] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recStatus, setRecStatus] = useState<ReconciliationStatus>('matched');
  const [recNotes, setRecNotes] = useState('');

  // Reminder schedule form
  const [remId, setRemId] = useState<string | null>(null);
  const [remScheduleName, setRemScheduleName] = useState('Monthly Rent Reminders');
  const [remUpcomingDays, setRemUpcomingDays] = useState('3');
  const [remDueToday, setRemDueToday] = useState(true);
  const [remOverdueInterval, setRemOverdueInterval] = useState('3');
  const [remPartialBalance, setRemPartialBalance] = useState(true);
  const [remInApp, setRemInApp] = useState(true);
  const [remEmail, setRemEmail] = useState(true);
  const [remWhatsapp, setRemWhatsapp] = useState(false);
  const [remEnabled, setRemEnabled] = useState(true);

  const canCollect = hasPermission('payments.collect') || hasPermission('payments.record_offline');
  const canReconcile = hasPermission('payments.reconcile');
  const canManageReminders = hasPermission('payment_reminders.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        propsRes,
        tenantsRes,
        sumRes,
        payRes,
        recRes,
        refRes,
        reconRes,
        unmRes,
        remRes,
        remHistRes,
      ] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listTenants({ status: 'active', limit: 50 }),
        apiClient.getPaymentReportsSummary({
          propertyId: propertyFilter || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        }),
        apiClient.listPayments({
          propertyId: propertyFilter || undefined,
          paymentMethod: methodFilter || undefined,
          status: statusFilter || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          search: searchTerm.trim() || undefined,
          page: paymentsPage,
          limit: 15,
        }),
        apiClient.listReceipts({ limit: 30 }),
        apiClient.listRefunds({ limit: 30 }),
        apiClient.listReconciliations(),
        apiClient.listUnmatchedPayments(),
        apiClient.listPaymentReminders(),
        apiClient.listPaymentReminderHistory(),
      ]);

      setProperties(propsRes.data.properties);
      setTenants(tenantsRes.data.items);
      setSummary(sumRes.data);
      setPayments(payRes.data.items);
      setPaymentsTotal(payRes.data.total);
      setPaymentsTotalPages(payRes.data.totalPages);
      setReceipts(recRes.data.items);
      setRefunds(refRes.data.items);
      setReconciliations(reconRes.data.records);
      setUnmatchedPayments(unmRes.data.payments);
      setReminders(remRes.data.reminders);
      const firstRem = remRes.data.reminders[0];
      if (firstRem && !remId) {
        setRemId(firstRem.id);
        setRemScheduleName(firstRem.scheduleName);
        setRemUpcomingDays(String(firstRem.upcomingDueDays));
        setRemDueToday(firstRem.remindDueToday);
        setRemOverdueInterval(String(firstRem.overdueIntervalDays));
        setRemPartialBalance(firstRem.remindPartialBalance);
        setRemInApp(firstRem.channelInApp);
        setRemEmail(firstRem.channelEmail);
        setRemWhatsapp(firstRem.channelWhatsapp);
        setRemEnabled(firstRem.isEnabled);
      }
      setReminderLogs(remHistRes.data.logs ?? []);

      if (!collectTenantId && tenantsRes.data.items[0]) {
        setCollectTenantId(tenantsRes.data.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [
    propertyFilter,
    fromDate,
    toDate,
    methodFilter,
    statusFilter,
    searchTerm,
    paymentsPage,
    collectTenantId,
    remId,
    t,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!collectTenantId) {
      setTenantInvoices([]);
      return;
    }
    let cancelled = false;
    void apiClient
      .listInvoices({ tenantId: collectTenantId, limit: 50 })
      .then((res) => {
        if (cancelled) return;
        const open = res.data.items.filter(
          (inv) =>
            inv.status === 'issued' || inv.status === 'partially_paid' || inv.status === 'overdue',
        );
        setTenantInvoices(open);
        if (open.length > 0) {
          const preselected = open.find((inv) => inv.id === collectInvoiceId) ?? open[0]!;
          setCollectInvoiceId(preselected.id);
          setCollectAmount(preselected.balanceDue);
        } else {
          setCollectInvoiceId('');
          setCollectAmount('');
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [collectTenantId]);

  const handleInvoiceChange = (invId: string) => {
    setCollectInvoiceId(invId);
    const inv = tenantInvoices.find((i) => i.id === invId);
    if (inv) {
      setCollectAmount(inv.balanceDue);
    }
  };

  const handleOfflinePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectInvoiceId || !collectAmount) return;
    setBusy(true);
    try {
      const res = await apiClient.collectPayment({
        invoiceId: collectInvoiceId,
        amount: collectAmount,
        paymentMethod: collectMethod,
        customMethodLabel: collectMethod === 'other' ? collectCustomLabel : null,
        transactionReference: collectTxRef.trim() || null,
        notes: collectNotes.trim() || null,
        allowOverpayment: collectAllowOverpay,
        isOffline: true,
      });

      const createdPayment = res.data.payment;
      if (proofFile && createdPayment) {
        const fd = new FormData();
        fd.append('file', proofFile);
        await apiClient.uploadPaymentProof(createdPayment.id, fd);
      }

      pushToast({ type: 'success', title: t('payments.collect.successToast') });
      setCollectTxRef('');
      setCollectNotes('');
      setProofFile(null);
      setActiveTab('history');
      await loadData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRazorpayOrder = async () => {
    if (!collectInvoiceId) return;
    setBusy(true);
    try {
      const res = await apiClient.createRazorpayOrder({
        invoiceId: collectInvoiceId,
        amount: collectAmount || undefined,
        notes: collectNotes.trim() || null,
      });
      const order = res.data.order;
      setActiveOrder(order);
      pushToast({ type: 'success', title: `Order ${order.gatewayOrderId} created` });

      if (!isLocalSandboxOrder(order.keyId, order.gatewayOrderId) && order.keyId) {
        const opened = await openRazorpayStandardPopup({
          keyId: order.keyId,
          amountPaise: Math.round(Number(order.amount) * 100),
          currency: order.currency,
          orderId: order.gatewayOrderId,
          title: 'Roomorah Rent Payment',
          description: `PG Invoice Settlement (${order.gatewayOrderId})`,
          onSuccess: (rzpRes) => {
            void (async () => {
              setBusy(true);
              try {
                await apiClient.verifyRazorpayPayment({
                  razorpayOrderId: rzpRes.razorpay_order_id,
                  razorpayPaymentId: rzpRes.razorpay_payment_id,
                  razorpaySignature: rzpRes.razorpay_signature,
                });
                pushToast({ type: 'success', title: t('payments.collect.successToast') });
                setActiveOrder(null);
                setRzpPaymentId('');
                setRzpSignature('');
                setActiveTab('history');
                await loadData();
              } catch (err) {
                pushToast({
                  type: 'error',
                  title: err instanceof Error ? err.message : t('common.error'),
                });
              } finally {
                setBusy(false);
              }
            })();
          },
        });
        if (!opened) {
          pushToast({
            type: 'info',
            title: 'Razorpay popup blocked or offline — verify signature below.',
          });
        }
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateSandboxPayment = async () => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      await apiClient.simulateSandboxRazorpayPayment({
        razorpayOrderId: activeOrder.gatewayOrderId,
      });
      pushToast({ type: 'success', title: t('payments.collect.successToast') });
      setActiveOrder(null);
      setRzpPaymentId('');
      setRzpSignature('');
      setActiveTab('history');
      await loadData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyRazorpayPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    setBusy(true);
    try {
      await apiClient.verifyRazorpayPayment({
        razorpayOrderId: activeOrder.gatewayOrderId,
        razorpayPaymentId: rzpPaymentId.trim(),
        razorpaySignature: rzpSignature.trim(),
      });
      pushToast({ type: 'success', title: t('payments.collect.successToast') });
      setActiveOrder(null);
      setRzpPaymentId('');
      setRzpSignature('');
      setActiveTab('history');
      await loadData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleShareReceipt = async (receipt: PaymentReceiptData) => {
    const text = `${receipt.receiptNumber} | ${receipt.tenantNameSnapshot} | ${receipt.invoiceNumberSnapshot} | Received INR ${receipt.amountReceived} | Remaining INR ${receipt.remainingBalance}`;
    await navigator.clipboard?.writeText(text).catch(() => {});
    pushToast({ type: 'success', title: t('receipts.shareCopied') });
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.createReconciliation({
        paymentId: recPaymentId || null,
        matchSource: recSource,
        externalReference: recRef.trim(),
        matchedAmount: recAmount,
        reconciliationStatus: recStatus,
        notes: recNotes.trim() || null,
      });
      pushToast({ type: 'success', title: t('reconciliation.savedToast') });
      setRecRef('');
      setRecAmount('');
      setRecNotes('');
      await loadData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.upsertPaymentReminder({
        id: remId,
        propertyId: propertyFilter || null,
        scheduleName: remScheduleName.trim(),
        upcomingDueDays: Number.parseInt(remUpcomingDays, 10) || 3,
        remindDueToday: remDueToday,
        overdueIntervalDays: Number.parseInt(remOverdueInterval, 10) || 3,
        remindPartialBalance: remPartialBalance,
        channelInApp: remInApp,
        channelEmail: remEmail,
        channelWhatsapp: remWhatsapp,
        isEnabled: remEnabled,
      });
      pushToast({ type: 'success', title: t('reminders.savedToast') });
      await loadData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchReminders = async () => {
    setBusy(true);
    try {
      const res = await apiClient.dispatchPaymentReminders();
      pushToast({
        type: 'success',
        title: `${t('reminders.dispatchedToast')} (${res.data.sentCount} sent, ${res.data.skippedCount} skipped)`,
      });
      await loadData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.payments.title')}
        description={t('seo.payments.description')}
        basePath="/app/payments"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-brand-600" aria-hidden="true" />
              <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary">
                {t('payments.title')}
              </h1>
            </div>
            <p className="mt-1 text-sm text-ink-secondary">{t('payments.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={localizedPath('/app/billing')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              <span>{t('workspace.nav.rent')}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {canCollect && (
              <Button
                type="button"
                size="sm"
                onClick={() => setActiveTab('collect')}
                leftIcon={<Wallet className="h-4 w-4" aria-hidden="true" />}
              >
                {t('payments.nav.collect')}
              </Button>
            )}
          </div>
        </div>

        {/* Workspace Tab Navigation */}
        <div
          className="flex flex-wrap gap-2 rounded-2xl border border-line-subtle bg-surface-card p-2"
          role="tablist"
        >
          {(
            [
              { id: 'dashboard', label: t('payments.nav.dashboard'), icon: BarChart3 },
              ...(canCollect
                ? [{ id: 'collect' as const, label: t('payments.nav.collect'), icon: Wallet }]
                : []),
              {
                id: 'history',
                label: `${t('payments.nav.history')} (${paymentsTotal})`,
                icon: CreditCard,
              },
              {
                id: 'receipts',
                label: `${t('payments.nav.receipts')} (${receipts.length})`,
                icon: FileCheck2,
              },
              {
                id: 'refunds',
                label: `${t('payments.nav.refunds')} (${refunds.length})`,
                icon: RotateCcw,
              },
              ...(canReconcile
                ? [
                    {
                      id: 'reconciliation' as const,
                      label: t('payments.nav.reconciliation'),
                      icon: GitCompare,
                    },
                  ]
                : []),
              ...(canManageReminders
                ? [
                    {
                      id: 'reminders' as const,
                      label: t('payments.nav.reminders'),
                      icon: BellRing,
                    },
                  ]
                : []),
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                  selected
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Property & Date Filter Bar */}
        <Card>
          <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              aria-label={t('dashboard.topNav.propertyFilter')}
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setPaymentsPage(1);
              }}
              options={[
                { value: '', label: t('dashboard.topNav.allProperties') },
                ...properties.map((p) => ({
                  value: p.id,
                  label: `${p.propertyName} (${p.propertyCode})`,
                })),
              ]}
            />
            <Input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPaymentsPage(1);
              }}
            />
            <Input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPaymentsPage(1);
              }}
            />
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                className="pl-9"
                placeholder={t('common.search')}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPaymentsPage(1);
                }}
              />
            </div>
          </CardContent>
        </Card>

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        )}

        {!loading && error && (
          <ErrorState
            title={t('payments.title')}
            description={error}
            retryLabel={t('common.retry')}
            onRetry={() => void loadData()}
          />
        )}

        {/* TAB 1: PAYMENT OVERVIEW DASHBOARD */}
        {!loading && !error && activeTab === 'dashboard' && summary && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: t('payments.kpis.todaysCollections'),
                  value: formatCurrency(Number(summary.todaysCollections)),
                  accent: 'text-emerald-600',
                },
                {
                  label: t('payments.kpis.thisMonthCollections'),
                  value: formatCurrency(Number(summary.thisMonthNetCollections)),
                  accent: 'text-brand-600',
                },
                {
                  label: t('payments.kpis.netCollections'),
                  value: formatCurrency(Number(summary.totalNetCollected)),
                  accent: 'text-indigo-600',
                },
                {
                  label: t('payments.kpis.totalRefunds'),
                  value: formatCurrency(Number(summary.totalRefunds)),
                  accent: 'text-rose-600',
                },
                {
                  label: t('payments.kpis.partialPayments'),
                  value: `${formatCurrency(Number(summary.partialPaymentsTotal))} (${summary.partialPaymentsCount})`,
                  accent: 'text-amber-600',
                },
                {
                  label: t('payments.kpis.onlinePayments'),
                  value: `${formatCurrency(Number(summary.successfulOnlineTotal))} (${summary.successfulOnlineCount})`,
                  accent: 'text-brand-600',
                },
                {
                  label: t('payments.kpis.cashCollections'),
                  value: `${formatCurrency(Number(summary.cashCollectionsTotal))} (${summary.cashCollectionsCount})`,
                  accent: 'text-emerald-600',
                },
                {
                  label: t('payments.kpis.pendingCount'),
                  value: `${summary.pendingTransactionsCount} pending / ${summary.failedTransactionsCount} failed`,
                  accent: 'text-ink-primary',
                },
              ].map((kpi) => (
                <Card key={kpi.label}>
                  <CardContent className="pt-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {kpi.label}
                    </p>
                    <p className={`mt-2 text-2xl font-extrabold ${kpi.accent}`}>{kpi.value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <IndianRupee className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    <span>{t('payments.collect.method')}</span>
                  </CardTitle>
                  <CardDescription>
                    Gross: {formatCurrency(Number(summary.totalGrossCollected))} · Refunds:{' '}
                    {formatCurrency(Number(summary.totalRefunds))}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {summary.methodBreakdown.length === 0 ? (
                    <EmptyState title={t('payments.title')} description={t('payments.empty')} />
                  ) : (
                    summary.methodBreakdown.map((item) => {
                      const gross = Math.max(1, Number(summary.totalGrossCollected));
                      const pct = Math.max(
                        4,
                        Math.min(100, (Number(item.totalAmount) / gross) * 100),
                      );
                      return (
                        <div key={item.method} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span>
                              {t(`payments.method.${item.method}` as Parameters<typeof t>[0])} (
                              {item.count})
                            </span>
                            <span>{formatCurrency(Number(item.totalAmount))}</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t('billing.charts.propertyBreakdown')}
                  </CardTitle>
                  <CardDescription>
                    Outstanding: {formatCurrency(Number(summary.totalOutstanding))} · Overdue:{' '}
                    {formatCurrency(Number(summary.totalOverdue))}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {summary.byProperty.length === 0 ? (
                    <EmptyState title={t('payments.title')} description={t('payments.empty')} />
                  ) : (
                    summary.byProperty.map((prop) => (
                      <div
                        key={prop.propertyId}
                        className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-ink-primary">
                            {prop.propertyName}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {prop.count} tx · Refunds {formatCurrency(Number(prop.refundedAmount))}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-emerald-600">
                            {formatCurrency(Number(prop.netCollected))}
                          </p>
                          <p className="text-xs text-amber-600">
                            Due: {formatCurrency(Number(prop.outstandingAmount))}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: COLLECT PAYMENT (OFFLINE + RAZORPAY ONLINE) */}
        {!loading && !error && activeTab === 'collect' && canCollect && (
          <Card>
            <CardHeader>
              <CardTitle>{t('payments.collect.title')}</CardTitle>
              <CardDescription>{t('payments.collect.subtitle')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                    {t('payments.collect.tenant')}
                  </label>
                  <Select
                    value={collectTenantId}
                    onChange={(e) => setCollectTenantId(e.target.value)}
                    options={tenants.map((ten) => ({
                      value: ten.id,
                      label: `${ten.fullName} (${ten.tenantCode})`,
                    }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                    {t('payments.collect.invoice')}
                  </label>
                  <Select
                    value={collectInvoiceId}
                    onChange={(e) => handleInvoiceChange(e.target.value)}
                    options={
                      tenantInvoices.length === 0
                        ? [{ value: '', label: t('billing.invoices.empty') }]
                        : tenantInvoices.map((inv) => ({
                            value: inv.id,
                            label: `${inv.invoiceNumber} — Balance ${formatCurrency(Number(inv.balanceDue))} (${inv.billingPeriodKey})`,
                          }))
                    }
                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                    {t('payments.collect.amount')}
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                    {t('payments.collect.method')}
                  </label>
                  <Select
                    value={collectMethod}
                    onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}
                    options={PAYMENT_METHODS.map((m) => ({
                      value: m,
                      label: t(`payments.method.${m}` as Parameters<typeof t>[0]),
                    }))}
                  />
                </div>
                {collectMethod !== 'payment_gateway' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                      {t('payments.collect.reference')}
                    </label>
                    <Input
                      value={collectTxRef}
                      onChange={(e) => setCollectTxRef(e.target.value)}
                      placeholder="UTR / NEFT / Cheque #"
                    />
                  </div>
                )}
              </div>

              {collectMethod === 'other' && (
                <Input
                  placeholder={t('payments.collect.customLabel')}
                  value={collectCustomLabel}
                  onChange={(e) => setCollectCustomLabel(e.target.value)}
                />
              )}

              <Textarea
                rows={2}
                placeholder={t('payments.collect.notes')}
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
              />

              {collectMethod !== 'payment_gateway' ? (
                <form onSubmit={(e) => void handleOfflinePaymentSubmit(e)} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                    <label className="inline-flex items-center gap-2 text-sm text-ink-primary">
                      <input
                        type="checkbox"
                        checked={collectAllowOverpay}
                        onChange={(e) => setCollectAllowOverpay(e.target.checked)}
                      />
                      <span>{t('payments.collect.allowOverpay')}</span>
                    </label>
                    <div className="flex items-center gap-2 text-xs text-ink-secondary">
                      <span>{t('payments.detail.uploadProof')}:</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    loading={busy}
                    disabled={!collectInvoiceId || !collectAmount}
                    leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  >
                    {t('payments.collect.offlineBtn')}
                  </Button>
                </form>
              ) : (
                <div className="space-y-4 rounded-xl border border-brand-200 bg-brand-50/40 p-4 dark:border-brand-800 dark:bg-brand-950/20">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-ink-primary">Razorpay Checkout</p>
                      <p className="text-xs text-ink-secondary">
                        Orders are created on the backend and confirmed only after server-side
                        HMAC-SHA256 verification.
                      </p>
                    </div>
                    <Button
                      type="button"
                      loading={busy}
                      disabled={!collectInvoiceId}
                      onClick={() => void handleCreateRazorpayOrder()}
                    >
                      {t('payments.collect.razorpayBtn')}
                    </Button>
                  </div>

                  {activeOrder && (
                    <form
                      onSubmit={(e) => void handleVerifyRazorpayPayment(e)}
                      className="space-y-3 border-t border-line-subtle pt-4"
                    >
                      <p className="text-xs font-mono text-ink-secondary">
                        Order: {activeOrder.gatewayOrderId} · Mode: {activeOrder.mode} · Amount:{' '}
                        {formatCurrency(Number(activeOrder.amount))}
                      </p>

                      {isLocalSandboxOrder(activeOrder.keyId, activeOrder.gatewayOrderId) && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300/70 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                          <div className="text-xs">
                            <p className="font-bold text-emerald-800 dark:text-emerald-300">
                              Local Sandbox Mode Ready
                            </p>
                            <p className="text-emerald-700 dark:text-emerald-400">
                              Simulate an instant HMAC-verified Razorpay payment & issue official
                              receipt without live keys.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={busy}
                            onClick={() => void handleSimulateSandboxPayment()}
                          >
                            One-Click Sandbox Pay &amp; Issue Receipt
                          </Button>
                        </div>
                      )}

                      <div className="grid gap-3 md:grid-cols-2">
                        <Input
                          required
                          placeholder="Razorpay Payment ID (e.g. pay_...)"
                          value={rzpPaymentId}
                          onChange={(e) => setRzpPaymentId(e.target.value)}
                        />
                        <Input
                          required
                          placeholder="HMAC Signature (x-razorpay-signature)"
                          value={rzpSignature}
                          onChange={(e) => setRzpSignature(e.target.value)}
                        />
                      </div>
                      <Button type="submit" loading={busy}>
                        {t('payments.collect.verifyRazorpayBtn')}
                      </Button>
                    </form>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 3: PAYMENT HISTORY */}
        {!loading && !error && activeTab === 'history' && (
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>{t('payments.nav.history')}</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Select
                  aria-label={t('payments.collect.method')}
                  value={methodFilter}
                  onChange={(e) => {
                    setMethodFilter((e.target.value as PaymentMethod) || '');
                    setPaymentsPage(1);
                  }}
                  options={[
                    { value: '', label: 'All Methods' },
                    ...PAYMENT_METHODS.map((m) => ({
                      value: m,
                      label: t(`payments.method.${m}` as Parameters<typeof t>[0]),
                    })),
                  ]}
                />
                <Select
                  aria-label={t('billing.invoices.status')}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter((e.target.value as PaymentStatus) || '');
                    setPaymentsPage(1);
                  }}
                  options={[
                    { value: '', label: 'All Statuses' },
                    ...PAYMENT_STATUSES.map((s) => ({
                      value: s,
                      label: t(`payments.status.${s}` as Parameters<typeof t>[0]),
                    })),
                  ]}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {payments.length === 0 ? (
                <EmptyState title={t('payments.nav.history')} description={t('payments.empty')} />
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table
                      caption={t('payments.nav.history')}
                      rows={payments}
                      rowKey={(p) => p.id}
                      columns={[
                        {
                          key: 'code',
                          header: 'Payment #',
                          render: (p) => (
                            <Link
                              to={localizedPath(`/app/payments/${p.id}`)}
                              className="font-mono text-xs font-bold text-brand-600 hover:underline"
                            >
                              {p.paymentCode}
                            </Link>
                          ),
                        },
                        {
                          key: 'tenant',
                          header: t('billing.invoices.tenant'),
                          render: (p) => (
                            <div>
                              <p className="font-semibold text-ink-primary">{p.tenantName}</p>
                              <p className="text-xs text-ink-muted">
                                {p.invoiceNumber} · {p.propertyName}
                              </p>
                            </div>
                          ),
                        },
                        {
                          key: 'method',
                          header: t('payments.collect.method'),
                          render: (p) => (
                            <div className="text-xs">
                              <p className="font-medium text-ink-primary">
                                {t(`payments.method.${p.paymentMethod}` as Parameters<typeof t>[0])}
                              </p>
                              {p.transactionReference && (
                                <p className="font-mono text-ink-muted">{p.transactionReference}</p>
                              )}
                            </div>
                          ),
                        },
                        {
                          key: 'amount',
                          header: t('payments.collect.amount'),
                          align: 'right',
                          render: (p) => (
                            <div className="text-right">
                              <p className="font-bold text-ink-primary">
                                {formatCurrency(Number(p.amount))}
                              </p>
                              {Number(p.refundedAmount) > 0 && (
                                <p className="text-xs text-rose-600">
                                  -{formatCurrency(Number(p.refundedAmount))} refunded
                                </p>
                              )}
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          header: t('billing.invoices.status'),
                          render: (p) => (
                            <Badge variant={PAYMENT_STATUS_BADGE[p.status]}>
                              {t(`payments.status.${p.status}` as Parameters<typeof t>[0])}
                            </Badge>
                          ),
                        },
                        {
                          key: 'actions',
                          header: t('common.actions'),
                          align: 'right',
                          render: (p) => (
                            <div className="flex justify-end gap-2">
                              <Link
                                to={localizedPath(`/app/payments/${p.id}`)}
                                className={buttonClassName({ variant: 'outline', size: 'sm' })}
                              >
                                {t('common.view')}
                              </Link>
                              {p.receiptId && (
                                <a
                                  href={apiClient.getPaymentReceiptPdfUrl(p.receiptId)}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`${t('receipts.downloadPdf')} ${p.paymentCode}`}
                                  className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                                >
                                  <Download className="h-4 w-4" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>

                  {/* Mobile Cards */}
                  <div className="space-y-3 md:hidden">
                    {payments.map((p) => (
                      <div
                        key={p.id}
                        className="space-y-2 rounded-xl border border-line-subtle bg-surface-subtle/30 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <Link
                            to={localizedPath(`/app/payments/${p.id}`)}
                            className="font-mono text-xs font-bold text-brand-600"
                          >
                            {p.paymentCode}
                          </Link>
                          <Badge variant={PAYMENT_STATUS_BADGE[p.status]}>
                            {t(`payments.status.${p.status}` as Parameters<typeof t>[0])}
                          </Badge>
                        </div>
                        <p className="text-sm font-semibold text-ink-primary">{p.tenantName}</p>
                        <p className="text-xs text-ink-muted">
                          {p.invoiceNumber} · {formatDate(p.paymentDate)}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-bold text-ink-primary">
                            {formatCurrency(Number(p.amount))}
                          </span>
                          <Link
                            to={localizedPath(`/app/payments/${p.id}`)}
                            className={buttonClassName({ variant: 'outline', size: 'sm' })}
                          >
                            {t('common.view')}
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>

                  {paymentsTotalPages > 1 && (
                    <div className="flex items-center justify-between pt-2 text-xs text-ink-secondary">
                      <span>
                        Page {paymentsPage} / {paymentsTotalPages}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={paymentsPage <= 1}
                          onClick={() => setPaymentsPage((pg) => Math.max(1, pg - 1))}
                        >
                          {t('common.previous')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={paymentsPage >= paymentsTotalPages}
                          onClick={() =>
                            setPaymentsPage((pg) => Math.min(paymentsTotalPages, pg + 1))
                          }
                        >
                          {t('common.next')}
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 4: RECEIPTS */}
        {!loading && !error && activeTab === 'receipts' && (
          <Card>
            <CardHeader>
              <CardTitle>{t('receipts.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              {receipts.length === 0 ? (
                <EmptyState title={t('receipts.title')} description={t('receipts.empty')} />
              ) : (
                <div className="space-y-3">
                  {receipts.map((rc) => (
                    <div
                      key={rc.id}
                      className="flex flex-col gap-3 rounded-xl border border-line-subtle bg-surface-subtle/30 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-brand-600">
                            {rc.receiptNumber}
                          </span>
                          {rc.isCorrection && <Badge variant="warning">Correction</Badge>}
                          {rc.supersededByReceiptId && <Badge variant="neutral">Superseded</Badge>}
                        </div>
                        <p className="mt-1 text-sm font-semibold text-ink-primary">
                          {rc.tenantNameSnapshot} ({rc.tenantCodeSnapshot}) —{' '}
                          {rc.invoiceNumberSnapshot}
                        </p>
                        <p className="text-xs text-ink-muted">
                          Received {formatCurrency(Number(rc.amountReceived))} · Remaining{' '}
                          {formatCurrency(Number(rc.remainingBalance))} ·{' '}
                          {formatDate(rc.paymentDate)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={apiClient.getPaymentReceiptPdfUrl(rc.id)}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonClassName({ variant: 'outline', size: 'sm' })}
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          <span>{t('receipts.downloadPdf')}</span>
                        </a>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => window.print()}
                          leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
                        >
                          {t('receipts.printBtn')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleShareReceipt(rc)}
                          leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                        >
                          {t('receipts.shareBtn')}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 5: REFUNDS */}
        {!loading && !error && activeTab === 'refunds' && (
          <Card>
            <CardHeader>
              <CardTitle>{t('refunds.title')}</CardTitle>
              <CardDescription>
                Open any payment in Payment History to issue a partial or full refund without
                deleting original financial records.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {refunds.length === 0 ? (
                <EmptyState title={t('refunds.title')} description={t('refunds.empty')} />
              ) : (
                <Table
                  caption={t('refunds.title')}
                  rows={refunds}
                  rowKey={(rf) => rf.id}
                  columns={[
                    {
                      key: 'number',
                      header: 'Refund #',
                      render: (rf) => (
                        <span className="font-mono text-xs font-bold text-ink-primary">
                          {rf.refundNumber}
                        </span>
                      ),
                    },
                    {
                      key: 'payment',
                      header: t('billing.invoices.tenant'),
                      render: (rf) => (
                        <div>
                          <Link
                            to={localizedPath(`/app/payments/${rf.paymentId}`)}
                            className="font-semibold text-brand-600 hover:underline"
                          >
                            {rf.tenantName ?? rf.tenantId}
                          </Link>
                          <p className="text-xs text-ink-muted">
                            {rf.paymentCode} · {rf.invoiceNumber}
                          </p>
                        </div>
                      ),
                    },
                    {
                      key: 'channel',
                      header: t('refunds.channel'),
                      render: (rf) => (
                        <span className="text-xs text-ink-secondary">
                          {rf.refundChannel.replace(/_/g, ' ')}
                        </span>
                      ),
                    },
                    {
                      key: 'amount',
                      header: t('refunds.amount'),
                      align: 'right',
                      render: (rf) => (
                        <span className="font-bold text-rose-600">
                          {formatCurrency(Number(rf.amount))}
                        </span>
                      ),
                    },
                    {
                      key: 'status',
                      header: t('billing.invoices.status'),
                      render: (rf) => (
                        <Badge variant={rf.status === 'completed' ? 'success' : 'warning'}>
                          {rf.status}
                        </Badge>
                      ),
                    },
                  ]}
                />
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 6: RECONCILIATION */}
        {!loading && !error && activeTab === 'reconciliation' && canReconcile && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('reconciliation.title')}</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleReconcileSubmit(e)} className="space-y-4">
                  <Select
                    value={recPaymentId}
                    onChange={(e) => setRecPaymentId(e.target.value)}
                    options={[
                      { value: '', label: 'Select Unmatched Payment (optional)' },
                      ...unmatchedPayments.map((p) => ({
                        value: p.id,
                        label: `${p.paymentCode} — ${p.tenantName} (${formatCurrency(Number(p.amount))})`,
                      })),
                    ]}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      value={recSource}
                      onChange={(e) => setRecSource(e.target.value as ReconciliationSource)}
                      options={[
                        { value: 'upi_utr', label: 'UPI UTR Match' },
                        { value: 'bank_statement', label: 'Bank Statement' },
                        { value: 'razorpay_settlement', label: 'Razorpay Settlement' },
                        { value: 'manual', label: 'Manual Verification' },
                      ]}
                    />
                    <Select
                      value={recStatus}
                      onChange={(e) => setRecStatus(e.target.value as ReconciliationStatus)}
                      options={[
                        { value: 'matched', label: 'Matched' },
                        { value: 'manual_resolved', label: 'Manual Resolved' },
                        { value: 'discrepancy', label: 'Discrepancy' },
                        { value: 'unmatched', label: 'Unmatched' },
                        { value: 'duplicate', label: 'Duplicate' },
                      ]}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      required
                      placeholder={t('reconciliation.reference')}
                      value={recRef}
                      onChange={(e) => setRecRef(e.target.value)}
                    />
                    <Input
                      required
                      type="number"
                      step="0.01"
                      placeholder={t('reconciliation.amount')}
                      value={recAmount}
                      onChange={(e) => setRecAmount(e.target.value)}
                    />
                  </div>
                  <Textarea
                    rows={2}
                    placeholder={t('payments.collect.notes')}
                    value={recNotes}
                    onChange={(e) => setRecNotes(e.target.value)}
                  />
                  <Button type="submit" loading={busy}>
                    {t('reconciliation.submit')}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('reconciliation.unmatchedTitle')}</CardTitle>
                <CardDescription>
                  {unmatchedPayments.length} unmatched · {reconciliations.length} matched records
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {reconciliations.slice(0, 8).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-bold text-ink-primary">
                        {rec.externalReference} ({rec.matchSource})
                      </p>
                      <p className="text-ink-muted">
                        {rec.paymentCode ?? 'Unlinked'} · {rec.tenantName ?? 'External Statement'}
                      </p>
                    </div>
                    <div className="text-right">
                      <Badge
                        variant={
                          rec.reconciliationStatus === 'matched' ||
                          rec.reconciliationStatus === 'manual_resolved'
                            ? 'success'
                            : 'warning'
                        }
                      >
                        {rec.reconciliationStatus}
                      </Badge>
                      <p className="mt-1 font-semibold text-ink-primary">
                        {formatCurrency(Number(rec.matchedAmount))}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 7: PAYMENT REMINDERS */}
        {!loading && !error && activeTab === 'reminders' && canManageReminders && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle>{t('reminders.title')}</CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy}
                  onClick={() => void handleDispatchReminders()}
                >
                  {t('reminders.dispatchBtn')}
                </Button>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleSaveReminder(e)} className="space-y-4">
                  <Input
                    required
                    value={remScheduleName}
                    onChange={(e) => setRemScheduleName(e.target.value)}
                    placeholder={t('reminders.scheduleName')}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-ink-muted">
                        {t('reminders.upcomingDays')}
                      </label>
                      <Input
                        type="number"
                        min="0"
                        max="30"
                        value={remUpcomingDays}
                        onChange={(e) => setRemUpcomingDays(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-ink-muted">
                        {t('reminders.overdueInterval')}
                      </label>
                      <Input
                        type="number"
                        min="1"
                        max="30"
                        value={remOverdueInterval}
                        onChange={(e) => setRemOverdueInterval(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 text-sm text-ink-primary">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={remDueToday}
                        onChange={(e) => setRemDueToday(e.target.checked)}
                      />
                      <span>Due Today Alerts</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={remPartialBalance}
                        onChange={(e) => setRemPartialBalance(e.target.checked)}
                      />
                      <span>Partial Balance Chase</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={remInApp}
                        onChange={(e) => setRemInApp(e.target.checked)}
                      />
                      <span>In-App Notification</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={remEmail}
                        onChange={(e) => setRemEmail(e.target.checked)}
                      />
                      <span>Email Reminder</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={remWhatsapp}
                        onChange={(e) => setRemWhatsapp(e.target.checked)}
                      />
                      <span>WhatsApp Provider</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={remEnabled}
                        onChange={(e) => setRemEnabled(e.target.checked)}
                      />
                      <span>Schedule Enabled</span>
                    </label>
                  </div>
                  <Button type="submit" loading={busy}>
                    {t('common.save')} ({reminders.length} active)
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('reminders.historyTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {reminderLogs.length === 0 ? (
                  <EmptyState
                    title={t('reminders.historyTitle')}
                    description={t('payments.empty')}
                  />
                ) : (
                  reminderLogs.slice(0, 12).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">
                          {log.tenantName} · {log.invoiceNumber}
                        </p>
                        <p className="text-ink-muted">
                          {log.channel.toUpperCase()} ({log.triggerType.replace(/_/g, ' ')})
                        </p>
                      </div>
                      <Badge
                        variant={
                          log.deliveryStatus === 'sent'
                            ? 'success'
                            : log.deliveryStatus === 'skipped_opt_out'
                              ? 'neutral'
                              : 'warning'
                        }
                      >
                        {log.deliveryStatus}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
