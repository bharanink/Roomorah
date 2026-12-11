import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AuthenticatedLayout } from './components/layout/AuthenticatedLayout';
import { PublicLayout } from './components/layout/PublicLayout';
import { ToastProvider } from './components/ui';
import { AuthProvider } from './contexts/AuthContext';
import { LocaleProvider } from './contexts/LocaleContext';
import { ThemeProvider } from './contexts/ThemeContext';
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
import { DashboardPage } from './pages/workspace/DashboardPage';
import { OrganizationsPage } from './pages/workspace/OrganizationsPage';
import { TeamPage } from './pages/workspace/TeamPage';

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
      <AuthenticatedLayout>
        <Outlet />
      </AuthenticatedLayout>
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
      <Route path={path('/app/organizations')} element={<OrganizationsPage />} />
      <Route
        path={path('/app/team')}
        element={
          <ProtectedRoute requiredPermission="users.view">
            <TeamPage />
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
      {renderLocalizedRoutes('/ta')}
      {renderLocalizedRoutes('/hi')}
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
            <AuthProvider>{children}</AuthProvider>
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
        <AppRoutes />
      </AppProviders>
    </BrowserRouter>
  );
}

export default App;
