import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { AccommodationGenderType } from '@roomorah/shared-types';
import { propertySchema } from '@roomorah/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { MobileInput } from '../../src/components/MobileInput';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState } from '../../src/components/StateView';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

const ACCOMMODATION_TYPES: readonly AccommodationGenderType[] = [
  'male',
  'female',
  'co_ed',
  'not_specified',
];

export function NewPropertyMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();

  const [propertyName, setPropertyName] = useState('');
  const [propertyCode, setPropertyCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [accommodationType, setAccommodationType] =
    useState<AccommodationGenderType>('not_specified');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const translateErr = (key?: string) => {
    if (!key) return undefined;
    return key.startsWith('validation.') ? t(key as Parameters<typeof t>[0]) : key;
  };

  const handleCreate = async () => {
    setSubmitError(null);
    const parsed = propertySchema.safeParse({
      propertyName,
      propertyCode,
      propertyType: 'pg_accommodation',
      contactPerson,
      contactPhone,
      addressLine1,
      city,
      district,
      state: stateName,
      postalCode,
      country: 'India',
      accommodationType,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        nextErrors[key] = translateErr(issue.message) ?? issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await client.createProperty(parsed.data);
      router.replace(`/properties/${res.data.property.id}`);
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('properties.add')}</Text>

        {submitError ? (
          <MobileErrorState title={t('properties.add')} description={submitError} />
        ) : null}

        <MobileInput
          testID="mobile-prop-name"
          label={t('properties.name')}
          value={propertyName}
          onChangeText={setPropertyName}
          error={fieldErrors.propertyName}
        />
        <MobileInput
          testID="mobile-prop-code"
          label={t('properties.code')}
          value={propertyCode}
          onChangeText={setPropertyCode}
          autoCapitalize="none"
          error={fieldErrors.propertyCode}
        />

        <Text style={[styles.label, { color: palette.textPrimary }]}>
          {t('properties.accommodationType')}
        </Text>
        <View style={styles.catRow}>
          {ACCOMMODATION_TYPES.map((cat) => (
            <MobileButton
              key={cat}
              label={t(`properties.accommodation.${cat}` as Parameters<typeof t>[0])}
              variant={accommodationType === cat ? 'primary' : 'outline'}
              onPress={() => setAccommodationType(cat)}
            />
          ))}
        </View>

        <MobileInput
          testID="mobile-prop-contact"
          label={t('properties.contactPerson')}
          value={contactPerson}
          onChangeText={setContactPerson}
          error={fieldErrors.contactPerson}
        />
        <MobileInput
          testID="mobile-prop-phone"
          label={t('properties.contactPhone')}
          value={contactPhone}
          onChangeText={setContactPhone}
          keyboardType="phone-pad"
          error={fieldErrors.contactPhone}
        />
        <MobileInput
          testID="mobile-prop-addr1"
          label={t('business.address1')}
          value={addressLine1}
          onChangeText={setAddressLine1}
          error={fieldErrors.addressLine1}
        />
        <MobileInput
          testID="mobile-prop-city"
          label={t('business.city')}
          value={city}
          onChangeText={setCity}
          error={fieldErrors.city}
        />
        <MobileInput
          testID="mobile-prop-district"
          label={t('business.district')}
          value={district}
          onChangeText={setDistrict}
          error={fieldErrors.district}
        />
        <MobileInput
          testID="mobile-prop-state"
          label={t('business.state')}
          value={stateName}
          onChangeText={setStateName}
          error={fieldErrors.state}
        />
        <MobileInput
          testID="mobile-prop-pin"
          label={t('business.postalCode')}
          value={postalCode}
          onChangeText={setPostalCode}
          error={fieldErrors.postalCode}
        />

        <MobileButton
          testID="mobile-prop-save-btn"
          label={submitting ? t('common.loading') : t('properties.save')}
          disabled={submitting}
          onPress={() => void handleCreate()}
        />
      </MobileCard>
    </ResponsiveScreen>
  );
}

export default function NewPropertyRoute() {
  return <NewPropertyMobileScreen />;
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  catRow: {
    gap: spacing.xs,
  },
});
