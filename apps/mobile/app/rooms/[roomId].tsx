import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { BedData, BedStatus, RoomDetailData } from '@roomorah/shared-types';
import { useLocalSearchParams } from 'expo-router';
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

const BED_STATUS_OPTIONS: readonly BedStatus[] = [
  'available',
  'occupied',
  'reserved',
  'maintenance',
  'inactive',
];

export function RoomDetailsMobileScreen({
  client = mobileApiClient,
  overrideRoomId,
}: {
  client?: RoomorahApiClient;
  overrideRoomId?: string;
}) {
  const params = useLocalSearchParams<{ roomId?: string }>();
  const roomId = overrideRoomId ?? params.roomId ?? '';

  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [room, setRoom] = useState<RoomDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [newBedCode, setNewBedCode] = useState('');
  const [newBedLabel, setNewBedLabel] = useState('');
  const [newBedRent, setNewBedRent] = useState('');
  const [savingBed, setSavingBed] = useState(false);

  const canManageBeds = hasPermission('beds.manage');

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getRoom(roomId);
      setRoom(res.data.room);
      setNewBedRent(res.data.room.monthlyRent);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, roomId, t]);

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  const handleStatusChange = async (bed: BedData, nextStatus: BedStatus) => {
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await client.updateBedStatus(bed.id, { status: nextStatus });
      setActionMsg(t('beds.statusUpdatedToast'));
      await loadRoom();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    }
  };

  const handleCreateBed = async () => {
    if (!room) return;
    setSavingBed(true);
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await client.createBed({
        roomId: room.id,
        bedCode: newBedCode,
        bedLabel: newBedLabel,
        monthlyRent: newBedRent,
      });
      setNewBedCode('');
      setNewBedLabel('');
      setActionMsg(t('beds.savedToast'));
      await loadRoom();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSavingBed(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? (
        <MobileErrorState
          title={t('rooms.details.overview')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadRoom()}
        />
      ) : null}
      {actionMsg ? (
        <Text style={{ color: palette.successText, fontSize: 13, fontWeight: '700' }}>
          {actionMsg}
        </Text>
      ) : null}

      {!loading && room ? (
        <>
          <MobileCard style={styles.card}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              {room.roomNumber} {room.roomName ? `• ${room.roomName}` : ''}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {room.propertyName ?? ''} • {room.buildingName ?? ''} • {room.floorName ?? ''}
            </Text>
            <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: '700' }}>
              {formatCurrency(Number(room.monthlyRent))} •{' '}
              {t('rooms.details.capacitySummary', {
                count: room.beds.length,
                max: room.maxCapacity,
              })}
            </Text>
          </MobileCard>

          {canManageBeds &&
          room.beds.filter((b) => b.status !== 'inactive').length < room.maxCapacity ? (
            <MobileCard style={styles.card}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                {t('beds.addBed')}
              </Text>
              <MobileInput
                label={t('beds.bedCode')}
                value={newBedCode}
                onChangeText={(txt) => setNewBedCode(txt.toUpperCase())}
              />
              <MobileInput
                label={t('beds.bedLabel')}
                value={newBedLabel}
                onChangeText={setNewBedLabel}
              />
              <MobileInput
                label={t('beds.monthlyRent')}
                value={newBedRent}
                onChangeText={setNewBedRent}
                keyboardType="phone-pad"
              />
              <MobileButton
                label={t('beds.addBed')}
                disabled={savingBed}
                onPress={() => void handleCreateBed()}
              />
            </MobileCard>
          ) : null}

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('beds.title')} ({room.beds.length})
            </Text>
            {room.beds.length === 0 ? (
              <Text style={{ color: palette.textSecondary, fontSize: 13 }}>{t('beds.empty')}</Text>
            ) : (
              room.beds.map((bed) => (
                <View key={bed.id} style={[styles.bedBox, { borderColor: palette.border }]}>
                  <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 14 }}>
                    {bed.bedLabel} ({bed.bedCode})
                  </Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                    {formatCurrency(Number(bed.monthlyRent))} •{' '}
                    {t(`beds.status.${bed.status}` as Parameters<typeof t>[0])}
                  </Text>
                  {canManageBeds ? (
                    <View style={styles.chipRow}>
                      {BED_STATUS_OPTIONS.map((opt) => (
                        <MobileButton
                          key={opt}
                          testID={`mobile-bed-${bed.id}-${opt}`}
                          label={t(`beds.status.${opt}` as Parameters<typeof t>[0])}
                          variant={bed.status === opt ? 'primary' : 'outline'}
                          onPress={() => void handleStatusChange(bed, opt)}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </MobileCard>
        </>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function RoomDetailsRoute() {
  return <RoomDetailsMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  bedBox: { borderWidth: 1, borderRadius: 12, padding: spacing.sm, gap: spacing.xs },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
