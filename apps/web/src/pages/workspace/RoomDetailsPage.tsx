import { ApiClientError } from '@roomorah/api-client';
import type { BedData, BedStatus, RoomDetailData, RoomStatus } from '@roomorah/shared-types';
import { ArrowLeft, BedDouble, Camera, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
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
  Table,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const BED_STATUS_VARIANT: Record<BedStatus, 'success' | 'brand' | 'warning' | 'neutral' | 'error'> =
  {
    available: 'success',
    occupied: 'brand',
    reserved: 'warning',
    maintenance: 'error',
    inactive: 'neutral',
  };

const ROOM_STATUS_VARIANT: Record<RoomStatus, 'success' | 'warning' | 'neutral' | 'error'> = {
  active: 'success',
  maintenance: 'warning',
  inactive: 'neutral',
  archived: 'error',
};

export function RoomDetailsPage() {
  const { roomId } = useParams();
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();

  const [room, setRoom] = useState<RoomDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [addBedOpen, setAddBedOpen] = useState(false);
  const [bedCode, setBedCode] = useState('');
  const [bedLabel, setBedLabel] = useState('');
  const [bedRent, setBedRent] = useState('');
  const [bedDeposit, setBedDeposit] = useState('');
  const [bedDesc, setBedDesc] = useState('');
  const [savingBed, setSavingBed] = useState(false);

  const [statusTarget, setStatusTarget] = useState<BedData | null>(null);
  const [nextBedStatus, setNextBedStatus] = useState<BedStatus>('available');
  const [statusReason, setStatusReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const canUpdateRoom = hasPermission('rooms.update');
  const canManageBeds = hasPermission('beds.manage');

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getRoom(roomId);
      setRoom(res.data.room);
      setBedRent(res.data.room.monthlyRent);
      setBedDeposit(res.data.room.securityDeposit ?? '');
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [roomId, t]);

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  const handleRoomStatusChange = async (nextStatus: RoomStatus) => {
    if (!room) return;
    try {
      await apiClient.updateRoomStatus(room.id, nextStatus);
      pushToast({ type: 'success', title: t('rooms.savedToast') });
      await loadRoom();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleCreateBed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room) return;
    setSavingBed(true);
    try {
      await apiClient.createBed({
        roomId: room.id,
        bedCode,
        bedLabel,
        monthlyRent: bedRent,
        securityDeposit: bedDeposit || null,
        description: bedDesc || null,
      });
      pushToast({ type: 'success', title: t('beds.savedToast') });
      setBedCode('');
      setBedLabel('');
      setBedDesc('');
      setAddBedOpen(false);
      await loadRoom();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingBed(false);
    }
  };

  const handleUpdateBedStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget) return;
    setUpdatingStatus(true);
    try {
      await apiClient.updateBedStatus(statusTarget.id, {
        status: nextBedStatus,
        reason: statusReason || null,
      });
      pushToast({ type: 'success', title: t('beds.statusUpdatedToast') });
      setStatusTarget(null);
      setStatusReason('');
      await loadRoom();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleUploadPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !room) return;
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiClient.uploadRoomImage(room.id, formData);
      pushToast({ type: 'success', title: t('rooms.details.photoUploaded') });
      await loadRoom();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setUploadingPhoto(false);
      event.target.value = '';
    }
  };

  const handleDeletePhoto = async (imageId: string) => {
    if (!room) return;
    try {
      await apiClient.deleteRoomImage(room.id, imageId);
      pushToast({ type: 'success', title: t('rooms.details.photoDeleted') });
      await loadRoom();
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
        title={`${room ? `${room.roomNumber} — ` : ''}${t('rooms.title')} — Roomorah`}
        description={t('rooms.subtitle')}
        basePath="/app/rooms"
        noindex
      />

      <div className="space-y-6">
        <Link
          to={localizedPath('/app/rooms')}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('rooms.title')}</span>
        </Link>

        {loading && <Skeleton className="h-72 w-full" />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('rooms.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadRoom()}
          />
        )}

        {!loading && room && (
          <>
            {/* Room Header */}
            <Card>
              <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold text-ink-primary">{room.roomNumber}</h1>
                    <Badge variant="brand">
                      {t(`rooms.types.${room.roomType}` as Parameters<typeof t>[0])}
                    </Badge>
                    <Badge variant={ROOM_STATUS_VARIANT[room.status]}>
                      {t(`rooms.status.${room.status}` as Parameters<typeof t>[0])}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {room.propertyName ?? ''} · {room.buildingName ?? ''} · {room.floorName ?? ''}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-ink-primary">
                    {formatCurrency(Number(room.monthlyRent))} / mo ·{' '}
                    {t('rooms.details.capacitySummary', {
                      count: room.beds.length,
                      max: room.maxCapacity,
                    })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canUpdateRoom && room.status !== 'archived' && (
                    <>
                      <Select
                        aria-label={t('rooms.filters.allStatuses')}
                        value={room.status}
                        onChange={(e) => void handleRoomStatusChange(e.target.value as RoomStatus)}
                        options={[
                          { value: 'active', label: t('rooms.status.active') },
                          { value: 'maintenance', label: t('rooms.status.maintenance') },
                          { value: 'inactive', label: t('rooms.status.inactive') },
                        ]}
                      />
                      <Link
                        to={localizedPath(`/app/rooms/${room.id}/edit`)}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        <span>{t('rooms.actions.editRoom')}</span>
                      </Link>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Amenities & Photos */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('rooms.form.amenities')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {room.amenities.length === 0 ? (
                    <p className="text-sm text-ink-muted">—</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {room.amenities.map((a) => (
                        <Badge key={a} variant="neutral">
                          {t(`rooms.amenities.${a}` as Parameters<typeof t>[0])}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {room.description && (
                    <p className="text-sm text-ink-secondary">{room.description}</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Camera className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    <span>{t('rooms.details.photos')}</span>
                  </CardTitle>
                  {canUpdateRoom && room.images.length < 6 && (
                    <label className={buttonClassName({ variant: 'outline', size: 'sm' })}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {uploadingPhoto ? t('common.loading') : t('rooms.details.uploadPhoto')}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        disabled={uploadingPhoto}
                        onChange={(e) => void handleUploadPhoto(e)}
                      />
                    </label>
                  )}
                </CardHeader>
                <CardContent>
                  {room.images.length === 0 ? (
                    <p className="text-sm text-ink-secondary">{t('rooms.details.noPhotos')}</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {room.images.map((img) => (
                        <div
                          key={img.id}
                          className="group relative overflow-hidden rounded-xl border border-line-subtle bg-surface-subtle"
                        >
                          <img
                            src={apiClient.getRoomImageUrl(room.id, img.id)}
                            alt={`${room.roomNumber} photo`}
                            className="h-24 w-full object-cover"
                          />
                          {canUpdateRoom && (
                            <button
                              type="button"
                              aria-label="Delete photo"
                              onClick={() => void handleDeletePhoto(img.id)}
                              className="absolute right-1.5 top-1.5 rounded-lg bg-slate-900/80 p-1 text-white hover:bg-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Bed Inventory */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <BedDouble className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>{t('beds.title')}</span>
                </CardTitle>
                {canManageBeds &&
                  room.status !== 'archived' &&
                  room.beds.filter((b) => b.status !== 'inactive').length < room.maxCapacity && (
                    <Button type="button" size="sm" onClick={() => setAddBedOpen(true)}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{t('beds.addBed')}</span>
                    </Button>
                  )}
              </CardHeader>
              <CardContent>
                {room.beds.length === 0 ? (
                  <EmptyState title={t('beds.title')} description={t('beds.empty')} />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {room.beds.map((bed) => (
                      <div
                        key={bed.id}
                        className="flex flex-col justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-ink-primary">{bed.bedLabel}</p>
                            <p className="text-xs text-ink-muted">{bed.bedCode}</p>
                          </div>
                          <Badge variant={BED_STATUS_VARIANT[bed.status]}>
                            {t(`beds.status.${bed.status}` as Parameters<typeof t>[0])}
                          </Badge>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-line-subtle pt-3 text-xs">
                          <span className="font-semibold text-ink-primary">
                            {formatCurrency(Number(bed.monthlyRent))}
                          </span>
                          {canManageBeds && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setStatusTarget(bed);
                                setNextBedStatus(bed.status);
                                setStatusReason('');
                              }}
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              <span>{t('beds.statusLabel')}</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Room Pricing Audit History */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('pricing.historyTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                {room.pricingHistory.length === 0 ? (
                  <p className="text-sm text-ink-secondary">{t('pricing.historyEmpty')}</p>
                ) : (
                  <Table
                    caption={t('pricing.historyTitle')}
                    rows={room.pricingHistory}
                    rowKey={(row) => row.id}
                    columns={[
                      {
                        key: 'scope',
                        header: t('rooms.form.roomType'),
                        render: (row) =>
                          t(`pricing.scope.${row.pricingScope}` as Parameters<typeof t>[0]),
                      },
                      {
                        key: 'prev',
                        header: t('pricing.previousRent'),
                        render: (row) =>
                          row.previousMonthlyRent
                            ? formatCurrency(Number(row.previousMonthlyRent))
                            : '—',
                      },
                      {
                        key: 'next',
                        header: t('pricing.newRent'),
                        render: (row) => formatCurrency(Number(row.newMonthlyRent)),
                      },
                      {
                        key: 'reason',
                        header: t('beds.statusReason'),
                        render: (row) => row.reason ?? '—',
                      },
                      {
                        key: 'date',
                        header: t('pricing.effectiveFrom'),
                        render: (row) => formatDate(new Date(row.effectiveFrom)),
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Add Bed Modal */}
      <Modal open={addBedOpen} onClose={() => setAddBedOpen(false)} title={t('beds.addBed')}>
        <form onSubmit={(e) => void handleCreateBed(e)} className="space-y-4">
          <Input
            label={t('beds.bedCode')}
            value={bedCode}
            onChange={(e) => setBedCode(e.target.value.toUpperCase())}
            placeholder="BLK-101-A"
            required
          />
          <Input
            label={t('beds.bedLabel')}
            value={bedLabel}
            onChange={(e) => setBedLabel(e.target.value)}
            placeholder="Bed A"
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t('beds.monthlyRent')}
              value={bedRent}
              onChange={(e) => setBedRent(e.target.value)}
              required
            />
            <Input
              label={t('beds.securityDeposit')}
              value={bedDeposit}
              onChange={(e) => setBedDeposit(e.target.value)}
            />
          </div>
          <Textarea
            label={t('beds.description')}
            value={bedDesc}
            onChange={(e) => setBedDesc(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddBedOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={savingBed}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Change Bed Status Modal */}
      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={t('beds.changeStatusTitle', { bedLabel: statusTarget?.bedLabel ?? '' })}
      >
        <form onSubmit={(e) => void handleUpdateBedStatus(e)} className="space-y-4">
          <Select
            label={t('beds.statusLabel')}
            value={nextBedStatus}
            onChange={(e) => setNextBedStatus(e.target.value as BedStatus)}
            options={[
              { value: 'available', label: t('beds.status.available') },
              { value: 'occupied', label: t('beds.status.occupied') },
              { value: 'reserved', label: t('beds.status.reserved') },
              { value: 'maintenance', label: t('beds.status.maintenance') },
              { value: 'inactive', label: t('beds.status.inactive') },
            ]}
          />
          <Input
            label={t('beds.statusReason')}
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStatusTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={updatingStatus}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
