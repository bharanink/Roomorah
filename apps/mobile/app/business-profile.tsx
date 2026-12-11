import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { BusinessProfileData } from '@roomorah/shared-types';
import { businessProfileSchema } from '@roomorah/validation';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { MobileInput } from '../src/components/MobileInput';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen } from '../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../src/components/StateView';
import { useMobileAuth } from '../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../src/lib/api';
import { spacing } from '../src/theme/tokens';

export function BusinessProfileMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const canEdit = hasPermission('business_profile.manage');

  const [existing, setExisting] = useState<BusinessProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [businessName, setBusinessName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [primaryContactName, setPrimaryContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getBusinessProfile();
      const profile = res.data.businessProfile;
      setExisting(profile);
      if (profile) {
        setBusinessName(profile.businessName);
        setDisplayName(profile.displayName);
        setPrimaryContactName(profile.primaryContactName);
        setContactEmail(profile.contactEmail);
        setContactPhone(profile.contactPhone);
        setAddressLine1(profile.addressLine1);
        setCity(profile.city);
        setDistrict(profile.district);
        setStateName(profile.state);
        setPostalCode(profile.postalCode);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const translateErr = (key?: string) => {
    if (!key) return undefined;
    return key.startsWith('validation.') ? t(key as Parameters<typeof t>[0]) : key;
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setStatusMessage(null);
    const parsed = businessProfileSchema.safeParse({
      businessName,
      displayName,
      businessType: 'pg_accommodation',
      primaryContactName,
      contactEmail,
      contactPhone,
      addressLine1,
      city,
      district,
      state: stateName,
      postalCode,
      country: 'India',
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
    setSaving(true);
    try {
      const res = existing
        ? await client.updateBusinessProfile(parsed.data)
        : await client.createBusinessProfile(parsed.data);
      setExisting(res.data.businessProfile);
      setStatusMessage(t('business.savedToast'));
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}

      {!loading && errorMsg ? (
        <MobileErrorState title={t('business.title')} description={errorMsg} />
      ) : null}

      {!loading ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>{t('business.title')}</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t('business.subtitle')}
          </Text>

          {statusMessage ? (
            <Text style={{ fontSize: 13, fontWeight: '700', color: palette.successText }}>
              {statusMessage}
            </Text>
          ) : null}

          <MobileInput
            testID="mobile-biz-name"
            label={t('business.name')}
            value={businessName}
            onChangeText={setBusinessName}
            error={fieldErrors.businessName}
          />
          <MobileInput
            testID="mobile-biz-display"
            label={t('business.displayName')}
            value={displayName}
            onChangeText={setDisplayName}
            error={fieldErrors.displayName}
          />
          <MobileInput
            testID="mobile-biz-contact-name"
            label={t('business.primaryContact')}
            value={primaryContactName}
            onChangeText={setPrimaryContactName}
            error={fieldErrors.primaryContactName}
          />
          <MobileInput
            testID="mobile-biz-email"
            label={t('business.contactEmail')}
            value={contactEmail}
            onChangeText={setContactEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            error={fieldErrors.contactEmail}
          />
          <MobileInput
            testID="mobile-biz-phone"
            label={t('business.contactPhone')}
            value={contactPhone}
            onChangeText={setContactPhone}
            keyboardType="phone-pad"
            error={fieldErrors.contactPhone}
          />
          <MobileInput
            testID="mobile-biz-addr1"
            label={t('business.address1')}
            value={addressLine1}
            onChangeText={setAddressLine1}
            error={fieldErrors.addressLine1}
          />
          <MobileInput
            testID="mobile-biz-city"
            label={t('business.city')}
            value={city}
            onChangeText={setCity}
            error={fieldErrors.city}
          />
          <MobileInput
            testID="mobile-biz-district"
            label={t('business.district')}
            value={district}
            onChangeText={setDistrict}
            error={fieldErrors.district}
          />
          <MobileInput
            testID="mobile-biz-state"
            label={t('business.state')}
            value={stateName}
            onChangeText={setStateName}
            error={fieldErrors.state}
          />
          <MobileInput
            testID="mobile-biz-pin"
            label={t('business.postalCode')}
            value={postalCode}
            onChangeText={setPostalCode}
            error={fieldErrors.postalCode}
          />

          {canEdit ? (
            <MobileButton
              testID="mobile-biz-save-btn"
              label={saving ? t('common.loading') : t('business.save')}
              disabled={saving}
              onPress={() => void handleSave()}
            />
          ) : null}
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function BusinessProfileRoute() {
  return <BusinessProfileMobileScreen />;
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
});
