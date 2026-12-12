import { ApiClientError } from '@roomorah/api-client';
import type { BuildingData, FloorData, PropertyData } from '@roomorah/shared-types';
import { Archive, ArrowLeft, Building2, Layers, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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

export function StructuresManagementPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();
  const { pushToast } = useToast();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [buildings, setBuildings] = useState<readonly BuildingData[]>([]);
  const [selectedBuildingId, setSelectedBuildingId] = useState('');
  const [floors, setFloors] = useState<readonly FloorData[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [buildingModalOpen, setBuildingModalOpen] = useState(false);
  const [buildingName, setBuildingName] = useState('');
  const [buildingCode, setBuildingCode] = useState('');
  const [buildingDesc, setBuildingDesc] = useState('');
  const [savingBuilding, setSavingBuilding] = useState(false);

  const [floorModalOpen, setFloorModalOpen] = useState(false);
  const [floorNumber, setFloorNumber] = useState('0');
  const [floorName, setFloorName] = useState('');
  const [floorDesc, setFloorDesc] = useState('');
  const [savingFloor, setSavingFloor] = useState(false);

  const canManage = hasPermission('buildings.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const propsRes = await apiClient.listProperties();
      const propList = propsRes.data.properties;
      setProperties(propList);
      const effectivePropId = propertyId || propList[0]?.id || '';
      if (!propertyId && effectivePropId) {
        setPropertyId(effectivePropId);
      }

      if (effectivePropId) {
        const bldRes = await apiClient.listBuildings({ propertyId: effectivePropId });
        setBuildings(bldRes.data.buildings);
        const effectiveBldId =
          selectedBuildingId && bldRes.data.buildings.some((b) => b.id === selectedBuildingId)
            ? selectedBuildingId
            : (bldRes.data.buildings[0]?.id ?? '');
        setSelectedBuildingId(effectiveBldId);

        if (effectiveBldId) {
          const flrRes = await apiClient.listFloors({
            propertyId: effectivePropId,
            buildingId: effectiveBldId,
          });
          setFloors(flrRes.data.floors);
        } else {
          setFloors([]);
        }
      } else {
        setBuildings([]);
        setFloors([]);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, selectedBuildingId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData, activeWorkspace?.organization.id]);

  const handleCreateBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propertyId) return;
    setSavingBuilding(true);
    try {
      const res = await apiClient.createBuilding({
        propertyId,
        buildingName,
        buildingCode,
        description: buildingDesc || null,
      });
      pushToast({ type: 'success', title: t('buildings.savedToast') });
      setBuildingName('');
      setBuildingCode('');
      setBuildingDesc('');
      setBuildingModalOpen(false);
      setSelectedBuildingId(res.data.building.id);
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingBuilding(false);
    }
  };

  const handleCreateFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propertyId || !selectedBuildingId) return;
    setSavingFloor(true);
    try {
      await apiClient.createFloor({
        propertyId,
        buildingId: selectedBuildingId,
        floorNumber: Number(floorNumber),
        floorName,
        description: floorDesc || null,
      });
      pushToast({ type: 'success', title: t('floors.savedToast') });
      setFloorNumber(String(Number(floorNumber) + 1));
      setFloorName('');
      setFloorDesc('');
      setFloorModalOpen(false);
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingFloor(false);
    }
  };

  const handleArchiveBuilding = async (bId: string) => {
    try {
      await apiClient.updateBuilding(bId, { status: 'archived' });
      pushToast({ type: 'success', title: t('buildings.archivedToast') });
      setSelectedBuildingId('');
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleArchiveFloor = async (fId: string) => {
    try {
      await apiClient.updateFloor(fId, { status: 'archived' });
      pushToast({ type: 'success', title: t('floors.archivedToast') });
      await loadData();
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
        title={`${t('buildings.title')} — Roomorah`}
        description={t('buildings.subtitle')}
        basePath="/app/rooms/structures"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              to={localizedPath('/app/rooms')}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('rooms.title')}</span>
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-ink-primary">{t('buildings.title')}</h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('buildings.subtitle')}</p>
          </div>

          {properties.length > 0 && (
            <div className="w-64">
              <Select
                label={t('rooms.form.property')}
                value={propertyId}
                onChange={(e) => {
                  setPropertyId(e.target.value);
                  setSelectedBuildingId('');
                }}
                options={properties.map((p) => ({
                  value: p.id,
                  label: `${p.propertyName} (${p.propertyCode})`,
                }))}
              />
            </div>
          )}
        </div>

        {loading && <Skeleton className="h-64 w-full" />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('buildings.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadData()}
          />
        )}

        {!loading && !errorMsg && properties.length === 0 && (
          <EmptyState
            title={t('properties.emptyTitle')}
            description={t('properties.emptyDesc')}
            actionLabel={t('properties.add')}
            onAction={() => undefined}
          />
        )}

        {!loading && !errorMsg && properties.length > 0 && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Buildings Column */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Building2 className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>{t('rooms.form.building')}</span>
                </CardTitle>
                {canManage && (
                  <Button type="button" size="sm" onClick={() => setBuildingModalOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{t('buildings.addTitle')}</span>
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {buildings.length === 0 ? (
                  <p className="text-sm text-ink-secondary">{t('buildings.empty')}</p>
                ) : (
                  buildings.map((bld) => (
                    <div
                      key={bld.id}
                      onClick={() => setSelectedBuildingId(bld.id)}
                      className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                        selectedBuildingId === bld.id
                          ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/30'
                          : 'border-line-subtle bg-surface-card hover:bg-surface-subtle/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-ink-primary">{bld.buildingName}</p>
                          <p className="text-xs text-ink-muted">
                            {bld.buildingCode} · {bld.floorsCount ?? 0} floors ·{' '}
                            {bld.roomsCount ?? 0} rooms
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={bld.status === 'active' ? 'success' : 'neutral'}>
                            {bld.status}
                          </Badge>
                          {canManage && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={t('rooms.actions.archiveRoom')}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleArchiveBuilding(bld.id);
                              }}
                            >
                              <Archive className="h-4 w-4 text-rose-600" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Floors Column */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Layers className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>{t('rooms.form.floor')}</span>
                </CardTitle>
                {canManage && selectedBuildingId && (
                  <Button type="button" size="sm" onClick={() => setFloorModalOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{t('floors.addTitle')}</span>
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {!selectedBuildingId ? (
                  <p className="text-sm text-ink-secondary">{t('buildings.empty')}</p>
                ) : floors.length === 0 ? (
                  <p className="text-sm text-ink-secondary">{t('floors.empty')}</p>
                ) : (
                  floors.map((flr) => (
                    <div
                      key={flr.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-card p-4"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">{flr.floorName}</p>
                        <p className="text-xs text-ink-muted">
                          #{flr.floorNumber} · {flr.roomsCount ?? 0} rooms
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="brand">#{flr.floorNumber}</Badge>
                        {canManage && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={t('rooms.actions.archiveRoom')}
                            onClick={() => void handleArchiveFloor(flr.id)}
                          >
                            <Archive className="h-4 w-4 text-rose-600" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <div className="flex justify-end">
          <Link
            to={localizedPath('/app/rooms/new')}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('rooms.actions.addRoom')}</span>
          </Link>
        </div>
      </div>

      {/* Add Building Modal */}
      <Modal
        open={buildingModalOpen}
        onClose={() => setBuildingModalOpen(false)}
        title={t('buildings.addTitle')}
      >
        <form onSubmit={(e) => void handleCreateBuilding(e)} className="space-y-4">
          <Input
            label={t('buildings.name')}
            value={buildingName}
            onChange={(e) => setBuildingName(e.target.value)}
            required
          />
          <Input
            label={t('buildings.code')}
            value={buildingCode}
            onChange={(e) => setBuildingCode(e.target.value.toUpperCase())}
            placeholder="BLK-A"
            required
          />
          <Textarea
            label={t('buildings.description')}
            value={buildingDesc}
            onChange={(e) => setBuildingDesc(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBuildingModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={savingBuilding}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Floor Modal */}
      <Modal
        open={floorModalOpen}
        onClose={() => setFloorModalOpen(false)}
        title={t('floors.addTitle')}
      >
        <form onSubmit={(e) => void handleCreateFloor(e)} className="space-y-4">
          <Input
            type="number"
            label={t('floors.number')}
            value={floorNumber}
            onChange={(e) => setFloorNumber(e.target.value)}
            required
          />
          <Input
            label={t('floors.name')}
            value={floorName}
            onChange={(e) => setFloorName(e.target.value)}
            placeholder="First Floor"
            required
          />
          <Textarea
            label={t('buildings.description')}
            value={floorDesc}
            onChange={(e) => setFloorDesc(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFloorModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={savingFloor}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
