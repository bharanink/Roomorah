import { ApiClientError } from '@roomorah/api-client';
import type { EnquiryStatus, MarketplaceEnquiryData } from '@roomorah/shared-types';
import { Inbox, Search } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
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
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const ENQUIRY_STATUSES: readonly EnquiryStatus[] = [
  'new',
  'contacted',
  'visit_scheduled',
  'interested',
  'converted',
  'not_interested',
  'closed',
];

function enquiryBadge(status: EnquiryStatus) {
  switch (status) {
    case 'new':
      return 'brand' as const;
    case 'contacted':
    case 'visit_scheduled':
      return 'info' as const;
    case 'interested':
      return 'warning' as const;
    case 'converted':
      return 'success' as const;
    default:
      return 'neutral' as const;
  }
}

export function OwnerEnquiriesPage() {
  const { hasPermission } = useAuth();
  const { t, formatDate } = useLocale();
  const { pushToast } = useToast();

  const canManage = hasPermission('enquiries.manage');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<readonly MarketplaceEnquiryData[]>([]);
  const [summary, setSummary] = useState<
    (Record<EnquiryStatus, number> & { total: number }) | null
  >(null);
  const [statusFilter, setStatusFilter] = useState<EnquiryStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Follow-up Modal
  const [activeEnq, setActiveEnq] = useState<MarketplaceEnquiryData | null>(null);
  const [nextStatus, setNextStatus] = useState<EnquiryStatus>('contacted');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.listOwnerEnquiries({
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        page,
        limit: 15,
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
  }, [statusFilter, search, page, t]);

  useEffect(() => {
    void loadEnquiries();
  }, [loadEnquiries]);

  const openManageModal = (item: MarketplaceEnquiryData) => {
    setActiveEnq(item);
    setNextStatus(item.status);
    setNotes(item.followUpNotes ?? '');
  };

  const handleSaveEnquiry = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEnq) return;
    setSaving(true);
    try {
      await apiClient.updateOwnerEnquiry(activeEnq.id, {
        status: nextStatus,
        followUpNotes: notes.trim() || null,
      });
      pushToast({ type: 'success', title: 'Enquiry updated' });
      setActiveEnq(null);
      await loadEnquiries();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('enquiries.title')} — Roomorah`}
        description={t('enquiries.subtitle')}
        basePath="/app/marketplace/enquiries"
        noindex
      />

      <div className="space-y-6">
        <div className="rounded-2xl border border-line-subtle bg-surface-card p-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
            {t('enquiries.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('enquiries.subtitle')}</p>
        </div>

        {summary && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase text-ink-muted">
                  {t('enquiries.status.new')}
                </p>
                <p className="mt-1 text-2xl font-extrabold">{summary.new}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase text-ink-muted">
                  {t('enquiries.status.visit_scheduled')}
                </p>
                <p className="mt-1 text-2xl font-extrabold">{summary.visit_scheduled}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase text-ink-muted">
                  {t('enquiries.status.converted')}
                </p>
                <p className="mt-1 text-2xl font-extrabold">{summary.converted}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase text-ink-muted">Total Enquiries</p>
                <p className="mt-1 text-2xl font-extrabold">{summary.total}</p>
              </CardContent>
            </Card>
          </div>
        )}

        <Card>
          <CardContent className="grid gap-3 p-5 sm:grid-cols-3">
            <div className="sm:col-span-2 relative">
              <Search
                className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                placeholder="Search by visitor name, phone, email, or ENQ code..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="ps-9"
              />
            </div>
            <Select
              aria-label={t('complaints.statusLabel')}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as EnquiryStatus | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('complaints.allStatuses') },
                ...ENQUIRY_STATUSES.map((st) => ({
                  value: st,
                  label: t(`enquiries.status.${st}`),
                })),
              ]}
            />
          </CardContent>
        </Card>

        {loading && <Skeleton className="h-48 w-full" />}
        {errorMsg && <ErrorState title={t('enquiries.title')} description={errorMsg} />}

        {!loading && !errorMsg && items.length === 0 && (
          <EmptyState
            title="No marketplace enquiries yet"
            description="Publish your PG listing to start receiving direct enquiries from students and professionals."
            icon={<Inbox className="h-6 w-6" aria-hidden="true" />}
          />
        )}

        {!loading && !errorMsg && items.length > 0 && (
          <>
            <Table<MarketplaceEnquiryData>
              caption={t('enquiries.title')}
              rowKey={(item) => item.id}
              rows={items}
              columns={[
                {
                  key: 'code',
                  header: 'Ref',
                  render: (item) => (
                    <span className="font-mono text-xs font-semibold">{item.enquiryCode}</span>
                  ),
                },
                {
                  key: 'visitor',
                  header: 'Visitor & Contact',
                  render: (item) => (
                    <div>
                      <p className="font-semibold">{item.visitorName}</p>
                      <p className="text-xs text-ink-muted">
                        {item.visitorPhone} • {item.visitorEmail}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'listing',
                  header: 'PG Listing',
                  render: (item) => (
                    <div>
                      <p className="text-xs font-semibold">{item.listingTitle}</p>
                      <p className="text-xs text-ink-muted">
                        {item.preferredRoomType} • {item.occupantsCount} guest(s)
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: t('complaints.statusLabel'),
                  render: (item) => (
                    <Badge variant={enquiryBadge(item.status)}>
                      {t(`enquiries.status.${item.status}`)}
                    </Badge>
                  ),
                },
                {
                  key: 'date',
                  header: 'Received',
                  render: (item) => (
                    <span className="text-xs text-ink-secondary">{formatDate(item.createdAt)}</span>
                  ),
                },
                {
                  key: 'actions',
                  header: t('common.actions'),
                  render: (item) =>
                    canManage ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`manage-enquiry-${item.enquiryCode}`}
                        onClick={() => openManageModal(item)}
                      >
                        Update
                      </Button>
                    ) : (
                      '—'
                    ),
                },
              ]}
            />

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

      <Modal
        open={Boolean(activeEnq)}
        onClose={() => setActiveEnq(null)}
        title={activeEnq ? `${activeEnq.enquiryCode} — ${activeEnq.visitorName}` : 'Enquiry'}
      >
        {activeEnq && (
          <form onSubmit={(e) => void handleSaveEnquiry(e)} className="space-y-4">
            <p className="rounded-xl bg-surface-subtle p-3 text-xs text-ink-secondary">
              {activeEnq.message}
            </p>
            <Select
              label={t('complaints.statusLabel')}
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as EnquiryStatus)}
              options={ENQUIRY_STATUSES.map((st) => ({
                value: st,
                label: t(`enquiries.status.${st}`),
              }))}
            />
            <Textarea
              label="Follow-up Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Called at 11 AM, visit confirmed for Saturday..."
            />
            <Button type="submit" variant="primary" className="w-full" loading={saving}>
              {t('common.save')}
            </Button>
          </form>
        )}
      </Modal>
    </>
  );
}
