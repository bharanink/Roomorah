export type ThemeMode = 'light' | 'dark';

export type SupportedLocale = 'en' | 'ta' | 'hi';

export interface ApiMeta {
  requestId: string;
  timestamp: string;
  version: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
  meta: ApiMeta;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface HealthStatusData {
  status: 'ok';
  service: string;
  environment: string;
  uptimeSeconds: number;
}

export interface ReadinessCheckItem {
  status: 'up' | 'down';
  latencyMs?: number;
  message?: string;
}

export interface ReadinessStatusData {
  status: 'ready' | 'not_ready';
  checks: {
    database: ReadinessCheckItem;
  };
}

export interface VersionInfoData {
  name: string;
  version: string;
  apiPrefix: string;
  nodeVersion: string;
  environment: string;
}

export interface ContactInquiryInput {
  fullName: string;
  email: string;
  phone?: string;
  propertyCount?: string;
  city?: string;
  message: string;
}

export interface ContactInquiryReceipt {
  referenceId: string;
  receivedAt: string;
  status: 'received';
}

// =============================================================================
// Phase 2: Authentication, Multi-Tenancy & RBAC Contracts
// =============================================================================

export type PlatformRole =
  | 'SUPER_ADMIN'
  | 'BUSINESS_OWNER'
  | 'PROPERTY_MANAGER'
  | 'ACCOUNTANT'
  | 'WARDEN'
  | 'RECEPTIONIST'
  | 'MAINTENANCE_STAFF'
  | 'TENANT';

export const ALL_PERMISSION_KEYS = [
  'dashboard.view',
  'organization.view',
  'organization.update',
  'users.view',
  'users.invite',
  'users.manage',
  'properties.view',
  'properties.create',
  'properties.update',
  'rooms.view',
  'rooms.manage',
  'tenants.view',
  'tenants.manage',
  'bookings.view',
  'bookings.manage',
  'rent.view',
  'rent.manage',
  'payments.view',
  'payments.manage',
  'expenses.view',
  'expenses.manage',
  'staff.view',
  'staff.manage',
  'complaints.view',
  'complaints.manage',
  'reports.view',
  'reports.export',
  'settings.view',
  'settings.manage',
] as const;

export type PermissionKey = (typeof ALL_PERMISSION_KEYS)[number];

export type UserStatus = 'active' | 'disabled' | 'suspended';
export type OrganizationBusinessType = 'pg' | 'hostel' | 'coliving' | 'rental';
export type OrganizationStatus = 'active' | 'suspended' | 'archived';
export type MembershipStatus = 'active' | 'invited' | 'disabled';

export interface AuthUserProfile {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  status: UserStatus;
  emailVerifiedAt: string | null;
  preferredLanguage: SupportedLocale;
  preferredTheme: ThemeMode;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  businessType: OrganizationBusinessType;
  ownerId: string;
  status: OrganizationStatus;
  createdAt: string;
  roleName: PlatformRole | string;
  roleDisplayName: string;
  membershipId: string;
}

export interface ActiveWorkspaceContext {
  organization: OrganizationSummary;
  role: {
    id: string;
    name: PlatformRole | string;
    displayName: string;
    isSystemRole: boolean;
  };
  permissions: readonly PermissionKey[];
}

export interface AuthSessionData {
  user: AuthUserProfile;
  organizations: readonly OrganizationSummary[];
  activeWorkspace: ActiveWorkspaceContext | null;
  csrfToken?: string;
  tokens?: {
    accessToken: string;
    refreshToken: string;
    expiresInSeconds: number;
  };
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  phoneNumber?: string;
  organizationName?: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
  confirmPassword: string;
}

export interface VerifyEmailRequest {
  token: string;
}

export interface CreateOrganizationRequest {
  name: string;
  businessType?: OrganizationBusinessType;
}

export interface UpdateOrganizationRequest {
  name?: string;
  businessType?: OrganizationBusinessType;
}

export interface OrganizationMemberItem {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  membershipStatus: MembershipStatus;
  userStatus: UserStatus;
  role: {
    id: string;
    name: string;
    displayName: string;
    isSystemRole: boolean;
  };
  createdAt: string;
}

export interface RoleSummary {
  id: string;
  organizationId: string | null;
  name: string;
  displayName: string;
  description: string | null;
  isSystemRole: boolean;
  permissions: readonly PermissionKey[];
}

export interface PermissionSummary {
  id: string;
  permissionKey: PermissionKey;
  module: string;
  description: string;
}

export interface UpdateMemberRoleRequest {
  roleId: string;
}

export type PublicRouteId =
  | 'home'
  | 'features'
  | 'pg-management'
  | 'pricing'
  | 'about'
  | 'contact'
  | 'help'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'reset-password'
  | 'verify-email'
  | 'privacy-policy'
  | 'terms'
  | 'not-found';
