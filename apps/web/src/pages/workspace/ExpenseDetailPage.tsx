import type {
  ExpenseAttachmentType,
  ExpenseDetailData,
  ExpenseStatus,
  PaymentMethod,
} from '@roomorah/shared-types';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const STATUS_BADGE: Record<
  ExpenseStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  draft: 'neutral',
  pending_approval: 'warning',
  approved: 'info',
  paid: 'success',
  partially_paid: 'brand',
  overdue: 'error',
  cancelled: 'neutral',
  rejected: 'error',
  archived: 'neutral',
};

const ATTACHMENT_TYPES: readonly ExpenseAttachmentType[] = [
  'bill_pdf',
  'invoice_image',
  'payment_receipt',
  'maintenance_before_photo',
  'maintenance_after_photo',
  'supporting_doc',
];

const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'upi',
  'bank_transfer',
  'neft',
  'rtgs',
  'imps',
  'cheque',
  'other',
];

export function ExpenseDetailPage() {
  const { expenseId } = useParams<{ expenseId: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();
  const { pushToast } = useToast();

  const [expense, setExpense] = useState<ExpenseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [approvalComment, setApprovalComment] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [attachType, setAttachType] = useState<ExpenseAttachmentType>('bill_pdf');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const loadExpense = useCallback(async () => {
    if (!expenseId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getExpense(expenseId);
      setExpense(res.data.expense);
      setPayAmount(res.data.expense.balanceDue);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load expense details');
    } finally {
      setLoading(false);
    }
  }, [expenseId]);

  useEffect(() => {
    void loadExpense();
  }, [loadExpense]);

  const handleApprove = async () => {
    if (!expense) return;
    try {
      await apiClient.approveExpense(expense.id, {
        comments: approvalComment.trim() || null,
      });
      pushToast({ title: t('expenses.approvedToast'), type: 'success' });
      setApprovalComment('');
      await loadExpense();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Approval failed', type: 'error' });
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expense) return;
    try {
      await apiClient.rejectExpense(expense.id, { reason: rejectReason.trim() });
      pushToast({ title: t('expenses.approvedToast'), type: 'success' });
      setRejectReason('');
      await loadExpense();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Rejection failed', type: 'error' });
    }
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expense) return;
    try {
      await apiClient.markExpensePaid(expense.id, {
        amount: payAmount.trim(),
        paymentMethod: payMethod,
        paymentDate: payDate,
        referenceNumber: payRef.trim() || null,
        notes: payNotes.trim() || null,
      });
      pushToast({ title: t('expenses.paidToast'), type: 'success' });
      setPayRef('');
      setPayNotes('');
      await loadExpense();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Settlement failed', type: 'error' });
    }
  };

  const handleUploadAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expense || !selectedFile) return;
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      await apiClient.uploadExpenseAttachment(expense.id, fd, attachType);
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      setSelectedFile(null);
      await loadExpense();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Upload failed', type: 'error' });
    }
  };

  const handleArchive = async () => {
    if (!expense) return;
    try {
      await apiClient.archiveExpense(expense.id);
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      await loadExpense();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Archive failed', type: 'error' });
    }
  };

  const handleDeleteDraft = async () => {
    if (!expense) return;
    try {
      await apiClient.deleteDraftExpense(expense.id);
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      navigate(localizedPath('/app/expenses'));
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Delete failed', type: 'error' });
    }
  };

  return (
    <>
      <SeoHead
        title={
          expense ? `${expense.expenseCode} — ${t('seo.expenses.title')}` : t('seo.expenses.title')
        }
        description={t('seo.expenses.description')}
        basePath={`/app/expenses/${expenseId ?? ''}`}
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath('/app/expenses')}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('expenses.nav.list')}</span>
          </Link>
        </div>

        {loading && !expense && <Skeleton className="h-64 rounded-xl" />}
        {errorMsg && (
          <ErrorState
            title={t('expenses.title')}
            description={errorMsg}
            onRetry={() => void loadExpense()}
          />
        )}

        {expense && (
          <>
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {expense.expenseCode}
                    </span>
                    <Badge variant={STATUS_BADGE[expense.status]}>
                      {t(`expenses.status.${expense.status}` as Parameters<typeof t>[0])}
                    </Badge>
                    {expense.isArchived && (
                      <Badge variant="neutral">{t('expenses.status.archived')}</Badge>
                    )}
                  </div>
                  <CardTitle className="mt-1 text-2xl">{expense.title}</CardTitle>
                  <CardDescription>
                    {expense.categoryName}
                    {expense.vendorName ? ` · ${expense.vendorName}` : ''}
                    {expense.propertyName ? ` · ${expense.propertyName}` : ''}
                  </CardDescription>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs text-ink-muted">{t('expenses.form.amount')}</p>
                  <p className="text-2xl font-bold text-ink-primary">
                    {formatCurrency(Number(expense.amount))}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    Paid: {formatCurrency(Number(expense.paidAmount))} · Due:{' '}
                    {formatCurrency(Number(expense.balanceDue))}
                  </p>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <span className="text-xs text-ink-muted">{t('expenses.form.date')}</span>
                    <p className="font-semibold text-ink-primary">{expense.expenseDate}</p>
                  </div>
                  <div>
                    <span className="text-xs text-ink-muted">{t('expenses.form.dueDate')}</span>
                    <p className="font-semibold text-ink-primary">{expense.dueDate ?? '-'}</p>
                  </div>
                  <div>
                    <span className="text-xs text-ink-muted">{t('expenses.form.reference')}</span>
                    <p className="font-semibold text-ink-primary">
                      {expense.referenceNumber ?? '-'}
                    </p>
                  </div>
                </div>

                {expense.rejectionReason && (
                  <div className="rounded-lg border border-rose-300/60 bg-rose-50/40 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                    {expense.rejectionReason}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  {expense.status === 'draft' &&
                    Number(expense.paidAmount) === 0 &&
                    (hasPermission('expenses.archive') || hasPermission('expenses.manage')) && (
                      <Button variant="outline" size="sm" onClick={() => void handleDeleteDraft()}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Delete Draft</span>
                      </Button>
                    )}

                  {!expense.isArchived &&
                    expense.status !== 'draft' &&
                    (hasPermission('expenses.archive') || hasPermission('expenses.manage')) && (
                      <Button variant="outline" size="sm" onClick={() => void handleArchive()}>
                        <Archive className="h-4 w-4" aria-hidden="true" />
                        <span>{t('expenses.actions.archive')}</span>
                      </Button>
                    )}
                </div>
              </CardContent>
            </Card>

            {/* Approval Actions */}
            {(expense.status === 'pending_approval' || expense.status === 'draft') &&
              (hasPermission('expenses.approve') ||
                hasPermission('expenses.reject') ||
                hasPermission('expenses.manage')) && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {(hasPermission('expenses.approve') || hasPermission('expenses.manage')) && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                          <span>{t('expenses.actions.approve')}</span>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <Textarea
                          label={t('expenses.form.notes')}
                          value={approvalComment}
                          onChange={(e) => setApprovalComment(e.target.value)}
                        />
                        <Button onClick={() => void handleApprove()}>
                          {t('expenses.actions.approve')}
                        </Button>
                      </CardContent>
                    </Card>
                  )}

                  {(hasPermission('expenses.reject') ||
                    hasPermission('expenses.approve') ||
                    hasPermission('expenses.manage')) && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <XCircle className="h-5 w-5 text-rose-600" aria-hidden="true" />
                          <span>{t('expenses.actions.reject')}</span>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <form onSubmit={(e) => void handleReject(e)} className="space-y-3">
                          <Textarea
                            label="Reason"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            required
                          />
                          <Button type="submit" variant="outline">
                            {t('expenses.actions.reject')}
                          </Button>
                        </form>
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}

            {/* Payment Settlement Form */}
            {Number(expense.balanceDue) > 0 &&
              ['approved', 'partially_paid', 'overdue'].includes(expense.status) &&
              (hasPermission('expenses.mark_paid') || hasPermission('expenses.manage')) && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <CreditCard className="h-5 w-5 text-brand-600" aria-hidden="true" />
                      <span>{t('expenses.actions.markPaid')}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={(e) => void handleMarkPaid(e)}
                      className="grid gap-3 md:grid-cols-3"
                    >
                      <Input
                        label={t('expenses.form.amount')}
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        required
                      />
                      <Select
                        label="Method"
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                        options={PAYMENT_METHODS.map((m) => ({ value: m, label: m.toUpperCase() }))}
                      />
                      <Input
                        type="date"
                        label={t('expenses.form.date')}
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        required
                      />
                      <Input
                        label={t('expenses.form.reference')}
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                      />
                      <Input
                        label={t('expenses.form.notes')}
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                      />
                      <div className="flex items-end">
                        <Button type="submit">{t('expenses.actions.markPaid')}</Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

            {/* Private Attachments */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileText className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>Private Attachments & Bills</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {(hasPermission('expenses.update') ||
                  hasPermission('expenses.create') ||
                  hasPermission('expenses.manage')) && (
                  <form
                    onSubmit={(e) => void handleUploadAttachment(e)}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <Select
                      label="Attachment Type"
                      value={attachType}
                      onChange={(e) => setAttachType(e.target.value as ExpenseAttachmentType)}
                      options={ATTACHMENT_TYPES.map((tOpt) => ({
                        value: tOpt,
                        label: tOpt.replaceAll('_', ' ').toUpperCase(),
                      }))}
                    />
                    <div>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                        className="text-sm text-ink-secondary"
                      />
                    </div>
                    <Button type="submit" size="sm" disabled={!selectedFile}>
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>Upload</span>
                    </Button>
                  </form>
                )}

                {expense.attachments.length === 0 ? (
                  <EmptyState
                    title="No Attachments"
                    description="Upload PDF bills or invoice images for auditability."
                  />
                ) : (
                  <div className="space-y-2">
                    {expense.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between rounded-lg border border-line-subtle p-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-ink-primary">{att.fileName}</p>
                          <p className="text-xs text-ink-muted">
                            {att.attachmentType} · {Math.round(att.sizeBytes / 1024)} KB
                          </p>
                        </div>
                        <a
                          href={apiClient.getExpenseAttachmentUrl(expense.id, att.id)}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonClassName({ variant: 'outline', size: 'sm' })}
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          <span>Download</span>
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Settlements, Approvals & Audit History */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Settlements ({expense.payments.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {expense.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex justify-between rounded-lg border border-line-subtle p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold">
                          {p.paymentCode} · {p.paymentMethod.toUpperCase()}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {p.paymentDate} {p.referenceNumber ? `· ${p.referenceNumber}` : ''}
                        </p>
                      </div>
                      <span className="font-bold text-emerald-600">
                        {formatCurrency(Number(p.amount))}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Audit & Approval Trail ({expense.auditHistory.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {expense.auditHistory.map((item) => (
                    <div key={item.id} className="rounded-lg border border-line-subtle p-3 text-xs">
                      <p className="font-semibold text-ink-primary">{item.action}</p>
                      <p className="text-ink-muted">
                        {item.actorName ?? 'System'} · {item.createdAt}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}
