import { ALL_SUPPORTED_LOCALES } from '@roomorah/shared-types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AuthenticatedLayout } from './components/layout/AuthenticatedLayout';
import { PublicLayout } from './components/layout/PublicLayout';
import { BackendWakeBanner } from './components/layout/BackendWakeBanner';
import { AppErrorBoundary, ToastProvider } from './components/ui';
import { AuthProvider } from './contexts/AuthContext';
import { LocaleProvider } from './contexts/LocaleContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { WorkspaceFilterProvider } from './contexts/WorkspaceFilterContext';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PgManagementPage } from './pages/PgManagementPage';
import { PricingPage } from './pages/PricingPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { TermsPage } from './pages/TermsPage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { AccountSettingsPage } from './pages/workspace/AccountSettingsPage';
import { AllocationDetailPage } from './pages/workspace/AllocationDetailPage';
import { AllocationsHubPage } from './pages/workspace/AllocationsHubPage';
import { AllocationWizardPage } from './pages/workspace/AllocationWizardPage';
import { BillingConfigPage } from './pages/workspace/BillingConfigPage';
import { BillingHubPage } from './pages/workspace/BillingHubPage';
import { BusinessProfilePage } from './pages/workspace/BusinessProfilePage';
import { ChargesUtilitiesPage } from './pages/workspace/ChargesUtilitiesPage';
import { ComplaintDetailPage } from './pages/workspace/ComplaintDetailPage';
import { ComplaintsHubPage } from './pages/workspace/ComplaintsHubPage';
import { DashboardPage } from './pages/workspace/DashboardPage';
import { MarketplaceAdminPage } from './pages/workspace/MarketplaceAdminPage';
import { OwnerEnquiriesPage } from './pages/workspace/OwnerEnquiriesPage';
import { OwnerMarketplacePage } from './pages/workspace/OwnerMarketplacePage';
import { ForPgOwnersPage } from './pages/marketplace/ForPgOwnersPage';
import { ForTenantsPage } from './pages/marketplace/ForTenantsPage';
import { MarketplaceSearchPage } from './pages/marketplace/MarketplaceSearchPage';
import { PgListingDetailPage } from './pages/marketplace/PgListingDetailPage';
import { ExpenseDetailPage } from './pages/workspace/ExpenseDetailPage';
import { ExpensesHubPage } from './pages/workspace/ExpensesHubPage';
import { InvoiceDetailPage } from './pages/workspace/InvoiceDetailPage';
import { OnboardingWizardPage } from './pages/workspace/OnboardingWizardPage';
import { OrganizationsPage } from './pages/workspace/OrganizationsPage';
import { OwnerSubscriptionPage } from './pages/workspace/OwnerSubscriptionPage';
import { PaymentDetailPage } from './pages/workspace/PaymentDetailPage';
import { PaymentsHubPage } from './pages/workspace/PaymentsHubPage';
import { PreferencesPage } from './pages/workspace/PreferencesPage';
import { PricingManagementPage } from './pages/workspace/PricingManagementPage';
import { PropertiesListPage } from './pages/workspace/PropertiesListPage';
import { PropertyDetailsPage } from './pages/workspace/PropertyDetailsPage';
import { PropertyFormPage } from './pages/workspace/PropertyFormPage';
import { PropertySettingsPage } from './pages/workspace/PropertySettingsPage';
import { QuickSetupPage } from './pages/workspace/QuickSetupPage';
import { ReportsHubPage } from './pages/workspace/ReportsHubPage';
import { RoomDetailsPage } from './pages/workspace/RoomDetailsPage';
import { RoomFormPage } from './pages/workspace/RoomFormPage';
import { RoomsOverviewPage } from './pages/workspace/RoomsOverviewPage';
import { StaffHubPage } from './pages/workspace/StaffHubPage';
import { StaffProfilePage } from './pages/workspace/StaffProfilePage';
import { StructuresManagementPage } from './pages/workspace/StructuresManagementPage';
import { SuperAdminSubscriptionsPage } from './pages/workspace/SuperAdminSubscriptionsPage';
import { TeamPage } from './pages/workspace/TeamPage';
import { TenantFormPage } from './pages/workspace/TenantFormPage';
import { TenantProfilePage } from './pages/workspace/TenantProfilePage';
import { TenantsDirectoryPage } from './pages/workspace/TenantsDirectoryPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PublicOutlet() {
  return (
    <PublicLayout>
      <Outlet />
    </PublicLayout>
  );
}

function AuthenticatedOutlet() {
  return (
    <ProtectedRoute>
      <WorkspaceFilterProvider>
        <AuthenticatedLayout>
          <Outlet />
        </AuthenticatedLayout>
      </WorkspaceFilterProvider>
    </ProtectedRoute>
  );
}

function renderLocalizedRoutes(prefix = '') {
  const path = (segment: string) => {
    if (!prefix) return segment;
    return segment === '/' ? prefix : `${prefix}${segment}`;
  };

  return [
    <Route key={`${prefix}-public`} element={<PublicOutlet />}>
      <Route path={path('/')} element={<HomePage />} />
      <Route path={path('/pgs')} element={<MarketplaceSearchPage />} />
      <Route path={path('/pgs/in/:stateSlug/:citySlug')} element={<MarketplaceSearchPage />} />
      <Route
        path={path('/pgs/in/:stateSlug/:citySlug/:localitySlug')}
        element={<MarketplaceSearchPage />}
      />
      <Route
        path={path('/pg/:stateSlug/:citySlug/:localitySlug/:listingSlug')}
        element={<PgListingDetailPage />}
      />
      <Route path={path('/for-pg-owners')} element={<ForPgOwnersPage />} />
      <Route path={path('/for-tenants')} element={<ForTenantsPage />} />
      <Route path={path('/features')} element={<FeaturesPage />} />
      <Route path={path('/pg-management')} element={<PgManagementPage />} />
      <Route path={path('/pricing')} element={<PricingPage />} />
      <Route path={path('/about')} element={<AboutPage />} />
      <Route path={path('/contact')} element={<ContactPage />} />
      <Route path={path('/help')} element={<HelpPage />} />
      <Route path={path('/login')} element={<LoginPage />} />
      <Route path={path('/register')} element={<RegisterPage />} />
      <Route path={path('/forgot-password')} element={<ForgotPasswordPage />} />
      <Route path={path('/reset-password')} element={<ResetPasswordPage />} />
      <Route path={path('/verify-email')} element={<VerifyEmailPage />} />
      <Route path={path('/unauthorized')} element={<UnauthorizedPage />} />
      <Route path={path('/privacy-policy')} element={<PrivacyPolicyPage />} />
      <Route path={path('/terms')} element={<TermsPage />} />
    </Route>,
    <Route key={`${prefix}-app`} element={<AuthenticatedOutlet />}>
      <Route path={path('/app')} element={<DashboardPage />} />
      <Route
        path={path('/app/onboarding')}
        element={
          <ProtectedRoute requiredPermission="onboarding.view">
            <OnboardingWizardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/business-profile')}
        element={
          <ProtectedRoute requiredPermission="business_profile.view">
            <BusinessProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/properties')}
        element={
          <ProtectedRoute requiredPermission="properties.view">
            <PropertiesListPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/properties/new')}
        element={
          <ProtectedRoute requiredPermission="properties.create">
            <PropertyFormPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/properties/:propertyId')}
        element={
          <ProtectedRoute requiredPermission="properties.view">
            <PropertyDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/properties/:propertyId/edit')}
        element={
          <ProtectedRoute requiredPermission="properties.update">
            <PropertyFormPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/properties/:propertyId/settings')}
        element={
          <ProtectedRoute requiredPermission="property_settings.view">
            <PropertySettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/rooms')}
        element={
          <ProtectedRoute requiredPermission="rooms.view">
            <RoomsOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/rooms/structures')}
        element={
          <ProtectedRoute requiredPermission="buildings.view">
            <StructuresManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/rooms/pricing')}
        element={
          <ProtectedRoute requiredPermission="rooms.view">
            <PricingManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/rooms/new')}
        element={
          <ProtectedRoute requiredPermission="rooms.create">
            <RoomFormPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/rooms/:roomId')}
        element={
          <ProtectedRoute requiredPermission="rooms.view">
            <RoomDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/rooms/:roomId/edit')}
        element={
          <ProtectedRoute requiredPermission="rooms.update">
            <RoomFormPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/tenants')}
        element={
          <ProtectedRoute requiredPermission="tenants.view">
            <TenantsDirectoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/tenants/new')}
        element={
          <ProtectedRoute requiredPermission="tenants.create">
            <TenantFormPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/tenants/:tenantId')}
        element={
          <ProtectedRoute requiredPermission="tenants.view">
            <TenantProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/tenants/:tenantId/edit')}
        element={
          <ProtectedRoute requiredPermission="tenants.update">
            <TenantFormPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/allocations')}
        element={
          <ProtectedRoute requiredPermission="allocations.view">
            <AllocationsHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/allocations/calendar')}
        element={
          <ProtectedRoute requiredPermission="allocations.view">
            <AllocationsHubPage initialTab="calendar" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/allocations/new')}
        element={
          <ProtectedRoute requiredPermission="allocations.create">
            <AllocationWizardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/allocations/:allocationId')}
        element={
          <ProtectedRoute requiredPermission="allocations.view">
            <AllocationDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/billing')}
        element={
          <ProtectedRoute requiredPermission="billing.view">
            <BillingHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/billing/invoices/:invoiceId')}
        element={
          <ProtectedRoute requiredPermission="billing.view">
            <InvoiceDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/billing/charges')}
        element={
          <ProtectedRoute requiredPermission="billing.view">
            <ChargesUtilitiesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/billing/config')}
        element={
          <ProtectedRoute requiredPermission="billing.view">
            <BillingConfigPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments')}
        element={
          <ProtectedRoute requiredPermission="payments.view">
            <PaymentsHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments/collect')}
        element={
          <ProtectedRoute requiredPermission="payments.collect">
            <PaymentsHubPage initialTab="collect" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments/receipts')}
        element={
          <ProtectedRoute requiredPermission="payments.receipts.view">
            <PaymentsHubPage initialTab="receipts" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments/refunds')}
        element={
          <ProtectedRoute requiredPermission="payments.view">
            <PaymentsHubPage initialTab="refunds" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments/reconciliation')}
        element={
          <ProtectedRoute requiredPermission="payments.reconcile">
            <PaymentsHubPage initialTab="reconciliation" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments/reminders')}
        element={
          <ProtectedRoute requiredPermission="payment_reminders.manage">
            <PaymentsHubPage initialTab="reminders" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/payments/:paymentId')}
        element={
          <ProtectedRoute requiredPermission="payments.view">
            <PaymentDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/expenses')}
        element={
          <ProtectedRoute requiredPermission="expenses.view">
            <ExpensesHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/expenses/add')}
        element={
          <ProtectedRoute requiredPermission="expenses.create">
            <ExpensesHubPage initialTab="add" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/expenses/vendors')}
        element={
          <ProtectedRoute requiredPermission="expenses.view">
            <ExpensesHubPage initialTab="vendors" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/expenses/maintenance')}
        element={
          <ProtectedRoute requiredPermission="maintenance.manage">
            <ExpensesHubPage initialTab="maintenance" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/expenses/reports')}
        element={
          <ProtectedRoute requiredPermission="accounting.reports.view">
            <ExpensesHubPage initialTab="reports" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/expenses/:expenseId')}
        element={
          <ProtectedRoute requiredPermission="expenses.view">
            <ExpenseDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff')}
        element={
          <ProtectedRoute requiredPermission="staff.view">
            <StaffHubPage initialTab="dashboard" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/directory')}
        element={
          <ProtectedRoute requiredPermission="staff.view">
            <StaffHubPage initialTab="directory" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/attendance')}
        element={
          <ProtectedRoute requiredPermission="staff.attendance.view">
            <StaffHubPage initialTab="attendance" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/shifts')}
        element={
          <ProtectedRoute requiredPermission="staff.shifts.view">
            <StaffHubPage initialTab="shifts" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/leaves')}
        element={
          <ProtectedRoute requiredPermission="staff.leave.view">
            <StaffHubPage initialTab="leaves" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/salary-structures')}
        element={
          <ProtectedRoute requiredPermission="staff.payroll.view">
            <StaffHubPage initialTab="salaryStructures" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/payroll')}
        element={
          <ProtectedRoute requiredPermission="staff.payroll.view">
            <StaffHubPage initialTab="payroll" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/payments')}
        element={
          <ProtectedRoute requiredPermission="staff.payroll.view">
            <StaffHubPage initialTab="payments" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/documents')}
        element={
          <ProtectedRoute requiredPermission="staff.view">
            <StaffHubPage initialTab="documents" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/roles')}
        element={
          <ProtectedRoute requiredPermission="staff.view">
            <StaffHubPage initialTab="roles" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/staff/:staffId')}
        element={
          <ProtectedRoute requiredPermission="staff.view">
            <StaffProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="overview" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/revenue')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="revenue" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/payments')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="payments" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/occupancy')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="occupancy" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/expenses')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="expenses" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/financial')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="financial" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/tenants')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="tenants" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/reports/staff')}
        element={
          <ProtectedRoute requiredPermission="reports.view">
            <ReportsHubPage initialTab="staff" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/preferences')}
        element={
          <ProtectedRoute requiredPermission="organization_preferences.view">
            <PreferencesPage />
          </ProtectedRoute>
        }
      />
      <Route path={path('/app/organizations')} element={<OrganizationsPage />} />
      <Route
        path={path('/app/team')}
        element={
          <ProtectedRoute requiredPermission="users.view">
            <TeamPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/complaints')}
        element={
          <ProtectedRoute requiredPermission="complaints.view">
            <ComplaintsHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/complaints/:complaintId')}
        element={
          <ProtectedRoute requiredPermission="complaints.view">
            <ComplaintDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/quick-setup')}
        element={
          <ProtectedRoute requiredPermission="onboarding.view">
            <QuickSetupPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/marketplace')}
        element={
          <ProtectedRoute requiredPermission="marketplace.view">
            <OwnerMarketplacePage initialTab="listings" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/marketplace/referrals')}
        element={
          <ProtectedRoute requiredPermission="referrals.manage">
            <OwnerMarketplacePage initialTab="referrals" />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/marketplace/enquiries')}
        element={
          <ProtectedRoute requiredPermission="enquiries.view">
            <OwnerEnquiriesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/marketplace/admin')}
        element={
          <ProtectedRoute requiredPermission="marketplace.admin">
            <MarketplaceAdminPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/subscription')}
        element={
          <ProtectedRoute requiredPermission="subscriptions.view">
            <OwnerSubscriptionPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={path('/app/admin/subscriptions')}
        element={
          <ProtectedRoute requiredPermission="subscriptions.admin">
            <SuperAdminSubscriptionsPage />
          </ProtectedRoute>
        }
      />
      <Route path={path('/app/settings')} element={<AccountSettingsPage />} />
    </Route>,
  ];
}

export function AppRoutes() {
  return (
    <Routes>
      {renderLocalizedRoutes('')}
      {ALL_SUPPORTED_LOCALES.filter((code) => code !== 'en').map((code) =>
        renderLocalizedRoutes(`/${code}`),
      )}
      <Route path="/en" element={<Navigate to="/" replace />} />
      <Route path="/en/*" element={<Navigate to="/" replace />} />
      <Route
        path="*"
        element={
          <PublicLayout>
            <NotFoundPage />
          </PublicLayout>
        }
      />
    </Routes>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <LocaleProvider>
            <AuthProvider>
              {children}
              <BackendWakeBanner />
            </AuthProvider>
          </LocaleProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppProviders>
        <AppErrorBoundary homeHref="/">
          <AppRoutes />
        </AppErrorBoundary>
      </AppProviders>
    </BrowserRouter>
  );
}

export default App;
