import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type {
  BuildingData,
  FloorData,
  PropertyData,
  RoomType,
  RoomTypePricingDefaultData,
} from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { MobileInput } from '../../src/components/MobileInput';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

const ROOM_TYPES: readonly RoomType[] = ['single', 'double', 'triple', 'dormitory', 'custom'];

export function NewRoomMobileScreen({ client = mobileApiClient }: { client?: RoomorahApiClient }) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [buildings, setBuildings] = useState<readonly BuildingData[]>([]);
  const [floors, setFloors] = useState<readonly FloorData[]>([]);
  const [defaults, setDefaults] = useState<readonly RoomTypePricingDefaultData[]>([]);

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

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyDefaultPrice = useCallback(
    (type: RoomType, propId: string, list: readonly RoomTypePricingDefaultData[]) => {
      const match =
        list.find((d) => d.propertyId === propId && d.roomType === type) ??
        list.find((d) => d.propertyId === null && d.roomType === type);
      if (match) {
        setMonthlyRent(match.defaultMonthlyRent);
        setSecurityDeposit(match.defaultSecurityDeposit ?? '');
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        const [propsRes, defsRes] = await Promise.all([
          client.listProperties(),
          client.listRoomTypePricingDefaults(),
        ]);
        if (!active) return;
        const propList = propsRes.data.properties;
        const defList = defsRes.data.defaults;
        setProperties(propList);
        setDefaults(defList);
        if (propList[0]) {
          setPropertyId(propList[0].id);
          applyDefaultPrice('double', propList[0].id, defList);
        }
      } catch (error) {
        if (active) {
          setErrorMsg(
            error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [client, applyDefaultPrice, t]);

  useEffect(() => {
    if (!propertyId) return;
    let active = true;
    void client.listBuildings({ propertyId }).then((res) => {
      if (!active) return;
      setBuildings(res.data.buildings);
      setBuildingId(res.data.buildings[0]?.id ?? '');
    });
    return () => {
      active = false;
    };
  }, [client, propertyId]);

  useEffect(() => {
    if (!propertyId || !buildingId) {
      setFloors([]);
      return;
    }
    let active = true;
    void client.listFloors({ propertyId, buildingId }).then((res) => {
      if (!active) return;
      setFloors(res.data.floors);
      setFloorId(res.data.floors[0]?.id ?? '');
    });
    return () => {
      active = false;
    };
  }, [client, propertyId, buildingId]);

  const handleSubmit = async () => {
    if (!propertyId || !buildingId || !floorId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await client.createRoom({
        propertyId,
        buildingId,
        floorId,
        roomNumber,
        roomName: roomName || null,
        roomType,
        maxCapacity: Number(maxCapacity),
        monthlyRent,
        securityDeposit: securityDeposit || null,
        initialBedsCount: Number(initialBedsCount),
      });
      router.replace(`/rooms/${res.data.room.id}`);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? (
        <MobileErrorState title={t('rooms.form.createTitle')} description={errorMsg} />
      ) : null}

      {!loading ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {t('rooms.form.createTitle')}
          </Text>

          <Text style={[styles.label, { color: palette.textMuted }]}>
            {t('rooms.form.property')}
          </Text>
          <View style={styles.chipRow}>
            {properties.map((p) => (
              <MobileButton
                key={p.id}
                label={p.propertyName}
                variant={propertyId === p.id ? 'primary' : 'outline'}
                onPress={() => {
                  setPropertyId(p.id);
                  applyDefaultPrice(roomType, p.id, defaults);
                }}
              />
            ))}
          </View>

          <Text style={[styles.label, { color: palette.textMuted }]}>
            {t('rooms.form.building')}
          </Text>
          <View style={styles.chipRow}>
            {buildings.map((b) => (
              <MobileButton
                key={b.id}
                label={b.buildingName}
                variant={buildingId === b.id ? 'primary' : 'outline'}
                onPress={() => setBuildingId(b.id)}
              />
            ))}
          </View>

          <Text style={[styles.label, { color: palette.textMuted }]}>{t('rooms.form.floor')}</Text>
          <View style={styles.chipRow}>
            {floors.map((f) => (
              <MobileButton
                key={f.id}
                label={f.floorName}
                variant={floorId === f.id ? 'primary' : 'outline'}
                onPress={() => setFloorId(f.id)}
              />
            ))}
          </View>

          <MobileInput
            testID="mobile-room-number-input"
            label={t('rooms.form.roomNumber')}
            value={roomNumber}
            onChangeText={(txt) => setRoomNumber(txt.toUpperCase())}
            placeholder="101"
          />
          <MobileInput
            label={t('rooms.form.roomName')}
            value={roomName}
            onChangeText={setRoomName}
          />

          <Text style={[styles.label, { color: palette.textMuted }]}>
            {t('rooms.form.roomType')}
          </Text>
          <View style={styles.chipRow}>
            {ROOM_TYPES.map((type) => (
              <MobileButton
                key={type}
                label={t(`rooms.types.${type}` as Parameters<typeof t>[0])}
                variant={roomType === type ? 'primary' : 'outline'}
                onPress={() => {
                  setRoomType(type);
                  applyDefaultPrice(type, propertyId, defaults);
                }}
              />
            ))}
          </View>

          <MobileInput
            label={t('rooms.form.maxCapacity')}
            value={maxCapacity}
            onChangeText={setMaxCapacity}
            keyboardType="phone-pad"
          />
          <MobileInput
            label={t('rooms.form.initialBedsCount')}
            value={initialBedsCount}
            onChangeText={setInitialBedsCount}
            keyboardType="phone-pad"
          />
          <MobileInput
            testID="mobile-room-rent-input"
            label={t('rooms.form.monthlyRent')}
            value={monthlyRent}
            onChangeText={setMonthlyRent}
            keyboardType="phone-pad"
          />
          <MobileInput
            label={t('rooms.form.securityDeposit')}
            value={securityDeposit}
            onChangeText={setSecurityDeposit}
            keyboardType="phone-pad"
          />

          <MobileButton
            testID="mobile-room-submit-btn"
            label={t('common.save')}
            disabled={saving}
            onPress={() => void handleSubmit()}
          />
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function NewRoomRoute() {
  return <NewRoomMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
