import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { RoomAvailabilitySummary, RoomData, RoomStatus } from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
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

export function RoomsListMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [summary, setSummary] = useState<RoomAvailabilitySummary | null>(null);
  const [rooms, setRooms] = useState<readonly RoomData[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RoomStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreate = hasPermission('rooms.create');
  const canViewBuildings = hasPermission('buildings.view');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [roomsRes, summaryRes] = await Promise.all([
        client.listRooms({
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          limit: 30,
        }),
        client.getOccupancySummary(),
      ]);
      setRooms(roomsRes.data.items);
      setSummary(summaryRes.data.summary);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, search, statusFilter, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('rooms.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('rooms.subtitle')}
        </Text>
        <View style={styles.rowActions}>
          {canCreate ? (
            <MobileButton
              testID="mobile-add-room-btn"
              label={t('rooms.actions.addRoom')}
              onPress={() => router.push('/rooms/new')}
            />
          ) : null}
          {canViewBuildings ? (
            <MobileButton
              testID="mobile-structures-btn"
              label={t('rooms.actions.manageStructures')}
              variant="outline"
              onPress={() => router.push('/rooms/structures')}
            />
          ) : null}
        </View>
      </MobileCard>

      {summary ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('occupancy.occupancyRate')}: {summary.occupancyPercentage}%
          </Text>
          <View style={styles.summaryRow}>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {t('occupancy.totalRooms')}: {summary.totalRooms}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {t('occupancy.totalBeds')}: {summary.totalBeds}
            </Text>
            <Text style={{ color: palette.successText, fontSize: 13, fontWeight: '700' }}>
              {t('occupancy.availableBeds')}: {summary.availableBeds}
            </Text>
            <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '700' }}>
              {t('occupancy.occupiedBeds')}: {summary.occupiedBeds}
            </Text>
          </View>
        </MobileCard>
      ) : null}

      <MobileCard style={styles.card}>
        <MobileInput
          testID="mobile-rooms-search"
          label={t('common.search')}
          placeholder={t('rooms.filters.searchPlaceholder')}
          value={search}
          onChangeText={setSearch}
        />
        <View style={styles.filterRow}>
          {(['', 'active', 'maintenance', 'inactive'] as const).map((statusVal) => (
            <MobileButton
              key={statusVal || 'all'}
              label={
                statusVal === ''
                  ? t('rooms.filters.allStatuses')
                  : t(`rooms.status.${statusVal}` as Parameters<typeof t>[0])
              }
              variant={statusFilter === statusVal ? 'primary' : 'outline'}
              onPress={() => setStatusFilter(statusVal)}
            />
          ))}
        </View>
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}

      {!loading && errorMsg ? (
        <MobileErrorState
          title={t('rooms.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && !errorMsg && rooms.length === 0 ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('rooms.emptyTitle')}
          </Text>
          <Text style={{ color: palette.textSecondary, fontSize: 13 }}>{t('rooms.emptyDesc')}</Text>
        </MobileCard>
      ) : null}

      {!loading &&
        !errorMsg &&
        rooms.map((room) => (
          <MobileCard key={room.id} style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {room.roomNumber} {room.roomName ? `• ${room.roomName}` : ''}
            </Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {room.propertyName ?? ''} • {room.buildingName ?? ''} • {room.floorName ?? ''}
            </Text>
            <Text style={{ fontSize: 13, color: palette.textPrimary, fontWeight: '600' }}>
              {t(`rooms.types.${room.roomType}` as Parameters<typeof t>[0])} •{' '}
              {formatCurrency(Number(room.monthlyRent))}
            </Text>
            <Text style={{ fontSize: 12, color: palette.textMuted }}>
              {room.bedCounts?.availableBeds ?? 0}/{room.bedCounts?.totalBeds ?? 0}{' '}
              {t('beds.status.available')} •{' '}
              {t(`rooms.status.${room.status}` as Parameters<typeof t>[0])}
            </Text>
            <MobileButton
              testID={`mobile-room-open-${room.id}`}
              label={t('rooms.actions.viewDetails')}
              variant="outline"
              onPress={() => router.push(`/rooms/${room.id}`)}
            />
          </MobileCard>
        ))}
    </ResponsiveScreen>
  );
}

export default function RoomsListRoute() {
  return <RoomsListMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  rowActions: { gap: spacing.xs, marginTop: spacing.xs },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
