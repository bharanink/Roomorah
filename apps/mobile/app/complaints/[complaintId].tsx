import type { RoomorahApiClient } from '@roomorah/api-client';
import type { ComplaintDetailData, ComplaintStatus } from '@roomorah/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

const OWNER_STATUSES: readonly ComplaintStatus[] = ['acknowledged', 'in_progress', 'resolved'];

export function ComplaintDetailMobileScreen({
  client = mobileApiClient,
  complaintIdOverride,
}: {
  client?: RoomorahApiClient;
  complaintIdOverride?: string;
}) {
  const params = useLocalSearchParams<{ complaintId?: string }>();
  const complaintId = complaintIdOverride ?? params.complaintId ?? '';
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { user, hasPermission } = useMobileAuth();

  const canManage = hasPermission('complaints.manage');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complaint, setComplaint] = useState<ComplaintDetailData | null>(null);
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('resolved');
  const [ownerResponse, setOwnerResponse] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [commentText, setCommentText] = useState('');

  const loadDetail = useCallback(async () => {
    if (!complaintId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.getComplaint(complaintId);
      setComplaint(res.data.complaint);
      setOwnerResponse(res.data.complaint.ownerResponse ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setLoading(false);
    }
  }, [client, complaintId, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleUpdate = async () => {
    if (!complaint) return;
    setSaving(true);
    try {
      await client.updateComplaint(complaint.id, {
        status: nextStatus,
        ownerResponse: ownerResponse.trim() || null,
      });
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async () => {
    if (!complaint || reopenReason.trim().length < 5) return;
    setSaving(true);
    try {
      await client.reopenComplaint(complaint.id, { reason: reopenReason.trim() });
      setReopenReason('');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddComment = async () => {
    if (!complaint || !commentText.trim()) return;
    setSaving(true);
    try {
      await client.addComplaintComment(complaint.id, { commentText: commentText.trim() });
      setCommentText('');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setSaving(false);
    }
  };

  const canReopen =
    complaint?.status === 'resolved' &&
    (complaint.reportedByUserId === user?.id ||
      hasPermission('complaints.create') ||
      hasPermission('complaints.manage'));

  return (
    <ResponsiveScreen>
      <View style={styles.headerBlock}>
        <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
          {complaint?.complaintCode ?? t('complaints.title')}
        </Text>
        {complaint?.title ? (
          <Text style={{ fontSize: 13, color: palette.textSecondary }}>{complaint.title}</Text>
        ) : null}
      </View>
      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {error ? (
        <MobileErrorState
          title={t('complaints.title')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadDetail()}
        />
      ) : null}

      {complaint ? (
        <>
          <MobileCard style={styles.card}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: palette.textPrimary }}>
              {complaint.title}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '600', color: palette.primary }}>
              {t(`complaints.status.${complaint.status}`)} •{' '}
              {t(`complaints.priority.${complaint.priority}`)}
            </Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {complaint.description}
            </Text>
            {complaint.ownerResponse ? (
              <Text style={{ fontSize: 13, fontWeight: '600', color: palette.textPrimary }}>
                {t('complaints.detail.ownerResponseLabel')}: {complaint.ownerResponse}
              </Text>
            ) : null}
          </MobileCard>

          {canManage ? (
            <MobileCard style={styles.card}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
                {t('complaints.detail.ownerUpdateTitle')}
              </Text>
              <View style={styles.chipRow}>
                {OWNER_STATUSES.map((st) => (
                  <Pressable
                    key={st}
                    onPress={() => setNextStatus(st)}
                    style={[
                      styles.chip,
                      {
                        borderColor: nextStatus === st ? palette.primary : palette.border,
                        backgroundColor: nextStatus === st ? palette.primary : palette.surface,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '600',
                        color: nextStatus === st ? palette.primaryText : palette.textPrimary,
                      }}
                    >
                      {t(`complaints.status.${st}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                placeholder={t('complaints.detail.ownerResponseLabel')}
                placeholderTextColor={palette.textSecondary}
                value={ownerResponse}
                onChangeText={setOwnerResponse}
                style={[
                  styles.input,
                  {
                    borderColor: palette.border,
                    color: palette.textPrimary,
                    backgroundColor: palette.canvas,
                  },
                ]}
              />
              <MobileButton
                testID="mobile-update-complaint-btn"
                label={t('complaints.detail.saveUpdate')}
                disabled={saving}
                onPress={() => void handleUpdate()}
              />
            </MobileCard>
          ) : null}

          {canReopen ? (
            <MobileCard style={styles.card}>
              <TextInput
                placeholder={t('complaints.detail.reopenPlaceholder')}
                placeholderTextColor={palette.textSecondary}
                value={reopenReason}
                onChangeText={setReopenReason}
                style={[
                  styles.input,
                  {
                    borderColor: palette.border,
                    color: palette.textPrimary,
                    backgroundColor: palette.canvas,
                  },
                ]}
              />
              <MobileButton
                testID="mobile-reopen-complaint-btn"
                label={t('complaints.detail.reopenButton')}
                disabled={saving}
                onPress={() => void handleReopen()}
              />
            </MobileCard>
          ) : null}

          <MobileCard style={styles.card}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
              {t('complaints.detail.commentsTitle')} ({complaint.comments.length})
            </Text>
            {complaint.comments.map((c) => (
              <Text key={c.id} style={{ fontSize: 12, color: palette.textSecondary }}>
                {c.authorName}: {c.commentText}
              </Text>
            ))}
            <TextInput
              placeholder={t('complaints.detail.commentPlaceholder')}
              placeholderTextColor={palette.textSecondary}
              value={commentText}
              onChangeText={setCommentText}
              style={[
                styles.input,
                {
                  borderColor: palette.border,
                  color: palette.textPrimary,
                  backgroundColor: palette.canvas,
                },
              ]}
            />
            <MobileButton
              label={t('complaints.detail.postComment')}
              disabled={saving}
              onPress={() => void handleAddComment()}
            />
          </MobileCard>
        </>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function ComplaintDetailRoute() {
  return <ComplaintDetailMobileScreen />;
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: 4,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  card: {
    gap: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
});
