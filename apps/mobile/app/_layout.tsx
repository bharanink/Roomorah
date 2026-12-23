import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { MobileAuthProvider } from '../src/contexts/MobileAuthContext';
import { MobileLocaleProvider, useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { MobileThemeProvider, useMobileTheme } from '../src/contexts/MobileThemeContext';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { palette, theme } = useMobileTheme();
  const { t } = useMobileLocale();

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.textPrimary,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: palette.canvas },
        }}
      >
        <Stack.Screen name="index" options={{ title: t('brand.name'), headerShown: false }} />
        <Stack.Screen name="home" options={{ title: t('mobile.home.title') }} />
        <Stack.Screen name="onboarding" options={{ title: t('onboarding.title') }} />
        <Stack.Screen name="business-profile" options={{ title: t('business.title') }} />
        <Stack.Screen name="properties/index" options={{ title: t('properties.title') }} />
        <Stack.Screen name="properties/new" options={{ title: t('properties.add') }} />
        <Stack.Screen name="properties/[propertyId]" options={{ title: t('properties.details') }} />
        <Stack.Screen
          name="properties/[propertyId]/settings"
          options={{ title: t('propSettings.title') }}
        />
        <Stack.Screen name="rooms/index" options={{ title: t('rooms.title') }} />
        <Stack.Screen name="rooms/structures" options={{ title: t('buildings.title') }} />
        <Stack.Screen name="rooms/new" options={{ title: t('rooms.form.createTitle') }} />
        <Stack.Screen name="rooms/[roomId]" options={{ title: t('rooms.details.overview') }} />
        <Stack.Screen name="tenants/index" options={{ title: t('tenants.title') }} />
        <Stack.Screen name="tenants/new" options={{ title: t('tenants.form.createTitle') }} />
        <Stack.Screen
          name="tenants/[tenantId]"
          options={{ title: t('tenants.actions.viewProfile') }}
        />
        <Stack.Screen name="allocations/index" options={{ title: t('allocations.title') }} />
        <Stack.Screen name="allocations/new" options={{ title: t('allocations.wizard.title') }} />
        <Stack.Screen
          name="allocations/[allocationId]"
          options={{ title: t('allocations.actions.viewDetails') }}
        />
        <Stack.Screen name="billing/index" options={{ title: t('billing.title') }} />
        <Stack.Screen
          name="billing/[invoiceId]"
          options={{ title: t('billing.invoices.number') }}
        />
        <Stack.Screen name="payments/index" options={{ title: t('payments.title') }} />
        <Stack.Screen name="payments/[paymentId]" options={{ title: t('payments.detail.title') }} />
        <Stack.Screen name="expenses/index" options={{ title: t('expenses.title') }} />
        <Stack.Screen name="expenses/[expenseId]" options={{ title: t('expenses.nav.list') }} />
        <Stack.Screen name="staff/index" options={{ title: t('staff.title') }} />
        <Stack.Screen name="staff/[staffId]" options={{ title: t('staff.nav.directory') }} />
        <Stack.Screen name="reports/index" options={{ title: t('reports.title') }} />
        <Stack.Screen name="complaints/index" options={{ title: t('complaints.title') }} />
        <Stack.Screen name="complaints/[complaintId]" options={{ title: t('complaints.title') }} />
        <Stack.Screen name="marketplace/index" options={{ title: t('nav.findPg') }} />
        <Stack.Screen name="subscription/index" options={{ title: t('subscriptions.title') }} />
        <Stack.Screen name="login" options={{ title: t('nav.login') }} />
        <Stack.Screen name="register" options={{ title: t('nav.register') }} />
        <Stack.Screen name="forgot-password" options={{ title: t('auth.forgot.title') }} />
        <Stack.Screen name="reset-password" options={{ title: t('auth.reset.title') }} />
        <Stack.Screen name="verify-email" options={{ title: t('auth.verify.title') }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <MobileThemeProvider>
      <MobileLocaleProvider>
        <MobileAuthProvider>
          <RootNavigator />
        </MobileAuthProvider>
      </MobileLocaleProvider>
    </MobileThemeProvider>
  );
}
