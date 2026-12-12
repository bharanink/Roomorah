import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { TenantDetailData, TenantStatus } from '@roomorah/shared-types';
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

const STATUS_OPTIONS: readonly TenantStatus[] = ['pending', 'active', 'inactive'];

export function TenantProfileMobileScreen({
  client = mobileApiClient,
  overrideTenantId,
}: {
  client?: RoomorahApiClient;
  overrideTenantId?: string;
}) {
  const params = useLocalSearchParams<{ tenantId?: string }>();
  const tenantId = overrideTenantId ?? params.tenantId ?? '';
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [tenant, setTenant] = useState<TenantDetailData | null>(null);
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const canChangeStatus = hasPermission('tenants.status.update');
  const canAddNote = hasPermission('tenants.notes.manage');

  const loadTenant = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getTenant(tenantId);
      setTenant(res.data.tenant);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, tenantId, t]);

  useEffect(() => {
    void loadTenant();
  }, [loadTenant]);

  const handleStatusChange = async (next: TenantStatus) => {
    if (!tenant) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await client.updateTenantStatus(tenant.id, { status: next });
      setFeedbackMsg(t('tenants.statusUpdatedToast'));
      await loadTenant();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    }
  };

  const handleAddNote = async () => {
    if (!tenant || !noteContent.trim()) return;
    setSavingNote(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await client.createTenantNote(tenant.id, { content: noteContent });
      setNoteContent('');
      setFeedbackMsg(t('tenants.notes.savedToast'));
      await loadTenant();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? (
        <MobileErrorState
          title={t('tenants.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadTenant()}
        />
      ) : null}
      {feedbackMsg ? (
        <Text style={{ color: palette.successText, fontWeight: '700', fontSize: 13 }}>
          {feedbackMsg}
        </Text>
      ) : null}

      {!loading && tenant ? (
        <>
          <MobileCard style={styles.card}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: palette.primary }}>
              {tenant.tenantCode} •{' '}
              {t(`tenants.status.${tenant.status}` as Parameters<typeof t>[0])}
            </Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>{tenant.fullName}</Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {tenant.phoneNumber} {tenant.email ? `• ${tenant.email}` : ''}
            </Text>
            <Text style={{ fontSize: 12, color: palette.textMuted }}>
              {tenant.currentAllocation
                ? `${tenant.currentAllocation.propertyName} • ${tenant.currentAllocation.roomNumber}`
                : t('tenants.profile.noAllocation')}
            </Text>

            {canChangeStatus ? (
              <View style={styles.chipRow}>
                {STATUS_OPTIONS.map((opt) => (
                  <MobileButton
                    key={opt}
                    testID={`mobile-tenant-status-${opt}`}
                    label={t(`tenants.status.${opt}` as Parameters<typeof t>[0])}
                    variant={tenant.status === opt ? 'primary' : 'outline'}
                    onPress={() => void handleStatusChange(opt)}
                  />
                ))}
              </View>
            ) : null}
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('tenants.docs.title')} ({tenant.documents.length})
            </Text>
            {tenant.documents.length === 0 ? (
              <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                {t('tenants.docs.empty')}
              </Text>
            ) : (
              tenant.documents.map((doc) => (
                <Text key={doc.id} style={{ fontSize: 13, color: palette.textPrimary }}>
                  {doc.documentLabel} •{' '}
                  {t(`tenants.docs.status.${doc.verificationStatus}` as Parameters<typeof t>[0])}
                </Text>
              ))
            )}
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('tenants.notes.title')} ({tenant.notes.length})
            </Text>
            {canAddNote ? (
              <>
                <MobileInput
                  testID="mobile-tenant-note-input"
                  label={t('tenants.notes.add')}
                  placeholder={t('tenants.notes.placeholder')}
                  value={noteContent}
                  onChangeText={setNoteContent}
                />
                <MobileButton
                  testID="mobile-tenant-note-save"
                  label={t('tenants.notes.add')}
                  disabled={savingNote}
                  onPress={() => void handleAddNote()}
                />
              </>
            ) : null}
            {tenant.notes.map((n) => (
              <Text key={n.id} style={{ fontSize: 13, color: palette.textSecondary }}>
                • {n.content}
              </Text>
            ))}
          </MobileCard>
        </>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function TenantProfileRoute() {
  return <TenantProfileMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
