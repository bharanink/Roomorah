import { ApiClientError } from '@roomorah/api-client';
import type {
  ComplaintCategory,
  ComplaintData,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintSummaryData,
  PropertyData,
} from '@roomorah/shared-types';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  MessageSquarePlus,
  Search,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  COMPLAINT_CATEGORIES,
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
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  Textarea,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function ComplaintsHubPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath, formatDate } = useLocale();
  const { selectedPropertyId } = useWorkspaceFilter();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const canCreate = hasPermission('complaints.create') || hasPermission('complaints.manage');

  const [items, setItems] = useState<readonly ComplaintData[]>([]);
  const [summary, setSummary] = useState<ComplaintSummaryData | null>(null);
  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ComplaintStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<ComplaintCategory | ''>('');
  const [priorityFilter, setPriorityFilter] = useState<ComplaintPriority | ''>('');
  const [propertyFilter, setPropertyFilter] = useState(selectedPropertyId || '');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // New Complaint Modal
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [formPropertyId, setFormPropertyId] = useState(selectedPropertyId || '');
  const [formCategory, setFormCategory] = useState<ComplaintCategory>('water_problems');
  const [formPriority, setFormPriority] = useState<ComplaintPriority>('medium');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formFiles, setFormFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      setModalOpen(true);
    }
  }, [canCreate, searchParams]);

  const closeNewModal = () => {
    setModalOpen(false);
    setFormError(null);
    if (searchParams.has('new')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    if (!activeWorkspace) return;
    apiClient
      .listProperties()
      .then((res) => setProperties(res.data.properties))
      .catch(() => {
        // Non-blocking for roles without properties.view (e.g. tenants if restricted)
      });
  }, [activeWorkspace]);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.listComplaints({
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        priority: priorityFilter || undefined,
        propertyId: propertyFilter || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
        page,
        limit: 12,
      });
      setItems(res.data.items);
      setSummary(res.data.summary);
      setTotalPages(Math.max(1, res.data.totalPages));
      setTotal(res.data.total);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [
    statusFilter,
    categoryFilter,
    priorityFilter,
    propertyFilter,
    fromDate,
    toDate,
    search,
    page,
    t,
  ]);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints, activeWorkspace?.organization.id]);

  const handleSubmitComplaint = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (formTitle.trim().length < 3) {
      setFormError(t('validation.complaintTitleMin'));
      return;
    }
    if (formDescription.trim().length < 5) {
      setFormError(t('validation.complaintDescMin'));
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiClient.createComplaint({
        propertyId: formPropertyId || undefined,
        category: formCategory,
        priority: formPriority,
        title: formTitle.trim(),
        description: formDescription.trim(),
      });

      for (const file of formFiles) {
        await apiClient.uploadComplaintAttachment(created.data.complaint.id, file);
      }

      pushToast({ type: 'success', title: t('complaints.submitSuccess') });
      setFormTitle('');
      setFormDescription('');
      setFormFiles([]);
      closeNewModal();
      setPage(1);
      await loadComplaints();
    } catch (error) {
      setFormError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setSubmitting(false);
    }
  };

  const categoryLabel = (cat: ComplaintCategory) => t(`complaints.category.${cat}`);
  const statusLabel = (st: ComplaintStatus) => t(`complaints.status.${st}`);
  const priorityLabel = (pr: ComplaintPriority) => t(`complaints.priority.${pr}`);

  return (
    <>
      <SeoHead
        title={`${t('complaints.title')} — Roomorah`}
        description={t('complaints.subtitle')}
        basePath="/app/complaints"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
              {t('complaints.title')}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('complaints.subtitle')}</p>
          </div>
          {canCreate && (
            <Button
              type="button"
              variant="primary"
              data-testid="open-new-complaint-btn"
              onClick={() => setModalOpen(true)}
              leftIcon={<MessageSquarePlus className="h-4 w-4" aria-hidden="true" />}
            >
              {t('complaints.newButton')}
            </Button>
          )}
        </div>

        {/* KPI summary row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t('complaints.kpi.open')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary ? summary.openComplaintsCount : '—'}
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
                <FileWarning className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t('complaints.kpi.inProgress')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary ? summary.inProgressCount : '—'}
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t('complaints.kpi.resolved')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary ? summary.resolvedCount : '—'}
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t('complaints.kpi.urgent')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary ? summary.urgentOpenCount : '—'}
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6">
            <div className="sm:col-span-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  aria-label={t('complaints.searchPlaceholder')}
                  placeholder={t('complaints.searchPlaceholder')}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="ps-9"
                />
              </div>
            </div>

            <Select
              aria-label={t('complaints.statusLabel')}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as ComplaintStatus | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('complaints.allStatuses') },
                ...COMPLAINT_STATUSES.map((st) => ({ value: st, label: statusLabel(st) })),
              ]}
            />

            <Select
              aria-label={t('complaints.categoryLabel')}
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as ComplaintCategory | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('complaints.allCategories') },
                ...COMPLAINT_CATEGORIES.map((cat) => ({ value: cat, label: categoryLabel(cat) })),
              ]}
            />

            <Select
              aria-label={t('complaints.priorityLabel')}
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as ComplaintPriority | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('complaints.priorityLabel') },
                ...COMPLAINT_PRIORITIES.map((pr) => ({ value: pr, label: priorityLabel(pr) })),
              ]}
            />

            <Select
              aria-label={t('complaints.propertyLabel')}
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('dashboard.topNav.allProperties') },
                ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
              ]}
            />

            <Input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
            />

            <Input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
            />
          </CardContent>
        </Card>

        {errorMsg && (
          <ErrorState
            title={t('complaints.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadComplaints()}
          />
        )}

        {loading && !errorMsg && (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}

        {!loading && !errorMsg && items.length === 0 && (
          <EmptyState
            title={t('complaints.emptyTitle')}
            description={t('complaints.emptyDesc')}
            actionLabel={canCreate ? t('complaints.newButton') : undefined}
            onAction={canCreate ? () => setModalOpen(true) : undefined}
          />
        )}

        {!loading && !errorMsg && items.length > 0 && (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block">
              <Table<ComplaintData>
                caption={t('complaints.title')}
                rowKey={(item) => item.id}
                rows={items}
                columns={[
                  {
                    key: 'code',
                    header: 'Code',
                    render: (item) => (
                      <span className="font-mono text-xs font-semibold text-ink-secondary">
                        {item.complaintCode}
                      </span>
                    ),
                  },
                  {
                    key: 'title',
                    header: t('complaints.titleLabel'),
                    render: (item) => (
                      <div>
                        <Link
                          to={localizedPath(`/app/complaints/${item.id}`)}
                          className="font-semibold text-ink-primary hover:text-brand-600 dark:hover:text-brand-300"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-ink-muted">
                          {item.tenantName ?? item.reportedByName} • {formatDate(item.createdAt)}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'category',
                    header: t('complaints.categoryLabel'),
                    render: (item) => (
                      <span className="text-xs font-medium text-ink-secondary">
                        {categoryLabel(item.category)}
                      </span>
                    ),
                  },
                  {
                    key: 'priority',
                    header: t('complaints.priorityLabel'),
                    render: (item) => (
                      <Badge variant={complaintPriorityBadgeVariant(item.priority)}>
                        {priorityLabel(item.priority)}
                      </Badge>
                    ),
                  },
                  {
                    key: 'status',
                    header: t('complaints.statusLabel'),
                    render: (item) => (
                      <Badge variant={complaintStatusBadgeVariant(item.status)}>
                        {statusLabel(item.status)}
                      </Badge>
                    ),
                  },
                  {
                    key: 'property',
                    header: t('complaints.propertyLabel'),
                    render: (item) => (
                      <span className="text-xs text-ink-secondary">{item.propertyName ?? '—'}</span>
                    ),
                  },
                  {
                    key: 'actions',
                    header: t('rooms.actions.viewDetails'),
                    render: (item) => (
                      <Link
                        to={localizedPath(`/app/complaints/${item.id}`)}
                        className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
                      >
                        {t('rooms.actions.viewDetails')}
                      </Link>
                    ),
                  },
                ]}
              />
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="grid gap-3 lg:hidden">
              {items.map((item) => (
                <Card key={item.id}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-ink-muted">
                        {item.complaintCode}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={complaintPriorityBadgeVariant(item.priority)}>
                          {priorityLabel(item.priority)}
                        </Badge>
                        <Badge variant={complaintStatusBadgeVariant(item.status)}>
                          {statusLabel(item.status)}
                        </Badge>
                      </div>
                    </div>
                    <CardTitle className="mt-2 text-base">
                      <Link
                        to={localizedPath(`/app/complaints/${item.id}`)}
                        className="hover:text-brand-600 dark:hover:text-brand-300"
                      >
                        {item.title}
                      </Link>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 pt-0 text-xs text-ink-secondary">
                    <p>
                      {categoryLabel(item.category)} • {item.propertyName ?? item.reportedByName}
                    </p>
                    <div className="flex items-center justify-between pt-2">
                      <span className="text-ink-muted">{formatDate(item.createdAt)}</span>
                      <Link
                        to={localizedPath(`/app/complaints/${item.id}`)}
                        className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
                      >
                        {t('rooms.actions.viewDetails')}
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={setPage}
              previousLabel={t('common.previous')}
              nextLabel={t('common.next')}
              summaryText={`${page} / ${totalPages} (${total})`}
            />
          </>
        )}
      </div>

      {/* Create Complaint Modal */}
      <Modal
        open={modalOpen}
        onClose={closeNewModal}
        title={t('complaints.submitTitle')}
        description={t('complaints.submitDesc')}
        size="lg"
      >
        <form onSubmit={(e) => void handleSubmitComplaint(e)} className="space-y-4">
          {formError && <ErrorState title={t('complaints.submitTitle')} description={formError} />}

          {properties.length > 0 && (
            <Select
              label={t('complaints.propertyLabel')}
              value={formPropertyId}
              onChange={(e) => setFormPropertyId(e.target.value)}
              options={[
                { value: '', label: t('common.optional') },
                ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
              ]}
            />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label={t('complaints.categoryLabel')}
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value as ComplaintCategory)}
              options={COMPLAINT_CATEGORIES.map((cat) => ({
                value: cat,
                label: categoryLabel(cat),
              }))}
            />
            <Select
              label={t('complaints.priorityLabel')}
              value={formPriority}
              onChange={(e) => setFormPriority(e.target.value as ComplaintPriority)}
              options={COMPLAINT_PRIORITIES.map((pr) => ({
                value: pr,
                label: priorityLabel(pr),
              }))}
            />
          </div>

          <Input
            label={t('complaints.titleLabel')}
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            placeholder="No hot water in Bathroom 2B"
            required
          />

          <Textarea
            label={t('complaints.descriptionLabel')}
            value={formDescription}
            onChange={(e) => setFormDescription(e.target.value)}
            rows={4}
            required
          />

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink-primary">
              {t('complaints.detail.uploadPhoto')}
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-subtle/40 p-3 text-xs font-medium text-ink-secondary hover:border-brand-500">
              <Upload className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span>
                {formFiles.length > 0
                  ? formFiles.map((f) => f.name).join(', ')
                  : t('complaints.detail.uploadPhoto')}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="sr-only"
                onChange={(e) => setFormFiles(Array.from(e.target.files ?? []))}
              />
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={closeNewModal}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {t('complaints.submitButton')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
