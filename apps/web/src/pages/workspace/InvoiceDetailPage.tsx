import type {
  InvoiceAdjustmentType,
  InvoiceDetailData,
  InvoiceStatus,
  TenantBillingLedgerPayload,
} from '@roomorah/shared-types';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Printer,
  Share2,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SignatureDocumentShell } from '../../components/billing/SignatureDocumentShell';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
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

const STATUS_BADGE: Record<InvoiceStatus, 'brand' | 'neutral' | 'success' | 'warning' | 'error'> = {
  draft: 'neutral',
  issued: 'brand',
  partially_paid: 'warning',
  paid: 'success',
  overdue: 'error',
  cancelled: 'neutral',
  void: 'neutral',
};

export function InvoiceDetailPage() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<InvoiceDetailData | null>(null);
  const [ledger, setLedger] = useState<TenantBillingLedgerPayload | null>(null);
  const [busy, setBusy] = useState(false);

  // Adjustment Modal
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjType, setAdjType] = useState<InvoiceAdjustmentType>('credit_note');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Cancel Modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const canIssue = hasPermission('billing.invoice.issue');
  const canCancel = hasPermission('billing.invoice.cancel');
  const canAdjust = hasPermission('billing.adjust');

  const loadData = useCallback(async () => {
    if (!invoiceId) return;
    setLoading(true);
    setError(null);
    try {
      const invRes = await apiClient.getInvoice(invoiceId);
      setInvoice(invRes.data.invoice);
      const ledgerRes = await apiClient.getTenantBillingLedger(invRes.data.invoice.tenantId);
      setLedger(ledgerRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [invoiceId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleIssue = async () => {
    if (!invoice) return;
    setBusy(true);
    try {
      const res = await apiClient.issueInvoice(invoice.id);
      setInvoice(res.data.invoice);
      pushToast({ type: 'success', title: t('billing.invoices.issuedToast') });
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setBusy(true);
    try {
      const res = await apiClient.adjustInvoice(invoice.id, {
        adjustmentType: adjType,
        amount: adjAmount,
        reason: adjReason,
      });
      setInvoice(res.data.invoice);
      setAdjustOpen(false);
      setAdjAmount('');
      setAdjReason('');
      pushToast({ type: 'success', title: t('billing.invoices.adjustedToast') });
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setBusy(true);
    try {
      const res = await apiClient.cancelInvoice(invoice.id, cancelReason, false);
      setInvoice(res.data.invoice);
      setCancelOpen(false);
      setCancelReason('');
      pushToast({ type: 'success', title: t('billing.invoices.cancelledToast') });
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setBusy(false);
    }
  };

  const handleShareCopy = async () => {
    if (!invoice) return;
    const text = `${invoice.invoiceNumber} — ${invoice.tenantNameSnapshot} (${invoice.billingPeriodKey}): ${formatCurrency(Number(invoice.totalAmount))} | ${t('billing.invoices.balanceDue')}: ${formatCurrency(Number(invoice.balanceDue))}`;
    try {
      await navigator.clipboard?.writeText(text);
      pushToast({ type: 'success', title: t('billing.invoices.shareCopied') });
    } catch {
      pushToast({ type: 'info', title: text });
    }
  };

  return (
    <>
      <SeoHead
        title={invoice ? `${invoice.invoiceNumber} — Roomorah` : t('seo.billing.title')}
        description={t('seo.billing.description')}
        basePath="/app/billing"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath('/app/billing')}
            className={buttonClassName({ variant: 'outline', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('billing.nav.invoices')}</span>
          </Link>

          {invoice && (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {canIssue && invoice.status === 'draft' && (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleIssue()}
                  leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                >
                  {t('billing.invoices.issueBtn')}
                </Button>
              )}
              {(hasPermission('payments.collect') || hasPermission('payments.record_offline')) &&
                Number(invoice.balanceDue) > 0 &&
                invoice.status !== 'draft' &&
                invoice.status !== 'cancelled' &&
                invoice.status !== 'void' && (
                  <Link
                    to={localizedPath(
                      `/app/payments/collect?invoiceId=${encodeURIComponent(invoice.id)}&tenantId=${encodeURIComponent(invoice.tenantId)}`,
                    )}
                    className={buttonClassName({ variant: 'primary', size: 'sm' })}
                  >
                    {t('payments.nav.collect')}
                  </Link>
                )}
              {canAdjust && invoice.status !== 'cancelled' && invoice.status !== 'void' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setAdjustOpen(true)}
                  leftIcon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
                >
                  {t('billing.invoices.adjustBtn')}
                </Button>
              )}
              {canCancel &&
                invoice.status !== 'cancelled' &&
                invoice.status !== 'void' &&
                invoice.status !== 'paid' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => setCancelOpen(true)}
                    leftIcon={<XCircle className="h-4 w-4" aria-hidden="true" />}
                  >
                    {t('billing.invoices.cancelBtn')}
                  </Button>
                )}
              <a
                href={apiClient.getInvoicePdfUrl(invoice.id)}
                target="_blank"
                rel="noreferrer"
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{t('billing.invoices.downloadPdf')}</span>
              </a>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => window.print()}
                leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
              >
                {t('billing.invoices.printBtn')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleShareCopy()}
                leftIcon={<Share2 className="h-4 w-4" aria-hidden="true" />}
              >
                {t('billing.invoices.shareBtn')}
              </Button>
            </div>
          )}
        </div>

        {loading && <Skeleton className="h-64" />}
        {!loading && error && (
          <ErrorState
            title={t('billing.invoices.title')}
            description={error}
            retryLabel={t('common.retry')}
            onRetry={() => void loadData()}
          />
        )}

        {!loading && !error && invoice && (
          <>
            <SignatureDocumentShell
              docKind="INV"
              docPill="RENT INVOICE"
              docNumber={invoice.invoiceNumber}
              sealDate={invoice.invoiceDate}
              brandTitle={invoice.organizationNameSnapshot}
              brandSubtitle={`${invoice.propertyNameSnapshot} · ${invoice.propertyAddressSnapshot}`}
              statusLabel={t(
                `billing.invoices.status.${invoice.status}` as Parameters<typeof t>[0],
              )}
              statusVariant={STATUS_BADGE[invoice.status]}
              heroMetricLabel={t('billing.invoices.balanceDue')}
              heroMetricValue={formatCurrency(Number(invoice.balanceDue))}
              heroMetricSub={`${t('billing.invoices.total')}: ${formatCurrency(Number(invoice.totalAmount))}`}
              accentTone="indigo"
              leftCard={{
                eyebrow: 'Issued By / Property',
                accent: 'brand',
                title: invoice.organizationNameSnapshot,
                subtitle: invoice.propertyNameSnapshot,
                rows: [
                  {
                    label: 'Address',
                    value: invoice.propertyAddressSnapshot,
                  },
                  {
                    label: t('billing.invoices.period'),
                    value: `${formatDate(invoice.periodStart)} – ${formatDate(invoice.periodEnd)}`,
                  },
                  { label: 'Billing Cycle', value: invoice.billingPeriodKey },
                ],
              }}
              rightCard={{
                eyebrow: 'Billed To / Resident',
                accent: 'teal',
                title: (
                  <Link
                    to={localizedPath(`/app/tenants/${invoice.tenantId}`)}
                    className="text-brand-600 hover:underline dark:text-brand-400"
                  >
                    {invoice.tenantNameSnapshot} ({invoice.tenantCodeSnapshot})
                  </Link>
                ),
                subtitle: `${t('rooms.details.overview')}: Room ${invoice.roomNumberSnapshot} · ${invoice.bedLabelSnapshot}`,
                rows: [
                  { label: 'Invoice Date', value: formatDate(invoice.invoiceDate) },
                  { label: t('billing.invoices.dueDate'), value: formatDate(invoice.dueDate) },
                  {
                    label: 'Amount Paid',
                    value: formatCurrency(Number(invoice.amountPaid)),
                  },
                ],
              }}
              footerNote={t('billing.invoices.snapshotNote')}
            >
              {invoice.prorationDetails.isProrated && (
                <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {t('billing.invoices.prorationNote')} ({invoice.prorationDetails.method})
                  </p>
                  <p className="mt-1 text-sm text-ink-primary">
                    {invoice.prorationDetails.eligibleDays} /{' '}
                    {invoice.prorationDetails.totalDaysInPeriod} days prorated from agreed monthly
                    rent {formatCurrency(Number(invoice.baseMonthlyRent))}.
                  </p>
                </div>
              )}

              <Table
                caption={invoice.invoiceNumber}
                rows={invoice.items}
                rowKey={(item) => item.id}
                columns={[
                  {
                    key: 'desc',
                    header: t('billing.charges.description'),
                    render: (item) => <span className="font-medium">{item.description}</span>,
                  },
                  {
                    key: 'qty',
                    header: 'Qty',
                    align: 'right',
                    render: (item) => <span className="font-mono text-xs">{item.quantity}</span>,
                  },
                  {
                    key: 'amt',
                    header: t('billing.charges.amount'),
                    align: 'right',
                    render: (item) => (
                      <span className="font-semibold">{formatCurrency(Number(item.amount))}</span>
                    ),
                  },
                ]}
              />

              <div className="grid gap-6 border-t border-line-subtle pt-5 lg:grid-cols-2">
                {/* Agreement & Ledger Reference Card */}
                <div className="rounded-xl border border-border-default border-l-4 border-l-teal-500 bg-surface-subtle/50 p-4 text-xs space-y-2">
                  <p className="font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                    Agreement & Snapshot Summary
                  </p>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t('billing.invoices.baseRent')}</span>
                    <span className="font-semibold text-ink-primary">
                      {formatCurrency(Number(invoice.baseMonthlyRent))}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t('billing.invoices.proratedRent')}</span>
                    <span className="font-semibold text-ink-primary">
                      {formatCurrency(Number(invoice.proratedRent))}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">
                      {t('billing.invoices.previousBalanceRef')}
                    </span>
                    <span className="font-semibold text-ink-primary">
                      {formatCurrency(Number(invoice.previousOutstandingReference))}
                    </span>
                  </div>
                </div>

                {/* High-Contrast Total & Balance Breakdown Block */}
                <div className="overflow-hidden rounded-xl border border-border-default bg-surface-elevated">
                  <div className="space-y-2 p-4 text-sm">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t('billing.invoices.charges')}</span>
                      <span className="font-medium text-ink-primary">
                        {formatCurrency(Number(invoice.additionalChargesTotal))}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>{t('billing.invoices.discounts')}</span>
                      <span className="font-semibold">
                        -{formatCurrency(Number(invoice.discountTotal))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t('billing.invoices.lateFees')}</span>
                      <span className="font-medium text-ink-primary">
                        {formatCurrency(Number(invoice.lateFeeTotal))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">
                        {invoice.taxLabel ?? t('billing.invoices.tax')} ({invoice.taxRatePercent}%)
                      </span>
                      <span className="font-medium text-ink-primary">
                        {formatCurrency(Number(invoice.taxAmount))}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-line-subtle pt-2 font-bold text-ink-primary">
                      <span>{t('billing.invoices.total')}</span>
                      <span>{formatCurrency(Number(invoice.totalAmount))}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between bg-slate-950 px-4 py-3 text-white">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-200">
                      {t('billing.invoices.balanceDue')}
                    </span>
                    <span className="text-xl font-extrabold">
                      {formatCurrency(Number(invoice.balanceDue))}
                    </span>
                  </div>
                </div>
              </div>
            </SignatureDocumentShell>

            {/* Tenant Billing Ledger Card */}
            {ledger && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('ledger.title')}</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-4">
                  <div className="rounded-xl bg-surface-subtle/50 p-3">
                    <p className="text-xs text-ink-muted">{t('ledger.totalBilled')}</p>
                    <p className="mt-1 text-lg font-bold text-ink-primary">
                      {formatCurrency(Number(ledger.summary.totalBilled))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle/50 p-3">
                    <p className="text-xs text-ink-muted">{t('ledger.totalCredits')}</p>
                    <p className="mt-1 text-lg font-bold text-emerald-600">
                      {formatCurrency(Number(ledger.summary.totalCredits))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle/50 p-3">
                    <p className="text-xs text-ink-muted">{t('ledger.totalLateFees')}</p>
                    <p className="mt-1 text-lg font-bold text-ink-primary">
                      {formatCurrency(Number(ledger.summary.totalLateFees))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle/50 p-3">
                    <p className="text-xs text-ink-muted">{t('ledger.outstandingAmount')}</p>
                    <p className="mt-1 text-lg font-bold text-amber-600">
                      {formatCurrency(Number(ledger.summary.outstandingAmount))}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>

      {/* Controlled Adjustment Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title={t('billing.invoices.adjustBtn')}
      >
        <form onSubmit={(e) => void handleAdjustSubmit(e)} className="space-y-4">
          <Select
            label={t('billing.adjust.type')}
            value={adjType}
            onChange={(e) => setAdjType(e.target.value as InvoiceAdjustmentType)}
            options={[
              { value: 'credit_note', label: t('billing.adjust.creditNote') },
              { value: 'discount', label: t('billing.adjust.discountAdjustment') },
              { value: 'debit_adjustment', label: t('billing.adjust.debitAdjustment') },
              { value: 'late_fee', label: t('billing.adjust.lateFeeAdjustment') },
            ]}
          />
          <Input
            label={t('billing.adjust.amount')}
            value={adjAmount}
            onChange={(e) => setAdjAmount(e.target.value)}
            placeholder="500.00"
            required
          />
          <Textarea
            label={t('billing.adjust.reason')}
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={busy} loading={busy}>
              {t('billing.adjust.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancellation Modal */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t('billing.invoices.cancelBtn')}
      >
        <form onSubmit={(e) => void handleCancelSubmit(e)} className="space-y-4">
          <Textarea
            label={t('allocations.cancelModal.reason')}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="danger" disabled={busy} loading={busy}>
              {t('billing.invoices.cancelBtn')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export { EmptyState };
