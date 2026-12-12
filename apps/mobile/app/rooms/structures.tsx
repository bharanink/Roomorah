import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { BuildingData, FloorData, PropertyData } from '@roomorah/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { MobileInput } from '../../src/components/MobileInput';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

export function StructuresMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [buildings, setBuildings] = useState<readonly BuildingData[]>([]);
  const [buildingId, setBuildingId] = useState('');
  const [floors, setFloors] = useState<readonly FloorData[]>([]);

  const [buildingName, setBuildingName] = useState('');
  const [buildingCode, setBuildingCode] = useState('');
  const [floorNumber, setFloorNumber] = useState('0');
  const [floorName, setFloorName] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const canManage = hasPermission('buildings.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const propsRes = await client.listProperties();
      const propList = propsRes.data.properties;
      setProperties(propList);
      const effProp = propertyId || propList[0]?.id || '';
      if (!propertyId && effProp) setPropertyId(effProp);

      if (effProp) {
        const bldRes = await client.listBuildings({ propertyId: effProp });
        setBuildings(bldRes.data.buildings);
        const effBld =
          buildingId && bldRes.data.buildings.some((b) => b.id === buildingId)
            ? buildingId
            : (bldRes.data.buildings[0]?.id ?? '');
        setBuildingId(effBld);

        if (effBld) {
          const flrRes = await client.listFloors({ propertyId: effProp, buildingId: effBld });
          setFloors(flrRes.data.floors);
        } else {
          setFloors([]);
        }
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, propertyId, buildingId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateBuilding = async () => {
    if (!propertyId) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await client.createBuilding({
        propertyId,
        buildingName,
        buildingCode,
      });
      setBuildingName('');
      setBuildingCode('');
      setBuildingId(res.data.building.id);
      setSuccessMsg(t('buildings.savedToast'));
      await loadData();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFloor = async () => {
    if (!propertyId || !buildingId) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await client.createFloor({
        propertyId,
        buildingId,
        floorNumber: Number(floorNumber),
        floorName,
      });
      setFloorName('');
      setFloorNumber(String(Number(floorNumber) + 1));
      setSuccessMsg(t('floors.savedToast'));
      await loadData();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('buildings.title')}</Text>
        <Text style={{ fontSize: 13, color: palette.textSecondary }}>
          {t('buildings.subtitle')}
        </Text>
        <View style={styles.chipRow}>
          {properties.map((p) => (
            <MobileButton
              key={p.id}
              label={p.propertyName}
              variant={propertyId === p.id ? 'primary' : 'outline'}
              onPress={() => {
                setPropertyId(p.id);
                setBuildingId('');
              }}
            />
          ))}
        </View>
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? <MobileErrorState title={t('buildings.title')} description={errorMsg} /> : null}
      {successMsg ? (
        <Text style={{ color: palette.successText, fontWeight: '700', fontSize: 14 }}>
          {successMsg}
        </Text>
      ) : null}

      {!loading && canManage && propertyId ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('buildings.addTitle')}
          </Text>
          <MobileInput
            label={t('buildings.name')}
            value={buildingName}
            onChangeText={setBuildingName}
          />
          <MobileInput
            label={t('buildings.code')}
            value={buildingCode}
            onChangeText={(txt) => setBuildingCode(txt.toUpperCase())}
          />
          <MobileButton
            label={t('buildings.addTitle')}
            disabled={submitting}
            onPress={() => void handleCreateBuilding()}
          />
        </MobileCard>
      ) : null}

      <MobileCard style={styles.card}>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          {t('rooms.form.building')} ({buildings.length})
        </Text>
        {buildings.map((b) => (
          <MobileButton
            key={b.id}
            label={`${b.buildingName} (${b.buildingCode})`}
            variant={buildingId === b.id ? 'primary' : 'outline'}
            onPress={() => setBuildingId(b.id)}
          />
        ))}
      </MobileCard>

      {!loading && canManage && buildingId ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('floors.addTitle')}
          </Text>
          <MobileInput
            label={t('floors.number')}
            value={floorNumber}
            onChangeText={setFloorNumber}
            keyboardType="phone-pad"
          />
          <MobileInput label={t('floors.name')} value={floorName} onChangeText={setFloorName} />
          <MobileButton
            label={t('floors.addTitle')}
            disabled={submitting}
            onPress={() => void handleCreateFloor()}
          />
        </MobileCard>
      ) : null}

      <MobileCard style={styles.card}>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          {t('rooms.form.floor')} ({floors.length})
        </Text>
        {floors.map((f) => (
          <Text key={f.id} style={{ color: palette.textSecondary, fontSize: 13 }}>
            #{f.floorNumber} • {f.floorName} ({f.roomsCount ?? 0} rooms)
          </Text>
        ))}
      </MobileCard>
    </ResponsiveScreen>
  );
}

export default function StructuresRoute() {
  return <StructuresMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
