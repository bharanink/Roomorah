import { ApiClientError } from '@roomorah/api-client';
import type {
  BuildingData,
  FloorData,
  PropertyData,
  RoomType,
  RoomTypePricingDefaultData,
} from '@roomorah/shared-types';
import { ArrowLeft, Building2, Check, Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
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

const ROOM_AMENITIES = [
  'ac',
  'attached_bath',
  'balcony',
  'wifi',
  'wardrobe',
  'study_desk',
  'geyser',
  'power_backup',
] as const;

const DEFAULT_CAPACITY_FOR_TYPE: Record<RoomType, number> = {
  single: 1,
  double: 2,
  triple: 3,
  dormitory: 6,
  custom: 2,
};

export function RoomFormPage() {
  const { roomId } = useParams();
  const isEdit = Boolean(roomId);
  const { activeWorkspace } = useAuth();
  const { t, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [buildings, setBuildings] = useState<readonly BuildingData[]>([]);
  const [floors, setFloors] = useState<readonly FloorData[]>([]);
  const [pricingDefaults, setPricingDefaults] = useState<readonly RoomTypePricingDefaultData[]>([]);

  const [propertyId, setPropertyId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [roomName, setRoomName] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('double');
  const [maxCapacity, setMaxCapacity] = useState('2');
  const [initialBedsCount, setInitialBedsCount] = useState('2');
  const [monthlyRent, setMonthlyRent] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [amenities, setAmenities] = useState<string[]>(['wifi']);
  const [description, setDescription] = useState('');
  const [pricingReason, setPricingReason] = useState('');
  const [autoFilledNotice, setAutoFilledNotice] = useState<RoomType | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const applyPricingDefault = useCallback(
    (
      nextType: RoomType,
      nextPropId: string,
      defaultsList: readonly RoomTypePricingDefaultData[],
    ) => {
      const match =
        defaultsList.find((d) => d.propertyId === nextPropId && d.roomType === nextType) ??
        defaultsList.find((d) => d.propertyId === null && d.roomType === nextType);
      if (match) {
        setMonthlyRent(match.defaultMonthlyRent);
        setSecurityDeposit(match.defaultSecurityDeposit ?? '');
        setAutoFilledNotice(nextType);
      } else {
        setAutoFilledNotice(null);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        const [propsRes, defaultsRes] = await Promise.all([
          apiClient.listProperties(),
          apiClient.listRoomTypePricingDefaults(),
        ]);
        if (!active) return;

        const propList = propsRes.data.properties;
        const defaultsList = defaultsRes.data.defaults;
        setProperties(propList);
        setPricingDefaults(defaultsList);

        if (isEdit && roomId) {
          const roomRes = await apiClient.getRoom(roomId);
          if (!active) return;
          const room = roomRes.data.room;
          setPropertyId(room.propertyId);
          setBuildingId(room.buildingId);
          setFloorId(room.floorId);
          setRoomNumber(room.roomNumber);
          setRoomName(room.roomName ?? '');
          setRoomType(room.roomType);
          setMaxCapacity(String(room.maxCapacity));
          setMonthlyRent(room.monthlyRent);
          setSecurityDeposit(room.securityDeposit ?? '');
          setAmenities([...room.amenities]);
          setDescription(room.description ?? '');
        } else if (propList[0]) {
          const firstPropId = propList[0].id;
          setPropertyId(firstPropId);
          applyPricingDefault('double', firstPropId, defaultsList);
        }
      } catch (error) {
        if (active) {
          pushToast({
            type: 'error',
            title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [isEdit, roomId, activeWorkspace?.organization.id, applyPricingDefault, pushToast, t]);

  useEffect(() => {
    if (!propertyId) {
      setBuildings([]);
      return;
    }
    let active = true;
    void apiClient.listBuildings({ propertyId }).then((res) => {
      if (!active) return;
      const list = res.data.buildings;
      setBuildings(list);
      if (!isEdit && (!buildingId || !list.some((b) => b.id === buildingId))) {
        setBuildingId(list[0]?.id ?? '');
      }
    });
    return () => {
      active = false;
    };
  }, [propertyId, isEdit, buildingId]);

  useEffect(() => {
    if (!propertyId || !buildingId) {
      setFloors([]);
      return;
    }
    let active = true;
    void apiClient.listFloors({ propertyId, buildingId }).then((res) => {
      if (!active) return;
      const list = res.data.floors;
      setFloors(list);
      if (!isEdit && (!floorId || !list.some((f) => f.id === floorId))) {
        setFloorId(list[0]?.id ?? '');
      }
    });
    return () => {
      active = false;
    };
  }, [propertyId, buildingId, isEdit, floorId]);

  const toggleAmenity = (key: string) => {
    setAmenities((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleRoomTypeChange = (nextType: RoomType) => {
    setRoomType(nextType);
    if (!isEdit) {
      const cap = DEFAULT_CAPACITY_FOR_TYPE[nextType];
      setMaxCapacity(String(cap));
      setInitialBedsCount(String(cap));
      applyPricingDefault(nextType, propertyId, pricingDefaults);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (isEdit && roomId) {
        await apiClient.updateRoom(roomId, {
          floorId,
          roomNumber,
          roomName: roomName || null,
          roomType,
          maxCapacity: Number(maxCapacity),
          monthlyRent,
          securityDeposit: securityDeposit || null,
          amenities,
          description: description || null,
          pricingReason: pricingReason || null,
        });
        pushToast({ type: 'success', title: t('rooms.savedToast') });
        navigate(localizedPath(`/app/rooms/${roomId}`));
      } else {
        const created = await apiClient.createRoom({
          propertyId,
          buildingId,
          floorId,
          roomNumber,
          roomName: roomName || null,
          roomType,
          maxCapacity: Number(maxCapacity),
          monthlyRent,
          securityDeposit: securityDeposit || null,
          amenities,
          description: description || null,
          initialBedsCount: Number(initialBedsCount),
        });
        pushToast({ type: 'success', title: t('rooms.savedToast') });
        navigate(localizedPath(`/app/rooms/${created.data.room.id}`));
      }
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${isEdit ? t('rooms.form.editTitle', { roomNumber }) : t('rooms.form.createTitle')} — Roomorah`}
        description={t('rooms.subtitle')}
        basePath="/app/rooms"
        noindex
      />

      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Link
            to={localizedPath(isEdit && roomId ? `/app/rooms/${roomId}` : '/app/rooms')}
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('rooms.title')}</span>
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-ink-primary">
            {isEdit ? t('rooms.form.editTitle', { roomNumber }) : t('rooms.form.createTitle')}
          </h1>
        </div>

        {loading && <Skeleton className="h-80 w-full" />}

        {!loading && !isEdit && (buildings.length === 0 || floors.length === 0) ? (
          <EmptyState
            title={t('buildings.title')}
            description={buildings.length === 0 ? t('buildings.empty') : t('floors.empty')}
            icon={<Building2 className="h-8 w-8 text-brand-600" aria-hidden="true" />}
            actionLabel={t('rooms.actions.manageStructures')}
            onAction={() => navigate(localizedPath('/app/rooms/structures'))}
          />
        ) : (
          !loading && (
            <form onSubmit={(e) => void handleSubmit(e)}>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('rooms.details.overview')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Select
                      label={t('rooms.form.property')}
                      value={propertyId}
                      disabled={isEdit}
                      onChange={(e) => {
                        const nextProp = e.target.value;
                        setPropertyId(nextProp);
                        setBuildingId('');
                        setFloorId('');
                        if (!isEdit) {
                          applyPricingDefault(roomType, nextProp, pricingDefaults);
                        }
                      }}
                      options={properties.map((p) => ({ value: p.id, label: p.propertyName }))}
                    />
                    <Select
                      label={t('rooms.form.building')}
                      value={buildingId}
                      disabled={isEdit}
                      onChange={(e) => {
                        setBuildingId(e.target.value);
                        setFloorId('');
                      }}
                      options={buildings.map((b) => ({ value: b.id, label: b.buildingName }))}
                    />
                    <Select
                      label={t('rooms.form.floor')}
                      value={floorId}
                      onChange={(e) => setFloorId(e.target.value)}
                      options={floors.map((f) => ({
                        value: f.id,
                        label: `${f.floorName} (#${f.floorNumber})`,
                      }))}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Input
                      label={t('rooms.form.roomNumber')}
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value.toUpperCase())}
                      placeholder="101"
                      required
                    />
                    <Input
                      label={t('rooms.form.roomName')}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Corner AC Room"
                    />
                    <Select
                      label={t('rooms.form.roomType')}
                      value={roomType}
                      onChange={(e) => handleRoomTypeChange(e.target.value as RoomType)}
                      options={[
                        { value: 'single', label: t('rooms.types.single') },
                        { value: 'double', label: t('rooms.types.double') },
                        { value: 'triple', label: t('rooms.types.triple') },
                        { value: 'dormitory', label: t('rooms.types.dormitory') },
                        { value: 'custom', label: t('rooms.types.custom') },
                      ]}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      label={t('rooms.form.maxCapacity')}
                      value={maxCapacity}
                      onChange={(e) => setMaxCapacity(e.target.value)}
                      required
                    />
                    {!isEdit && (
                      <Input
                        type="number"
                        min={0}
                        max={Number(maxCapacity) || 50}
                        label={t('rooms.form.initialBedsCount')}
                        value={initialBedsCount}
                        onChange={(e) => setInitialBedsCount(e.target.value)}
                      />
                    )}
                    <Input
                      label={t('rooms.form.monthlyRent')}
                      value={monthlyRent}
                      onChange={(e) => setMonthlyRent(e.target.value)}
                      placeholder="8500.00"
                      required
                    />
                    <Input
                      label={t('rooms.form.securityDeposit')}
                      value={securityDeposit}
                      onChange={(e) => setSecurityDeposit(e.target.value)}
                      placeholder="10000.00"
                    />
                  </div>

                  {autoFilledNotice && (
                    <Badge variant="brand">
                      {t('rooms.form.useTypeDefault', {
                        roomType: t(`rooms.types.${autoFilledNotice}` as Parameters<typeof t>[0]),
                      })}
                    </Badge>
                  )}

                  {isEdit && (
                    <Input
                      label={t('rooms.form.pricingReason')}
                      value={pricingReason}
                      onChange={(e) => setPricingReason(e.target.value)}
                      placeholder="Annual rent update"
                    />
                  )}

                  <div className="space-y-2">
                    <p className="text-sm font-medium text-ink-primary">
                      {t('rooms.form.amenities')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ROOM_AMENITIES.map((key) => {
                        const selected = amenities.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleAmenity(key)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                              selected
                                ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                                : 'border-line-subtle bg-surface-card text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            <span>{t(`rooms.amenities.${key}` as Parameters<typeof t>[0])}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Textarea
                    label={t('rooms.form.description')}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Link
                      to={localizedPath(isEdit && roomId ? `/app/rooms/${roomId}` : '/app/rooms')}
                      className={buttonClassName({ variant: 'outline', size: 'md' })}
                    >
                      {t('common.cancel')}
                    </Link>
                    <Button type="submit" loading={submitting}>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>{t('common.save')}</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </form>
          )
        )}
      </div>
    </>
  );
}
