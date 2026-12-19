import type { RoomorahApiClient } from '@roomorah/api-client';
import type { StaffDetailData } from '@roomorah/shared-types';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

export function StaffProfileMobileScreen({
  client = mobileApiClient,
  staffIdOverride,
}: {
  client?: RoomorahApiClient;
  staffIdOverride?: string;
}) {
  const params = useLocalSearchParams<{ staffId?: string }>();
  const staffId = staffIdOverride ?? params.staffId ?? '';
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffDetailData | null>(null);

  const loadDetail = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.getStaff(staffId);
      setStaff(res.data.staff);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [client, staffId, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  return (
    <ResponsiveScreen>
      <MobileButton
        label={t('staff.nav.directory')}
        variant="outline"
        onPress={() => router.back()}
      />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {error ? (
        <MobileErrorState
          title={t('common.error')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadDetail()}
        />
      ) : null}

      {!loading && staff ? (
        <>
          <MobileCard style={styles.card}>
            <Text style={[styles.name, { color: palette.textPrimary }]}>{staff.fullName}</Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {staff.staffCode} • {staff.designation} •{' '}
              {t(`staff.status.${staff.employmentStatus}`)}
            </Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {staff.phoneNumber}
              {staff.email ? ` • ${staff.email}` : ''}
            </Text>
            <Text style={{ fontSize: 12, color: palette.textMuted }}>
              {staff.assignedProperties.map((p) => p.propertyName).join(', ')}
            </Text>
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('staff.nav.salaryStructures')}
            </Text>
            {staff.bankDetailsMasked ? (
              <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                Protected by RBAC salary & payroll permissions.
              </Text>
            ) : staff.salaryStructure ? (
              <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
                {formatCurrency(Number(staff.salaryStructure.netMonthlySalary))}
              </Text>
            ) : (
              <Text style={{ fontSize: 12, color: palette.textMuted }}>No salary structure.</Text>
            )}
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('staff.nav.leaves')}
            </Text>
            {staff.leaveBalances.map((lb) => (
              <Text key={lb.id} style={{ fontSize: 12, color: palette.textSecondary }}>
                {t(`staff.leave.${lb.leaveType}`)} ({lb.leaveYear}): {lb.remainingDays}d /{' '}
                {lb.allocatedDays}d
              </Text>
            ))}
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('staff.nav.attendance')}
            </Text>
            {staff.recentAttendance.length === 0 ? (
              <Text style={{ fontSize: 12, color: palette.textMuted }}>{t('staff.empty')}</Text>
            ) : (
              staff.recentAttendance.slice(0, 10).map((att) => (
                <Text key={att.id} style={{ fontSize: 12, color: palette.textSecondary }}>
                  {att.attendanceDate} • {t(`staff.attendance.${att.status}`)}
                </Text>
              ))
            )}
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('staff.nav.documents')} ({staff.documents.length})
            </Text>
            {staff.documents.map((doc) => (
              <Text key={doc.id} style={{ fontSize: 12, color: palette.textSecondary }}>
                {doc.title} ({doc.documentType})
              </Text>
            ))}
          </MobileCard>
        </>
      ) : null}
    </ResponsiveScreen>
  );
}

export default StaffProfileMobileScreen;

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  name: { fontSize: 20, fontWeight: '800' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
});
