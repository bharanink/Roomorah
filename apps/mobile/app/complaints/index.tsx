import type { RoomorahApiClient } from '@roomorah/api-client';
import type {
  ComplaintCategory,
  ComplaintData,
  ComplaintPriority,
  ComplaintSummaryData,
} from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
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

const CATEGORIES: readonly ComplaintCategory[] = [
  'water_problems',
  'electricity_problems',
  'wifi_internet',
  'food_quality',
  'room_cleaning',
  'bathroom_plumbing',
  'maintenance',
  'security',
  'other',
];

const PRIORITIES: readonly ComplaintPriority[] = ['low', 'medium', 'high', 'urgent'];

export function ComplaintsMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const canCreate = hasPermission('complaints.create') || hasPermission('complaints.manage');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ComplaintSummaryData | null>(null);
  const [items, setItems] = useState<readonly ComplaintData[]>([]);

  const [category, setCategory] = useState<ComplaintCategory>('water_problems');
  const [priority, setPriority] = useState<ComplaintPriority>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await client.listComplaints({ limit: 25 });
      setSummary(res.data.summary);
      setItems(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints]);

  const handleSubmit = async () => {
    if (title.trim().length < 3 || description.trim().length < 5) {
      setError(t('validation.complaintDescMin'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await client.createComplaint({
        category,
        priority,
        title: title.trim(),
        description: description.trim(),
      });
      setTitle('');
      setDescription('');
      await loadComplaints();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <View style={styles.headerBlock}>
        <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
          {t('complaints.title')}
        </Text>
        <Text style={{ fontSize: 13, color: palette.textSecondary }}>
          {t('complaints.subtitle')}
        </Text>
      </View>
      {summary ? (
        <MobileCard style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: palette.textPrimary }}>
              {t('complaints.kpi.open')}: {summary.openComplaintsCount}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '700', color: palette.textSecondary }}>
              {t('complaints.kpi.resolved')}: {summary.resolvedCount}
            </Text>
          </View>
        </MobileCard>
      ) : null}

      {canCreate ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('complaints.submitTitle')}
          </Text>

          <View style={styles.chipRow}>
            {CATEGORIES.slice(0, 5).map((cat) => (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[
                  styles.chip,
                  {
                    borderColor: category === cat ? palette.primary : palette.border,
                    backgroundColor: category === cat ? palette.primary : palette.surface,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '600',
                    color: category === cat ? palette.primaryText : palette.textPrimary,
                  }}
                >
                  {t(`complaints.category.${cat}`)}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.chipRow}>
            {PRIORITIES.map((pr) => (
              <Pressable
                key={pr}
                onPress={() => setPriority(pr)}
                style={[
                  styles.chip,
                  {
                    borderColor: priority === pr ? palette.primary : palette.border,
                    backgroundColor: priority === pr ? palette.primary : palette.surface,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '600',
                    color: priority === pr ? palette.primaryText : palette.textPrimary,
                  }}
                >
                  {t(`complaints.priority.${pr}`)}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            placeholder={t('complaints.titleLabel')}
            placeholderTextColor={palette.textSecondary}
            value={title}
            onChangeText={setTitle}
            style={[
              styles.input,
              {
                borderColor: palette.border,
                color: palette.textPrimary,
                backgroundColor: palette.canvas,
              },
            ]}
          />
          <TextInput
            placeholder={t('complaints.descriptionLabel')}
            placeholderTextColor={palette.textSecondary}
            value={description}
            onChangeText={setDescription}
            multiline
            style={[
              styles.input,
              styles.multiline,
              {
                borderColor: palette.border,
                color: palette.textPrimary,
                backgroundColor: palette.canvas,
              },
            ]}
          />
          <MobileButton
            testID="mobile-submit-complaint-btn"
            label={t('complaints.submitButton')}
            disabled={submitting}
            onPress={() => void handleSubmit()}
          />
        </MobileCard>
      ) : null}

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {error ? (
        <MobileErrorState
          title={t('complaints.title')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadComplaints()}
        />
      ) : null}

      {!loading &&
        items.map((item) => (
          <MobileCard key={item.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: palette.primary }}>
                {item.complaintCode}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: palette.textSecondary }}>
                {t(`complaints.status.${item.status}`)}
              </Text>
            </View>
            <Text style={{ fontSize: 15, fontWeight: '700', color: palette.textPrimary }}>
              {item.title}
            </Text>
            <Text style={{ fontSize: 12, color: palette.textSecondary }}>
              {t(`complaints.category.${item.category}`)} •{' '}
              {t(`complaints.priority.${item.priority}`)}
            </Text>
            <MobileButton
              testID={`mobile-complaint-open-${item.id}`}
              label={t('rooms.actions.viewDetails')}
              variant="outline"
              onPress={() => router.push(`/complaints/${item.id}`)}
            />
          </MobileCard>
        ))}
    </ResponsiveScreen>
  );
}

export default function ComplaintsRoute() {
  return <ComplaintsMobileScreen />;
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
});
