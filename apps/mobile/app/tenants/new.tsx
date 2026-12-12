import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { PropertyData } from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { MobileInput } from '../../src/components/MobileInput';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

export function NewTenantMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [occupation, setOccupation] = useState('');
  const [organizationOrCollege, setOrganizationOrCollege] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyRelationship, setEmergencyRelationship] = useState('Family');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void client
      .listProperties()
      .then((res) => {
        if (!active) return;
        setProperties(res.data.properties);
        if (res.data.properties[0]) setPropertyId(res.data.properties[0].id);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client]);

  const handleSubmit = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await client.createTenant({
        propertyId: propertyId || null,
        fullName,
        phoneNumber,
        email: email || null,
        occupation: occupation || null,
        organizationOrCollege: organizationOrCollege || null,
        emergencyContacts:
          emergencyName.trim() && emergencyPhone.trim()
            ? [
                {
                  contactName: emergencyName.trim(),
                  relationship: emergencyRelationship.trim() || 'Family',
                  phoneNumber: emergencyPhone.trim(),
                },
              ]
            : [],
      });
      router.replace(`/tenants/${res.data.tenant.id}`);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />
      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? (
        <MobileErrorState title={t('tenants.form.createTitle')} description={errorMsg} />
      ) : null}

      {!loading ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {t('tenants.form.createTitle')}
          </Text>

          {properties.length > 0 ? (
            <View style={styles.chipRow}>
              {properties.map((p) => (
                <MobileButton
                  key={p.id}
                  label={p.propertyName}
                  variant={propertyId === p.id ? 'primary' : 'outline'}
                  onPress={() => setPropertyId(p.id)}
                />
              ))}
            </View>
          ) : null}

          <MobileInput
            testID="mobile-tenant-name-input"
            label={t('tenants.form.fullName')}
            value={fullName}
            onChangeText={setFullName}
          />
          <MobileInput
            testID="mobile-tenant-phone-input"
            label={t('tenants.form.phoneNumber')}
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            keyboardType="phone-pad"
          />
          <MobileInput
            label={t('tenants.form.email')}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <MobileInput
            label={t('tenants.form.occupation')}
            value={occupation}
            onChangeText={setOccupation}
          />
          <MobileInput
            label={t('tenants.form.orgOrCollege')}
            value={organizationOrCollege}
            onChangeText={setOrganizationOrCollege}
          />
          <MobileInput
            label={t('tenants.form.emergencyName')}
            value={emergencyName}
            onChangeText={setEmergencyName}
          />
          <MobileInput
            label={t('tenants.form.relationship')}
            value={emergencyRelationship}
            onChangeText={setEmergencyRelationship}
          />
          <MobileInput
            label={t('tenants.form.phoneNumber')}
            value={emergencyPhone}
            onChangeText={setEmergencyPhone}
            keyboardType="phone-pad"
          />

          <MobileButton
            testID="mobile-tenant-submit-btn"
            label={t('common.save')}
            disabled={saving}
            onPress={() => void handleSubmit()}
          />
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function NewTenantRoute() {
  return <NewTenantMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
