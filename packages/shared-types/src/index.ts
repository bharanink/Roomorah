export type ThemeMode = 'light' | 'dark';

export const ALL_SUPPORTED_LOCALES = [
  'en',
  'ta',
  'hi',
  'te',
  'kn',
  'ml',
  'bn',
  'mr',
  'gu',
  'pa',
  'ur',
  'or',
  'as',
  'es',
  'fr',
  'de',
  'pt',
  'ar',
  'zh',
  'ja',
] as const;

export type SupportedLocale = (typeof ALL_SUPPORTED_LOCALES)[number];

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
  timestamp?: string;
  memoryRssMb?: number;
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
    migrations?: ReadinessCheckItem & {
      appliedCount?: number;
      latestVersion?: string | null;
    };
  };
  runtime?: {
    service: string;
    environment: string;
    version: string;
    uptimeSeconds: number;
    memoryRssMb: number;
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
  'business_profile.view',
  'business_profile.manage',
  'properties.view',
  'properties.create',
  'properties.update',
  'properties.deactivate',
  'property_settings.view',
  'property_settings.manage',
  'organization_preferences.view',
  'organization_preferences.manage',
  'onboarding.view',
  'onboarding.manage',
  'owner_dashboard.view',
  'buildings.view',
  'buildings.manage',
  'rooms.view',
  'rooms.create',
  'rooms.update',
  'rooms.archive',
  'rooms.manage',
  'beds.manage',
  'pricing.manage',
  'occupancy.view',
  'tenants.view',
  'tenants.create',
  'tenants.update',
  'tenants.archive',
  'tenants.status.update',
  'tenants.documents.view',
  'tenants.documents.manage',
  'tenants.notes.manage',
  'tenants.export',
  'tenants.manage',
  'allocations.view',
  'allocations.create',
  'allocations.update',
  'allocations.cancel',
  'allocations.checkin',
  'allocations.checkout',
  'allocations.transfer',
  'reservations.manage',
  'allocations.history.view',
  'billing.view',
  'billing.settings.manage',
  'billing.generate',
  'billing.invoice.issue',
  'billing.invoice.cancel',
  'billing.adjust',
  'billing.charges.manage',
  'billing.discounts.manage',
  'billing.latefees.manage',
  'billing.reports.export',
  'bookings.view',
  'bookings.manage',
  'rent.view',
  'rent.manage',
  'payments.view',
  'payments.manage',
  'payments.collect',
  'payments.record_offline',
  'payments.reverse',
  'payments.refund',
  'payments.reconcile',
  'payments.receipts.view',
  'payments.reports.view',
  'payments.reports.export',
  'payment_reminders.manage',
  'expenses.view',
  'expenses.manage',
  'expenses.create',
  'expenses.update',
  'expenses.archive',
  'expenses.approve',
  'expenses.reject',
  'expenses.mark_paid',
  'expenses.categories.manage',
  'vendors.manage',
  'vendors.payment_details.view',
  'recurring_expenses.manage',
  'maintenance.manage',
  'salary_expenses.view',
  'salary_expenses.manage',
  'accounting.reports.view',
  'accounting.reports.export',
  'staff.view',
  'staff.manage',
  'staff.create',
  'staff.update',
  'staff.status.update',
  'staff.roles.manage',
  'staff.attendance.view',
  'staff.attendance.manage',
  'staff.shifts.view',
  'staff.shifts.manage',
  'staff.leave.view',
  'staff.leave.request',
  'staff.leave.approve',
  'staff.payroll.view',
  'staff.payroll.manage',
  'staff.documents.manage',
  'complaints.view',
  'complaints.create',
  'complaints.manage',
  'marketplace.view',
  'marketplace.manage',
  'enquiries.view',
  'enquiries.manage',
  'reviews.create',
  'referrals.manage',
  'marketplace.admin',
  'subscriptions.view',
  'subscriptions.manage',
  'subscriptions.admin',
  'reports.view',
  'reports.export',
  'reports.financial.view',
  'reports.occupancy.view',
  'reports.tenants.view',
  'reports.staff.view',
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

// =============================================================================
// Phase 3: Business Profile, Properties, Preferences & Onboarding Contracts
// =============================================================================

export type BusinessPropertyType =
  'pg_accommodation' | 'hostel' | 'coliving' | 'rental_property' | 'service_apartment';

export type AccommodationGenderType = 'male' | 'female' | 'co_ed' | 'not_specified';
export type PropertyStatus = 'active' | 'inactive' | 'under_maintenance';
export type FoodAvailability = 'available' | 'not_available' | 'optional';
export type LateFeeType = 'fixed' | 'percentage' | 'none';

export interface BusinessProfileData {
  id: string;
  organizationId: string;
  businessName: string;
  displayName: string;
  businessType: BusinessPropertyType;
  logoPath: string | null;
  logoMimeType: string | null;
  logoSizeBytes: number | null;
  hasLogo: boolean;
  primaryContactName: string;
  contactEmail: string;
  contactPhone: string;
  alternatePhone: string | null;
  website: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertBusinessProfileInput {
  businessName: string;
  displayName: string;
  businessType: BusinessPropertyType;
  primaryContactName: string;
  contactEmail: string;
  contactPhone: string;
  alternatePhone?: string | null;
  website?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  description?: string | null;
}

export interface PropertyData {
  id: string;
  organizationId: string;
  propertyName: string;
  propertyCode: string;
  propertyType: BusinessPropertyType;
  description: string | null;
  contactPerson: string;
  contactPhone: string;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  accommodationType: AccommodationGenderType;
  status: PropertyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePropertyInput {
  propertyName: string;
  propertyCode: string;
  propertyType: BusinessPropertyType;
  description?: string | null;
  contactPerson: string;
  contactPhone: string;
  email?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  accommodationType: AccommodationGenderType;
}

export type UpdatePropertyInput = Partial<CreatePropertyInput>;

export interface PropertySettingsData {
  id: string;
  organizationId: string;
  propertyId: string;
  checkInPolicy: string;
  checkOutPolicy: string;
  receptionPhone: string | null;
  emergencyContact: string | null;
  visitorPolicy: string | null;
  foodAvailable: FoodAvailability;
  wifiAvailable: boolean;
  laundryAvailable: boolean;
  parkingAvailable: boolean;
  houseRules: string | null;
  extraSettings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertPropertySettingsInput {
  checkInPolicy: string;
  checkOutPolicy: string;
  receptionPhone?: string | null;
  emergencyContact?: string | null;
  visitorPolicy?: string | null;
  foodAvailable: FoodAvailability;
  wifiAvailable: boolean;
  laundryAvailable: boolean;
  parkingAvailable: boolean;
  houseRules?: string | null;
}

export interface OrganizationPreferencesData {
  id: string;
  organizationId: string;
  defaultCurrency: 'INR';
  billingFrequency: 'monthly';
  rentDueDay: number;
  gracePeriodDays: number;
  lateFeeType: LateFeeType;
  lateFeeValue: string;
  defaultSecurityDeposit: string;
  paymentRemindersEnabled: boolean;
  receiptDisplayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertOrganizationPreferencesInput {
  defaultCurrency: 'INR';
  billingFrequency: 'monthly';
  rentDueDay: number;
  gracePeriodDays: number;
  lateFeeType: LateFeeType;
  lateFeeValue: string;
  defaultSecurityDeposit: string;
  paymentRemindersEnabled: boolean;
  receiptDisplayName: string;
}

export interface OnboardingProgressData {
  id: string;
  organizationId: string;
  currentStep: number;
  completedSteps: readonly number[];
  isCompleted: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingStatePayload {
  progress: OnboardingProgressData;
  businessProfile: BusinessProfileData | null;
  properties: readonly PropertyData[];
  firstPropertySettings: PropertySettingsData | null;
  organizationPreferences: OrganizationPreferencesData | null;
}

export interface UpdateOnboardingProgressInput {
  currentStep: number;
  completedSteps: number[];
}

// =============================================================================
// Phase 4: Owner Dashboard, Property Analytics, Activity & Notification Contracts
// =============================================================================

export type DashboardPeriod = '7d' | '30d' | '3m' | '6m' | '12m' | 'custom';
export type DashboardPropertySortField = 'name' | 'createdAt';
export type SortDirection = 'asc' | 'desc';
export type KpiMetricAvailability = 'available' | 'pending_phase' | 'restricted';

export type DashboardKpiKey =
  | 'total_properties'
  | 'active_properties'
  | 'inactive_properties'
  | 'total_rooms'
  | 'total_beds'
  | 'occupied_beds'
  | 'vacant_beds'
  | 'occupancy_percentage'
  | 'monthly_expected_rent'
  | 'rent_collected'
  | 'pending_rent'
  | 'collection_percentage';

export interface KpiCardItem {
  key: DashboardKpiKey;
  availability: KpiMetricAvailability;
  value: string | number | null;
  unit?: 'count' | 'percent' | 'INR';
  availableAfterPhase?: 5 | 6 | 7 | 8 | 9;
}

export interface DashboardPreferenceData {
  selectedPropertyId: string | null;
  defaultPeriod: DashboardPeriod;
  updatedAt: string;
}

export interface DashboardPropertyOverviewItem extends PropertyData {
  settings: PropertySettingsData | null;
}

export interface DashboardFinancialSummary {
  permitted: boolean;
  currency: 'INR';
  billingFrequency: 'monthly' | null;
  rentDueDay: number | null;
  gracePeriodDays: number | null;
  lateFeeType: LateFeeType | null;
  lateFeeValue: string | null;
  defaultSecurityDeposit: string | null;
  rentModuleAvailable: boolean;
  expenseModuleAvailable: boolean;
  expectedMonthlyRent: string | null;
  totalCollectedRent: string | null;
  outstandingRent: string | null;
  partialPayments: string | null;
  overdueRent: string | null;
  collectionPercentage: string | null;
  monthlyExpenseTotal: string | null;
  netOperatingBalance: string | null;
}

export interface DistributionSlice {
  key: string;
  count: number;
  percentage: number;
}

export interface CityDistributionItem {
  city: string;
  count: number;
  percentage: number;
}

export interface DashboardPropertyDistributionData {
  totalProperties: number;
  byStatus: readonly DistributionSlice[];
  byAccommodationType: readonly DistributionSlice[];
  byCity: readonly CityDistributionItem[];
  byPropertyType: readonly DistributionSlice[];
}

export interface PropertyComparisonItem {
  id: string;
  propertyName: string;
  propertyCode: string;
  status: PropertyStatus;
  accommodationType: AccommodationGenderType;
  city: string;
  foodAvailable: FoodAvailability | null;
  wifiAvailable: boolean;
  laundryAvailable: boolean;
  parkingAvailable: boolean;
}

export interface DashboardAnalyticsData {
  period: DashboardPeriod;
  fromDate: string;
  toDate: string;
  propertyId: string | null;
  propertyDistribution: DashboardPropertyDistributionData;
  financialAnalytics: {
    available: boolean;
    permitted: boolean;
    availableAfterPhase: 8 | 9;
    expectedVsCollectedTrend: readonly unknown[];
  };
  occupancyAnalytics: {
    available: boolean;
    availableAfterPhase: 5 | 7;
    occupancyTrend: readonly unknown[];
  };
  expenseAnalytics: {
    available: boolean;
    permitted: boolean;
    availableAfterPhase: 10;
    expenseTrend: readonly unknown[];
  };
  propertyComparison: readonly PropertyComparisonItem[];
}

export interface DashboardActivityItem {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  actorName: string;
  propertyName: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface DashboardActivityPayload {
  items: readonly DashboardActivityItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type NotificationCategory =
  | 'onboarding'
  | 'business_profile'
  | 'property'
  | 'security'
  | 'rent'
  | 'payment'
  | 'expense'
  | 'staff'
  | 'booking'
  | 'complaint'
  | 'maintenance'
  | 'announcement'
  | 'marketplace'
  | 'enquiry'
  | 'subscription';

export type NotificationSeverity = 'info' | 'warning' | 'error' | 'success';

export interface DashboardNotificationItem {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  notificationKey: string | null;
  title: string;
  message: string;
  actionPath: string | null;
  propertyId: string | null;
  metadata: Record<string, string | number | boolean | null>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface DashboardNotificationsPayload {
  items: readonly DashboardNotificationItem[];
  unreadCount: number;
}

export type QuickActionKey =
  | 'add_property'
  | 'view_properties'
  | 'edit_business_profile'
  | 'edit_preferences'
  | 'view_activity'
  | 'complete_onboarding';

export interface DashboardOverviewPayload {
  organization: OrganizationSummary;
  businessProfile: BusinessProfileData | null;
  onboardingProgress: OnboardingProgressData | null;
  selectedPropertyId: string | null;
  selectedProperty: PropertyData | null;
  period: DashboardPeriod;
  fromDate: string;
  toDate: string;
  kpis: readonly KpiCardItem[];
  properties: readonly DashboardPropertyOverviewItem[];
  allPropertiesSummary: readonly Pick<
    PropertyData,
    'id' | 'propertyName' | 'propertyCode' | 'status' | 'city'
  >[];
  financialOverview: DashboardFinancialSummary;
  propertyDistribution: DashboardPropertyDistributionData;
  recentActivities: readonly DashboardActivityItem[];
  notifications: DashboardNotificationsPayload;
  availableQuickActions: readonly QuickActionKey[];
  tenantSummary?: TenantSummaryData | null;
  allocationSummary?: AllocationDashboardSummaryData | null;
  billingSummary?: BillingReportsSummaryData | null;
  paymentSummary?: PaymentReportsSummaryData | null;
  accountingSummary?: AccountingSummaryReportData | null;
  staffSummary?: StaffDashboardSummaryData | null;
  complaintSummary?: ComplaintSummaryData | null;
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

// =============================================================================
// Phase 5: Buildings, Floors, Rooms, Beds, Pricing & Availability Contracts
// =============================================================================

export type StructureEntityStatus = 'active' | 'inactive' | 'archived';
export type RoomType = 'single' | 'double' | 'triple' | 'dormitory' | 'custom';
export type RoomStatus = 'active' | 'maintenance' | 'inactive' | 'archived';
export type BedStatus = 'available' | 'occupied' | 'reserved' | 'maintenance' | 'inactive';
export type PricingScope = 'room' | 'bed' | 'room_type';

export interface BuildingData {
  id: string;
  organizationId: string;
  propertyId: string;
  buildingName: string;
  buildingCode: string;
  description: string | null;
  status: StructureEntityStatus;
  floorsCount?: number;
  roomsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBuildingInput {
  propertyId: string;
  buildingName: string;
  buildingCode: string;
  description?: string | null;
}

export interface UpdateBuildingInput {
  buildingName?: string;
  buildingCode?: string;
  description?: string | null;
  status?: StructureEntityStatus;
}

export interface FloorData {
  id: string;
  organizationId: string;
  propertyId: string;
  buildingId: string;
  floorNumber: number;
  floorName: string;
  description: string | null;
  status: StructureEntityStatus;
  roomsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFloorInput {
  propertyId: string;
  buildingId: string;
  floorNumber: number;
  floorName: string;
  description?: string | null;
}

export interface UpdateFloorInput {
  floorNumber?: number;
  floorName?: string;
  description?: string | null;
  status?: StructureEntityStatus;
}

export interface RoomImageItem {
  id: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface RoomBedCounts {
  totalBeds: number;
  availableBeds: number;
  occupiedBeds: number;
  reservedBeds: number;
  maintenanceBeds: number;
  inactiveBeds: number;
}

export interface RoomData {
  id: string;
  organizationId: string;
  propertyId: string;
  buildingId: string;
  floorId: string;
  propertyName?: string;
  buildingName?: string;
  floorName?: string;
  floorNumber?: number;
  roomNumber: string;
  roomName: string | null;
  roomType: RoomType;
  maxCapacity: number;
  monthlyRent: string;
  securityDeposit: string | null;
  description: string | null;
  amenities: readonly string[];
  status: RoomStatus;
  images: readonly RoomImageItem[];
  bedCounts?: RoomBedCounts;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRoomInput {
  propertyId: string;
  buildingId: string;
  floorId: string;
  roomNumber: string;
  roomName?: string | null;
  roomType: RoomType;
  maxCapacity: number;
  monthlyRent: string;
  securityDeposit?: string | null;
  description?: string | null;
  amenities?: string[];
  initialBedsCount?: number;
}

export interface UpdateRoomInput {
  floorId?: string;
  roomNumber?: string;
  roomName?: string | null;
  roomType?: RoomType;
  maxCapacity?: number;
  monthlyRent?: string;
  securityDeposit?: string | null;
  description?: string | null;
  amenities?: string[];
  pricingReason?: string | null;
}

export interface BedData {
  id: string;
  organizationId: string;
  propertyId: string;
  roomId: string;
  roomNumber?: string;
  bedCode: string;
  bedLabel: string;
  monthlyRent: string;
  securityDeposit: string | null;
  status: BedStatus;
  activeAssignmentId: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBedInput {
  roomId: string;
  bedCode: string;
  bedLabel: string;
  monthlyRent: string;
  securityDeposit?: string | null;
  description?: string | null;
}

export interface UpdateBedInput {
  bedCode?: string;
  bedLabel?: string;
  monthlyRent?: string;
  securityDeposit?: string | null;
  description?: string | null;
  pricingReason?: string | null;
}

export interface RoomDetailData extends RoomData {
  beds: readonly BedData[];
  pricingHistory: readonly RoomPricingHistoryItem[];
}

export interface RoomTypePricingDefaultData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  roomType: RoomType;
  defaultMonthlyRent: string;
  defaultSecurityDeposit: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertRoomTypePricingDefaultInput {
  propertyId?: string | null;
  roomType: RoomType;
  defaultMonthlyRent: string;
  defaultSecurityDeposit?: string | null;
  applyToExistingRooms?: boolean;
  reason?: string | null;
}

export interface RoomPricingHistoryItem {
  id: string;
  organizationId: string;
  propertyId: string | null;
  roomId: string | null;
  bedId: string | null;
  pricingScope: PricingScope;
  roomType: RoomType | null;
  previousMonthlyRent: string | null;
  newMonthlyRent: string;
  previousSecurityDeposit: string | null;
  newSecurityDeposit: string | null;
  effectiveFrom: string;
  changedByUserId: string | null;
  changedByName?: string;
  reason: string | null;
  createdAt: string;
}

export interface RoomAvailabilitySummary {
  totalRooms: number;
  activeRooms: number;
  maintenanceRooms: number;
  inactiveRooms: number;
  totalBeds: number;
  availableBeds: number;
  occupiedBeds: number;
  reservedBeds: number;
  maintenanceBeds: number;
  inactiveBeds: number;
  occupancyPercentage: number;
}

export interface RoomListPayload {
  items: readonly RoomData[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BedListPayload {
  items: readonly BedData[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface UpdateBedStatusInput {
  status: BedStatus;
  activeAssignmentId?: string | null;
  reason?: string | null;
}

export interface RoomListQuery {
  propertyId?: string;
  buildingId?: string;
  floorId?: string;
  roomType?: RoomType;
  status?: RoomStatus;
  availability?: 'all' | 'has_available' | 'full';
  search?: string;
  sortBy?: 'roomNumber' | 'monthlyRent' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface BedListQuery {
  propertyId?: string;
  roomId?: string;
  status?: BedStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PricingHistoryListPayload {
  items: readonly RoomPricingHistoryItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// =============================================================================
// Phase 6: Tenant Management, Registration, Documents, Notes & Status Contracts
// =============================================================================

export type TenantStatus = 'pending' | 'active' | 'inactive' | 'blacklisted' | 'archived';
export type TenantGender = 'male' | 'female' | 'other' | 'prefer_not_to_say';
export type TenantDocumentType =
  | 'aadhaar'
  | 'government_id'
  | 'passport'
  | 'driving_licence'
  | 'college_id'
  | 'company_id'
  | 'passport_photo'
  | 'rental_agreement'
  | 'other';
export type TenantDocumentVerificationStatus = 'pending' | 'verified' | 'rejected' | 'expired';

export interface TenantEmergencyContactData {
  id: string;
  organizationId: string;
  tenantId: string;
  contactName: string;
  relationship: string;
  phoneNumber: string;
  alternatePhone: string | null;
  address: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantEmergencyContactInput {
  contactName: string;
  relationship: string;
  phoneNumber: string;
  alternatePhone?: string | null;
  address?: string | null;
  isPrimary?: boolean;
}

export interface TenantGuardianData {
  id: string;
  organizationId: string;
  tenantId: string;
  guardianName: string;
  relationship: string;
  phoneNumber: string;
  address: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantGuardianInput {
  guardianName: string;
  relationship: string;
  phoneNumber: string;
  address?: string | null;
  isPrimary?: boolean;
}

export interface TenantDocumentData {
  id: string;
  organizationId: string;
  tenantId: string;
  documentType: TenantDocumentType;
  documentLabel: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  expiryDate: string | null;
  verificationStatus: TenantDocumentVerificationStatus;
  verifiedByUserId: string | null;
  verifiedByName?: string | null;
  verifiedAt: string | null;
  verificationNotes: string | null;
  replacedByDocumentId: string | null;
  isArchived: boolean;
  archivedAt: string | null;
  uploadedByUserId: string | null;
  uploadedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VerifyTenantDocumentInput {
  verificationStatus: TenantDocumentVerificationStatus;
  verificationNotes?: string | null;
}

export interface TenantNoteData {
  id: string;
  organizationId: string;
  tenantId: string;
  content: string;
  createdByUserId: string | null;
  createdByName?: string | null;
  updatedByUserId: string | null;
  updatedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TenantStatusHistoryItem {
  id: string;
  organizationId: string;
  tenantId: string;
  previousStatus: TenantStatus | null;
  newStatus: TenantStatus;
  reason: string | null;
  changedByUserId: string | null;
  changedByName?: string | null;
  createdAt: string;
}

export interface TenantStayRecord {
  id: string;
  allocationCode?: string;
  propertyId: string;
  propertyName: string;
  buildingName?: string | null;
  floorName?: string | null;
  roomId: string;
  roomNumber: string;
  bedId: string;
  bedLabel: string;
  agreedMonthlyRent?: string;
  checkInDate: string;
  checkOutDate: string | null;
  status: string;
}

export interface TenantData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName?: string | null;
  tenantCode: string;
  fullName: string;
  hasPhoto: boolean;
  photoMimeType: string | null;
  dateOfBirth: string | null;
  gender: TenantGender | null;
  phoneNumber: string;
  alternatePhone: string | null;
  email: string | null;
  currentAddress: string | null;
  permanentAddress: string | null;
  occupation: string | null;
  organizationOrCollege: string | null;
  designationOrCourse: string | null;
  status: TenantStatus;
  statusReason: string | null;
  customFields: Record<string, string | number | boolean | null>;
  registeredAt: string;
  createdAt: string;
  updatedAt: string;
  documentsCount?: number;
  verifiedDocumentsCount?: number;
  notesCount?: number;
  currentAllocation?: TenantStayRecord | null;
}

export interface TenantDetailData extends TenantData {
  emergencyContacts: readonly TenantEmergencyContactData[];
  guardians: readonly TenantGuardianData[];
  documents: readonly TenantDocumentData[];
  notes: readonly TenantNoteData[];
  statusHistory: readonly TenantStatusHistoryItem[];
  stayHistory: readonly TenantStayRecord[];
  billingSummary?: TenantBillingLedgerSummary | null;
  recentPayments?: readonly PaymentData[];
}

export interface TenantSummaryData {
  totalTenants: number;
  pendingTenants: number;
  activeTenants: number;
  inactiveTenants: number;
  blacklistedTenants: number;
  archivedTenants: number;
  verifiedDocumentsCount: number;
  pendingDocumentsCount: number;
}

export interface TenantListPayload {
  items: readonly TenantData[];
  summary: TenantSummaryData;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TenantHistoryPayload {
  registeredAt: string;
  statusHistory: readonly TenantStatusHistoryItem[];
  documentHistory: readonly TenantDocumentData[];
  stayHistory: readonly TenantStayRecord[];
  activityTimeline: readonly DashboardActivityItem[];
}

export interface CreateTenantInput {
  propertyId?: string | null;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: TenantGender | null;
  phoneNumber: string;
  alternatePhone?: string | null;
  email?: string | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
  occupation?: string | null;
  organizationOrCollege?: string | null;
  designationOrCourse?: string | null;
  customFields?: Record<string, string | number | boolean | null>;
  emergencyContacts?: readonly TenantEmergencyContactInput[];
  guardians?: readonly TenantGuardianInput[];
}

export interface UpdateTenantInput {
  propertyId?: string | null;
  fullName?: string;
  dateOfBirth?: string | null;
  gender?: TenantGender | null;
  phoneNumber?: string;
  alternatePhone?: string | null;
  email?: string | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
  occupation?: string | null;
  organizationOrCollege?: string | null;
  designationOrCourse?: string | null;
  customFields?: Record<string, string | number | boolean | null>;
  emergencyContacts?: readonly TenantEmergencyContactInput[];
  guardians?: readonly TenantGuardianInput[];
}

export interface UpdateTenantStatusInput {
  status: TenantStatus;
  reason?: string | null;
}

export interface TenantListQuery {
  propertyId?: string;
  status?: TenantStatus;
  registeredFrom?: string;
  registeredTo?: string;
  search?: string;
  sortBy?: 'fullName' | 'registeredAt' | 'tenantCode';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

// =============================================================================
// Phase 7: Bed Allocation, Reservations, Check-in, Check-out, Transfers & Calendar
// =============================================================================

export type AllocationStatus =
  'reserved' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'expired' | 'transferred';

export type ReservationStatus = 'pending' | 'confirmed' | 'checked_in' | 'cancelled' | 'expired';

export type CheckoutRoomCondition = 'good' | 'needs_cleaning' | 'damaged' | 'maintenance_required';

export type AvailabilityCalendarView = 'daily' | 'weekly' | 'monthly';

export interface ChecklistItemEntry {
  itemName: string;
  condition?: string | null;
  returned?: boolean;
  notes?: string | null;
}

export interface BedAllocationData {
  id: string;
  organizationId: string;
  allocationCode: string;
  tenantId: string;
  tenantCode: string;
  tenantFullName: string;
  tenantPhone: string;
  propertyId: string;
  propertyName: string;
  buildingId: string;
  buildingName: string;
  floorId: string;
  floorName: string;
  roomId: string;
  roomNumber: string;
  roomType: RoomType;
  bedId: string;
  bedCode: string;
  bedLabel: string;
  sourceReservationId: string | null;
  startDate: string;
  expectedEndDate: string | null;
  actualCheckinAt: string | null;
  actualCheckoutAt: string | null;
  agreedMonthlyRent: string;
  securityDeposit: string;
  status: AllocationStatus;
  specialInstructions: string | null;
  cancellationReason: string | null;
  assignedStaffUserId: string | null;
  assignedStaffName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TenantCheckinRecordData {
  id: string;
  organizationId: string;
  allocationId: string;
  tenantId: string;
  propertyId: string;
  roomId: string;
  bedId: string;
  checkinAt: string;
  expectedCheckoutDate: string | null;
  agreedMonthlyRent: string;
  securityDeposit: string;
  identityConfirmed: boolean;
  documentsVerified: boolean;
  bedAvailabilityConfirmed: boolean;
  roomConditionConfirmed: boolean;
  roomConditionNotes: string | null;
  inventoryChecklist: readonly ChecklistItemEntry[];
  specialInstructions: string | null;
  assignedStaffUserId: string | null;
  assignedStaffName: string | null;
  performedByUserId: string | null;
  performedByName: string | null;
  createdAt: string;
}

export interface TenantCheckoutRecordData {
  id: string;
  organizationId: string;
  allocationId: string;
  tenantId: string;
  propertyId: string;
  roomId: string;
  bedId: string;
  checkoutAt: string;
  checkoutReason: string;
  roomCondition: CheckoutRoomCondition;
  resultingBedStatus: 'available' | 'maintenance';
  damageNotes: string | null;
  outstandingBalanceReference: string | null;
  inventoryReturnChecklist: readonly ChecklistItemEntry[];
  additionalNotes: string | null;
  staffUserId: string | null;
  staffName: string | null;
  performedByUserId: string | null;
  performedByName: string | null;
  createdAt: string;
}

export interface BedTransferHistoryItem {
  id: string;
  organizationId: string;
  tenantId: string;
  tenantCode?: string;
  tenantFullName?: string;
  fromAllocationId: string;
  toAllocationId: string;
  fromPropertyId: string;
  fromPropertyName?: string;
  fromRoomId: string;
  fromRoomNumber?: string;
  fromBedId: string;
  fromBedLabel?: string;
  fromMonthlyRent: string;
  toPropertyId: string;
  toPropertyName?: string;
  toRoomId: string;
  toRoomNumber?: string;
  toBedId: string;
  toBedLabel?: string;
  toMonthlyRent: string;
  effectiveDate: string;
  transferReason: string;
  performedByUserId: string | null;
  performedByName: string | null;
  createdAt: string;
}

export interface AllocationHistoryItem {
  id: string;
  organizationId: string;
  allocationId: string | null;
  reservationId: string | null;
  tenantId: string;
  propertyId: string;
  propertyName?: string;
  roomId: string;
  roomNumber?: string;
  bedId: string;
  bedLabel?: string;
  eventType: string;
  previousStatus: string | null;
  newStatus: string;
  monthlyRent: string | null;
  effectiveAt: string;
  reason: string | null;
  actorUserId: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface BedAllocationDetailData extends BedAllocationData {
  checkinRecord: TenantCheckinRecordData | null;
  checkoutRecord: TenantCheckoutRecordData | null;
  transferHistory: readonly BedTransferHistoryItem[];
  historyEvents: readonly AllocationHistoryItem[];
}

export interface BedReservationData {
  id: string;
  organizationId: string;
  reservationCode: string;
  tenantId: string;
  tenantCode: string;
  tenantFullName: string;
  tenantPhone: string;
  propertyId: string;
  propertyName: string;
  buildingId: string;
  buildingName: string;
  floorId: string;
  floorName: string;
  roomId: string;
  roomNumber: string;
  bedId: string;
  bedCode: string;
  bedLabel: string;
  reservationStartDate: string;
  expectedMoveInDate: string;
  expiryDate: string;
  agreedMonthlyRent: string;
  securityDeposit: string;
  status: ReservationStatus;
  cancellationReason: string | null;
  cancelledAt: string | null;
  convertedAllocationId: string | null;
  convertedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AllocationDashboardSummaryData {
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  reservedBeds: number;
  maintenanceBeds: number;
  occupancyPercentage: number;
  activeAllocationsCount: number;
  pendingConfirmationsCount: number;
  activeReservationsCount: number;
  upcomingCheckinsCount: number;
  upcomingCheckoutsCount: number;
  recentTransfersCount: number;
  recentTransfers: readonly BedTransferHistoryItem[];
}

export interface AllocationListPayload {
  items: readonly BedAllocationData[];
  summary: AllocationDashboardSummaryData;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ReservationListPayload {
  items: readonly BedReservationData[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AvailabilityBedSlot {
  bedId: string;
  bedCode: string;
  bedLabel: string;
  propertyId: string;
  propertyName: string;
  buildingName: string;
  floorName: string;
  roomId: string;
  roomNumber: string;
  roomType: RoomType;
  monthlyRent: string;
  securityDeposit: string | null;
  currentStatus: BedStatus;
  activeAllocation: {
    id: string;
    allocationCode: string;
    tenantId: string;
    tenantFullName: string;
    startDate: string;
    expectedEndDate: string | null;
    status: AllocationStatus;
  } | null;
  upcomingReservations: readonly {
    id: string;
    reservationCode: string;
    tenantId: string;
    tenantFullName: string;
    reservationStartDate: string;
    expectedMoveInDate: string;
    expiryDate: string;
    status: ReservationStatus;
  }[];
}

export interface AvailabilityOverviewPayload {
  summary: AllocationDashboardSummaryData;
  beds: readonly AvailabilityBedSlot[];
  upcomingCheckins: readonly {
    id: string;
    code: string;
    sourceType: 'allocation' | 'reservation';
    tenantId: string;
    tenantFullName: string;
    propertyName: string;
    roomNumber: string;
    bedLabel: string;
    expectedDate: string;
    status: string;
  }[];
  upcomingCheckouts: readonly {
    allocationId: string;
    allocationCode: string;
    tenantId: string;
    tenantFullName: string;
    propertyName: string;
    roomNumber: string;
    bedLabel: string;
    expectedEndDate: string;
  }[];
}

export interface AvailabilityCalendarCell {
  date: string;
  status:
    | 'available'
    | 'occupied'
    | 'reserved'
    | 'confirmed'
    | 'expected_vacancy'
    | 'maintenance'
    | 'inactive';
  tenantFullName?: string | null;
  referenceCode?: string | null;
  referenceId?: string | null;
  isCheckinDay?: boolean;
  isCheckoutDay?: boolean;
}

export interface AvailabilityCalendarRow {
  bedId: string;
  bedCode: string;
  bedLabel: string;
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomNumber: string;
  bedStatus: BedStatus;
  cells: readonly AvailabilityCalendarCell[];
}

export interface AvailabilityCalendarPayload {
  view: AvailabilityCalendarView;
  anchorDate: string;
  fromDate: string;
  toDate: string;
  dates: readonly string[];
  rows: readonly AvailabilityCalendarRow[];
}

export interface PropertyOccupancyPayload {
  property: PropertyData;
  summary: AllocationDashboardSummaryData;
  beds: readonly AvailabilityBedSlot[];
}

export interface TenantAllocationsPayload {
  tenantId: string;
  currentAllocation: BedAllocationData | null;
  allocations: readonly BedAllocationData[];
  reservations: readonly BedReservationData[];
  transferHistory: readonly BedTransferHistoryItem[];
  historyEvents: readonly AllocationHistoryItem[];
}

export interface CreateBedAllocationInput {
  tenantId: string;
  bedId: string;
  startDate: string;
  expectedEndDate?: string | null;
  agreedMonthlyRent: string;
  securityDeposit?: string;
  initialStatus?: 'reserved' | 'confirmed';
  specialInstructions?: string | null;
  assignedStaffUserId?: string | null;
}

export interface UpdateBedAllocationInput {
  startDate?: string;
  expectedEndDate?: string | null;
  agreedMonthlyRent?: string;
  securityDeposit?: string;
  specialInstructions?: string | null;
  assignedStaffUserId?: string | null;
}

export interface CheckinAllocationInput {
  checkinAt?: string;
  expectedCheckoutDate?: string | null;
  agreedMonthlyRent?: string;
  securityDeposit?: string;
  identityConfirmed: boolean;
  documentsVerified: boolean;
  bedAvailabilityConfirmed: boolean;
  roomConditionConfirmed: boolean;
  roomConditionNotes?: string | null;
  inventoryChecklist?: readonly ChecklistItemEntry[];
  specialInstructions?: string | null;
  assignedStaffUserId?: string | null;
}

export interface CheckoutAllocationInput {
  checkoutAt?: string;
  checkoutReason: string;
  roomCondition: CheckoutRoomCondition;
  resultingBedStatus?: 'available' | 'maintenance';
  damageNotes?: string | null;
  outstandingBalanceReference?: string | null;
  inventoryReturnChecklist?: readonly ChecklistItemEntry[];
  additionalNotes?: string | null;
  staffUserId?: string | null;
}

export interface TransferAllocationInput {
  toBedId: string;
  effectiveDate: string;
  transferReason: string;
  agreedMonthlyRent?: string;
  securityDeposit?: string;
  specialInstructions?: string | null;
}

export interface CreateBedReservationInput {
  tenantId: string;
  bedId: string;
  reservationStartDate: string;
  expectedMoveInDate: string;
  expiryDate: string;
  agreedMonthlyRent: string;
  securityDeposit?: string;
  status?: 'pending' | 'confirmed';
  notes?: string | null;
}

export interface UpdateBedReservationInput {
  status?: 'pending' | 'confirmed';
  expectedMoveInDate?: string;
  expiryDate?: string;
  agreedMonthlyRent?: string;
  securityDeposit?: string;
  notes?: string | null;
}

export interface ConvertReservationInput {
  startDate?: string;
  expectedEndDate?: string | null;
  agreedMonthlyRent?: string;
  securityDeposit?: string;
  specialInstructions?: string | null;
}

// =============================================================================
// Phase 8: Rent Management, Billing Cycles, Invoices, Utilities & Ledgers
// =============================================================================

export type RentSettingScopeType = 'organization' | 'property' | 'room' | 'bed' | 'allocation';
export type RentBillingFrequency = 'monthly' | 'weekly' | 'custom';
export type ProrationMethod = 'actual_days' | 'fixed_30';
export type BillingLateFeeType = 'none' | 'fixed' | 'percentage' | 'daily' | 'one_time';
export type BillingCycleType = 'calendar_month' | 'fixed_monthly_date' | 'custom';
export type InvoiceStatus =
  'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled' | 'void';
export type InvoiceItemType =
  | 'rent'
  | 'prorated_rent'
  | 'additional_charge'
  | 'utility_charge'
  | 'discount'
  | 'late_fee'
  | 'tax'
  | 'adjustment';
export type InvoiceAdjustmentType =
  'credit_note' | 'debit_adjustment' | 'discount' | 'late_fee' | 'waiver';
export type ChargeScope = 'fixed' | 'per_tenant' | 'per_bed' | 'meter_based';
export type ChargeRecurrence = 'one_time' | 'recurring';
export type ChargeStatus = 'pending' | 'billed' | 'cancelled';
export type UtilityType = 'electricity' | 'water' | 'gas';
export type UtilityAllocationMethod = 'equal' | 'per_bed' | 'custom';
export type BillingDiscountType = 'fixed' | 'percentage' | 'promotional' | 'owner_adjustment';
export type BillingDiscountStatus = 'active' | 'applied' | 'expired' | 'revoked';
export type LateFeeRecordStatus = 'applied' | 'waived';

export interface RentSettingData {
  id: string;
  organizationId: string;
  scopeType: RentSettingScopeType;
  propertyId: string | null;
  roomId: string | null;
  bedId: string | null;
  allocationId: string | null;
  currency: string;
  billingFrequency: RentBillingFrequency;
  monthlyRent: string | null;
  weeklyRent: string | null;
  customCycleDays: number | null;
  billingStartDay: number;
  invoiceGenerationDay: number;
  paymentDueDay: number;
  gracePeriodDays: number;
  lateFeeType: BillingLateFeeType;
  lateFeeValue: string;
  securityDepositReference: string;
  prorationMethod: ProrationMethod;
  taxRatePercent: string;
  taxLabel: string | null;
  maxDiscountPercent: string;
  maxDiscountAmount: string | null;
  autoGenerateEnabled: boolean;
  billFutureReservations: boolean;
  autoIncludeRecurringCharges: boolean;
  allowOverpaymentCredit?: boolean;
  effectiveFrom: string;
  notes: string | null;
  updatedAt: string;
}

export interface RentRevisionHistoryItem {
  id: string;
  rentSettingId: string;
  scopeType: RentSettingScopeType;
  previousMonthlyRent: string | null;
  newMonthlyRent: string | null;
  previousWeeklyRent: string | null;
  newWeeklyRent: string | null;
  effectiveFrom: string;
  reason: string | null;
  changedByName: string | null;
  createdAt: string;
}

export interface BillingCycleData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName?: string | null;
  cycleName: string;
  cycleType: BillingCycleType;
  billingPeriodKey: string;
  billingStartDay: number;
  generationDay: number;
  dueDay: number;
  periodStart: string;
  periodEnd: string;
  generationDate: string;
  dueDate: string;
  status: 'open' | 'closed';
  createdAt: string;
}

export interface ProrationSegment {
  label: string;
  startDate: string;
  endDate: string;
  eligibleDays: number;
  totalDaysInPeriod: number;
  monthlyRent: string;
  amount: string;
}

export interface ProrationDetails {
  isProrated: boolean;
  method: ProrationMethod;
  totalDaysInPeriod: number;
  eligibleDays: number;
  segments: readonly ProrationSegment[];
}

export interface InvoiceItemData {
  id: string;
  itemType: InvoiceItemType;
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
  referenceId: string | null;
  createdAt: string;
}

export interface InvoiceAdjustmentData {
  id: string;
  invoiceId: string;
  tenantId: string;
  adjustmentType: InvoiceAdjustmentType;
  amount: string;
  reason: string;
  approvedByName: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface InvoiceData {
  id: string;
  organizationId: string;
  propertyId: string;
  tenantId: string;
  allocationId: string;
  billingCycleId: string | null;
  invoiceNumber: string;
  billingPeriodKey: string;
  currency: string;
  organizationNameSnapshot: string;
  propertyNameSnapshot: string;
  propertyAddressSnapshot: string;
  tenantCodeSnapshot: string;
  tenantNameSnapshot: string;
  roomNumberSnapshot: string;
  bedLabelSnapshot: string;
  periodStart: string;
  periodEnd: string;
  invoiceDate: string;
  dueDate: string;
  baseMonthlyRent: string;
  proratedRent: string;
  additionalChargesTotal: string;
  discountTotal: string;
  lateFeeTotal: string;
  adjustmentsTotal: string;
  taxRatePercent: string;
  taxLabel: string | null;
  taxAmount: string;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  previousOutstandingReference: string;
  prorationDetails: ProrationDetails;
  status: InvoiceStatus;
  notes: string | null;
  cancellationReason: string | null;
  issuedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetailData extends InvoiceData {
  items: readonly InvoiceItemData[];
  adjustments: readonly InvoiceAdjustmentData[];
  lateFees: readonly LateFeeRecordData[];
}

export interface AdditionalChargeCategoryData {
  id: string;
  organizationId: string | null;
  categoryKey: string;
  displayName: string;
  isSystem: boolean;
  defaultIncludeInMonthly: boolean;
  isActive: boolean;
}

export interface AdditionalChargeData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  categoryKey: string;
  description: string;
  chargeScope: ChargeScope;
  recurrence: ChargeRecurrence;
  amount: string;
  billingPeriodKey: string;
  tenantId: string | null;
  tenantName: string | null;
  allocationId: string | null;
  bedId: string | null;
  includeInMonthlyInvoice: boolean;
  billedInvoiceId: string | null;
  status: ChargeStatus;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UtilityMeterData {
  id: string;
  organizationId: string;
  propertyId: string;
  propertyName?: string | null;
  roomId: string | null;
  roomNumber?: string | null;
  meterNumber: string;
  utilityType: UtilityType;
  meterName: string;
  allocationMethod: UtilityAllocationMethod;
  unitRate: string;
  status: 'active' | 'inactive';
  latestReading?: string | null;
  createdAt: string;
}

export interface UtilityChargeAllocationData {
  id: string;
  readingId: string;
  tenantId: string;
  tenantName: string;
  tenantCode: string;
  allocationId: string | null;
  bedId: string | null;
  additionalChargeId: string | null;
  shareAmount: string;
}

export interface UtilityReadingData {
  id: string;
  organizationId: string;
  meterId: string;
  meterNumber: string;
  meterName: string;
  utilityType: UtilityType;
  propertyId: string;
  propertyName: string;
  roomId: string | null;
  roomNumber: string | null;
  billingPeriodKey: string;
  readingDate: string;
  previousReading: string;
  currentReading: string;
  unitsConsumed: string;
  pricePerUnit: string;
  totalCharge: string;
  allocationMethod: UtilityAllocationMethod;
  isCorrection: boolean;
  correctionReason: string | null;
  recordedByName: string | null;
  allocations: readonly UtilityChargeAllocationData[];
  createdAt: string;
}

export interface BillingDiscountData {
  id: string;
  organizationId: string;
  tenantId: string;
  tenantName: string;
  tenantCode: string;
  allocationId: string | null;
  invoiceId: string | null;
  discountType: BillingDiscountType;
  value: string;
  computedAmount: string;
  reason: string;
  validFrom: string | null;
  validTo: string | null;
  approvedByName: string | null;
  status: BillingDiscountStatus;
  createdAt: string;
}

export interface LateFeePolicyData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName?: string | null;
  policyName: string;
  feeType: Exclude<BillingLateFeeType, 'none'>;
  feeValue: string;
  gracePeriodDays: number;
  maxCapAmount: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface LateFeeRecordData {
  id: string;
  organizationId: string;
  invoiceId: string;
  invoiceNumber?: string;
  tenantId: string;
  tenantName?: string;
  policyId: string | null;
  feeType: string;
  appliedForDate: string;
  amount: string;
  status: LateFeeRecordStatus;
  waivedReason: string | null;
  waivedByName: string | null;
  waivedAt: string | null;
  createdAt: string;
}

export interface TenantBillingLedgerSummary {
  tenantId: string;
  currency: string;
  totalInvoices: number;
  paidInvoices: number;
  unpaidInvoices: number;
  partiallyPaidInvoices: number;
  overdueInvoices: number;
  totalBilled: string;
  totalCredits: string;
  totalLateFees: string;
  totalPaid: string;
  totalRefunded?: string;
  creditBalance?: string;
  netCollected?: string;
  outstandingAmount: string;
  lastInvoiceAt: string | null;
}

export interface TenantBillingLedgerPayload {
  summary: TenantBillingLedgerSummary;
  invoices: readonly InvoiceData[];
  adjustments: readonly InvoiceAdjustmentData[];
  lateFees: readonly LateFeeRecordData[];
}

export interface InvoiceGenerationLogData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  jobType: 'manual' | 'bulk' | 'scheduled_monthly' | 'scheduled_late_fee';
  billingPeriodKey: string;
  status: 'running' | 'completed' | 'partial_failed' | 'failed';
  invoicesCreated: number;
  invoicesSkipped: number;
  failedCount: number;
  errorSummary: string | null;
  triggeredByName: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface BillingPropertyBreakdownItem {
  propertyId: string;
  propertyName: string;
  totalBilled: string;
  outstandingAmount: string;
  overdueAmount: string;
  invoiceCount: number;
}

export interface BillingMonthlyTrendPoint {
  billingPeriodKey: string;
  totalBilled: string;
  outstandingAmount: string;
  overdueAmount: string;
  additionalChargesTotal: string;
  lateFeesTotal: string;
  invoiceCount: number;
}

export interface BillingReportsSummaryData {
  currency: string;
  currentPeriodKey: string;
  totalInvoices: number;
  draftInvoicesCount: number;
  issuedInvoicesCount: number;
  overdueInvoicesCount: number;
  totalRentBilled: string;
  currentMonthBilled: string;
  totalOutstanding: string;
  overdueAmount: string;
  paidAmount: string;
  lateFeesTotal: string;
  additionalChargesTotal: string;
  upcomingDueCount: number;
  byProperty: readonly BillingPropertyBreakdownItem[];
  chargeBreakdown: readonly { categoryKey: string; totalAmount: string }[];
  monthlyTrend: readonly BillingMonthlyTrendPoint[];
}

export interface UpsertRentSettingInput {
  scopeType: RentSettingScopeType;
  propertyId?: string | null;
  roomId?: string | null;
  bedId?: string | null;
  allocationId?: string | null;
  billingFrequency?: RentBillingFrequency;
  monthlyRent?: string | null;
  weeklyRent?: string | null;
  customCycleDays?: number | null;
  billingStartDay?: number;
  invoiceGenerationDay?: number;
  paymentDueDay?: number;
  gracePeriodDays?: number;
  lateFeeType?: BillingLateFeeType;
  lateFeeValue?: string;
  securityDepositReference?: string;
  prorationMethod?: ProrationMethod;
  taxRatePercent?: string;
  taxLabel?: string | null;
  maxDiscountPercent?: string;
  maxDiscountAmount?: string | null;
  autoGenerateEnabled?: boolean;
  billFutureReservations?: boolean;
  autoIncludeRecurringCharges?: boolean;
  allowOverpaymentCredit?: boolean;
  effectiveFrom?: string;
  notes?: string | null;
  reason?: string | null;
}

export interface UpsertBillingCycleInput {
  propertyId?: string | null;
  cycleName: string;
  cycleType: BillingCycleType;
  billingPeriodKey: string;
  billingStartDay?: number;
  generationDay?: number;
  dueDay?: number;
  periodStart: string;
  periodEnd: string;
  generationDate: string;
  dueDate: string;
}

export interface GenerateSingleInvoiceInput {
  allocationId: string;
  billingPeriodKey: string;
  periodStart: string;
  periodEnd: string;
  invoiceDate?: string;
  dueDate?: string;
  issueImmediately?: boolean;
  idempotencyKey?: string;
  notes?: string | null;
}

export interface BulkGenerateInvoicesInput {
  propertyId?: string | null;
  billingPeriodKey: string;
  periodStart: string;
  periodEnd: string;
  invoiceDate?: string;
  dueDate?: string;
  issueImmediately?: boolean;
  includeFutureReservations?: boolean;
  idempotencyKey?: string;
}

export interface AdjustInvoiceInput {
  adjustmentType: InvoiceAdjustmentType;
  amount: string;
  reason: string;
}

export interface CreateAdditionalChargeInput {
  propertyId?: string | null;
  categoryKey: string;
  description: string;
  chargeScope?: ChargeScope;
  recurrence?: ChargeRecurrence;
  amount: string;
  billingPeriodKey: string;
  tenantId?: string | null;
  allocationId?: string | null;
  bedId?: string | null;
  includeInMonthlyInvoice?: boolean;
}

export interface UpdateAdditionalChargeInput {
  description?: string;
  amount?: string;
  includeInMonthlyInvoice?: boolean;
  status?: ChargeStatus;
}

export interface CreateUtilityMeterInput {
  propertyId: string;
  roomId?: string | null;
  meterNumber: string;
  utilityType?: UtilityType;
  meterName: string;
  allocationMethod?: UtilityAllocationMethod;
  unitRate: string;
}

export interface CreateUtilityReadingInput {
  meterId: string;
  billingPeriodKey: string;
  readingDate: string;
  previousReading?: string;
  currentReading: string;
  pricePerUnit?: string;
  allocationMethod?: UtilityAllocationMethod;
  customShares?: readonly { tenantId: string; shareAmount: string }[];
  isCorrection?: boolean;
  correctionReason?: string | null;
}

export interface CreateBillingDiscountInput {
  tenantId: string;
  allocationId?: string | null;
  invoiceId?: string | null;
  discountType: BillingDiscountType;
  value: string;
  reason: string;
  validFrom?: string | null;
  validTo?: string | null;
}

export interface CreateLateFeePolicyInput {
  propertyId?: string | null;
  policyName: string;
  feeType: Exclude<BillingLateFeeType, 'none'>;
  feeValue: string;
  gracePeriodDays?: number;
  maxCapAmount?: string | null;
}

export interface ApplyLateFeeInput {
  invoiceId?: string | null;
  policyId?: string | null;
  appliedForDate?: string;
}

// =============================================================================
// Phase 9: Payment Tracking, Collection, Razorpay, Receipts, Refunds & Reminders
// =============================================================================

export type PaymentMethod =
  | 'cash'
  | 'upi'
  | 'bank_transfer'
  | 'neft'
  | 'rtgs'
  | 'imps'
  | 'cheque'
  | 'payment_gateway'
  | 'other';

export type PaymentStatus =
  | 'initiated'
  | 'pending'
  | 'successful'
  | 'failed'
  | 'reversed'
  | 'partially_refunded'
  | 'refunded';

export type RefundType = 'full' | 'partial';
export type RefundChannel = 'gateway_razorpay' | 'offline_cash' | 'offline_bank' | 'offline_upi';
export type RefundStatus = 'pending' | 'completed' | 'failed';
export type ReconciliationSource = 'razorpay_settlement' | 'upi_utr' | 'bank_statement' | 'manual';
export type ReconciliationStatus =
  'matched' | 'unmatched' | 'duplicate' | 'discrepancy' | 'manual_resolved';
export type ReminderTriggerType = 'upcoming_due' | 'due_today' | 'overdue' | 'partial_balance';
export type ReminderChannel = 'in_app' | 'email' | 'whatsapp';
export type ReminderDeliveryStatus = 'sent' | 'skipped_opt_out' | 'failed' | 'not_configured';

export interface PaymentAllocationData {
  id: string;
  paymentId: string;
  invoiceId: string;
  invoiceItemId: string | null;
  allocatedAmount: string;
  createdAt: string;
}

export interface PaymentReceiptData {
  id: string;
  organizationId: string;
  paymentId: string;
  invoiceId: string;
  tenantId: string;
  receiptNumber: string;
  organizationNameSnapshot: string;
  propertyDetailsSnapshot: string;
  tenantNameSnapshot: string;
  tenantCodeSnapshot: string;
  invoiceNumberSnapshot: string;
  paymentMethod: PaymentMethod;
  transactionReference: string | null;
  paymentDate: string;
  amountReceived: string;
  previousOutstanding: string;
  remainingBalance: string;
  receivedByName: string | null;
  paymentStatusSnapshot: PaymentStatus;
  isCorrection: boolean;
  supersededByReceiptId: string | null;
  createdAt: string;
}

export interface PaymentRefundData {
  id: string;
  organizationId: string;
  paymentId: string;
  paymentCode?: string;
  invoiceId: string;
  invoiceNumber?: string;
  tenantId: string;
  tenantName?: string;
  refundNumber: string;
  refundType: RefundType;
  refundChannel: RefundChannel;
  amount: string;
  reason: string;
  refundReference: string | null;
  gatewayRefundId: string | null;
  refundDate: string;
  status: RefundStatus;
  approvedByName: string | null;
  createdAt: string;
}

export interface PaymentReversalData {
  id: string;
  organizationId: string;
  paymentId: string;
  invoiceId: string;
  tenantId: string;
  reversalReference: string;
  reason: string;
  reversedByName: string | null;
  reversedAt: string;
}

export interface PaymentData {
  id: string;
  organizationId: string;
  propertyId: string;
  propertyName: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceTotalAmount: string;
  invoiceBalanceDue: string;
  paymentCode: string;
  paymentMethod: PaymentMethod;
  customMethodLabel: string | null;
  currency: string;
  amount: string;
  refundedAmount: string;
  creditAppliedAmount: string;
  transactionReference: string | null;
  gatewayProvider: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  paymentDate: string;
  status: PaymentStatus;
  isOffline: boolean;
  hasProof: boolean;
  proofMimeType: string | null;
  notes: string | null;
  collectedByName: string | null;
  receiptId: string | null;
  receiptNumber: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentDetailData extends PaymentData {
  allocations: readonly PaymentAllocationData[];
  receipt: PaymentReceiptData | null;
  refunds: readonly PaymentRefundData[];
  reversal: PaymentReversalData | null;
  reconciliations: readonly PaymentReconciliationData[];
}

export interface RazorpayOrderData {
  id: string;
  organizationId: string;
  propertyId: string;
  tenantId: string;
  invoiceId: string;
  paymentId: string | null;
  provider: 'razorpay';
  mode: 'test' | 'live';
  gatewayOrderId: string;
  keyId: string | null;
  receiptRef: string;
  currency: string;
  amount: string;
  status: 'created' | 'attempted' | 'paid' | 'failed';
  createdAt: string;
}

export interface PaymentReconciliationData {
  id: string;
  organizationId: string;
  paymentId: string | null;
  paymentCode: string | null;
  tenantName: string | null;
  invoiceNumber: string | null;
  matchSource: ReconciliationSource;
  externalReference: string;
  matchedAmount: string;
  discrepancyAmount: string;
  reconciliationStatus: ReconciliationStatus;
  notes: string | null;
  reconciledByName: string | null;
  reconciledAt: string;
}

export interface PaymentReminderData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  scheduleName: string;
  upcomingDueDays: number;
  remindDueToday: boolean;
  overdueIntervalDays: number;
  remindPartialBalance: boolean;
  channelInApp: boolean;
  channelEmail: boolean;
  channelWhatsapp: boolean;
  isEnabled: boolean;
  optedOutTenantIds: readonly string[];
  updatedAt: string;
}

export interface PaymentReminderLogData {
  id: string;
  organizationId: string;
  reminderId: string | null;
  invoiceId: string;
  invoiceNumber: string;
  tenantId: string;
  tenantName: string;
  triggerType: ReminderTriggerType;
  channel: ReminderChannel;
  recipient: string | null;
  deliveryStatus: ReminderDeliveryStatus;
  messagePreview: string | null;
  errorMessage: string | null;
  sentAt: string;
}

export interface TenantPaymentLedgerPayload {
  summary: TenantBillingLedgerSummary;
  invoices: readonly InvoiceData[];
  payments: readonly PaymentData[];
  refunds: readonly PaymentRefundData[];
  receipts: readonly PaymentReceiptData[];
}

export interface PaymentDailyTrendPoint {
  date: string;
  grossCollected: string;
  refundedAmount: string;
  netCollected: string;
  count: number;
}

export interface PaymentMonthlyTrendPoint {
  monthKey: string;
  grossCollected: string;
  refundedAmount: string;
  netCollected: string;
  count: number;
}

export interface PaymentReportsSummaryData {
  currency: string;
  todaysCollections: string;
  thisMonthGrossCollections: string;
  thisMonthRefunds: string;
  thisMonthNetCollections: string;
  totalGrossCollected: string;
  totalRefunds: string;
  totalNetCollected: string;
  totalOutstanding: string;
  totalOverdue: string;
  partialPaymentsTotal: string;
  partialPaymentsCount: number;
  successfulOnlineTotal: string;
  successfulOnlineCount: number;
  cashCollectionsTotal: string;
  cashCollectionsCount: number;
  pendingTransactionsCount: number;
  failedTransactionsCount: number;
  methodBreakdown: readonly { method: PaymentMethod; totalAmount: string; count: number }[];
  byProperty: readonly {
    propertyId: string;
    propertyName: string;
    grossCollected: string;
    refundedAmount: string;
    netCollected: string;
    outstandingAmount: string;
    count: number;
  }[];
  dailyTrend: readonly PaymentDailyTrendPoint[];
  monthlyTrend: readonly PaymentMonthlyTrendPoint[];
}

export interface CreatePaymentInput {
  invoiceId: string;
  amount: string;
  paymentMethod: PaymentMethod;
  customMethodLabel?: string | null;
  transactionReference?: string | null;
  paymentDate?: string;
  notes?: string | null;
  idempotencyKey?: string;
  invoiceItemAllocations?: readonly { invoiceItemId: string; amount: string }[];
  allowOverpayment?: boolean;
  isOffline?: boolean;
}

export interface CreateRazorpayOrderInput {
  invoiceId: string;
  amount?: string;
  notes?: string | null;
}

export interface VerifyRazorpayPaymentInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export interface ReversePaymentInput {
  reason: string;
}

export interface CreateRefundInput {
  amount: string;
  refundType: RefundType;
  refundChannel: RefundChannel;
  reason: string;
  refundReference?: string | null;
}

export interface CreateReconciliationInput {
  paymentId?: string | null;
  matchSource: ReconciliationSource;
  externalReference: string;
  matchedAmount: string;
  reconciliationStatus: ReconciliationStatus;
  notes?: string | null;
}

export interface UpsertPaymentReminderInput {
  id?: string | null;
  propertyId?: string | null;
  scheduleName: string;
  upcomingDueDays?: number;
  remindDueToday?: boolean;
  overdueIntervalDays?: number;
  remindPartialBalance?: boolean;
  channelInApp?: boolean;
  channelEmail?: boolean;
  channelWhatsapp?: boolean;
  isEnabled?: boolean;
  optedOutTenantIds?: readonly string[];
}

// =============================================================================
// Phase 10: Expenses, Vendors, Maintenance, Salaries, Income, P&L & Cash Flow
// =============================================================================

export type ExpenseDomain =
  'operating' | 'utility' | 'maintenance' | 'salary' | 'asset' | 'overhead';

export type ExpenseType = 'operating' | 'utility' | 'maintenance' | 'salary' | 'asset';

export type ExpenseStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'paid'
  | 'partially_paid'
  | 'overdue'
  | 'cancelled'
  | 'rejected'
  | 'archived';

export type ExpenseApprovalStage = 'none' | 'pending_l1' | 'pending_l2' | 'approved' | 'rejected';

export type ExpenseAttachmentType =
  | 'bill_pdf'
  | 'invoice_image'
  | 'payment_receipt'
  | 'maintenance_before_photo'
  | 'maintenance_after_photo'
  | 'supporting_doc';

export type VendorStatus = 'active' | 'inactive' | 'archived';

export type RecurringExpenseFrequency =
  'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';

export type MaintenanceCategory =
  | 'furniture'
  | 'beds'
  | 'mattresses'
  | 'fans'
  | 'ac'
  | 'plumbing'
  | 'electrical'
  | 'appliances'
  | 'structural'
  | 'other';

export type MaintenancePriority = 'low' | 'medium' | 'high' | 'urgent';
export type MaintenanceStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';

export type StaffSalaryStatus = 'pending' | 'approved' | 'paid' | 'partially_paid' | 'cancelled';

export type OtherIncomeCategory =
  | 'security_deposit_forfeit'
  | 'laundry_extra'
  | 'vending'
  | 'parking'
  | 'late_fee_manual'
  | 'miscellaneous';

export type AccountingJobType =
  | 'recurring_expenses'
  | 'upcoming_expense_reminders'
  | 'overdue_expense_reminders'
  | 'approval_notifications'
  | 'scheduled_report';

export interface ExpenseCategoryData {
  id: string;
  organizationId: string | null;
  parentCategoryId: string | null;
  parentCategoryName?: string | null;
  categoryKey: string;
  displayName: string;
  description: string | null;
  expenseDomain: ExpenseDomain;
  isSystem: boolean;
  isActive: boolean;
  allowedRoleNames: readonly string[];
  createdAt: string;
  updatedAt: string;
}

export interface VendorPaymentDetails {
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
  paymentPreference?: string | null;
}

export interface VendorData {
  id: string;
  organizationId: string;
  vendorCode: string;
  vendorName: string;
  businessName: string | null;
  contactPerson: string | null;
  phoneNumber: string;
  email: string | null;
  address: string | null;
  gstin: string | null;
  vendorCategory: string;
  paymentDetails: VendorPaymentDetails | null;
  paymentDetailsMasked: boolean;
  notes: string | null;
  status: VendorStatus;
  totalBilled?: string;
  totalPaid?: string;
  outstandingPayable?: string;
  expenseCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseApprovalRuleData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  ruleName: string;
  singleLevelMaxAmount: string;
  multiLevelThresholdAmount: string;
  enforceSegregationOfDuties: boolean;
  managerApprovalEnabled: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface ExpenseApprovalData {
  id: string;
  organizationId: string;
  expenseId: string;
  approvalLevel: number;
  decision: 'pending' | 'approved' | 'rejected';
  comments: string | null;
  actorName: string | null;
  decidedAt: string;
}

export interface ExpensePaymentData {
  id: string;
  organizationId: string;
  expenseId: string;
  propertyId: string | null;
  vendorId: string | null;
  paymentCode: string;
  paymentMethod: PaymentMethod;
  currency: string;
  amount: string;
  paymentDate: string;
  referenceNumber: string | null;
  status: 'completed' | 'reversed';
  reversalReason: string | null;
  notes: string | null;
  paidByName: string | null;
  createdAt: string;
}

export interface ExpenseAttachmentData {
  id: string;
  organizationId: string;
  expenseId: string;
  attachmentType: ExpenseAttachmentType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isArchived: boolean;
  uploadedByName: string | null;
  createdAt: string;
}

export interface ExpenseAuditItem {
  id: string;
  organizationId: string;
  expenseId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
  actorName: string | null;
  createdAt: string;
}

export interface ExpenseData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  categoryId: string;
  categoryKey: string;
  categoryName: string;
  subcategoryId: string | null;
  subcategoryName: string | null;
  vendorId: string | null;
  vendorName: string | null;
  expenseCode: string;
  recurringExpenseId: string | null;
  title: string;
  description: string | null;
  expenseType: ExpenseType;
  currency: string;
  amount: string;
  paidAmount: string;
  balanceDue: string;
  paymentMethod: PaymentMethod | null;
  expenseDate: string;
  dueDate: string | null;
  status: ExpenseStatus;
  approvalStage: ExpenseApprovalStage;
  referenceNumber: string | null;
  billingPeriodKey: string | null;
  utilityProvider: string | null;
  utilityMeterId: string | null;
  notes: string | null;
  isArchived: boolean;
  createdByUserId: string | null;
  createdByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectedByName: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseDetailData extends ExpenseData {
  approvals: readonly ExpenseApprovalData[];
  payments: readonly ExpensePaymentData[];
  attachments: readonly ExpenseAttachmentData[];
  auditHistory: readonly ExpenseAuditItem[];
}

export interface RecurringExpenseData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  categoryId: string;
  categoryName: string;
  vendorId: string | null;
  vendorName: string | null;
  scheduleCode: string;
  title: string;
  description: string | null;
  expenseType: ExpenseType;
  frequency: RecurringExpenseFrequency;
  customIntervalDays: number | null;
  expectedAmount: string;
  currency: string;
  startDate: string;
  endDate: string | null;
  nextExecutionDate: string;
  autoApprove: boolean;
  isActive: boolean;
  lastExecutedAt: string | null;
  updatedAt: string;
}

export interface MaintenanceRequestData {
  id: string;
  organizationId: string;
  propertyId: string;
  propertyName: string;
  roomId: string | null;
  roomNumber: string | null;
  bedId: string | null;
  bedLabel: string | null;
  vendorId: string | null;
  vendorName: string | null;
  requestCode: string;
  title: string;
  description: string | null;
  maintenanceCategory: MaintenanceCategory;
  priority: MaintenancePriority;
  estimatedCost: string;
  actualCost: string | null;
  status: MaintenanceStatus;
  requestedDate: string;
  completionDate: string | null;
  reportedByName: string | null;
  linkedExpenses: readonly {
    id: string;
    expenseId: string;
    expenseCode: string;
    assetType: string;
    actualCost: string;
    status: ExpenseStatus;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffSalaryExpenseData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  expenseId: string | null;
  expenseCode: string | null;
  salaryCode: string;
  employeeReference: string;
  employeeName: string;
  roleLabel: string;
  salaryPeriodKey: string;
  currency: string;
  baseSalary: string;
  allowances: string;
  deductions: string;
  netPayable: string;
  paymentStatus: StaffSalaryStatus;
  paymentDate: string | null;
  referenceNumber: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OtherIncomeData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  incomeCode: string;
  incomeCategory: OtherIncomeCategory;
  title: string;
  description: string | null;
  currency: string;
  amount: string;
  receivedDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  status: 'confirmed' | 'reversed';
  reversalReason: string | null;
  notes: string | null;
  recordedByName: string | null;
  createdAt: string;
}

export interface CashFlowAccountData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  accountName: string;
  currency: string;
  openingBalance: string;
  openingBalanceDate: string;
  notes: string | null;
  updatedAt: string;
}

export interface AccountingJobLogData {
  id: string;
  organizationId: string;
  jobType: AccountingJobType;
  runKey: string;
  status: 'running' | 'completed' | 'failed';
  itemsProcessed: number;
  itemsCreated: number;
  itemsSkipped: number;
  errorSummary: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface ExpenseCategoryBreakdownItem {
  categoryId: string;
  categoryKey: string;
  categoryName: string;
  totalAmount: string;
  paidAmount: string;
  count: number;
}

export interface PropertyFinancialReportItem {
  propertyId: string;
  propertyName: string;
  rentBilled: string;
  rentCollectedNet: string;
  otherIncomeCollected: string;
  totalCashInflows: string;
  approvedExpenses: string;
  expensesPaid: string;
  operatingExpenses: string;
  utilityExpenses: string;
  maintenanceExpenses: string;
  salaryExpenses: string;
  netCashFlow: string;
  accrualOperatingMargin: string;
}

export interface AccountingSummaryReportData {
  currency: string;
  fromDate: string;
  toDate: string;
  totalExpensesApproved: string;
  thisMonthExpenses: string;
  totalExpensesPaid: string;
  totalExpensesPayable: string;
  pendingApprovalCount: number;
  overdueExpensesCount: number;
  operatingExpensesTotal: string;
  utilityExpensesTotal: string;
  maintenanceExpensesTotal: string;
  salaryExpensesTotal: string;
  assetExpensesTotal: string;
  rentBilledTotal: string;
  rentCollectedNetTotal: string;
  lateFeesCollectedRef: string;
  utilityRecoveriesBilled: string;
  otherIncomeTotal: string;
  refundsTotal: string;
  netCashOperatingBalance: string;
  byCategory: readonly ExpenseCategoryBreakdownItem[];
  monthlyTrend: readonly {
    monthKey: string;
    cashInflows: string;
    expenseOutflows: string;
    approvedExpenses: string;
    netCashMovement: string;
  }[];
}

export interface ProfitLossReportData {
  currency: string;
  fromDate: string;
  toDate: string;
  methodologyNote: string;
  accrualBasis: {
    rentRevenueBilled: string;
    otherIncomeConfirmed: string;
    totalAccrualRevenue: string;
    operatingExpensesApproved: string;
    utilityExpensesApproved: string;
    maintenanceExpensesApproved: string;
    salaryExpensesApproved: string;
    assetExpensesApproved: string;
    totalApprovedExpenses: string;
    accrualOperatingSurplusDeficit: string;
  };
  cashBasis: {
    rentCollectionsGross: string;
    refundsDeducted: string;
    rentCollectionsNet: string;
    otherIncomeReceived: string;
    totalCashInflows: string;
    expensePaymentsMade: string;
    netCashFlow: string;
  };
  byProperty: readonly PropertyFinancialReportItem[];
}

export interface CashFlowReportData {
  currency: string;
  fromDate: string;
  toDate: string;
  openingBalanceConfigured: boolean;
  openingCashBalance: string;
  openingBalanceDate: string | null;
  moneyReceivedRentNet: string;
  moneyReceivedOtherIncome: string;
  totalMoneyReceived: string;
  refundsOutflow: string;
  moneySpentExpenses: string;
  netCashMovement: string;
  closingCashBalance: string;
  dailyBuckets: readonly {
    date: string;
    cashInflows: string;
    cashOutflows: string;
    netMovement: string;
  }[];
}

export interface CreateExpenseCategoryInput {
  parentCategoryId?: string | null;
  categoryKey: string;
  displayName: string;
  description?: string | null;
  expenseDomain?: ExpenseDomain;
  allowedRoleNames?: readonly string[];
}

export interface UpdateExpenseCategoryInput {
  displayName?: string;
  description?: string | null;
  expenseDomain?: ExpenseDomain;
  isActive?: boolean;
  allowedRoleNames?: readonly string[];
}

export interface CreateVendorInput {
  vendorName: string;
  businessName?: string | null;
  contactPerson?: string | null;
  phoneNumber: string;
  email?: string | null;
  address?: string | null;
  gstin?: string | null;
  vendorCategory?: string;
  paymentDetails?: VendorPaymentDetails;
  notes?: string | null;
}

export interface UpdateVendorInput extends Partial<CreateVendorInput> {
  status?: VendorStatus;
}

export interface CreateExpenseInput {
  propertyId?: string | null;
  categoryId: string;
  subcategoryId?: string | null;
  vendorId?: string | null;
  title: string;
  description?: string | null;
  expenseType?: ExpenseType;
  amount: string;
  paymentMethod?: PaymentMethod | null;
  expenseDate: string;
  dueDate?: string | null;
  submitForApproval?: boolean;
  markPaidImmediately?: boolean;
  paidAmount?: string;
  referenceNumber?: string | null;
  billingPeriodKey?: string | null;
  utilityProvider?: string | null;
  utilityMeterId?: string | null;
  notes?: string | null;
  idempotencyKey?: string;
}

export interface UpdateExpenseInput {
  propertyId?: string | null;
  categoryId?: string;
  subcategoryId?: string | null;
  vendorId?: string | null;
  title?: string;
  description?: string | null;
  expenseType?: ExpenseType;
  amount?: string;
  expenseDate?: string;
  dueDate?: string | null;
  submitForApproval?: boolean;
  referenceNumber?: string | null;
  billingPeriodKey?: string | null;
  utilityProvider?: string | null;
  utilityMeterId?: string | null;
  notes?: string | null;
}

export interface ApproveExpenseInput {
  comments?: string | null;
}

export interface RejectExpenseInput {
  reason: string;
}

export interface MarkExpensePaidInput {
  amount: string;
  paymentMethod: PaymentMethod;
  paymentDate?: string;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface UpsertExpenseApprovalRuleInput {
  propertyId?: string | null;
  ruleName: string;
  singleLevelMaxAmount: string;
  multiLevelThresholdAmount: string;
  enforceSegregationOfDuties?: boolean;
  managerApprovalEnabled?: boolean;
  isActive?: boolean;
}

export interface CreateRecurringExpenseInput {
  propertyId?: string | null;
  categoryId: string;
  vendorId?: string | null;
  title: string;
  description?: string | null;
  expenseType?: ExpenseType;
  frequency: RecurringExpenseFrequency;
  customIntervalDays?: number | null;
  expectedAmount: string;
  startDate: string;
  endDate?: string | null;
  autoApprove?: boolean;
}

export interface UpdateRecurringExpenseInput {
  title?: string;
  description?: string | null;
  expectedAmount?: string;
  frequency?: RecurringExpenseFrequency;
  customIntervalDays?: number | null;
  endDate?: string | null;
  nextExecutionDate?: string;
  autoApprove?: boolean;
  isActive?: boolean;
}

export interface CreateMaintenanceRequestInput {
  propertyId: string;
  roomId?: string | null;
  bedId?: string | null;
  vendorId?: string | null;
  title: string;
  description?: string | null;
  maintenanceCategory: MaintenanceCategory;
  priority?: MaintenancePriority;
  estimatedCost?: string;
  actualCost?: string | null;
  requestedDate?: string;
  completionDate?: string | null;
  recordExpense?: boolean;
  expenseCategoryId?: string;
  assetType?: string;
}

export interface UpdateMaintenanceRequestInput {
  vendorId?: string | null;
  title?: string;
  description?: string | null;
  priority?: MaintenancePriority;
  estimatedCost?: string;
  actualCost?: string | null;
  status?: MaintenanceStatus;
  completionDate?: string | null;
  recordExpense?: boolean;
  expenseCategoryId?: string;
  assetType?: string;
}

export interface CreateStaffSalaryExpenseInput {
  propertyId?: string | null;
  employeeReference: string;
  employeeName: string;
  roleLabel: string;
  salaryPeriodKey: string;
  baseSalary: string;
  allowances?: string;
  deductions?: string;
  paymentStatus?: StaffSalaryStatus;
  paymentDate?: string | null;
  referenceNumber?: string | null;
  notes?: string | null;
  createLinkedExpense?: boolean;
}

export interface CreateOtherIncomeInput {
  propertyId?: string | null;
  incomeCategory: OtherIncomeCategory;
  title: string;
  description?: string | null;
  amount: string;
  receivedDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface UpsertCashFlowAccountInput {
  propertyId?: string | null;
  accountName: string;
  openingBalance: string;
  openingBalanceDate: string;
  notes?: string | null;
}

// ============================================================================
// Phase 11: Staff & Employee Management, Attendance, Shifts, Leave, Payroll
// ============================================================================

export type StaffEmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern';
export type StaffEmploymentStatus = 'active' | 'on_leave' | 'inactive' | 'terminated' | 'archived';
export type StaffAttendanceStatus =
  'present' | 'absent' | 'half_day' | 'late' | 'on_leave' | 'holiday';
export type StaffShiftType = 'morning' | 'evening' | 'night' | 'custom';
export type StaffLeaveType = 'casual' | 'sick' | 'emergency' | 'unpaid';
export type StaffLeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type StaffPayrollStatus = 'draft' | 'approved' | 'partially_paid' | 'paid' | 'cancelled';
export type StaffDocumentType = 'identity' | 'contract' | 'certificate' | 'other';
export type StaffPerformanceNoteType = 'performance' | 'commendation' | 'warning' | 'general';

export interface StaffBankDetails {
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
}

export interface StaffRoleData {
  id: string;
  organizationId: string | null;
  roleKey: string;
  displayName: string;
  description: string | null;
  rbacRoleName: string | null;
  defaultPermissions: readonly string[];
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffPropertyAssignmentData {
  id: string;
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  isPrimary: boolean;
  assignedFrom: string;
  assignedTo: string | null;
  isActive: boolean;
}

export interface StaffMemberData {
  id: string;
  organizationId: string;
  userId: string | null;
  staffCode: string;
  fullName: string;
  hasPhoto: boolean;
  photoMimeType: string | null;
  phoneNumber: string;
  email: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelation: string | null;
  joiningDate: string;
  relievingDate: string | null;
  employmentType: StaffEmploymentType;
  staffRoleId: string | null;
  designation: string;
  employmentStatus: StaffEmploymentStatus;
  bankDetails: StaffBankDetails | null;
  bankDetailsMasked: boolean;
  notes: string | null;
  assignedProperties: readonly StaffPropertyAssignmentData[];
  activeShiftName: string | null;
  activeSalaryNetMonthly: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffAttendanceData {
  id: string;
  organizationId: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  designation: string;
  propertyId: string | null;
  propertyName: string | null;
  attendanceDate: string;
  status: StaffAttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  workMinutes: number;
  notes: string | null;
  markedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffAttendanceReportData {
  fromDate: string;
  toDate: string;
  totalRecords: number;
  presentCount: number;
  absentCount: number;
  halfDayCount: number;
  lateCount: number;
  onLeaveCount: number;
  items: readonly StaffAttendanceData[];
  byStaff: readonly {
    staffId: string;
    staffCode: string;
    staffName: string;
    designation: string;
    presentDays: number;
    halfDays: number;
    absentDays: number;
    lateDays: number;
    onLeaveDays: number;
  }[];
}

export interface StaffShiftData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  shiftCode: string;
  shiftName: string;
  shiftType: StaffShiftType;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffShiftAssignmentData {
  id: string;
  organizationId: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  shiftId: string;
  shiftCode: string;
  shiftName: string;
  shiftType: StaffShiftType;
  startTime: string;
  endTime: string;
  propertyId: string | null;
  propertyName: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  notes: string | null;
  assignedByName: string | null;
  createdAt: string;
}

export interface StaffLeaveBalanceData {
  id: string;
  organizationId: string;
  staffId: string;
  leaveYear: number;
  leaveType: StaffLeaveType;
  allocatedDays: string;
  usedDays: string;
  remainingDays: string;
}

export interface StaffLeaveRequestData {
  id: string;
  organizationId: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  designation: string;
  propertyId: string | null;
  propertyName: string | null;
  requestCode: string;
  leaveType: StaffLeaveType;
  startDate: string;
  endDate: string;
  totalDays: string;
  reason: string;
  status: StaffLeaveStatus;
  reviewedByName: string | null;
  reviewedAt: string | null;
  approvalComments: string | null;
  createdAt: string;
}

export interface StaffSalaryStructureData {
  id: string;
  organizationId: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  designation: string;
  currency: string;
  basicSalary: string;
  allowances: string;
  bonuses: string;
  deductions: string;
  netMonthlySalary: string;
  effectiveFrom: string;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffSalaryRevisionData {
  id: string;
  organizationId: string;
  staffId: string;
  salaryStructureId: string;
  previousBasic: string;
  newBasic: string;
  previousAllowances: string;
  newAllowances: string;
  previousBonuses: string;
  newBonuses: string;
  previousDeductions: string;
  newDeductions: string;
  previousNet: string;
  newNet: string;
  revisionReason: string;
  effectiveFrom: string;
  changedByName: string | null;
  createdAt: string;
}

export interface StaffPayrollItemData {
  id: string;
  itemType: 'earning' | 'deduction' | 'attendance_adjustment';
  label: string;
  amount: string;
}

export interface StaffSalaryPaymentData {
  id: string;
  organizationId: string;
  payrollId: string;
  payrollCode: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  propertyId: string | null;
  propertyName: string | null;
  expenseId: string | null;
  paymentCode: string;
  currency: string;
  amount: string;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  transactionReference: string | null;
  notes: string | null;
  paidByName: string | null;
  createdAt: string;
}

export interface StaffPayrollData {
  id: string;
  organizationId: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  designation: string;
  propertyId: string | null;
  propertyName: string | null;
  payrollCode: string;
  payrollPeriodKey: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  workingDays: number;
  presentDays: string;
  halfDays: string;
  absentDays: string;
  unpaidLeaveDays: string;
  paidLeaveDays: string;
  basicAmount: string;
  allowancesAmount: string;
  bonusesAmount: string;
  grossEarnings: string;
  attendanceDeduction: string;
  otherDeductions: string;
  netPayable: string;
  paidAmount: string;
  balanceDue: string;
  status: StaffPayrollStatus;
  notes: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  items: readonly StaffPayrollItemData[];
  payments: readonly StaffSalaryPaymentData[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffDocumentData {
  id: string;
  organizationId: string;
  staffId: string;
  documentType: StaffDocumentType;
  title: string;
  documentNumberMasked: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  expiryDate: string | null;
  isArchived: boolean;
  uploadedByName: string | null;
  createdAt: string;
}

export interface StaffPerformanceNoteData {
  id: string;
  organizationId: string;
  staffId: string;
  noteType: StaffPerformanceNoteType;
  rating: number | null;
  noteContent: string;
  createdByName: string | null;
  createdAt: string;
}

export interface StaffActivityLogData {
  id: string;
  organizationId: string;
  staffId: string;
  action: string;
  entityType: string;
  entityId: string;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
  actorName: string | null;
  createdAt: string;
}

export interface StaffDetailData extends StaffMemberData {
  salaryStructure: StaffSalaryStructureData | null;
  salaryRevisions: readonly StaffSalaryRevisionData[];
  leaveBalances: readonly StaffLeaveBalanceData[];
  leaveRequests: readonly StaffLeaveRequestData[];
  shiftAssignments: readonly StaffShiftAssignmentData[];
  recentAttendance: readonly StaffAttendanceData[];
  payrolls: readonly StaffPayrollData[];
  documents: readonly StaffDocumentData[];
  performanceNotes: readonly StaffPerformanceNoteData[];
  activityLogs: readonly StaffActivityLogData[];
}

export interface StaffDashboardSummaryData {
  currency: string;
  todayDate: string;
  totalEmployees: number;
  activeEmployees: number;
  employeesOnLeave: number;
  todaysAttendanceCount: number;
  presentTodayCount: number;
  absentTodayCount: number;
  upcomingShiftsCount: number;
  pendingLeaveRequestsCount: number;
  currentMonthPayrollTotal: string;
  currentMonthPayrollPaid: string;
  pendingSalaryPaymentsTotal: string;
  byDesignation: readonly { designation: string; count: number }[];
  attendanceBreakdownToday: readonly { status: StaffAttendanceStatus; count: number }[];
}

export interface CreateStaffRoleInput {
  roleKey: string;
  displayName: string;
  description?: string | null;
  rbacRoleName?: string | null;
  defaultPermissions?: readonly string[];
}

export interface UpdateStaffRoleInput {
  displayName?: string;
  description?: string | null;
  isActive?: boolean;
  defaultPermissions?: readonly string[];
}

export interface CreateStaffInput {
  userId?: string | null;
  fullName: string;
  phoneNumber: string;
  email?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  joiningDate: string;
  employmentType?: StaffEmploymentType;
  staffRoleId?: string | null;
  designation: string;
  propertyIds: readonly string[];
  primaryPropertyId?: string | null;
  bankDetails?: StaffBankDetails;
  notes?: string | null;
  initialSalary?: {
    basicSalary: string;
    allowances?: string;
    bonuses?: string;
    deductions?: string;
  };
}

export interface UpdateStaffInput {
  fullName?: string;
  phoneNumber?: string;
  email?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  relievingDate?: string | null;
  employmentType?: StaffEmploymentType;
  staffRoleId?: string | null;
  designation?: string;
  propertyIds?: readonly string[];
  primaryPropertyId?: string | null;
  bankDetails?: StaffBankDetails;
  notes?: string | null;
}

export interface UpdateStaffStatusInput {
  employmentStatus: StaffEmploymentStatus;
  relievingDate?: string | null;
  reason?: string | null;
}

export interface MarkStaffAttendanceInput {
  staffId: string;
  propertyId?: string | null;
  attendanceDate: string;
  status: StaffAttendanceStatus;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  notes?: string | null;
}

export interface CreateStaffShiftInput {
  propertyId?: string | null;
  shiftName: string;
  shiftType: StaffShiftType;
  startTime: string;
  endTime: string;
  crossesMidnight?: boolean;
  description?: string | null;
}

export interface UpdateStaffShiftInput extends Partial<CreateStaffShiftInput> {
  isActive?: boolean;
}

export interface AssignStaffShiftInput {
  staffId: string;
  shiftId: string;
  propertyId?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  notes?: string | null;
}

export interface CreateStaffLeaveRequestInput {
  staffId: string;
  propertyId?: string | null;
  leaveType: StaffLeaveType;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface ReviewStaffLeaveRequestInput {
  decision: 'approved' | 'rejected' | 'cancelled';
  comments?: string | null;
}

export interface UpsertStaffSalaryStructureInput {
  staffId: string;
  basicSalary: string;
  allowances?: string;
  bonuses?: string;
  deductions?: string;
  effectiveFrom: string;
  revisionReason: string;
  notes?: string | null;
}

export interface GenerateStaffPayrollInput {
  payrollPeriodKey: string;
  staffId?: string | null;
  propertyId?: string | null;
  notes?: string | null;
}

export interface RecordStaffSalaryPaymentInput {
  amount: string;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  transactionReference?: string | null;
  notes?: string | null;
  linkToExpenseLedger?: boolean;
}

export interface CreateStaffPerformanceNoteInput {
  noteType?: StaffPerformanceNoteType;
  rating?: number | null;
  noteContent: string;
}

// =============================================================================
// Phase 12: Reports, Analytics & Business Intelligence Contracts
// =============================================================================

export type BiDatePreset =
  'today' | 'this_week' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export type BiReportGranularity = 'daily' | 'weekly' | 'monthly' | 'annual';

export type BiExportFormat = 'pdf' | 'xlsx' | 'csv';

export type BiReportSection =
  | 'overview'
  | 'revenue'
  | 'payments'
  | 'occupancy'
  | 'expenses'
  | 'financial'
  | 'tenants'
  | 'staff';

export interface BiBusinessOverviewData {
  currency: string;
  preset: BiDatePreset;
  fromDate: string;
  toDate: string;
  propertyId: string | null;
  financialPermitted: boolean;
  occupancyPermitted: boolean;
  tenantsPermitted: boolean;
  staffPermitted: boolean;
  totalProperties: number;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  reservedBeds: number;
  occupancyPercentage: string;
  totalActiveTenants: number;
  monthlyRevenue: string | null;
  collectedRevenue: string | null;
  accruedIncome: string | null;
  pendingRent: string | null;
  totalExpenses: string | null;
  paidExpenses: string | null;
  netProfit: string | null;
  netCashBalance: string | null;
}

export interface BiRevenueTrendPoint {
  periodKey: string;
  label: string;
  collectedNet: string;
  billedAccrued: string;
  expensesPaid: string;
  refundsTotal: string;
}

export interface BiRevenueByPropertyItem {
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  collectedNet: string;
  billedAccrued: string;
  sharePercentage: string;
}

export interface BiRevenueByMethodItem {
  method: PaymentMethod | string;
  collectedAmount: string;
  transactionCount: number;
  percentage: string;
}

export interface BiRevenueAnalyticsData {
  currency: string;
  fromDate: string;
  toDate: string;
  granularity: BiReportGranularity;
  totalCollectedNet: string;
  totalBilledAccrued: string;
  totalOtherIncome: string;
  previousPeriodFromDate: string;
  previousPeriodToDate: string;
  previousPeriodCollectedNet: string;
  periodChangeAmount: string;
  periodChangePercentage: string;
  trend: readonly BiRevenueTrendPoint[];
  byProperty: readonly BiRevenueByPropertyItem[];
  byPaymentMethod: readonly BiRevenueByMethodItem[];
}

export interface BiPaymentStatusItem {
  status: string;
  amount: string;
  count: number;
}

export interface BiPaymentByPropertyItem {
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  collectedAmount: string;
  pendingAmount: string;
  overdueAmount: string;
  refundedAmount: string;
  collectionPercentage: string;
}

export interface BiTenantPaymentRow {
  tenantId: string;
  tenantCode: string;
  fullName: string;
  propertyName: string | null;
  billedAmount: string;
  paidAmount: string;
  pendingAmount: string;
  overdueAmount: string;
  advanceCredit: string;
  collectionPercentage: string;
}

export interface BiPaymentAnalyticsData {
  currency: string;
  fromDate: string;
  toDate: string;
  totalCollected: string;
  pendingPaymentsAmount: string;
  overduePaymentsAmount: string;
  partialPaymentsAmount: string;
  advancePaymentsAmount: string;
  refundsTotal: string;
  collectionPercentage: string;
  statusBreakdown: readonly BiPaymentStatusItem[];
  byProperty: readonly BiPaymentByPropertyItem[];
  tenantReports: readonly BiTenantPaymentRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BiOccupancyByPropertyItem {
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  city: string;
  totalRooms: number;
  activeRooms: number;
  totalBeds: number;
  availableBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  reservedBeds: number;
  maintenanceBeds: number;
  inactiveBeds: number;
  occupancyPercentage: string;
}

export interface BiOccupancyByRoomItem {
  roomId: string;
  propertyId: string;
  propertyName: string;
  buildingName: string;
  floorName: string;
  roomNumber: string;
  roomType: string;
  maxCapacity: number;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  reservedBeds: number;
  maintenanceBeds: number;
  occupancyPercentage: string;
}

export interface BiOccupancyTrendPoint {
  monthKey: string;
  checkInsCount: number;
  checkOutsCount: number;
  activeAllocationsEndOfMonth: number;
  totalBedsBaseline: number;
  occupancyPercentage: string;
}

export interface BiOccupancyAnalyticsData {
  fromDate: string;
  toDate: string;
  totalRooms: number;
  totalAvailableBeds: number;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  reservedBeds: number;
  maintenanceBeds: number;
  inactiveBeds: number;
  occupancyPercentage: string;
  byProperty: readonly BiOccupancyByPropertyItem[];
  byRoom: readonly BiOccupancyByRoomItem[];
  historicalTrends: readonly BiOccupancyTrendPoint[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BiExpenseByCategoryItem {
  categoryId: string;
  categoryKey: string;
  categoryName: string;
  expenseGroup: 'electricity' | 'water' | 'maintenance' | 'food' | 'staff' | 'other';
  approvedAmount: string;
  paidAmount: string;
  balanceDue: string;
  count: number;
  percentage: string;
}

export interface BiExpenseByPropertyItem {
  propertyId: string | null;
  propertyName: string;
  approvedAmount: string;
  paidAmount: string;
  count: number;
  percentage: string;
}

export interface BiExpenseAnalyticsData {
  currency: string;
  fromDate: string;
  toDate: string;
  totalExpensesApproved: string;
  totalExpensesPaid: string;
  totalExpensesPayable: string;
  electricityExpenses: string;
  waterExpenses: string;
  maintenanceExpenses: string;
  foodExpenses: string;
  staffExpenses: string;
  otherExpenses: string;
  byCategory: readonly BiExpenseByCategoryItem[];
  byProperty: readonly BiExpenseByPropertyItem[];
  monthlyTrend: readonly {
    monthKey: string;
    approvedAmount: string;
    paidAmount: string;
  }[];
}

export interface BiMonthlyFinancialSummaryItem {
  monthKey: string;
  collectedRevenue: string;
  accruedIncome: string;
  otherIncome: string;
  approvedExpenses: string;
  paidExpenses: string;
  netOperatingIncome: string;
  outstandingAtPeriodEnd: string;
}

export interface BiPropertyProfitabilityItem {
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  collectedRevenue: string;
  accruedIncome: string;
  approvedExpenses: string;
  paidExpenses: string;
  netOperatingIncome: string;
  outstandingRent: string;
}

export interface BiOutstandingRentRow {
  invoiceId: string;
  invoiceNumber: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  propertyId: string;
  propertyName: string;
  invoiceDate: string;
  dueDate: string;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  status: string;
  daysPastDue: number;
}

export interface BiFinancialReportsData {
  currency: string;
  fromDate: string;
  toDate: string;
  incomeSummary: {
    collectedRentNet: string;
    otherIncomeConfirmed: string;
    totalCollectedIncome: string;
    accruedRentBilled: string;
    totalAccruedIncome: string;
    pendingOutstandingRent: string;
  };
  expenseSummary: {
    approvedExpensesTotal: string;
    paidExpensesCash: string;
    unpaidExpensesPayable: string;
  };
  netOperatingIncome: string;
  cashOperatingSurplus: string;
  methodologyNote: string;
  monthlySummaries: readonly BiMonthlyFinancialSummaryItem[];
  propertyProfitability: readonly BiPropertyProfitabilityItem[];
  outstandingRentItems: readonly BiOutstandingRentRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BiTenantDistributionByPropertyItem {
  propertyId: string | null;
  propertyName: string;
  activeCount: number;
  inactiveCount: number;
  pendingCount: number;
  totalCount: number;
  outstandingBalance: string;
}

export interface BiTenantReportRow {
  tenantId: string;
  tenantCode: string;
  fullName: string;
  phoneNumber: string;
  propertyName: string | null;
  status: string;
  registeredAt: string;
  lastCheckInAt: string | null;
  lastCheckOutAt: string | null;
  outstandingBalance: string;
  overdueInvoicesCount: number;
}

export interface BiTenantCheckInOutHistoryRow {
  eventType: 'check_in' | 'check_out';
  allocationCode: string;
  tenantCode: string;
  tenantName: string;
  propertyName: string;
  roomNumber: string;
  bedLabel: string;
  eventDate: string;
}

export interface BiTenantReportsData {
  currency: string;
  fromDate: string;
  toDate: string;
  totalTenants: number;
  activeTenants: number;
  inactiveTenants: number;
  pendingTenants: number;
  newRegistrationsCount: number;
  checkInsCount: number;
  checkOutsCount: number;
  totalOutstandingBalance: string | null;
  byProperty: readonly BiTenantDistributionByPropertyItem[];
  tenants: readonly BiTenantReportRow[];
  checkInOutHistory: readonly BiTenantCheckInOutHistoryRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BiStaffByPropertyItem {
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  assignedStaffCount: number;
  activeStaffCount: number;
  onLeaveStaffCount: number;
}

export interface BiStaffEmployeeReportRow {
  staffId: string;
  staffCode: string;
  fullName: string;
  designation: string;
  propertyName: string | null;
  employmentStatus: StaffEmploymentStatus;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  lateDays: number;
  leaveDaysTaken: number;
  payrollNetPayable: string | null;
  payrollPaidAmount: string | null;
}

export interface BiStaffReportsData {
  currency: string;
  fromDate: string;
  toDate: string;
  payrollPermitted: boolean;
  totalEmployees: number;
  activeEmployees: number;
  onLeaveEmployees: number;
  attendanceSummary: {
    totalRecords: number;
    present: number;
    absent: number;
    halfDay: number;
    late: number;
    onLeave: number;
  };
  monthlyAttendanceTrend: readonly {
    monthKey: string;
    present: number;
    absent: number;
    halfDay: number;
    late: number;
  }[];
  leaveSummary: {
    totalRequests: number;
    approved: number;
    pending: number;
    rejected: number;
    totalApprovedDays: string;
  };
  payrollSummary: {
    totalPayrolls: number;
    grossEarningsTotal: string | null;
    netPayableTotal: string | null;
    paidTotal: string | null;
    pendingTotal: string | null;
  };
  salaryPaymentSummary: {
    paymentsCount: number;
    totalDisbursed: string | null;
  };
  byProperty: readonly BiStaffByPropertyItem[];
  employees: readonly BiStaffEmployeeReportRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// =============================================================================
// Phase 16: Complaints Management & Profile Preferences Contracts
// =============================================================================

export interface UpdateUserPreferencesInput {
  preferredLanguage?: SupportedLocale;
  preferredTheme?: ThemeMode;
}

export type ComplaintCategory =
  | 'water_problems'
  | 'electricity_problems'
  | 'wifi_internet'
  | 'food_quality'
  | 'room_cleaning'
  | 'bathroom_plumbing'
  | 'maintenance'
  | 'security'
  | 'other';

export type ComplaintPriority = 'low' | 'medium' | 'high' | 'urgent';

export type ComplaintStatus =
  'submitted' | 'acknowledged' | 'in_progress' | 'resolved' | 'reopened';

export interface ComplaintSummaryData {
  totalComplaints: number;
  submittedCount: number;
  acknowledgedCount: number;
  inProgressCount: number;
  resolvedCount: number;
  reopenedCount: number;
  openComplaintsCount: number;
  urgentOpenCount: number;
}

export interface ComplaintData {
  id: string;
  organizationId: string;
  propertyId: string | null;
  propertyName: string | null;
  roomId: string | null;
  bedId: string | null;
  tenantId: string | null;
  tenantName: string | null;
  reportedByUserId: string;
  reportedByName: string;
  complaintCode: string;
  category: ComplaintCategory;
  title: string;
  description: string;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  ownerResponse: string | null;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  reopenedCount: number;
  commentsCount: number;
  attachmentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintCommentData {
  id: string;
  complaintId: string;
  authorUserId: string;
  authorName: string;
  authorRole: 'tenant' | 'owner_staff';
  commentText: string;
  createdAt: string;
}

export interface ComplaintAttachmentData {
  id: string;
  complaintId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ComplaintStatusHistoryData {
  id: string;
  complaintId: string;
  previousStatus: ComplaintStatus | null;
  newStatus: ComplaintStatus;
  changedByUserId: string;
  changedByName: string;
  note: string | null;
  createdAt: string;
}

export interface ComplaintDetailData extends ComplaintData {
  comments: readonly ComplaintCommentData[];
  attachments: readonly ComplaintAttachmentData[];
  statusHistory: readonly ComplaintStatusHistoryData[];
}

export interface ComplaintListPayload {
  summary: ComplaintSummaryData;
  items: readonly ComplaintData[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CreateComplaintInput {
  propertyId?: string;
  tenantId?: string;
  roomId?: string;
  bedId?: string;
  category: ComplaintCategory;
  title: string;
  description: string;
  priority?: ComplaintPriority;
}

export interface UpdateComplaintInput {
  status?: ComplaintStatus;
  priority?: ComplaintPriority;
  ownerResponse?: string | null;
  note?: string;
}

export interface ReopenComplaintInput {
  reason: string;
}

export interface CreateComplaintCommentInput {
  commentText: string;
}

// =============================================================================
// Phase 17: PG Discovery Marketplace, SEO Growth, Enquiries, Reviews & Admin
// =============================================================================

export type PgMarketplaceType = 'boys' | 'girls' | 'co_living';
export type PgListingStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended';
export type MarketplaceRoomType = 'single' | 'double' | 'triple' | 'four_sharing' | 'dormitory';
export type MarketplaceSortBy = 'relevance' | 'rent_asc' | 'rent_desc' | 'newest' | 'availability';
export type EnquiryStatus =
  | 'new'
  | 'contacted'
  | 'visit_scheduled'
  | 'interested'
  | 'converted'
  | 'not_interested'
  | 'closed';
export type ListingReviewStatus = 'pending_moderation' | 'published' | 'rejected' | 'flagged';
export type ReferralStatus = 'invited' | 'registered' | 'listing_published' | 'cancelled';

export interface PgListingPhotoData {
  id: string;
  listingId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  isCover: boolean;
  sortOrder: number;
  url: string;
  createdAt: string;
}

export interface RoomAvailabilityBreakdownItem {
  roomType: MarketplaceRoomType;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  monthlyRentMin: number;
  monthlyRentMax: number;
}

export interface PublicPgListingCardData {
  id: string;
  stateSlug: string;
  citySlug: string;
  localitySlug: string;
  listingSlug: string;
  fullSlug: string;
  title: string;
  tagline: string | null;
  description: string;
  pgType: PgMarketplaceType;
  locality: string;
  city: string;
  state: string;
  pincode: string;
  landmark: string | null;
  monthlyRentMin: number;
  monthlyRentMax: number;
  securityDeposit: number;
  foodIncluded: boolean;
  wifiAvailable: boolean;
  laundryAvailable: boolean;
  parkingAvailable: boolean;
  acAvailable: boolean;
  attachedBathroom: boolean;
  availableRoomTypes: readonly MarketplaceRoomType[];
  facilities: readonly string[];
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  availabilityUpdatedAt: string;
  averageRating: number;
  reviewCount: number;
  coverPhoto: PgListingPhotoData | null;
  sourceLocale: SupportedLocale;
  publishedAt: string | null;
}

export interface PublicPgListingDetailData extends PublicPgListingCardData {
  addressLine: string;
  googleMapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  contactName: string;
  contactPhone: string;
  contactWhatsapp: string | null;
  contactEmail: string | null;
  rules: readonly string[];
  roomAvailability: readonly RoomAvailabilityBreakdownItem[];
  photos: readonly PgListingPhotoData[];
  reviews: readonly PgListingReviewData[];
  similarListings: readonly PublicPgListingCardData[];
}

export interface OwnerPgListingData extends PublicPgListingCardData {
  organizationId: string;
  propertyId: string;
  propertyName: string;
  addressLine: string;
  googleMapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  contactName: string;
  contactPhone: string;
  contactWhatsapp: string | null;
  contactEmail: string | null;
  rules: readonly string[];
  roomAvailability: readonly RoomAvailabilityBreakdownItem[];
  photos: readonly PgListingPhotoData[];
  status: PgListingStatus;
  moderationReason: string | null;
  moderatedAt: string | null;
  viewCount: number;
  enquiryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceLocationData {
  id: string;
  stateName: string;
  stateSlug: string;
  cityName: string;
  citySlug: string;
  localityName: string | null;
  localitySlug: string | null;
  landmarkName: string | null;
  landmarkType: 'it_park' | 'college' | 'metro' | 'hub';
  seoTitle: string | null;
  seoDescription: string | null;
  listingCount: number;
}

export interface MarketplaceSearchQuery {
  q?: string;
  city?: string;
  locality?: string;
  state?: string;
  pincode?: string;
  landmark?: string;
  pgType?: PgMarketplaceType;
  maxRent?: number;
  minRent?: number;
  minAvailableBeds?: number;
  foodIncluded?: boolean;
  wifiAvailable?: boolean;
  laundryAvailable?: boolean;
  parkingAvailable?: boolean;
  acAvailable?: boolean;
  attachedBathroom?: boolean;
  roomType?: MarketplaceRoomType;
  sortBy?: MarketplaceSortBy;
  page?: number;
  limit?: number;
}

export interface MarketplaceSearchPayload {
  items: readonly PublicPgListingCardData[];
  activeLocation: MarketplaceLocationData | null;
  availableCities: readonly {
    cityName: string;
    citySlug: string;
    stateSlug: string;
    count: number;
  }[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface UpsertPgListingInput {
  propertyId: string;
  title: string;
  tagline?: string | null;
  description: string;
  pgType: PgMarketplaceType;
  addressLine: string;
  locality: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string | null;
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  contactName: string;
  contactPhone: string;
  contactWhatsapp?: string | null;
  contactEmail?: string | null;
  monthlyRentMin?: number;
  monthlyRentMax?: number;
  securityDeposit?: number;
  foodIncluded?: boolean;
  wifiAvailable?: boolean;
  laundryAvailable?: boolean;
  parkingAvailable?: boolean;
  acAvailable?: boolean;
  attachedBathroom?: boolean;
  availableRoomTypes?: readonly MarketplaceRoomType[];
  facilities?: readonly string[];
  rules?: readonly string[];
  sourceLocale?: SupportedLocale;
}

export interface MarketplaceEnquiryData {
  id: string;
  organizationId: string;
  listingId: string;
  listingTitle: string;
  listingSlug: string;
  propertyId: string;
  enquiryCode: string;
  visitorName: string;
  visitorEmail: string;
  visitorPhone: string;
  preferredMoveInDate: string | null;
  preferredRoomType: 'any' | MarketplaceRoomType;
  occupantsCount: number;
  message: string;
  status: EnquiryStatus;
  followUpNotes: string | null;
  handledByUserId: string | null;
  lastContactedAt: string | null;
  sourceLocale: SupportedLocale;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMarketplaceEnquiryInput {
  visitorName: string;
  visitorEmail: string;
  visitorPhone: string;
  preferredMoveInDate?: string | null;
  preferredRoomType?: 'any' | MarketplaceRoomType;
  occupantsCount?: number;
  message: string;
  sourceLocale?: SupportedLocale;
}

export interface UpdateMarketplaceEnquiryInput {
  status?: EnquiryStatus;
  followUpNotes?: string | null;
}

export interface PgListingReviewData {
  id: string;
  listingId: string;
  listingTitle?: string;
  reviewerName: string;
  rating: number;
  title: string;
  commentText: string;
  isVerifiedStay: boolean;
  status: ListingReviewStatus;
  ownerResponse: string | null;
  ownerRespondedAt: string | null;
  moderationNote: string | null;
  reportCount: number;
  editCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateListingReviewInput {
  rating: number;
  title: string;
  commentText: string;
}

export interface UpdateListingReviewInput {
  rating?: number;
  title?: string;
  commentText?: string;
}

export interface ReviewEligibilityPayload {
  eligible: boolean;
  reason?: string;
  existingReview: PgListingReviewData | null;
}

export interface ModerateListingInput {
  action: 'approve' | 'reject' | 'suspend' | 'reinstate';
  reason?: string;
}

export interface ModerateReviewInput {
  action: 'approve' | 'reject' | 'flag';
  note?: string;
}

export interface ReportListingOrReviewInput {
  reporterName: string;
  reporterEmail: string;
  reason: string;
}

export interface OwnerReferralData {
  id: string;
  referralCode: string;
  referredName: string;
  referredEmail: string;
  referredPhone: string | null;
  status: ReferralStatus;
  completedAt: string | null;
  createdAt: string;
}

export interface CreateOwnerReferralInput {
  referredName: string;
  referredEmail: string;
  referredPhone?: string | null;
}

export interface PgListingReportItem {
  id: string;
  listingId: string;
  listingTitle: string;
  listingFullSlug: string;
  reporterName: string;
  reporterEmail: string;
  reason: string;
  status: 'open' | 'reviewed' | 'dismissed';
  resolutionNote: string | null;
  createdAt: string;
}

export interface CreateMarketplaceLocationInput {
  stateName: string;
  cityName: string;
  localityName?: string | null;
  landmarkName?: string | null;
  landmarkType?: 'it_park' | 'college' | 'metro' | 'hub';
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export interface MarketplaceOwnerAnalyticsData {
  totalListings: number;
  publishedListings: number;
  pendingReviewListings: number;
  totalViews: number;
  totalEnquiries: number;
  convertedEnquiries: number;
  conversionRatePct: number;
  topListings: readonly {
    id: string;
    title: string;
    fullSlug: string;
    status: PgListingStatus;
    viewCount: number;
    enquiryCount: number;
    availableBeds: number;
    averageRating: number;
  }[];
  dailyViews: readonly { date: string; views: number }[];
}

export interface MarketplaceAdminAnalyticsData {
  totalPublishedListings: number;
  pendingReviewListings: number;
  suspendedListings: number;
  totalRegisteredOwners: number;
  totalPublicViews: number;
  totalEnquiries: number;
  openListingReports: number;
  pendingModerationReviews: number;
  cityDistribution: readonly {
    city: string;
    state: string;
    citySlug: string;
    stateSlug: string;
    publishedCount: number;
    totalAvailableBeds: number;
  }[];
}

export interface MarketplaceSitemapEntry {
  urlPath: string;
  lastModified: string;
  type: 'listing' | 'city' | 'locality';
}

// =============================================================================
// Phase 18: SaaS Subscription Management, Monetisation & Payment Automation
// =============================================================================

export type SubscriptionBillingCycle = 'monthly' | 'yearly';

export type SubscriptionStatus =
  'active' | 'trialing' | 'past_due' | 'grace_period' | 'expired' | 'cancelled';

export type SubscriptionInvoiceStatus =
  'draft' | 'issued' | 'paid' | 'partially_paid' | 'failed' | 'refunded' | 'void';

export type SaasPaymentTransactionStatus =
  'created' | 'pending' | 'captured' | 'failed' | 'refunded' | 'partially_refunded';

export type PromotionalCouponDiscountType = 'percentage' | 'fixed';

export interface SubscriptionFeatureFlags {
  advancedReports?: boolean;
  paymentTracking?: boolean;
  expenseManagement?: boolean;
  emailNotifications?: boolean;
  automatedReminders?: boolean;
  prioritySupport?: boolean;
  advancedRoleManagement?: boolean;
  customConfig?: boolean;
  apiExports?: boolean;
}

export interface SubscriptionPlanData {
  id: string;
  code: string;
  name: string;
  tagline: string;
  description: string;
  billingCycleDefault: SubscriptionBillingCycle;
  monthlyPriceInr: string;
  yearlyPriceInr: string;
  taxRatePercent: string;
  maxProperties: number | null;
  maxRooms: number | null;
  maxBeds: number | null;
  maxTenants: number | null;
  maxStaffAccounts: number | null;
  featureFlags: SubscriptionFeatureFlags;
  gracePeriodDays: number;
  trialDays: number;
  sortOrder: number;
  isDefaultFree: boolean;
  isActive: boolean;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionUsageData {
  propertiesCount: number;
  roomsCount: number;
  bedsCount: number;
  tenantsCount: number;
  staffCount: number;
  lastComputedAt: string;
}

export interface OwnerSubscriptionSummaryData {
  id: string;
  organizationId: string;
  organizationName: string;
  plan: SubscriptionPlanData;
  billingCycle: SubscriptionBillingCycle;
  status: SubscriptionStatus;
  autoRenew: boolean;
  currentPeriodStart: string;
  currentPeriodEnd: string | null;
  gracePeriodEndsAt: string | null;
  remainingDays: number | null;
  isInGracePeriod: boolean;
  isExpired: boolean;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  cancellationReason: string | null;
  pendingPlan: { id: string; code: string; name: string } | null;
  pendingBillingCycle: SubscriptionBillingCycle | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionInvoiceData {
  id: string;
  organizationId: string;
  subscriptionId: string;
  invoiceNumber: string;
  billingCycle: SubscriptionBillingCycle;
  periodStart: string;
  periodEnd: string;
  customerNameSnapshot: string;
  customerEmailSnapshot: string | null;
  customerGstinSnapshot: string | null;
  planNameSnapshot: string;
  currency: string;
  subtotalAmount: string;
  discountAmount: string;
  taxableAmount: string;
  cgstRatePercent: string;
  sgstRatePercent: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  totalAmount: string;
  amountPaid: string;
  status: SubscriptionInvoiceStatus;
  issuedAt: string;
  dueAt: string;
  paidAt: string | null;
  gatewayReference: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SaasPaymentTransactionData {
  id: string;
  organizationId: string;
  organizationName?: string;
  subscriptionId: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  targetPlanCode: string;
  targetPlanName: string;
  targetBillingCycle: SubscriptionBillingCycle;
  gatewayProvider: string;
  gatewayMode: 'test' | 'live';
  gatewayOrderId: string;
  gatewayPaymentId: string | null;
  gatewayRefundId: string | null;
  paymentMethod: string | null;
  currency: string;
  amount: string;
  refundedAmount: string;
  status: SaasPaymentTransactionStatus;
  signatureVerified: boolean;
  failureCode: string | null;
  failureReason: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface SubscriptionEventData {
  id: string;
  eventType: string;
  fromPlanCode: string | null;
  toPlanCode: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface OwnerSubscriptionDashboardPayload {
  subscription: OwnerSubscriptionSummaryData;
  usage: SubscriptionUsageData;
  overLimitFields: readonly ('properties' | 'rooms' | 'beds' | 'tenants' | 'staff')[];
  availablePlans: readonly SubscriptionPlanData[];
  recentInvoices: readonly SubscriptionInvoiceData[];
  recentTransactions: readonly SaasPaymentTransactionData[];
  recentEvents: readonly SubscriptionEventData[];
}

export interface PromotionalCouponData {
  id: string;
  code: string;
  description: string;
  discountType: PromotionalCouponDiscountType;
  discountValue: string;
  maxDiscountInr: string | null;
  minAmountInr: string;
  applicablePlanCodes: readonly string[] | null;
  maxRedemptions: number | null;
  redemptionCount: number;
  validFrom: string;
  validUntil: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CouponPreviewResult {
  couponCode: string;
  description: string;
  subtotalAmount: string;
  discountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  taxAmount: string;
  totalAmount: string;
}

export interface CreateSubscriptionCheckoutInput {
  planCode: string;
  billingCycle: SubscriptionBillingCycle;
  couponCode?: string | null;
  preferredMethod?: 'upi' | 'card' | 'netbanking' | 'wallet';
  idempotencyKey?: string;
}

export interface CreateSubscriptionCheckoutResult {
  transaction: SaasPaymentTransactionData;
  invoice: SubscriptionInvoiceData;
  razorpayOrder: {
    orderId: string;
    amountPaise: number;
    currency: string;
    keyId: string | null;
    mode: 'test' | 'live';
    customerName: string;
    customerEmail: string | null;
  };
}

export interface VerifySubscriptionPaymentInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  paymentMethod?: 'upi' | 'card' | 'netbanking' | 'wallet';
}

export interface RecordSubscriptionPaymentFailureInput {
  razorpayOrderId: string;
  failureCode?: string;
  failureReason: string;
}

export interface DowngradeSubscriptionInput {
  targetPlanCode: string;
  billingCycle?: SubscriptionBillingCycle;
  immediate?: boolean;
  reason?: string;
}

export interface CancelSubscriptionInput {
  immediate?: boolean;
  reason?: string;
}

export interface CreateOrUpdateSubscriptionPlanInput {
  code?: string;
  name: string;
  tagline?: string;
  description?: string;
  billingCycleDefault?: SubscriptionBillingCycle;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  taxRatePercent?: number;
  maxProperties?: number | null;
  maxRooms?: number | null;
  maxBeds?: number | null;
  maxTenants?: number | null;
  maxStaffAccounts?: number | null;
  featureFlags?: SubscriptionFeatureFlags;
  gracePeriodDays?: number;
  trialDays?: number;
  sortOrder?: number;
  isActive?: boolean;
  isPublic?: boolean;
}

export interface CreatePromotionalCouponInput {
  code: string;
  description?: string;
  discountType: PromotionalCouponDiscountType;
  discountValue: number;
  maxDiscountInr?: number | null;
  minAmountInr?: number;
  applicablePlanCodes?: readonly string[] | null;
  maxRedemptions?: number | null;
  validUntil?: string | null;
  isActive?: boolean;
}

export interface AdminExtendSubscriptionInput {
  extendDays: number;
  targetPlanCode?: string;
  reason: string;
}

export interface AdminRefundSubscriptionTxInput {
  amountInr?: number;
  reason: string;
}

export interface SuperAdminRevenueAnalyticsData {
  totalRegisteredOwners: number;
  totalOrganizations: number;
  totalProperties: number;
  freeSubscribers: number;
  paidSubscribers: number;
  activeSubscriptions: number;
  graceSubscriptions: number;
  expiredSubscriptions: number;
  cancelledSubscriptions: number;
  mrrInr: string;
  arrInr: string;
  totalSuccessfulPayments: number;
  totalCollectedRevenueInr: string;
  failedPaymentsCount: number;
  conversionRatePct: number;
  planBreakdown: readonly {
    planCode: string;
    planName: string;
    monthlyPriceInr: string;
    subscriberCount: number;
  }[];
}
