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
  | 'booking'
  | 'complaint'
  | 'maintenance'
  | 'announcement';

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
