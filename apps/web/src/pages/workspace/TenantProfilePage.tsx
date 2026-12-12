import { ApiClientError } from '@roomorah/api-client';
import type {
  TenantDetailData,
  TenantDocumentData,
  TenantDocumentType,
  TenantDocumentVerificationStatus,
  TenantStatus,
} from '@roomorah/shared-types';
import {
  Archive,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  History,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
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

const DOC_STATUS_VARIANT: Record<
  TenantDocumentVerificationStatus,
  'warning' | 'success' | 'error' | 'neutral'
> = {
  pending: 'warning',
  verified: 'success',
  rejected: 'error',
  expired: 'neutral',
};

const TENANT_STATUS_VARIANT: Record<TenantStatus, 'warning' | 'success' | 'neutral' | 'error'> = {
  pending: 'warning',
  active: 'success',
  inactive: 'neutral',
  blacklisted: 'error',
  archived: 'neutral',
};

export function TenantProfilePage() {
  const { tenantId } = useParams();
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatDate, formatCurrency } = useLocale();
  const { pushToast } = useToast();

  const [tenant, setTenant] = useState<TenantDetailData | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'documents' | 'notes' | 'history'>(
    'overview',
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Status modal
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<TenantStatus>('active');
  const [statusReason, setStatusReason] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  // Document upload / replace modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [replaceDocId, setReplaceDocId] = useState<string | null>(null);
  const [docType, setDocType] = useState<TenantDocumentType>('aadhaar');
  const [docLabel, setDocLabel] = useState('');
  const [docExpiry, setDocExpiry] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Document verification modal
  const [verifyTarget, setVerifyTarget] = useState<TenantDocumentData | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<TenantDocumentVerificationStatus>('verified');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [savingVerify, setSavingVerify] = useState(false);

  // Private note form
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const canUpdate = hasPermission('tenants.update');
  const canChangeStatus = hasPermission('tenants.status.update');
  const canManageDocs = hasPermission('tenants.documents.manage');
  const canViewDocs = hasPermission('tenants.documents.view');
  const canManageNotes = hasPermission('tenants.notes.manage');

  const loadTenant = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getTenant(tenantId);
      setTenant(res.data.tenant);
      setNextStatus(res.data.tenant.status);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [tenantId, t]);

  useEffect(() => {
    void loadTenant();
  }, [loadTenant]);

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !tenant) return;
    try {
      const form = new FormData();
      form.append('file', file);
      await apiClient.uploadTenantPhoto(tenant.id, form);
      pushToast({ type: 'success', title: t('tenants.photoUpdatedToast') });
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      event.target.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    if (!tenant) return;
    try {
      await apiClient.deleteTenantPhoto(tenant.id);
      pushToast({ type: 'success', title: t('tenants.photoRemovedToast') });
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleStatusSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setSavingStatus(true);
    try {
      await apiClient.updateTenantStatus(tenant.id, {
        status: nextStatus,
        reason: statusReason || null,
      });
      pushToast({ type: 'success', title: t('tenants.statusUpdatedToast') });
      setStatusModalOpen(false);
      setStatusReason('');
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingStatus(false);
    }
  };

  const handleDocUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !docFile) return;
    setUploadingDoc(true);
    try {
      const form = new FormData();
      form.append('documentType', docType);
      form.append('documentLabel', docLabel);
      if (docExpiry) form.append('expiryDate', docExpiry);
      form.append('file', docFile);

      if (replaceDocId) {
        await apiClient.replaceTenantDocument(tenant.id, replaceDocId, form);
      } else {
        await apiClient.uploadTenantDocument(tenant.id, form);
      }
      pushToast({ type: 'success', title: t('tenants.docs.uploadedToast') });
      setDocModalOpen(false);
      setReplaceDocId(null);
      setDocLabel('');
      setDocExpiry('');
      setDocFile(null);
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !verifyTarget) return;
    setSavingVerify(true);
    try {
      await apiClient.verifyTenantDocument(tenant.id, verifyTarget.id, {
        verificationStatus: verifyStatus,
        verificationNotes: verifyNotes || null,
      });
      pushToast({ type: 'success', title: t('tenants.docs.verifiedToast') });
      setVerifyTarget(null);
      setVerifyNotes('');
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingVerify(false);
    }
  };

  const handleSignedDownload = async (docId: string) => {
    if (!tenant) return;
    try {
      const res = await apiClient.getTenantDocumentSignedUrl(tenant.id, docId);
      window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleArchiveDoc = async (docId: string) => {
    if (!tenant) return;
    try {
      await apiClient.archiveTenantDocument(tenant.id, docId);
      pushToast({ type: 'success', title: t('tenants.docs.archivedToast') });
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !noteContent.trim()) return;
    setSavingNote(true);
    try {
      await apiClient.createTenantNote(tenant.id, { content: noteContent });
      pushToast({ type: 'success', title: t('tenants.notes.savedToast') });
      setNoteContent('');
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!tenant) return;
    try {
      await apiClient.deleteTenantNote(tenant.id, noteId);
      pushToast({ type: 'success', title: t('tenants.notes.deletedToast') });
      await loadTenant();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  return (
    <>
      <SeoHead
        title={`${tenant ? `${tenant.fullName} — ` : ''}${t('tenants.title')} — Roomorah`}
        description={t('tenants.subtitle')}
        basePath="/app/tenants"
        noindex
      />

      <div className="space-y-6">
        <Link
          to={localizedPath('/app/tenants')}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('tenants.title')}</span>
        </Link>

        {loading && <Skeleton className="h-72 w-full" />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('tenants.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadTenant()}
          />
        )}

        {!loading && tenant && (
          <>
            {/* Profile Header */}
            <Card>
              <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line-subtle bg-brand-50 text-lg font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                    {tenant.hasPhoto ? (
                      <img
                        src={apiClient.getTenantPhotoUrl(tenant.id)}
                        alt={tenant.fullName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      tenant.fullName.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-brand-600 dark:text-brand-400">
                        {tenant.tenantCode}
                      </span>
                      <Badge variant={TENANT_STATUS_VARIANT[tenant.status]}>
                        {t(`tenants.status.${tenant.status}` as Parameters<typeof t>[0])}
                      </Badge>
                    </div>
                    <h1 className="mt-1 text-2xl font-bold text-ink-primary">{tenant.fullName}</h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {tenant.phoneNumber} {tenant.email ? `· ${tenant.email}` : ''}
                    </p>
                    {canUpdate && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('tenants.profile.uploadPhoto')}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            onChange={(e) => void handlePhotoUpload(e)}
                          />
                        </label>
                        {tenant.hasPhoto && (
                          <button
                            type="button"
                            onClick={() => void handleRemovePhoto()}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            {t('tenants.profile.removePhoto')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canChangeStatus && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setStatusModalOpen(true)}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>{t('tenants.actions.changeStatus')}</span>
                    </Button>
                  )}
                  {canUpdate && (
                    <Link
                      to={localizedPath(`/app/tenants/${tenant.id}/edit`)}
                      className={buttonClassName({ variant: 'primary', size: 'sm' })}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      <span>{t('tenants.actions.edit')}</span>
                    </Link>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-line-subtle pb-3">
              {(['overview', 'documents', 'notes', 'history'] as const).map((tab) => (
                <Button
                  key={tab}
                  type="button"
                  size="sm"
                  variant={activeTab === tab ? 'primary' : 'outline'}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab === 'overview' && t('tenants.profile.personal')}
                  {tab === 'documents' && `${t('tenants.docs.title')} (${tenant.documents.length})`}
                  {tab === 'notes' && `${t('tenants.notes.title')} (${tenant.notes.length})`}
                  {tab === 'history' && t('tenants.profile.statusHistory')}
                </Button>
              ))}
            </div>

            {/* Tab 1: Overview, Contacts & Allocation Readiness */}
            {activeTab === 'overview' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('tenants.profile.personal')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <p>
                      <span className="font-semibold text-ink-muted">
                        {t('tenants.form.property')}:{' '}
                      </span>
                      {tenant.propertyName ?? '—'}
                    </p>
                    <p>
                      <span className="font-semibold text-ink-muted">
                        {t('tenants.form.dateOfBirth')}:{' '}
                      </span>
                      {tenant.dateOfBirth ?? '—'}
                    </p>
                    <p>
                      <span className="font-semibold text-ink-muted">
                        {t('tenants.form.occupation')}:{' '}
                      </span>
                      {tenant.occupation ?? '—'}{' '}
                      {tenant.organizationOrCollege ? `· ${tenant.organizationOrCollege}` : ''}
                    </p>
                    <p>
                      <span className="font-semibold text-ink-muted">
                        {t('tenants.form.currentAddress')}:{' '}
                      </span>
                      {tenant.currentAddress ?? '—'}
                    </p>
                    <p>
                      <span className="font-semibold text-ink-muted">
                        {t('tenants.form.permanentAddress')}:{' '}
                      </span>
                      {tenant.permanentAddress ?? '—'}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t('tenants.profile.allocationTitle')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {tenant.currentAllocation ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-brand-600 dark:text-brand-400">
                            {tenant.currentAllocation.allocationCode ?? tenant.currentAllocation.id}
                          </span>
                          <Badge
                            variant={
                              tenant.currentAllocation.status === 'checked_in' ? 'success' : 'brand'
                            }
                          >
                            {t(
                              `allocations.status.${tenant.currentAllocation.status}` as Parameters<
                                typeof t
                              >[0],
                            )}
                          </Badge>
                        </div>
                        <p className="text-sm font-semibold text-ink-primary">
                          {tenant.currentAllocation.propertyName} · Room{' '}
                          {tenant.currentAllocation.roomNumber} ·{' '}
                          {tenant.currentAllocation.bedLabel}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          Move-in: {tenant.currentAllocation.checkInDate}
                          {tenant.currentAllocation.agreedMonthlyRent
                            ? ` · ${formatCurrency(Number(tenant.currentAllocation.agreedMonthlyRent))}/mo`
                            : ''}
                        </p>
                        {hasPermission('allocations.view') && (
                          <Link
                            to={localizedPath(`/app/allocations/${tenant.currentAllocation.id}`)}
                            className={buttonClassName({ variant: 'outline', size: 'sm' })}
                          >
                            {t('allocations.actions.viewDetails')}
                          </Link>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <EmptyState
                          title={t('tenants.profile.allocationTitle')}
                          description={t('tenants.profile.noAllocation')}
                        />
                        {tenant.status === 'active' && hasPermission('allocations.create') && (
                          <Link
                            to={localizedPath(`/app/allocations/new?tenantId=${tenant.id}`)}
                            className={buttonClassName({ variant: 'primary', size: 'sm' })}
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            <span>{t('allocations.actions.newAllocation')}</span>
                          </Link>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('ledger.title')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {tenant.billingSummary ? (
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-ink-muted">{t('ledger.totalBilled')}</span>
                          <span className="font-semibold text-ink-primary">
                            {formatCurrency(Number(tenant.billingSummary.totalBilled))}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-ink-muted">{t('ledger.totalReceived')}</span>
                          <span className="font-semibold text-emerald-600">
                            {formatCurrency(Number(tenant.billingSummary.totalPaid))}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-ink-muted">{t('ledger.totalRefunded')}</span>
                          <span className="font-semibold text-rose-600">
                            {formatCurrency(Number(tenant.billingSummary.totalRefunded ?? 0))}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-ink-muted">{t('ledger.outstandingAmount')}</span>
                          <span className="font-bold text-amber-600">
                            {formatCurrency(Number(tenant.billingSummary.outstandingAmount))}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted">
                          {t('ledger.totalInvoices')}: {tenant.billingSummary.totalInvoices} ·{' '}
                          {t('ledger.overdueInvoices')}: {tenant.billingSummary.overdueInvoices}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {hasPermission('billing.view') && (
                            <Link
                              to={localizedPath('/app/billing')}
                              className={buttonClassName({ variant: 'outline', size: 'sm' })}
                            >
                              {t('billing.nav.invoices')}
                            </Link>
                          )}
                          {hasPermission('payments.view') && (
                            <Link
                              to={localizedPath(`/app/payments/collect?tenantId=${tenant.id}`)}
                              className={buttonClassName({ variant: 'primary', size: 'sm' })}
                            >
                              {t('payments.nav.collect')}
                            </Link>
                          )}
                        </div>
                        {tenant.recentPayments && tenant.recentPayments.length > 0 && (
                          <div className="mt-3 space-y-1.5 border-t border-line-subtle pt-3">
                            <p className="text-xs font-semibold text-ink-muted">
                              {t('payments.nav.history')} ({tenant.recentPayments.length})
                            </p>
                            {tenant.recentPayments.slice(0, 3).map((pm) => (
                              <Link
                                key={pm.id}
                                to={localizedPath(`/app/payments/${pm.id}`)}
                                className="flex items-center justify-between rounded-lg bg-surface-subtle/50 px-2.5 py-1.5 text-xs hover:bg-surface-subtle"
                              >
                                <span className="font-mono text-brand-600">{pm.paymentCode}</span>
                                <span className="font-semibold text-ink-primary">
                                  {formatCurrency(Number(pm.amount))}
                                </span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-ink-muted">{t('ledger.empty')}</p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('tenants.form.emergencyTitle')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {tenant.emergencyContacts.length === 0 ? (
                      <p className="text-ink-muted">—</p>
                    ) : (
                      tenant.emergencyContacts.map((ec) => (
                        <div key={ec.id} className="rounded-xl bg-surface-subtle/60 p-3">
                          <p className="font-semibold text-ink-primary">
                            {ec.contactName} ({ec.relationship})
                          </p>
                          <p className="text-xs text-ink-secondary">{ec.phoneNumber}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('tenants.form.guardianTitle')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {tenant.guardians.length === 0 ? (
                      <p className="text-ink-muted">—</p>
                    ) : (
                      tenant.guardians.map((g) => (
                        <div key={g.id} className="rounded-xl bg-surface-subtle/60 p-3">
                          <p className="font-semibold text-ink-primary">
                            {g.guardianName} ({g.relationship})
                          </p>
                          <p className="text-xs text-ink-secondary">{g.phoneNumber}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Tab 2: Private Documents */}
            {activeTab === 'documents' && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    <span>{t('tenants.docs.title')}</span>
                  </CardTitle>
                  {canManageDocs && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setReplaceDocId(null);
                        setDocModalOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{t('tenants.docs.upload')}</span>
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {tenant.documents.length === 0 ? (
                    <EmptyState
                      title={t('tenants.docs.title')}
                      description={t('tenants.docs.empty')}
                    />
                  ) : (
                    tenant.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex flex-col gap-3 rounded-xl border border-line-subtle p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-ink-primary">{doc.documentLabel}</p>
                            <Badge variant={DOC_STATUS_VARIANT[doc.verificationStatus]}>
                              {t(
                                `tenants.docs.status.${doc.verificationStatus}` as Parameters<
                                  typeof t
                                >[0],
                              )}
                            </Badge>
                            {doc.isArchived && (
                              <Badge variant="neutral">{t('tenants.status.archived')}</Badge>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-ink-muted">
                            {t(`tenants.docs.types.${doc.documentType}` as Parameters<typeof t>[0])}{' '}
                            · {formatDate(new Date(doc.uploadedAt))}
                            {doc.expiryDate ? ` · Exp: ${doc.expiryDate}` : ''}
                            {doc.verifiedByName ? ` · Verified by ${doc.verifiedByName}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canViewDocs && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void handleSignedDownload(doc.id)}
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t('tenants.docs.download')}</span>
                            </Button>
                          )}
                          {canManageDocs && !doc.isArchived && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setVerifyTarget(doc);
                                  setVerifyStatus('verified');
                                  setVerifyNotes(doc.verificationNotes ?? '');
                                }}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{t('tenants.docs.verify')}</span>
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setReplaceDocId(doc.id);
                                  setDocType(doc.documentType);
                                  setDocLabel(doc.documentLabel);
                                  setDocModalOpen(true);
                                }}
                              >
                                <span>{t('tenants.docs.replace')}</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={t('tenants.docs.archive')}
                                onClick={() => void handleArchiveDoc(doc.id)}
                              >
                                <Archive className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}

            {/* Tab 3: Private Notes */}
            {activeTab === 'notes' && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquare className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    <span>{t('tenants.notes.title')}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {canManageNotes && (
                    <form onSubmit={(e) => void handleAddNote(e)} className="space-y-2">
                      <Textarea
                        placeholder={t('tenants.notes.placeholder')}
                        aria-label={t('tenants.notes.placeholder')}
                        value={noteContent}
                        onChange={(e) => setNoteContent(e.target.value)}
                      />
                      <div className="flex justify-end">
                        <Button type="submit" size="sm" loading={savingNote}>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>{t('tenants.notes.add')}</span>
                        </Button>
                      </div>
                    </form>
                  )}

                  {tenant.notes.length === 0 ? (
                    <p className="text-sm text-ink-secondary">{t('tenants.notes.empty')}</p>
                  ) : (
                    tenant.notes.map((n) => (
                      <div
                        key={n.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-line-subtle p-4"
                      >
                        <div>
                          <p className="text-sm text-ink-primary">{n.content}</p>
                          <p className="mt-1 text-xs text-ink-muted">
                            {n.createdByName ?? 'Staff'} · {formatDate(new Date(n.createdAt))}
                          </p>
                        </div>
                        {canManageNotes && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Delete note"
                            onClick={() => void handleDeleteNote(n.id)}
                          >
                            <Trash2 className="h-4 w-4 text-rose-600" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}

            {/* Tab 4: History */}
            {activeTab === 'history' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <History className="h-4 w-4 text-brand-600" aria-hidden="true" />
                      <span>{t('tenants.profile.statusHistory')}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {tenant.statusHistory.map((h) => (
                      <div key={h.id} className="rounded-xl border border-line-subtle p-3 text-xs">
                        <p className="font-semibold text-ink-primary">
                          {h.previousStatus ? `${h.previousStatus} → ` : ''}
                          {h.newStatus}
                        </p>
                        {h.reason && <p className="mt-0.5 text-ink-secondary">{h.reason}</p>}
                        <p className="mt-1 text-ink-muted">
                          {h.changedByName ?? 'System'} · {formatDate(new Date(h.createdAt))}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('tenants.profile.stayHistory')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {tenant.stayHistory.length === 0 ? (
                      <EmptyState
                        title={t('tenants.profile.stayHistory')}
                        description={t('tenants.profile.noStayHistory')}
                      />
                    ) : (
                      tenant.stayHistory.map((stay) => (
                        <div
                          key={stay.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle p-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-ink-primary">
                              {stay.allocationCode ? `${stay.allocationCode} · ` : ''}
                              {stay.propertyName} · Room {stay.roomNumber} · {stay.bedLabel}
                            </p>
                            <p className="mt-0.5 text-ink-secondary">
                              {stay.checkInDate}
                              {stay.checkOutDate ? ` → ${stay.checkOutDate}` : ''}
                              {stay.agreedMonthlyRent
                                ? ` · ${formatCurrency(Number(stay.agreedMonthlyRent))}/mo`
                                : ''}
                            </p>
                          </div>
                          <Badge
                            variant={
                              stay.status === 'checked_in'
                                ? 'success'
                                : stay.status === 'checked_out'
                                  ? 'neutral'
                                  : 'brand'
                            }
                          >
                            {t(`allocations.status.${stay.status}` as Parameters<typeof t>[0])}
                          </Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        )}
      </div>

      {/* Status Change Modal */}
      <Modal
        open={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        title={t('tenants.statusModal.title', { name: tenant?.fullName ?? '' })}
      >
        <form onSubmit={(e) => void handleStatusSave(e)} className="space-y-4">
          <Select
            label={t('tenants.filters.allStatuses')}
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value as TenantStatus)}
            options={[
              { value: 'pending', label: t('tenants.status.pending') },
              { value: 'active', label: t('tenants.status.active') },
              { value: 'inactive', label: t('tenants.status.inactive') },
              { value: 'blacklisted', label: t('tenants.status.blacklisted') },
              ...(hasPermission('tenants.archive')
                ? [{ value: 'archived', label: t('tenants.status.archived') }]
                : []),
            ]}
          />
          <Textarea
            label={t('tenants.statusModal.reason')}
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            required={nextStatus === 'blacklisted'}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStatusModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={savingStatus}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Document Upload / Replace Modal */}
      <Modal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title={t('tenants.docs.upload')}
      >
        <form onSubmit={(e) => void handleDocUpload(e)} className="space-y-4">
          <Select
            label={t('tenants.docs.type')}
            value={docType}
            onChange={(e) => setDocType(e.target.value as TenantDocumentType)}
            options={[
              { value: 'aadhaar', label: t('tenants.docs.types.aadhaar') },
              { value: 'government_id', label: t('tenants.docs.types.government_id') },
              { value: 'passport', label: t('tenants.docs.types.passport') },
              { value: 'driving_licence', label: t('tenants.docs.types.driving_licence') },
              { value: 'college_id', label: t('tenants.docs.types.college_id') },
              { value: 'company_id', label: t('tenants.docs.types.company_id') },
              { value: 'passport_photo', label: t('tenants.docs.types.passport_photo') },
              { value: 'rental_agreement', label: t('tenants.docs.types.rental_agreement') },
              { value: 'other', label: t('tenants.docs.types.other') },
            ]}
          />
          <Input
            label={t('tenants.docs.label')}
            value={docLabel}
            onChange={(e) => setDocLabel(e.target.value)}
            required
          />
          <Input
            type="date"
            label={t('tenants.docs.expiryDate')}
            value={docExpiry}
            onChange={(e) => setDocExpiry(e.target.value)}
          />
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            required
            onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-ink-secondary"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDocModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={uploadingDoc}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Verify Document Modal */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={t('tenants.docs.verify')}
      >
        <form onSubmit={(e) => void handleVerifySubmit(e)} className="space-y-4">
          <Select
            label={t('tenants.docs.verify')}
            value={verifyStatus}
            onChange={(e) => setVerifyStatus(e.target.value as TenantDocumentVerificationStatus)}
            options={[
              { value: 'verified', label: t('tenants.docs.status.verified') },
              { value: 'rejected', label: t('tenants.docs.status.rejected') },
              { value: 'expired', label: t('tenants.docs.status.expired') },
              { value: 'pending', label: t('tenants.docs.status.pending') },
            ]}
          />
          <Textarea
            label={t('tenants.docs.verificationNotes')}
            value={verifyNotes}
            onChange={(e) => setVerifyNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVerifyTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={savingVerify}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
