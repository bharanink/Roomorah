import { BedDouble, Building2, IndianRupee, Users, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocale } from '../../contexts/LocaleContext';
import { Badge, Card, Pagination, Table, type TableColumn } from '../ui';

interface RoomRow {
  id: string;
  roomNumber: string;
  floor: '1' | '2';
  sharing: string;
  bedsLabel: string;
  monthlyRent: number;
  occupied: boolean;
}

interface RentRow {
  id: string;
  tenantName: string;
  roomNumber: string;
  amount: number;
  status: 'paid' | 'due';
  dueDate: string;
}

const SAMPLE_ROOMS: readonly RoomRow[] = [
  {
    id: 'r1',
    roomNumber: '101',
    floor: '1',
    sharing: '2-Sharing',
    bedsLabel: '2 / 2',
    monthlyRent: 8500,
    occupied: true,
  },
  {
    id: 'r2',
    roomNumber: '102',
    floor: '1',
    sharing: '3-Sharing',
    bedsLabel: '2 / 3',
    monthlyRent: 7000,
    occupied: false,
  },
  {
    id: 'r3',
    roomNumber: '103',
    floor: '1',
    sharing: 'Single',
    bedsLabel: '1 / 1',
    monthlyRent: 13500,
    occupied: true,
  },
  {
    id: 'r4',
    roomNumber: '201',
    floor: '2',
    sharing: '2-Sharing',
    bedsLabel: '1 / 2',
    monthlyRent: 8500,
    occupied: false,
  },
  {
    id: 'r5',
    roomNumber: '202',
    floor: '2',
    sharing: '3-Sharing',
    bedsLabel: '3 / 3',
    monthlyRent: 7000,
    occupied: true,
  },
  {
    id: 'r6',
    roomNumber: '203',
    floor: '2',
    sharing: '2-Sharing',
    bedsLabel: '2 / 2',
    monthlyRent: 9000,
    occupied: true,
  },
];

const SAMPLE_RENT: readonly RentRow[] = [
  {
    id: 'l1',
    tenantName: 'Aravind R.',
    roomNumber: '101-A',
    amount: 8500,
    status: 'paid',
    dueDate: '2026-12-05',
  },
  {
    id: 'l2',
    tenantName: 'Prakash M.',
    roomNumber: '102-B',
    amount: 7000,
    status: 'due',
    dueDate: '2026-12-05',
  },
  {
    id: 'l3',
    tenantName: 'Vignesh K.',
    roomNumber: '103-A',
    amount: 13500,
    status: 'paid',
    dueDate: '2026-12-05',
  },
  {
    id: 'l4',
    tenantName: 'Deepak S.',
    roomNumber: '201-A',
    amount: 8500,
    status: 'due',
    dueDate: '2026-12-05',
  },
  {
    id: 'l5',
    tenantName: 'Nitin V.',
    roomNumber: '202-C',
    amount: 7000,
    status: 'paid',
    dueDate: '2026-12-05',
  },
];

type PreviewTab = 'rooms' | 'rent' | 'tenants';

export function ProductPreview() {
  const { t, formatCurrency, formatNumber, formatDate } = useLocale();
  const [activeTab, setActiveTab] = useState<PreviewTab>('rooms');
  const [floorFilter, setFloorFilter] = useState<'all' | '1' | '2'>('all');
  const [page, setPage] = useState(1);

  const filteredRooms = useMemo(() => {
    return SAMPLE_ROOMS.filter((room) => floorFilter === 'all' || room.floor === floorFilter);
  }, [floorFilter]);

  const pageSize = 3;
  const totalPages = Math.max(1, Math.ceil(filteredRooms.length / pageSize));
  const pagedRooms = filteredRooms.slice((page - 1) * pageSize, page * pageSize);

  const roomColumns: readonly TableColumn<RoomRow>[] = [
    {
      key: 'room',
      header: 'Room',
      render: (r) => <span className="font-semibold">#{r.roomNumber}</span>,
    },
    { key: 'sharing', header: 'Sharing', render: (r) => r.sharing },
    { key: 'beds', header: 'Beds', render: (r) => r.bedsLabel },
    {
      key: 'rent',
      header: 'Tariff',
      align: 'right',
      render: (r) => <span className="font-medium">{formatCurrency(r.monthlyRent)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      render: (r) => (
        <Badge variant={r.occupied ? 'success' : 'info'}>
          {r.occupied ? t('preview.status.occupied') : t('preview.status.vacant')}
        </Badge>
      ),
    },
  ];

  const rentColumns: readonly TableColumn<RentRow>[] = [
    {
      key: 'tenant',
      header: 'Resident',
      render: (r) => <span className="font-semibold">{r.tenantName}</span>,
    },
    { key: 'bed', header: 'Bed', render: (r) => r.roomNumber },
    { key: 'date', header: 'Cycle', render: (r) => formatDate(r.dueDate) },
    {
      key: 'amount',
      header: 'Rent',
      align: 'right',
      render: (r) => <span className="font-medium">{formatCurrency(r.amount)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      render: (r) => (
        <Badge variant={r.status === 'paid' ? 'success' : 'warning'}>
          {r.status === 'paid' ? t('preview.status.paid') : t('preview.status.due')}
        </Badge>
      ),
    },
  ];

  return (
    <Card elevated className="overflow-hidden border-line-strong/80">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle bg-surface-subtle/70 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-ink-primary">Sunrise Residency PG</p>
            <p className="text-xs text-ink-muted">{t('preview.sampleDataNotice')}</p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label={t('preview.title')}
          className="flex gap-1 rounded-xl bg-surface-card p-1 border border-line-subtle"
        >
          {(
            [
              { id: 'rooms', label: t('preview.tab.rooms') },
              { id: 'rent', label: t('preview.tab.rent') },
              { id: 'tenants', label: t('preview.tab.tenants') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3.5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">{t('preview.kpi.totalBeds')}</span>
              <BedDouble className="h-4 w-4 text-brand-500" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-ink-primary">{formatNumber(48)}</p>
          </div>

          <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3.5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">{t('preview.kpi.occupied')}</span>
              <Users className="h-4 w-4 text-tealAccent-600" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-ink-primary">{formatNumber(43)}</p>
          </div>

          <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3.5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">{t('preview.kpi.pendingRent')}</span>
              <IndianRupee className="h-4 w-4 text-warmAccent-500" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-ink-primary">{formatCurrency(15500)}</p>
          </div>

          <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3.5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">{t('preview.kpi.openTickets')}</span>
              <Wrench className="h-4 w-4 text-brand-500" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-ink-primary">{formatNumber(2)}</p>
          </div>
        </div>

        {activeTab === 'rooms' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'all', label: t('preview.filter.allFloors') },
                    { id: '1', label: t('preview.filter.floor1') },
                    { id: '2', label: t('preview.filter.floor2') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setFloorFilter(item.id);
                      setPage(1);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      floorFilter === item.id
                        ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                        : 'border-line-subtle text-ink-secondary hover:bg-surface-subtle'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <Table
              columns={roomColumns}
              rows={pagedRooms}
              rowKey={(r) => r.id}
              caption="PG rooms preview table"
            />

            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={setPage}
              previousLabel={t('common.previous')}
              nextLabel={t('common.next')}
              summaryText={t('common.pageOf', { current: page, total: totalPages })}
            />
          </div>
        )}

        {activeTab === 'rent' && (
          <Table
            columns={rentColumns}
            rows={SAMPLE_RENT}
            rowKey={(r) => r.id}
            caption="Monthly rent ledger preview table"
          />
        )}

        {activeTab === 'tenants' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {SAMPLE_RENT.slice(0, 4).map((resident) => (
              <div
                key={resident.id}
                className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/30 p-3.5"
              >
                <div>
                  <p className="text-sm font-semibold text-ink-primary">{resident.tenantName}</p>
                  <p className="text-xs text-ink-muted">Bed {resident.roomNumber}</p>
                </div>
                <Badge variant={resident.status === 'paid' ? 'success' : 'warning'}>
                  {formatCurrency(resident.amount)}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
