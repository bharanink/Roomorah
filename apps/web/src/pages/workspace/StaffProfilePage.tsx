import type {
  PropertyData,
  StaffDetailData,
  StaffDocumentType,
  StaffEmploymentStatus,
  StaffPerformanceNoteType,
} from '@roomorah/shared-types';
import {
  ArrowLeft,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  IndianRupee,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
  Table,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const STATUS_BADGE: Record<
  StaffEmploymentStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  active: 'success',
  on_leave: 'warning',
  inactive: 'neutral',
  terminated: 'error',
  archived: 'neutral',
};

const NOTE_TYPES: readonly StaffPerformanceNoteType[] = [
  'performance',
  'commendation',
  'warning',
  'general',
];

const DOC_TYPES: readonly StaffDocumentType[] = ['identity', 'contract', 'certificate', 'other'];

export function StaffProfilePage() {
  const { staffId = '' } = useParams<{ staffId: string }>();
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();
  const { pushToast } = useToast();

  const canUpdateStaff = hasPermission('staff.update') || hasPermission('staff.manage');
  const canManageDocs = hasPermission('staff.documents.manage') || hasPermission('staff.manage');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [staff, setStaff] = useState<StaffDetailData | null>(null);
  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  // Edit profile modal
  const [editOpen, setEditOpen] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPropIds, setEditPropIds] = useState<string[]>([]);

  // Status update modal
  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<StaffEmploymentStatus>('active');
  const [statusReason, setStatusReason] = useState('');

  // Document upload
  const [docType, setDocType] = useState<StaffDocumentType>('identity');
  const [docTitle, setDocTitle] = useState('');
  const [docNumberMasked, setDocNumberMasked] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  // Performance note
  const [noteType, setNoteType] = useState<StaffPerformanceNoteType>('performance');
  const [noteRating, setNoteRating] = useState('5');
  const [noteContent, setNoteContent] = useState('');

  const loadDetail = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    setError(null);
    try {
      const [detailRes, propRes] = await Promise.all([
        apiClient.getStaff(staffId),
        apiClient.listProperties().catch(() => null),
      ]);
      const data = detailRes.data.staff;
      setStaff(data);
      if (propRes) setProperties(propRes.data.properties);
      setEditFullName(data.fullName);
      setEditPhone(data.phoneNumber);
      setEditEmail(data.email ?? '');
      setEditDesignation(data.designation);
      setEditAddress(data.address ?? '');
      setEditPropIds(data.assignedProperties.filter((p) => p.isActive).map((p) => p.propertyId));
      setNextStatus(data.employmentStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [staffId, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!staff?.hasPhoto) {
      setPhotoPreviewUrl(null);
      return;
    }
    let revokedUrl: string | null = null;
    void fetch(apiClient.getStaffPhotoUrl(staff.id), { credentials: 'include' })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob) {
          revokedUrl = URL.createObjectURL(blob);
          setPhotoPreviewUrl(revokedUrl);
        }
      })
      .catch(() => {});
    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [staff?.id, staff?.hasPhoto]);

  const handlePhotoUpload = async (file: File | null) => {
    if (!file || !staff) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiClient.uploadStaffPhoto(staff.id, fd);
      setStaff(res.data.staff);
      pushToast({ title: t('staff.savedToast'), type: 'success' });
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff || editPropIds.length === 0) return;
    setSubmitting(true);
    try {
      const res = await apiClient.updateStaff(staff.id, {
        fullName: editFullName.trim(),
        phoneNumber: editPhone.trim(),
        email: editEmail.trim() || null,
        designation: editDesignation.trim(),
        address: editAddress.trim() || null,
        propertyIds: editPropIds,
        primaryPropertyId: editPropIds[0],
      });
      setStaff(res.data.staff);
      setEditOpen(false);
      pushToast({ title: t('staff.savedToast'), type: 'success' });
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff) return;
    setSubmitting(true);
    try {
      const res = await apiClient.updateStaffStatus(staff.id, {
        employmentStatus: nextStatus,
        reason: statusReason.trim() || undefined,
      });
      setStaff(res.data.staff);
      setStatusOpen(false);
      setStatusReason('');
      pushToast({ title: t('staff.savedToast'), type: 'success' });
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff || !docTitle.trim() || !docFile) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('documentType', docType);
      fd.append('title', docTitle.trim());
      if (docNumberMasked.trim()) fd.append('documentNumberMasked', docNumberMasked.trim());
      fd.append('file', docFile);
      await apiClient.uploadStaffDocument(staff.id, fd, docType);
      setDocTitle('');
      setDocNumberMasked('');
      setDocFile(null);
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      await loadDetail();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadSignedDoc = async (documentId: string) => {
    if (!staff) return;
    try {
      const signed = await apiClient.createSignedStaffDocumentUrl(staff.id, documentId);
      window.open(signed.data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff || !noteContent.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.addStaffPerformanceNote(staff.id, {
        noteType,
        rating: Number(noteRating) || undefined,
        noteContent: noteContent.trim(),
      });
      setNoteContent('');
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      await loadDetail();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !staff) {
    return (
      <ErrorState
        title={t('common.error')}
        description={error ?? t('staff.empty')}
        onRetry={loadDetail}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SeoHead
        title={`${staff.fullName} — ${t('staff.title')}`}
        description={t('seo.staff.description')}
        basePath="/app/staff"
        noindex
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={localizedPath('/app/staff/directory')}
          className={buttonClassName({ variant: 'outline', size: 'sm' })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('staff.nav.directory')}</span>
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void loadDetail()}
          >
            {t('dashboard.refresh')}
          </Button>
          {canUpdateStaff && (
            <>
              <Button size="sm" variant="outline" onClick={() => setStatusOpen(true)}>
                Change Status
              </Button>
              <Button size="sm" variant="primary" onClick={() => setEditOpen(true)}>
                Edit Profile
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Header Profile Card */}
      <Card>
        <CardContent className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line-subtle bg-surface-subtle text-xl font-bold text-brand-600">
              {photoPreviewUrl ? (
                <img
                  src={photoPreviewUrl}
                  alt={staff.fullName}
                  className="h-full w-full object-cover"
                />
              ) : (
                staff.fullName.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-ink-primary">{staff.fullName}</h1>
                <Badge variant={STATUS_BADGE[staff.employmentStatus]}>
                  {t(`staff.status.${staff.employmentStatus}`)}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                {staff.staffCode} • {staff.designation} • {staff.employmentType.replace('_', ' ')}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Joined: {staff.joiningDate} • {staff.phoneNumber}
                {staff.email ? ` • ${staff.email}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {staff.assignedProperties.map((p) => (
                  <Badge key={p.id} variant={p.isPrimary ? 'brand' : 'neutral'}>
                    {p.propertyName} ({p.propertyCode})
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          {canUpdateStaff && (
            <label className={buttonClassName({ variant: 'outline', size: 'sm' })}>
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Upload Photo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => void handlePhotoUpload(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </CardContent>
      </Card>

      {/* Emergency Contact + Salary & Bank Details */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
              <span>Personal & Emergency Contact</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="text-ink-muted">Address:</span>{' '}
              <span className="text-ink-primary">{staff.address ?? 'Not recorded'}</span>
            </p>
            <p>
              <span className="text-ink-muted">Emergency Contact:</span>{' '}
              <span className="text-ink-primary">
                {staff.emergencyContactName ?? 'Not recorded'}
                {staff.emergencyContactRelation ? ` (${staff.emergencyContactRelation})` : ''}
              </span>
            </p>
            <p>
              <span className="text-ink-muted">Emergency Phone:</span>{' '}
              <span className="text-ink-primary">{staff.emergencyContactPhone ?? '—'}</span>
            </p>
            <p>
              <span className="text-ink-muted">Active Shift:</span>{' '}
              <span className="text-ink-primary">{staff.activeShiftName ?? 'Unassigned'}</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <IndianRupee className="h-5 w-5 text-tealAccent-600" aria-hidden="true" />
              <span>Compensation & Bank Details</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {staff.bankDetailsMasked ? (
              <div className="flex items-center gap-2 text-sm text-ink-secondary">
                <Lock className="h-4 w-4 text-amber-600" />
                <span>Restricted by RBAC salary & payroll permissions.</span>
              </div>
            ) : (
              <div className="space-y-2 text-sm">
                {staff.salaryStructure ? (
                  <>
                    <p>
                      <span className="text-ink-muted">Net Monthly Salary:</span>{' '}
                      <strong className="text-ink-primary">
                        {formatCurrency(Number(staff.salaryStructure.netMonthlySalary))}
                      </strong>
                    </p>
                    <p className="text-xs text-ink-muted">
                      Basic {formatCurrency(Number(staff.salaryStructure.basicSalary))} + Allowances{' '}
                      {formatCurrency(Number(staff.salaryStructure.allowances))} + Bonuses{' '}
                      {formatCurrency(Number(staff.salaryStructure.bonuses))} - Deductions{' '}
                      {formatCurrency(Number(staff.salaryStructure.deductions))}
                    </p>
                  </>
                ) : (
                  <p className="text-ink-muted">No salary structure configured.</p>
                )}
                {staff.bankDetails && (
                  <p className="text-xs text-ink-secondary">
                    Bank: {staff.bankDetails.bankAccountName ?? '—'} •{' '}
                    {staff.bankDetails.bankAccountNumber ?? '—'} • IFSC:{' '}
                    {staff.bankDetails.ifscCode ?? '—'} • UPI: {staff.bankDetails.upiId ?? '—'}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Salary Revisions & Leave Balances */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-5 w-5 text-brand-600" aria-hidden="true" />
              <span>Salary Revision History</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {staff.salaryRevisions.length === 0 ? (
              <p className="text-sm text-ink-muted">No salary revisions recorded.</p>
            ) : (
              <div className="space-y-2">
                {staff.salaryRevisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3 text-xs"
                  >
                    <p className="font-semibold text-ink-primary">
                      {formatCurrency(Number(rev.previousNet))} →{' '}
                      {formatCurrency(Number(rev.newNet))} (Effective {rev.effectiveFrom})
                    </p>
                    <p className="mt-0.5 text-ink-secondary">{rev.revisionReason}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-5 w-5 text-amber-600" aria-hidden="true" />
              <span>Leave Balances & Recent Requests</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {staff.leaveBalances.map((lb) => (
                <div
                  key={lb.id}
                  className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-2.5 text-xs"
                >
                  <p className="font-semibold">
                    {t(`staff.leave.${lb.leaveType}`)} ({lb.leaveYear})
                  </p>
                  <p className="text-ink-secondary">
                    Remaining {lb.remainingDays}d / {lb.allocatedDays}d
                  </p>
                </div>
              ))}
            </div>
            {staff.leaveRequests.slice(0, 4).map((lr) => (
              <div key={lr.id} className="flex items-center justify-between text-xs">
                <span>
                  {lr.startDate} to {lr.endDate} ({lr.totalDays}d {lr.leaveType})
                </span>
                <Badge variant="neutral">{lr.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Private Documents & Performance Notes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
              <span>{t('staff.nav.documents')}</span>
            </CardTitle>
            <CardDescription>Stored privately; downloaded via HMAC signed links.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canManageDocs && (
              <form onSubmit={handleUploadDoc} className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    label="Type"
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as StaffDocumentType)}
                    options={DOC_TYPES.map((dt) => ({ value: dt, label: dt.toUpperCase() }))}
                  />
                  <Input
                    label="Title"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    label="Masked Ref (Optional)"
                    value={docNumberMasked}
                    onChange={(e) => setDocNumberMasked(e.target.value)}
                  />
                  <Input
                    type="file"
                    label="File"
                    accept=".pdf,image/png,image/jpeg"
                    onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                    required
                  />
                </div>
                <Button type="submit" size="sm" loading={submitting}>
                  Upload Document
                </Button>
              </form>
            )}

            {staff.documents.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-6 w-6" />}
                title="No documents"
                description="Upload staff IDs, contracts or certificates."
              />
            ) : (
              <div className="space-y-2">
                {staff.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between rounded-xl border border-line-subtle p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">{doc.title}</p>
                      <p className="text-ink-muted">
                        {doc.documentType} • {doc.fileName}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      leftIcon={<Download className="h-3.5 w-3.5" />}
                      onClick={() => void handleDownloadSignedDoc(doc.id)}
                    >
                      Download
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquarePlus className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              <span>Performance & Activity Notes</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {canUpdateStaff && (
              <form onSubmit={handleAddNote} className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    label="Note Type"
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as StaffPerformanceNoteType)}
                    options={NOTE_TYPES.map((nt) => ({ value: nt, label: nt.toUpperCase() }))}
                  />
                  <Select
                    label="Rating (1-5)"
                    value={noteRating}
                    onChange={(e) => setNoteRating(e.target.value)}
                    options={['5', '4', '3', '2', '1'].map((r) => ({ value: r, label: `${r} ★` }))}
                  />
                </div>
                <Textarea
                  label="Note Content"
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  required
                  rows={2}
                />
                <Button type="submit" size="sm" loading={submitting}>
                  Save Performance Note
                </Button>
              </form>
            )}

            <div className="space-y-2">
              {staff.performanceNotes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <Badge variant="neutral">{n.noteType}</Badge>
                    {n.rating && <span className="font-bold text-amber-600">{n.rating} ★</span>}
                  </div>
                  <p className="mt-1.5 text-ink-primary">{n.noteContent}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Attendance & Payroll Summary Tables */}
      {staff.recentAttendance.length > 0 && (
        <Table
          caption="Recent Attendance"
          rowKey={(a) => a.id}
          rows={staff.recentAttendance.slice(0, 10)}
          columns={[
            { key: 'date', header: t('expenses.form.date'), render: (a) => a.attendanceDate },
            { key: 'status', header: t('common.status'), render: (a) => a.status },
            {
              key: 'prop',
              header: t('workspace.nav.properties'),
              render: (a) => a.propertyName ?? '—',
            },
            { key: 'notes', header: t('expenses.form.notes'), render: (a) => a.notes ?? '—' },
          ]}
        />
      )}

      {staff.payrolls.length > 0 && (
        <Table
          caption="Payroll History"
          rowKey={(p) => p.id}
          rows={staff.payrolls}
          columns={[
            {
              key: 'period',
              header: 'Period',
              render: (p) => `${p.payrollPeriodKey} (${p.payrollCode})`,
            },
            {
              key: 'net',
              header: t('salaries.netPayable'),
              align: 'right',
              render: (p) => formatCurrency(Number(p.netPayable)),
            },
            {
              key: 'paid',
              header: 'Paid',
              align: 'right',
              render: (p) => formatCurrency(Number(p.paidAmount)),
            },
            { key: 'status', header: t('common.status'), render: (p) => p.status },
            {
              key: 'slip',
              header: 'Slip',
              align: 'right',
              render: (p) => (
                <a
                  href={apiClient.getStaffPayrollSlipPdfUrl(p.id)}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>PDF</span>
                </a>
              ),
            },
          ]}
        />
      )}

      {/* Activity Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-5 w-5 text-brand-600" aria-hidden="true" />
            <span>Employee Activity Timeline</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {staff.activityLogs.length === 0 ? (
            <p className="text-sm text-ink-muted">No recorded activity yet.</p>
          ) : (
            staff.activityLogs.slice(0, 12).map((act) => (
              <div
                key={act.id}
                className="flex items-center justify-between rounded-lg border border-line-subtle px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-semibold text-ink-primary">
                    {act.action.replace(/_/g, ' ')}
                  </span>
                </div>
                <span className="text-ink-muted">
                  {act.actorName ?? 'System'} • {act.createdAt.slice(0, 10)}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Edit Profile Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Profile">
        <form onSubmit={handleEditSubmit} className="space-y-3">
          <Input
            label={t('salaries.employeeName')}
            value={editFullName}
            onChange={(e) => setEditFullName(e.target.value)}
            required
          />
          <Input
            label={t('vendors.phone')}
            value={editPhone}
            onChange={(e) => setEditPhone(e.target.value)}
            required
          />
          <Input
            type="email"
            label={t('contact.form.email')}
            value={editEmail}
            onChange={(e) => setEditEmail(e.target.value)}
          />
          <Input
            label="Designation"
            value={editDesignation}
            onChange={(e) => setEditDesignation(e.target.value)}
            required
          />
          <Input
            label="Address"
            value={editAddress}
            onChange={(e) => setEditAddress(e.target.value)}
          />
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Assigned Properties</p>
            <div className="flex flex-wrap gap-2">
              {properties.map((p) => {
                const checked = editPropIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className="flex items-center gap-1.5 rounded-lg border border-line-subtle px-2.5 py-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) setEditPropIds((prev) => [...prev, p.id]);
                        else setEditPropIds((prev) => prev.filter((id) => id !== p.id));
                      }}
                    />
                    <span>{p.propertyName}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setEditOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Change Employment Status Modal */}
      <Modal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Change Employment Status"
      >
        <form onSubmit={handleStatusSubmit} className="space-y-3">
          <Select
            label={t('common.status')}
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value as StaffEmploymentStatus)}
            options={[
              { value: 'active', label: t('staff.status.active') },
              { value: 'on_leave', label: t('staff.status.on_leave') },
              { value: 'inactive', label: t('staff.status.inactive') },
              { value: 'terminated', label: t('staff.status.terminated') },
            ]}
          />
          <Textarea
            label="Reason"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setStatusOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
