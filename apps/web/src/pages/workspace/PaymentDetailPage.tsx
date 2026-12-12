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
import {
  Badge,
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
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-mono text-xl font-extrabold text-ink-primary">
                      {payment.paymentCode}
                    </h1>
                    <Badge variant={PAYMENT_STATUS_BADGE[payment.status]}>
                      {t(`payments.status.${payment.status}` as Parameters<typeof t>[0])}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {payment.tenantName} ({payment.tenantCode}) ·{' '}
                    <Link
                      to={localizedPath(`/app/billing/invoices/${payment.invoiceId}`)}
                      className="font-mono text-brand-600 hover:underline"
                    >
                      {payment.invoiceNumber}
                    </Link>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-extrabold text-emerald-600">
                    {formatCurrency(Number(payment.amount))}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {t(`payments.method.${payment.paymentMethod}` as Parameters<typeof t>[0])} ·{' '}
                    {formatDate(payment.paymentDate)}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-4 text-sm">
                <div>
                  <p className="text-xs text-ink-muted">{t('payments.collect.reference')}</p>
                  <p className="font-mono font-semibold text-ink-primary">
                    {payment.transactionReference ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">{t('ledger.totalRefunded')}</p>
                  <p className="font-semibold text-rose-600">
                    {formatCurrency(Number(payment.refundedAmount))}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">{t('ledger.creditBalance')}</p>
                  <p className="font-semibold text-indigo-600">
                    {formatCurrency(Number(payment.creditAppliedAmount))}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">{t('billing.invoices.balanceDue')}</p>
                  <p className="font-semibold text-ink-primary">
                    {formatCurrency(Number(payment.invoiceBalanceDue))}
                  </p>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Immutable Receipt Card */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileCheck2 className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    <span>{t('receipts.title')}</span>
                  </CardTitle>
                  {payment.receipt && (
                    <Button
                      size="sm"
                      variant="ghost"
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
                  )}
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {!payment.receipt ? (
                    <EmptyState title={t('receipts.title')} description={t('receipts.empty')} />
                  ) : (
                    <div className="space-y-2 rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <div className="flex justify-between">
                        <span className="text-ink-muted">{t('receipts.number')}</span>
                        <span className="font-mono font-bold text-ink-primary">
                          {payment.receipt.receiptNumber}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-muted">Previous Balance</span>
                        <span>{formatCurrency(Number(payment.receipt.previousOutstanding))}</span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-600">
                        <span>Amount Received</span>
                        <span>{formatCurrency(Number(payment.receipt.amountReceived))}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-muted">Remaining Balance</span>
                        <span>{formatCurrency(Number(payment.receipt.remainingBalance))}</span>
                      </div>
                      <div className="flex justify-between text-xs text-ink-muted">
                        <span>Received By</span>
                        <span>{payment.receipt.receivedByName ?? 'Automated Gateway'}</span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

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
