import type {
  PaymentDetailData,
  PaymentStatus,
  RefundChannel,
  RefundType,
} from '@roomorah/shared-types';
import {
  ArrowLeft,
  Copy,
  Download,
  FileCheck2,
  Printer,
  RotateCcw,
  ShieldAlert,
  Upload,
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
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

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

export function PaymentDetailPage() {
  const { paymentId } = useParams<{ paymentId: string }>();
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentDetailData | null>(null);
  const [busy, setBusy] = useState(false);

  // Reverse modal
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState('');

  // Refund modal
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundType, setRefundType] = useState<RefundType>('partial');
  const [refundChannel, setRefundChannel] = useState<RefundChannel>('offline_bank');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRef, setRefundRef] = useState('');

  const canReverse = hasPermission('payments.reverse');
  const canRefund = hasPermission('payments.refund');
  const canCollect = hasPermission('payments.collect') || hasPermission('payments.record_offline');

  const loadPayment = useCallback(async () => {
    if (!paymentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getPayment(paymentId);
      setPayment(res.data.payment);
      const refundable = Math.max(
        0,
        Number(res.data.payment.amount) - Number(res.data.payment.refundedAmount),
      );
      setRefundAmount(refundable.toFixed(2));
      if (res.data.payment.gatewayPaymentId) {
        setRefundChannel('gateway_razorpay');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [paymentId, t]);

  useEffect(() => {
    void loadPayment();
  }, [loadPayment]);

  const handleProofUpload = async (file: File | null) => {
    if (!payment || !file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiClient.uploadPaymentProof(payment.id, fd);
      pushToast({ type: 'success', title: t('payments.collect.successToast') });
      await loadPayment();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment) return;
    setBusy(true);
    try {
      await apiClient.reversePayment(payment.id, reverseReason);
      pushToast({ type: 'success', title: t('payments.detail.reversedToast') });
      setReverseOpen(false);
      setReverseReason('');
      await loadPayment();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment) return;
    setBusy(true);
    try {
      await apiClient.createRefund(payment.id, {
        amount: refundAmount,
        refundType,
        refundChannel,
        reason: refundReason,
        refundReference: refundRef.trim() || null,
      });
      pushToast({ type: 'success', title: t('refunds.createdToast') });
      setRefundOpen(false);
      setRefundReason('');
      setRefundRef('');
      await loadPayment();
    } catch (err) {
      pushToast({ type: 'error', title: err instanceof Error ? err.message : t('common.error') });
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath('/app/payments')}
            className={buttonClassName({ variant: 'outline', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('payments.title')}</span>
          </Link>

          {payment && (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {canRefund &&
                (payment.status === 'successful' || payment.status === 'partially_refunded') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRefundOpen(true)}
                    leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                  >
                    {t('payments.detail.refundBtn')}
                  </Button>
                )}
              {canReverse &&
                payment.status === 'successful' &&
                Number(payment.refundedAmount) === 0 && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setReverseOpen(true)}
                    leftIcon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                  >
                    {t('payments.detail.reverseBtn')}
                  </Button>
                )}
              {payment.receipt && (
                <>
                  <a
                    href={apiClient.getPaymentReceiptPdfUrl(payment.receipt.id)}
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
                </>
              )}
            </div>
          )}
        </div>

        {loading && <Skeleton className="h-64" />}
        {!loading && error && (
          <ErrorState
            title={t('payments.detail.title')}
            description={error}
            retryLabel={t('common.retry')}
            onRetry={() => void loadPayment()}
          />
        )}

        {!loading && !error && payment && (
          <>
            <SignatureDocumentShell
              docKind="RCP"
              docPill={payment.receipt ? 'OFFICIAL RECEIPT' : 'PAYMENT RECORD'}
              docNumber={payment.receipt ? payment.receipt.receiptNumber : payment.paymentCode}
              sealDate={payment.paymentDate.slice(0, 10)}
              brandTitle={payment.receipt?.organizationNameSnapshot ?? 'Roomorah PG'}
              brandSubtitle={
                payment.receipt?.propertyDetailsSnapshot ??
                `${payment.tenantName} (${payment.tenantCode})`
              }
              statusLabel={t(`payments.status.${payment.status}` as Parameters<typeof t>[0])}
              statusVariant={PAYMENT_STATUS_BADGE[payment.status]}
              heroMetricLabel="Amount Credited"
              heroMetricValue={formatCurrency(Number(payment.amount))}
              heroMetricSub={`${t(`payments.method.${payment.paymentMethod}` as Parameters<typeof t>[0])} · ${formatDate(payment.paymentDate)}`}
              accentTone="teal"
              leftCard={{
                eyebrow: 'Payment & Collector',
                accent: 'teal',
                title: payment.paymentCode,
                subtitle: payment.receipt?.receivedByName ?? 'Automated Payment Gateway',
                rows: [
                  {
                    label: t('payments.collect.reference'),
                    value: <span className="font-mono">{payment.transactionReference ?? '—'}</span>,
                  },
                  {
                    label: t('ledger.totalRefunded'),
                    value: (
                      <span className="text-rose-600 dark:text-rose-400">
                        {formatCurrency(Number(payment.refundedAmount))}
                      </span>
                    ),
                  },
                  {
                    label: t('ledger.creditBalance'),
                    value: formatCurrency(Number(payment.creditAppliedAmount)),
                  },
                ],
              }}
              rightCard={{
                eyebrow: 'Payer & Linked Invoice',
                accent: 'brand',
                title: `${payment.tenantName} (${payment.tenantCode})`,
                subtitle: (
                  <Link
                    to={localizedPath(`/app/billing/invoices/${payment.invoiceId}`)}
                    className="font-mono text-brand-600 hover:underline dark:text-brand-400"
                  >
                    Invoice {payment.invoiceNumber}
                  </Link>
                ),
                rows: [
                  {
                    label: t('billing.invoices.balanceDue'),
                    value: formatCurrency(Number(payment.invoiceBalanceDue)),
                  },
                  {
                    label: 'Collection Channel',
                    value: payment.isOffline ? 'Offline / Counter' : 'Online Gateway',
                  },
                  {
                    label: 'Payment Date',
                    value: formatDate(payment.paymentDate),
                  },
                ],
              }}
              footerNote="Official Roomorah Payment Receipt · Immutable audit-locked settlement record"
            >
              {payment.receipt ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-ink-primary">
                      <FileCheck2 className="h-4 w-4 text-teal-600" aria-hidden="true" />
                      <span>
                        {t('receipts.title')} · {payment.receipt.receiptNumber}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          `${payment.receipt!.receiptNumber} | ${payment.tenantName} | INR ${payment.receipt!.amountReceived}`,
                        );
                        pushToast({ type: 'success', title: t('receipts.shareCopied') });
                      }}
                      leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                    >
                      {t('receipts.shareBtn')}
                    </Button>
                  </div>

                  {/* Three-Column Balance Reconciliation Boxes */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="rounded-xl border border-border-default border-t-4 border-t-slate-400 bg-surface-subtle/50 p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                        Previous Outstanding
                      </p>
                      <p className="mt-1.5 text-xl font-extrabold text-ink-primary">
                        {formatCurrency(Number(payment.receipt.previousOutstanding))}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-300/60 border-t-4 border-t-emerald-500 bg-emerald-50/60 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Amount Received
                      </p>
                      <p className="mt-1.5 text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
                        {formatCurrency(Number(payment.receipt.amountReceived))}
                      </p>
                    </div>
                    <div className="rounded-xl border border-indigo-300/60 border-t-4 border-t-brand-600 bg-indigo-50/60 p-4 dark:border-indigo-800 dark:bg-indigo-950/30">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                        Remaining Balance
                      </p>
                      <p className="mt-1.5 text-xl font-extrabold text-ink-primary">
                        {formatCurrency(Number(payment.receipt.remainingBalance))}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState title={t('receipts.title')} description={t('receipts.empty')} />
              )}
            </SignatureDocumentShell>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Proof Upload & Refunds */}
              <div className="space-y-6">
                {canCollect && payment.isOffline && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Upload className="h-4 w-4 text-brand-600" aria-hidden="true" />
                        <span>{t('payments.detail.uploadProof')}</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      <input
                        type="file"
                        disabled={busy}
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        onChange={(e) => void handleProofUpload(e.target.files?.[0] ?? null)}
                      />
                      <p className="text-xs text-ink-muted">
                        {payment.hasProof
                          ? `Proof stored securely (${payment.proofMimeType})`
                          : 'No proof uploaded yet (PNG, JPEG, WebP or PDF up to 5 MB)'}
                      </p>
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('refunds.title')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {payment.refunds.length === 0 ? (
                      <p className="text-xs text-ink-muted">{t('refunds.empty')}</p>
                    ) : (
                      payment.refunds.map((rf) => (
                        <div
                          key={rf.id}
                          className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 p-3 text-xs"
                        >
                          <div>
                            <p className="font-mono font-bold text-ink-primary">
                              {rf.refundNumber} ({rf.refundChannel})
                            </p>
                            <p className="text-ink-muted">{rf.reason}</p>
                          </div>
                          <span className="font-bold text-rose-600">
                            -{formatCurrency(Number(rf.amount))}
                          </span>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Reverse Payment Modal */}
      <Modal
        open={reverseOpen}
        onClose={() => setReverseOpen(false)}
        title={t('payments.detail.reverseBtn')}
      >
        <form onSubmit={(e) => void handleReverse(e)} className="space-y-4">
          <Textarea
            required
            rows={3}
            placeholder="Reason for reversal (audit log + correction receipt will be recorded)"
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReverseOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              {t('payments.detail.reverseBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Issue Refund Modal */}
      <Modal open={refundOpen} onClose={() => setRefundOpen(false)} title={t('refunds.title')}>
        <form onSubmit={(e) => void handleRefund(e)} className="space-y-4">
          <Select
            value={refundType}
            onChange={(e) => setRefundType(e.target.value as RefundType)}
            options={[
              { value: 'partial', label: 'Partial Refund' },
              { value: 'full', label: 'Full Refund' },
            ]}
          />
          <Select
            value={refundChannel}
            onChange={(e) => setRefundChannel(e.target.value as RefundChannel)}
            options={[
              ...(payment?.gatewayPaymentId
                ? [{ value: 'gateway_razorpay', label: 'Razorpay Gateway Refund' }]
                : []),
              { value: 'offline_bank', label: 'Offline Bank Transfer' },
              { value: 'offline_upi', label: 'Offline UPI' },
              { value: 'offline_cash', label: 'Offline Cash' },
            ]}
          />
          <Input
            required
            type="number"
            step="0.01"
            min="0.01"
            value={refundAmount}
            onChange={(e) => setRefundAmount(e.target.value)}
            placeholder={t('refunds.amount')}
          />
          <Input
            value={refundRef}
            onChange={(e) => setRefundRef(e.target.value)}
            placeholder={t('refunds.reference')}
          />
          <Textarea
            required
            rows={3}
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder={t('refunds.reason')}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRefundOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={busy}>
              {t('refunds.submit')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
