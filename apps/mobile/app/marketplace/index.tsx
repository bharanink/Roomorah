import type { RoomorahApiClient } from '@roomorah/api-client';
import type { PgMarketplaceType, PublicPgListingCardData } from '@roomorah/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

const PG_TYPES: Array<{
  value: '' | PgMarketplaceType;
  key: 'allTypes' | 'boys' | 'girls' | 'co_living';
}> = [
  { value: '', key: 'allTypes' },
  { value: 'boys', key: 'boys' },
  { value: 'girls', key: 'girls' },
  { value: 'co_living', key: 'co_living' },
];

export function MarketplaceMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const { palette } = useMobileTheme();
  const { t, locale, formatCurrency } = useMobileLocale();

  const [queryText, setQueryText] = useState('');
  const [pgType, setPgType] = useState<'' | PgMarketplaceType>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<readonly PublicPgListingCardData[]>([]);

  // Quick Enquiry Drawer State
  const [enquirePg, setEnquirePg] = useState<PublicPgListingCardData | null>(null);
  const [visitorName, setVisitorName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptCode, setReceiptCode] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await client.searchMarketplaceListings({
        q: queryText.trim() || undefined,
        pgType: pgType || undefined,
        limit: 20,
      });
      setItems(Array.isArray(res?.data?.items) ? res.data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.retry'));
    } finally {
      setLoading(false);
    }
  }, [client, pgType, queryText, t]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  const handleSubmitEnquiry = async () => {
    if (!enquirePg || visitorName.trim().length < 2 || message.trim().length < 5) {
      setError(t('validation.enquiryMessageMin'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await client.submitPublicEnquiry(enquirePg.id, {
        visitorName: visitorName.trim(),
        visitorEmail: visitorEmail.trim(),
        visitorPhone: visitorPhone.trim(),
        message: message.trim(),
        sourceLocale: locale,
      });
      setReceiptCode(res.data.enquiryCode);
      setEnquirePg(null);
      setMessage('');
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
          {t('marketplace.title')}
        </Text>
        <Text style={{ fontSize: 13, color: palette.textSecondary }}>
          {t('marketplace.subtitle')}
        </Text>
      </View>

      <MobileCard style={styles.card}>
        <TextInput
          testID="mobile-marketplace-search-input"
          placeholder={t('marketplace.searchPlaceholder')}
          placeholderTextColor={palette.textSecondary}
          value={queryText}
          onChangeText={setQueryText}
          style={[
            styles.input,
            {
              borderColor: palette.border,
              color: palette.textPrimary,
              backgroundColor: palette.canvas,
            },
          ]}
        />
        <View style={styles.chipRow}>
          {PG_TYPES.map((item) => {
            const active = pgType === item.value;
            return (
              <Pressable
                key={item.key}
                testID={`mobile-pg-type-${item.key}`}
                onPress={() => setPgType(item.value)}
                style={[
                  styles.chip,
                  {
                    borderColor: active ? palette.primary : palette.border,
                    backgroundColor: active ? palette.primary : palette.surface,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: active ? palette.primaryText : palette.textPrimary,
                  }}
                >
                  {t(`marketplace.filters.${item.key}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <MobileButton
          testID="mobile-marketplace-search-btn"
          label={t('marketplace.searchBtn')}
          onPress={() => void loadListings()}
        />
      </MobileCard>

      {receiptCode ? (
        <MobileCard style={styles.card}>
          <Text
            testID="mobile-enquiry-receipt"
            style={{ fontSize: 14, fontWeight: '700', color: palette.successText }}
          >
            {t('marketplace.detail.enquirySuccess', { code: receiptCode })}
          </Text>
        </MobileCard>
      ) : null}

      {enquirePg ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('marketplace.detail.enquiryTitle')}: {enquirePg.title}
          </Text>
          <TextInput
            testID="mobile-enq-name"
            placeholder={t('enquiries.form.name')}
            placeholderTextColor={palette.textSecondary}
            value={visitorName}
            onChangeText={setVisitorName}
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
            testID="mobile-enq-email"
            placeholder={t('enquiries.form.email')}
            placeholderTextColor={palette.textSecondary}
            value={visitorEmail}
            onChangeText={setVisitorEmail}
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
            testID="mobile-enq-phone"
            placeholder={t('enquiries.form.phone')}
            placeholderTextColor={palette.textSecondary}
            value={visitorPhone}
            onChangeText={setVisitorPhone}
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
            testID="mobile-enq-message"
            placeholder={t('enquiries.form.message')}
            placeholderTextColor={palette.textSecondary}
            value={message}
            onChangeText={setMessage}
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
          <View style={styles.chipRow}>
            <MobileButton
              testID="mobile-submit-enq-btn"
              label={t('enquiries.form.submit')}
              disabled={submitting}
              onPress={() => void handleSubmitEnquiry()}
            />
            <MobileButton
              label={t('common.cancel')}
              variant="outline"
              onPress={() => setEnquirePg(null)}
            />
          </View>
        </MobileCard>
      ) : null}

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {error ? (
        <MobileErrorState
          title={t('marketplace.title')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadListings()}
        />
      ) : null}

      {!loading && items.length === 0 ? (
        <MobileCard style={styles.card}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
            {t('marketplace.emptyTitle')}
          </Text>
          <Text style={{ fontSize: 12, color: palette.textSecondary }}>
            {t('marketplace.emptyDesc')}
          </Text>
        </MobileCard>
      ) : null}

      {!loading &&
        items.map((pg) => (
          <MobileCard key={pg.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: palette.primary }}>
                {t(`marketplace.filters.${pg.pgType}`)}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: palette.successText }}>
                {pg.availableBeds > 0
                  ? t('marketplace.card.bedsAvailable', { count: pg.availableBeds })
                  : t('marketplace.card.noBeds')}
              </Text>
            </View>
            <Text style={{ fontSize: 16, fontWeight: '800', color: palette.textPrimary }}>
              {pg.title}
            </Text>
            <Text style={{ fontSize: 12, color: palette.textSecondary }}>
              {pg.locality}, {pg.city} - {pg.pincode}
            </Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: palette.textPrimary }}>
              {formatCurrency(pg.monthlyRentMin)} {t('marketplace.card.perMonth')}
            </Text>
            <MobileButton
              testID={`mobile-enquire-${pg.listingSlug}`}
              label={t('marketplace.card.enquireNow')}
              variant="outline"
              onPress={() => {
                setReceiptCode(null);
                setEnquirePg(pg);
              }}
            />
          </MobileCard>
        ))}
    </ResponsiveScreen>
  );
}

export default function MarketplaceRoute() {
  return <MarketplaceMobileScreen />;
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: 4,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  card: {
    gap: spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
