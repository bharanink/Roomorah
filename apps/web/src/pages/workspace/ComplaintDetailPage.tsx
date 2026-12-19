import { ApiClientError } from '@roomorah/api-client';
import type {
  ComplaintDetailData,
  ComplaintPriority,
  ComplaintStatus,
} from '@roomorah/shared-types';
import {
  ArrowLeft,
  Download,
  History,
  ImagePlus,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  complaintPriorityBadgeVariant,
  complaintStatusBadgeVariant,
} from '../../components/complaints/complaintMeta';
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
  Textarea,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function ComplaintDetailPage() {
  const { complaintId = '' } = useParams<{ complaintId: string }>();
  const { user, hasPermission } = useAuth();
  const { t, localizedPath, formatDate } = useLocale();
  const { pushToast } = useToast();

  const canManage = hasPermission('complaints.manage');

  const [complaint, setComplaint] = useState<ComplaintDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Owner status / priority / response
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('acknowledged');
  const [nextPriority, setNextPriority] = useState<ComplaintPriority>('medium');
  const [ownerResponse, setOwnerResponse] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Tenant reopen
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  // Comment
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Upload attachment
  const [uploading, setUploading] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!complaintId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getComplaint(complaintId);
      const data = res.data.complaint;
      setComplaint(data);
      setNextStatus(data.status);
      setNextPriority(data.priority);
      setOwnerResponse(data.ownerResponse ?? '');
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [complaintId, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleOwnerUpdate = async (event: FormEvent) => {
    event.preventDefault();
    if (!complaint) return;
    setSavingUpdate(true);
    try {
      await apiClient.updateComplaint(complaint.id, {
        status: nextStatus,
        priority: nextPriority,
        ownerResponse: ownerResponse.trim() ? ownerResponse.trim() : null,
        note: statusNote.trim() || undefined,
      });
      setStatusNote('');
      pushToast({ type: 'success', title: t('complaints.detail.updatedToast') });
      await loadDetail();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleReopen = async (event: FormEvent) => {
    event.preventDefault();
    if (!complaint) return;
    if (reopenReason.trim().length < 5) {
      pushToast({ type: 'error', title: t('validation.complaintReopenReasonMin') });
      return;
    }
    setReopening(true);
    try {
      await apiClient.reopenComplaint(complaint.id, { reason: reopenReason.trim() });
      setReopenReason('');
      setReopenOpen(false);
      pushToast({ type: 'success', title: t('complaints.detail.reopenedToast') });
      await loadDetail();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setReopening(false);
    }
  };

  const handleAddComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!complaint) return;
    if (!commentText.trim()) {
      pushToast({ type: 'error', title: t('validation.complaintCommentMin') });
      return;
    }
    setPostingComment(true);
    try {
      await apiClient.addComplaintComment(complaint.id, { commentText: commentText.trim() });
      setCommentText('');
      await loadDetail();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setPostingComment(false);
    }
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!complaint || !files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await apiClient.uploadComplaintAttachment(complaint.id, file);
      }
      await loadDetail();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setUploading(false);
    }
  };

  const canReopen =
    complaint?.status === 'resolved' &&
    (complaint.reportedByUserId === user?.id ||
      hasPermission('complaints.create') ||
      hasPermission('complaints.manage'));

  return (
    <>
      <SeoHead
        title={`${complaint?.complaintCode ?? t('complaints.title')} — Roomorah`}
        description={t('complaints.subtitle')}
        basePath={`/app/complaints/${complaintId}`}
        noindex
      />

      <div className="space-y-6">
        <div>
          <Link
            to={localizedPath('/app/complaints')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('common.back')}</span>
          </Link>
        </div>

        {loading && <Skeleton className="h-64 w-full" />}

        {errorMsg && (
          <ErrorState
            title={t('complaints.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadDetail()}
          />
        )}

        {!loading && !errorMsg && complaint && (
          <>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-ink-muted">
                    {complaint.complaintCode}
                  </span>
                  <Badge variant={complaintStatusBadgeVariant(complaint.status)}>
                    {t(`complaints.status.${complaint.status}`)}
                  </Badge>
                  <Badge variant={complaintPriorityBadgeVariant(complaint.priority)}>
                    {t(`complaints.priority.${complaint.priority}`)}
                  </Badge>
                  <Badge variant="neutral">{t(`complaints.category.${complaint.category}`)}</Badge>
                </div>
                <CardTitle className="mt-2 text-2xl">{complaint.title}</CardTitle>
                <p className="text-xs text-ink-muted">
                  {complaint.propertyName ?? '—'} •{' '}
                  {complaint.tenantName ?? complaint.reportedByName} •{' '}
                  {formatDate(complaint.createdAt)}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="whitespace-pre-line text-sm leading-relaxed text-ink-primary">
                  {complaint.description}
                </p>

                {complaint.ownerResponse && (
                  <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4 dark:border-brand-700/50 dark:bg-brand-950/30">
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                      {t('complaints.detail.ownerResponseLabel')}
                    </p>
                    <p className="mt-1 text-sm text-ink-primary">{complaint.ownerResponse}</p>
                  </div>
                )}

                {canReopen && (
                  <div className="pt-2">
                    {!reopenOpen ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="open-reopen-btn"
                        onClick={() => setReopenOpen(true)}
                        leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                      >
                        {t('complaints.detail.reopenButton')}
                      </Button>
                    ) : (
                      <form
                        onSubmit={(e) => void handleReopen(e)}
                        className="space-y-3 rounded-xl border border-amber-300/70 bg-amber-50/50 p-4 dark:border-amber-700/50 dark:bg-amber-950/20"
                      >
                        <Textarea
                          label={t('complaints.detail.reopenButton')}
                          placeholder={t('complaints.detail.reopenPlaceholder')}
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          rows={2}
                          required
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button type="submit" variant="primary" size="sm" loading={reopening}>
                            {t('complaints.detail.reopenConfirm')}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setReopenOpen(false)}
                          >
                            {t('common.cancel')}
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                {/* Supporting Photos */}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-3">
                    <CardTitle className="text-base">
                      {t('complaints.detail.attachmentsTitle')}
                    </CardTitle>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-subtle">
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {uploading ? t('common.loading') : t('complaints.detail.uploadPhoto')}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="sr-only"
                        disabled={uploading}
                        onChange={(e) => void handlePhotoUpload(e.target.files)}
                      />
                    </label>
                  </CardHeader>
                  <CardContent>
                    {complaint.attachments.length === 0 ? (
                      <p className="text-xs text-ink-muted">—</p>
                    ) : (
                      <div className="flex flex-wrap gap-3">
                        {complaint.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={apiClient.getComplaintAttachmentDownloadUrl(complaint.id, att.id)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3 py-2 text-xs font-semibold text-ink-primary hover:border-brand-500"
                          >
                            <Download className="h-4 w-4 text-brand-600" aria-hidden="true" />
                            <span>{att.fileName}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Discussion & Comments */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <MessageSquare className="h-4 w-4 text-brand-600" aria-hidden="true" />
                      <span>{t('complaints.detail.commentsTitle')}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-3">
                      {complaint.comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-ink-primary">{c.authorName}</span>
                            <span className="text-ink-muted">{formatDate(c.createdAt)}</span>
                          </div>
                          <p className="mt-1.5 text-sm text-ink-primary">{c.commentText}</p>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={(e) => void handleAddComment(e)} className="space-y-3">
                      <Textarea
                        placeholder={t('complaints.detail.commentPlaceholder')}
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        rows={2}
                      />
                      <Button type="submit" variant="primary" size="sm" loading={postingComment}>
                        {t('complaints.detail.postComment')}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-6">
                {/* Owner Management Panel */}
                {canManage && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <ShieldAlert className="h-4 w-4 text-brand-600" aria-hidden="true" />
                        <span>{t('complaints.detail.ownerUpdateTitle')}</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={(e) => void handleOwnerUpdate(e)} className="space-y-4">
                        <Select
                          label={t('complaints.statusLabel')}
                          value={nextStatus}
                          onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
                          options={COMPLAINT_STATUSES.map((st) => ({
                            value: st,
                            label: t(`complaints.status.${st}`),
                          }))}
                        />
                        <Select
                          label={t('complaints.priorityLabel')}
                          value={nextPriority}
                          onChange={(e) => setNextPriority(e.target.value as ComplaintPriority)}
                          options={COMPLAINT_PRIORITIES.map((pr) => ({
                            value: pr,
                            label: t(`complaints.priority.${pr}`),
                          }))}
                        />
                        <Textarea
                          label={t('complaints.detail.ownerResponseLabel')}
                          value={ownerResponse}
                          onChange={(e) => setOwnerResponse(e.target.value)}
                          rows={3}
                        />
                        <Input
                          label={t('common.optional')}
                          value={statusNote}
                          onChange={(e) => setStatusNote(e.target.value)}
                          placeholder="Internal technician note"
                        />
                        <Button
                          type="submit"
                          variant="primary"
                          className="w-full"
                          loading={savingUpdate}
                        >
                          {t('complaints.detail.saveUpdate')}
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                )}

                {/* Status Timeline */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <History className="h-4 w-4 text-brand-600" aria-hidden="true" />
                      <span>{t('complaints.detail.historyTitle')}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {complaint.statusHistory.map((h) => (
                      <div
                        key={h.id}
                        className="border-s-2 border-brand-500/50 ps-3 text-xs space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink-primary">
                          <span>{t(`complaints.status.${h.newStatus}`)}</span>
                          <span className="text-ink-muted">• {h.changedByName}</span>
                        </div>
                        {h.note && <p className="text-ink-secondary">{h.note}</p>}
                        <p className="text-ink-muted">{formatDate(h.createdAt)}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
