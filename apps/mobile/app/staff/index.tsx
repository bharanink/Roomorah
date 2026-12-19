import type { RoomorahApiClient } from '@roomorah/api-client';
import type {
  PropertyData,
  StaffDashboardSummaryData,
  StaffLeaveRequestData,
  StaffMemberData,
  StaffPayrollData,
  StaffRoleData,
} from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

function istTodayIso(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

export function StaffMobileScreen({ client = mobileApiClient }: { client?: RoomorahApiClient }) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<StaffDashboardSummaryData | null>(null);
  const [staffList, setStaffList] = useState<readonly StaffMemberData[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<readonly StaffLeaveRequestData[]>([]);
  const [payrolls, setPayrolls] = useState<readonly StaffPayrollData[]>([]);
  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [roles, setRoles] = useState<readonly StaffRoleData[]>([]);

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [designation, setDesignation] = useState('Warden');

  const canCreate = hasPermission('staff.create') || hasPermission('staff.manage');
  const canAttendance = hasPermission('staff.attendance.manage') || hasPermission('staff.manage');
  const canApproveLeave = hasPermission('staff.leave.approve') || hasPermission('staff.manage');
  const canViewPayroll =
    hasPermission('staff.payroll.view') ||
    hasPermission('staff.payroll.manage') ||
    hasPermission('staff.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, dirRes, leaveRes, propRes, roleRes, payRes] = await Promise.all([
        client.getStaffDashboard().catch(() => null),
        client.listStaff({ limit: 30 }),
        client.listStaffLeaveRequests({ status: 'pending' }).catch(() => null),
        client.listProperties().catch(() => null),
        client.listStaffRoles().catch(() => null),
        canViewPayroll
          ? client.listStaffPayrolls({ limit: 10 }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (sumRes) setSummary(sumRes.data.summary);
      setStaffList(dirRes.data.items);
      if (leaveRes) setLeaveRequests(leaveRes.data.requests);
      if (propRes) setProperties(propRes.data.properties);
      if (roleRes) setRoles(roleRes.data.roles);
      if (payRes) setPayrolls(payRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [canViewPayroll, client, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleQuickAddStaff = async () => {
    if (!fullName.trim() || !phoneNumber.trim() || !properties[0]) return;
    setSubmitting(true);
    try {
      await client.createStaff({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        joiningDate: istTodayIso(),
        employmentType: 'full_time',
        staffRoleId: roles[0]?.id,
        designation: designation.trim() || 'Warden',
        propertyIds: [properties[0].id],
        primaryPropertyId: properties[0].id,
      });
      setFullName('');
      setPhoneNumber('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAttendance = async (staffId: string, status: 'present' | 'absent') => {
    setSubmitting(true);
    try {
      await client.markStaffAttendance({
        staffId,
        attendanceDate: istTodayIso(),
        status,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveReview = async (requestId: string, decision: 'approved' | 'rejected') => {
    setSubmitting(true);
    try {
      await client.reviewStaffLeaveRequest(requestId, { decision });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <View style={styles.headerBlock}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('staff.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('staff.mobile.summaryNote')}
        </Text>
      </View>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {error ? (
        <MobileErrorState
          title={t('common.error')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && summary ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('staff.nav.dashboard')}
          </Text>
          <View style={styles.metricsRow}>
            <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t('staff.kpis.total')}
              </Text>
              <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                {summary.totalEmployees}
              </Text>
            </View>
            <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t('staff.kpis.todayPresent')}
              </Text>
              <Text style={[styles.metricValue, { color: palette.successText }]}>
                {summary.presentTodayCount}
              </Text>
            </View>
            <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t('staff.kpis.pendingLeaves')}
              </Text>
              <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                {summary.pendingLeaveRequestsCount}
              </Text>
            </View>
            <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t('staff.kpis.monthlyPayroll')}
              </Text>
              <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                {canViewPayroll ? formatCurrency(Number(summary.currentMonthPayrollTotal)) : '••••'}
              </Text>
            </View>
          </View>
        </MobileCard>
      ) : null}

      {canCreate && properties.length > 0 ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('staff.actions.addStaff')}
          </Text>
          <TextInput
            testID="mobile-staff-name-input"
            value={fullName}
            onChangeText={setFullName}
            placeholder={t('salaries.employeeName')}
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
          />
          <TextInput
            testID="mobile-staff-phone-input"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            placeholder={t('vendors.phone')}
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
          />
          <TextInput
            testID="mobile-staff-designation-input"
            value={designation}
            onChangeText={setDesignation}
            placeholder={t('staff.nav.roles')}
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
          />
          <MobileButton
            testID="mobile-staff-create-btn"
            label={t('staff.actions.addStaff')}
            disabled={submitting}
            onPress={() => void handleQuickAddStaff()}
          />
        </MobileCard>
      ) : null}

      {leaveRequests.length > 0 ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('staff.kpis.pendingLeaves')} ({leaveRequests.length})
          </Text>
          {leaveRequests.map((lr) => (
            <View key={lr.id} style={[styles.itemBox, { borderColor: palette.border }]}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: palette.textPrimary }}>
                {lr.staffName} • {t(`staff.leave.${lr.leaveType}`)}
              </Text>
              <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                {lr.startDate} → {lr.endDate} ({lr.totalDays}d)
              </Text>
              {canApproveLeave ? (
                <View style={styles.rowActions}>
                  <MobileButton
                    label={t('staff.actions.approveLeave')}
                    variant="primary"
                    onPress={() => void handleLeaveReview(lr.id, 'approved')}
                  />
                  <MobileButton
                    label={t('staff.actions.rejectLeave')}
                    variant="outline"
                    onPress={() => void handleLeaveReview(lr.id, 'rejected')}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </MobileCard>
      ) : null}

      <MobileCard style={styles.card}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
          {t('staff.nav.directory')} ({staffList.length})
        </Text>
        {staffList.length === 0 ? (
          <Text style={{ fontSize: 13, color: palette.textSecondary }}>{t('staff.empty')}</Text>
        ) : (
          staffList.map((member) => (
            <View key={member.id} style={[styles.itemBox, { borderColor: palette.border }]}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
                {member.fullName} ({member.staffCode})
              </Text>
              <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                {member.designation} • {t(`staff.status.${member.employmentStatus}`)} •{' '}
                {member.phoneNumber}
              </Text>
              <View style={styles.rowActions}>
                <MobileButton
                  testID={`mobile-staff-view-${member.id}`}
                  label={t('rooms.actions.viewDetails')}
                  variant="outline"
                  onPress={() => router.push(`/staff/${member.id}`)}
                />
                {canAttendance ? (
                  <MobileButton
                    label={t('staff.attendance.present')}
                    variant="outline"
                    onPress={() => void handleQuickAttendance(member.id, 'present')}
                  />
                ) : null}
              </View>
            </View>
          ))
        )}
      </MobileCard>

      {canViewPayroll && payrolls.length > 0 ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('staff.nav.payroll')}
          </Text>
          {payrolls.map((p) => (
            <View key={p.id} style={[styles.itemBox, { borderColor: palette.border }]}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: palette.textPrimary }}>
                {p.staffName} • {p.payrollPeriodKey}
              </Text>
              <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                {formatCurrency(Number(p.netPayable))} • {p.status}
              </Text>
            </View>
          ))}
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default StaffMobileScreen;

const styles = StyleSheet.create({
  headerBlock: { gap: 4 },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 13 },
  card: { gap: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  metricTile: { flexGrow: 1, minWidth: 130, borderRadius: 12, padding: 10 },
  metricLabel: { fontSize: 11, fontWeight: '600' },
  metricValue: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  itemBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
