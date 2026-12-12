import { ApiClientError } from '@roomorah/api-client';
import type {
  BuildingData,
  FloorData,
  PropertyData,
  RoomAvailabilitySummary,
  RoomData,
  RoomStatus,
  RoomType,
} from '@roomorah/shared-types';
import {
  Archive,
  BedDouble,
  Building2,
  DoorClosed,
  Eye,
  IndianRupee,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  type TableColumn,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const ROOM_STATUS_VARIANT: Record<RoomStatus, 'success' | 'warning' | 'neutral' | 'error'> = {
  active: 'success',
  maintenance: 'warning',
  inactive: 'neutral',
  archived: 'error',
};

export function RoomsOverviewPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();
  const { selectedPropertyId, setSelectedPropertyId } = useWorkspaceFilter();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [buildings, setBuildings] = useState<readonly BuildingData[]>([]);
  const [floors, setFloors] = useState<readonly FloorData[]>([]);
  const [summary, setSummary] = useState<RoomAvailabilitySummary | null>(null);
  const [rooms, setRooms] = useState<readonly RoomData[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [propertyId, setPropertyId] = useState(selectedPropertyId);
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [roomType, setRoomType] = useState<RoomType | ''>('');
  const [status, setStatus] = useState<RoomStatus | ''>('');
  const [availability, setAvailability] = useState<'all' | 'has_available' | 'full'>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'roomNumber' | 'monthlyRent' | 'createdAt'>('roomNumber');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<RoomData | null>(null);
  const [archiving, setArchiving] = useState(false);

  const canCreateRoom = hasPermission('rooms.create');
  const canUpdateRoom = hasPermission('rooms.update');
  const canArchiveRoom = hasPermission('rooms.archive');

  useEffect(() => {
    setPropertyId(selectedPropertyId);
    setBuildingId('');
    setFloorId('');
    setPage(1);
  }, [selectedPropertyId]);

  const loadHierarchy = useCallback(async () => {
    try {
      const [propsRes, bldRes, flrRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listBuildings(propertyId ? { propertyId } : undefined),
        apiClient.listFloors({
          propertyId: propertyId || undefined,
          buildingId: buildingId || undefined,
        }),
      ]);
      setProperties(propsRes.data.properties);
      setBuildings(bldRes.data.buildings);
      setFloors(flrRes.data.floors);
    } catch {
      // Handled by main data load state
    }
  }, [propertyId, buildingId]);

  const loadRoomsAndSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [roomsRes, summaryRes] = await Promise.all([
        apiClient.listRooms({
          propertyId: propertyId || undefined,
          buildingId: buildingId || undefined,
          floorId: floorId || undefined,
          roomType: roomType || undefined,
          status: status || undefined,
          availability,
          search: search.trim() || undefined,
          sortBy,
          sortOrder,
          page,
          limit: 12,
        }),
        apiClient.getOccupancySummary({
          propertyId: propertyId || undefined,
          buildingId: buildingId || undefined,
          floorId: floorId || undefined,
        }),
      ]);
      setRooms(roomsRes.data.items);
      setTotal(roomsRes.data.total);
      setTotalPages(roomsRes.data.totalPages);
      setSummary(summaryRes.data.summary);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [
    propertyId,
    buildingId,
    floorId,
    roomType,
    status,
    availability,
    search,
    sortBy,
    sortOrder,
    page,
    t,
  ]);

  useEffect(() => {
    void loadHierarchy();
  }, [loadHierarchy, activeWorkspace?.organization.id]);

  useEffect(() => {
    void loadRoomsAndSummary();
  }, [loadRoomsAndSummary, activeWorkspace?.organization.id]);

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await apiClient.updateRoomStatus(archiveTarget.id, 'archived');
      pushToast({ type: 'success', title: t('rooms.archivedToast') });
      setArchiveTarget(null);
      await loadRoomsAndSummary();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setArchiving(false);
    }
  };

  const columns: readonly TableColumn<RoomData>[] = [
    {
      key: 'roomNumber',
      header: t('rooms.form.roomNumber'),
      render: (room) => (
        <div>
          <Link
            to={localizedPath(`/app/rooms/${room.id}`)}
            className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
          >
            {room.roomNumber}
          </Link>
          {room.roomName && <p className="text-xs text-ink-muted">{room.roomName}</p>}
        </div>
      ),
    },
    {
      key: 'location',
      header: t('rooms.form.building'),
      render: (room) => (
        <span className="text-xs text-ink-secondary">
          {room.propertyName ?? ''} · {room.buildingName ?? ''} · {room.floorName ?? ''}
        </span>
      ),
    },
    {
      key: 'type',
      header: t('rooms.form.roomType'),
      render: (room) => (
        <Badge variant="brand">
          {t(`rooms.types.${room.roomType}` as Parameters<typeof t>[0])}
        </Badge>
      ),
    },
    {
      key: 'beds',
      header: t('beds.title'),
      render: (room) => (
        <span className="text-xs font-medium text-ink-primary">
          {room.bedCounts?.availableBeds ?? 0} {t('beds.status.available')} /{' '}
          {room.bedCounts?.totalBeds ?? 0} ({room.maxCapacity} max)
        </span>
      ),
    },
    {
      key: 'rent',
      header: t('rooms.sort.monthlyRent'),
      align: 'right',
      render: (room) => (
        <span className="font-semibold">{formatCurrency(Number(room.monthlyRent))}</span>
      ),
    },
    {
      key: 'status',
      header: t('rooms.filters.allStatuses'),
      render: (room) => (
        <Badge variant={ROOM_STATUS_VARIANT[room.status]}>
          {t(`rooms.status.${room.status}` as Parameters<typeof t>[0])}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('rooms.actions.viewDetails'),
      align: 'right',
      render: (room) => (
        <div className="inline-flex items-center gap-1.5">
          <Link
            to={localizedPath(`/app/rooms/${room.id}`)}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
            aria-label={t('rooms.actions.viewDetails')}
          >
            <Eye className="h-3.5 w-3.5" />
          </Link>
          {canUpdateRoom && room.status !== 'archived' && (
            <Link
              to={localizedPath(`/app/rooms/${room.id}/edit`)}
              className={buttonClassName({ variant: 'ghost', size: 'sm' })}
              aria-label={t('rooms.actions.editRoom')}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canArchiveRoom && room.status !== 'archived' && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('rooms.actions.archiveRoom')}
              onClick={() => setArchiveTarget(room)}
            >
              <Archive className="h-3.5 w-3.5 text-rose-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <SeoHead
        title={`${t('rooms.title')} — Roomorah`}
        description={t('rooms.subtitle')}
        basePath="/app/rooms"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink-primary">
              {t('rooms.title')}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('rooms.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={localizedPath('/app/rooms/structures')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>{t('rooms.actions.manageStructures')}</span>
            </Link>
            <Link
              to={localizedPath('/app/rooms/pricing')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              <IndianRupee className="h-4 w-4" aria-hidden="true" />
              <span>{t('rooms.actions.managePricing')}</span>
            </Link>
            {canCreateRoom && (
              <Link
                to={localizedPath('/app/rooms/new')}
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t('rooms.actions.addRoom')}</span>
              </Link>
            )}
          </div>
        </div>

        {/* Real-Time Availability Summary */}
        {summary && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">{t('occupancy.totalRooms')}</p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">{summary.totalRooms}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">{t('occupancy.totalBeds')}</p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">{summary.totalBeds}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {t('occupancy.availableBeds')}
                </p>
                <p className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                  {summary.availableBeds}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-brand-600 dark:text-brand-400">
                  {t('occupancy.occupiedBeds')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">{summary.occupiedBeds}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  {t('occupancy.maintenanceBeds')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">
                  {summary.maintenanceBeds}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">{t('occupancy.occupancyRate')}</p>
                <p className="mt-1 text-2xl font-bold text-brand-600 dark:text-brand-400">
                  {summary.occupancyPercentage}%
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Filter & View Bar */}
        <Card>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            <div className="relative sm:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                placeholder={t('rooms.filters.searchPlaceholder')}
                aria-label={t('rooms.filters.searchPlaceholder')}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>
            <Select
              aria-label={t('rooms.form.property')}
              value={propertyId}
              onChange={(e) => {
                const next = e.target.value;
                setPropertyId(next);
                setSelectedPropertyId(next);
                setBuildingId('');
                setFloorId('');
                setPage(1);
              }}
              options={[
                { value: '', label: t('dashboard.topNav.allProperties') },
                ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
              ]}
            />
            <Select
              aria-label={t('rooms.form.building')}
              value={buildingId}
              onChange={(e) => {
                setBuildingId(e.target.value);
                setFloorId('');
                setPage(1);
              }}
              options={[
                { value: '', label: t('rooms.filters.allBuildings') },
                ...buildings.map((b) => ({
                  value: b.id,
                  label: `${b.buildingName} (${b.buildingCode})`,
                })),
              ]}
            />
            <Select
              aria-label={t('rooms.form.floor')}
              value={floorId}
              onChange={(e) => {
                setFloorId(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('rooms.filters.allFloors') },
                ...floors.map((f) => ({ value: f.id, label: f.floorName })),
              ]}
            />
            <Select
              aria-label={t('rooms.form.roomType')}
              value={roomType}
              onChange={(e) => {
                setRoomType(e.target.value as RoomType | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('rooms.filters.allTypes') },
                { value: 'single', label: t('rooms.types.single') },
                { value: 'double', label: t('rooms.types.double') },
                { value: 'triple', label: t('rooms.types.triple') },
                { value: 'dormitory', label: t('rooms.types.dormitory') },
                { value: 'custom', label: t('rooms.types.custom') },
              ]}
            />
            <Select
              aria-label={t('rooms.filters.allStatuses')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as RoomStatus | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('rooms.filters.allStatuses') },
                { value: 'active', label: t('rooms.status.active') },
                { value: 'maintenance', label: t('rooms.status.maintenance') },
                { value: 'inactive', label: t('rooms.status.inactive') },
                { value: 'archived', label: t('rooms.status.archived') },
              ]}
            />
            <Select
              aria-label={t('rooms.filters.availabilityAll')}
              value={availability}
              onChange={(e) => {
                setAvailability(e.target.value as 'all' | 'has_available' | 'full');
                setPage(1);
              }}
              options={[
                { value: 'all', label: t('rooms.filters.availabilityAll') },
                { value: 'has_available', label: t('rooms.filters.availabilityOpen') },
                { value: 'full', label: t('rooms.filters.availabilityFull') },
              ]}
            />
            <Select
              aria-label={t('rooms.sort.roomNumber')}
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split(':') as [
                  'roomNumber' | 'monthlyRent' | 'createdAt',
                  'asc' | 'desc',
                ];
                setSortBy(field);
                setSortOrder(order);
                setPage(1);
              }}
              options={[
                { value: 'roomNumber:asc', label: `${t('rooms.sort.roomNumber')} (A–Z)` },
                { value: 'monthlyRent:asc', label: `${t('rooms.sort.monthlyRent')} (Low–High)` },
                { value: 'monthlyRent:desc', label: `${t('rooms.sort.monthlyRent')} (High–Low)` },
                { value: 'createdAt:desc', label: t('rooms.sort.createdAt') },
              ]}
            />
            <div className="flex items-center justify-end gap-1.5 sm:col-span-2 lg:col-span-1 xl:col-span-3">
              <Button
                type="button"
                variant={viewMode === 'card' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setViewMode('card')}
                aria-label={t('rooms.actions.cardView')}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant={viewMode === 'table' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setViewMode('table')}
                aria-label={t('rooms.actions.tableView')}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-44 w-full" />
            ))}
          </div>
        )}

        {!loading && errorMsg && (
          <ErrorState
            title={t('rooms.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadRoomsAndSummary()}
          />
        )}

        {!loading && !errorMsg && rooms.length === 0 && (
          <EmptyState
            title={t('rooms.emptyTitle')}
            description={t('rooms.emptyDesc')}
            icon={<DoorClosed className="h-8 w-8 text-brand-600" aria-hidden="true" />}
            actionLabel={canCreateRoom ? t('rooms.actions.addRoom') : undefined}
            onAction={canCreateRoom ? () => navigate(localizedPath('/app/rooms/new')) : undefined}
          />
        )}

        {!loading && !errorMsg && rooms.length > 0 && (
          <>
            {viewMode === 'table' ? (
              <Table<RoomData>
                caption={t('rooms.title')}
                rows={rooms}
                rowKey={(room) => room.id}
                columns={columns}
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {rooms.map((room) => (
                  <Card
                    key={room.id}
                    className="flex flex-col justify-between transition-shadow hover:shadow-card"
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <CardTitle className="text-lg">{room.roomNumber}</CardTitle>
                            <Badge variant="brand">
                              {t(`rooms.types.${room.roomType}` as Parameters<typeof t>[0])}
                            </Badge>
                          </div>
                          {room.roomName && (
                            <p className="mt-0.5 text-xs font-medium text-ink-secondary">
                              {room.roomName}
                            </p>
                          )}
                        </div>
                        <Badge variant={ROOM_STATUS_VARIANT[room.status]}>
                          {t(`rooms.status.${room.status}` as Parameters<typeof t>[0])}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        {room.propertyName ?? ''} · {room.buildingName ?? ''} ·{' '}
                        {room.floorName ?? ''}
                      </p>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-subtle/60 p-3 text-xs">
                        <div>
                          <span className="text-ink-muted">{t('rooms.sort.monthlyRent')}</span>
                          <p className="mt-0.5 text-sm font-bold text-ink-primary">
                            {formatCurrency(Number(room.monthlyRent))}
                          </p>
                        </div>
                        <div>
                          <span className="text-ink-muted">{t('beds.title')}</span>
                          <p className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-ink-primary">
                            <BedDouble className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                            <span>
                              {room.bedCounts?.availableBeds ?? 0}/{room.bedCounts?.totalBeds ?? 0}{' '}
                              {t('beds.status.available')}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-line-subtle pt-3">
                        <Link
                          to={localizedPath(`/app/rooms/${room.id}`)}
                          className={buttonClassName({ variant: 'primary', size: 'sm' })}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('rooms.actions.viewDetails')}</span>
                        </Link>
                        <div className="flex items-center gap-1.5">
                          {canUpdateRoom && room.status !== 'archived' && (
                            <Link
                              to={localizedPath(`/app/rooms/${room.id}/edit`)}
                              className={buttonClassName({ variant: 'outline', size: 'sm' })}
                              aria-label={t('rooms.actions.editRoom')}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          )}
                          {canArchiveRoom && room.status !== 'archived' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={t('rooms.actions.archiveRoom')}
                              onClick={() => setArchiveTarget(room)}
                            >
                              <Archive className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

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
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={t('rooms.archiveConfirmTitle', { roomNumber: archiveTarget?.roomNumber ?? '' })}
        description={t('rooms.archiveConfirmDesc')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setArchiveTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={archiving}
              onClick={() => void handleConfirmArchive()}
            >
              {t('rooms.actions.archiveRoom')}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">{archiveTarget?.buildingName}</p>
      </Modal>
    </>
  );
}
