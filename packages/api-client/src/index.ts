import type {
  ActiveWorkspaceContext,
  AllocationDashboardSummaryData,
  AllocationListPayload,
  AllocationStatus,
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthSessionData,
  AvailabilityCalendarPayload,
  AvailabilityCalendarView,
  AvailabilityOverviewPayload,
  BedAllocationDetailData,
  BedData,
  BedListPayload,
  BedReservationData,
  BedStatus,
  BuildingData,
  BusinessProfileData,
  CheckinAllocationInput,
  CheckoutAllocationInput,
  ContactInquiryInput,
  ContactInquiryReceipt,
  ConvertReservationInput,
  CreateBedAllocationInput,
  CreateBedInput,
  CreateBedReservationInput,
  CreateBuildingInput,
  CreateFloorInput,
  CreateOrganizationRequest,
  CreatePropertyInput,
  CreateRoomInput,
  DashboardActivityPayload,
  DashboardAnalyticsData,
  DashboardNotificationsPayload,
  DashboardOverviewPayload,
  DashboardPeriod,
  DashboardPreferenceData,
  DashboardPropertyDistributionData,
  DashboardPropertyOverviewItem,
  DashboardPropertySortField,
  FloorData,
  ForgotPasswordRequest,
  HealthStatusData,
  KpiCardItem,
  LoginRequest,
  OnboardingProgressData,
  OnboardingStatePayload,
  OrganizationMemberItem,
  OrganizationPreferencesData,
  OrganizationSummary,
  PermissionSummary,
  PricingHistoryListPayload,
  PropertyData,
  PropertyOccupancyPayload,
  PropertySettingsData,
  PropertyStatus,
  ReadinessStatusData,
  RegisterRequest,
  ReservationListPayload,
  ReservationStatus,
  ResetPasswordRequest,
  RoleSummary,
  RoomAvailabilitySummary,
  RoomData,
  RoomDetailData,
  RoomListPayload,
  RoomStatus,
  RoomType,
  RoomTypePricingDefaultData,
  SortDirection,
  TenantAllocationsPayload,
  TenantData,
  TenantDetailData,
  TenantDocumentData,
  TenantDocumentVerificationStatus,
  TenantHistoryPayload,
  TenantListPayload,
  TenantListQuery,
  TenantNoteData,
  TenantStatus,
  TenantSummaryData,
  TransferAllocationInput,
  UpdateBedAllocationInput,
  UpdateBedInput,
  UpdateBedReservationInput,
  UpdateBuildingInput,
  UpdateFloorInput,
  UpdateMemberRoleRequest,
  UpdateOnboardingProgressInput,
  UpdateOrganizationRequest,
  UpdatePropertyInput,
  UpdateRoomInput,
  UpdateTenantInput,
  UpdateTenantStatusInput,
  UpsertBusinessProfileInput,
  UpsertOrganizationPreferencesInput,
  UpsertPropertySettingsInput,
  UpsertRoomTypePricingDefaultInput,
  VerifyEmailRequest,
  VerifyTenantDocumentInput,
  VersionInfoData,
  CreateTenantInput,
  AdditionalChargeCategoryData,
  AdditionalChargeData,
  AdjustInvoiceInput,
  ApplyLateFeeInput,
  BillingCycleData,
  BillingDiscountData,
  BillingMonthlyTrendPoint,
  BillingReportsSummaryData,
  BulkGenerateInvoicesInput,
  ChargeStatus,
  CreateAdditionalChargeInput,
  CreateBillingDiscountInput,
  CreateLateFeePolicyInput,
  CreateUtilityMeterInput,
  CreateUtilityReadingInput,
  GenerateSingleInvoiceInput,
  InvoiceAdjustmentData,
  InvoiceData,
  InvoiceDetailData,
  InvoiceGenerationLogData,
  InvoiceStatus,
  LateFeePolicyData,
  LateFeeRecordData,
  RentRevisionHistoryItem,
  RentSettingData,
  RentSettingScopeType,
  TenantBillingLedgerPayload,
  UpdateAdditionalChargeInput,
  UpsertBillingCycleInput,
  UpsertRentSettingInput,
  UtilityMeterData,
  UtilityReadingData,
  CreatePaymentInput,
  CreateRazorpayOrderInput,
  CreateReconciliationInput,
  CreateRefundInput,
  PaymentData,
  PaymentDetailData,
  PaymentMethod,
  PaymentReceiptData,
  PaymentReconciliationData,
  PaymentRefundData,
  PaymentReminderData,
  PaymentReminderLogData,
  PaymentReportsSummaryData,
  PaymentStatus,
  RazorpayOrderData,
  TenantPaymentLedgerPayload,
  UpsertPaymentReminderInput,
  VerifyRazorpayPaymentInput,
  AccountingJobLogData,
  AccountingSummaryReportData,
  ApproveExpenseInput,
  CashFlowAccountData,
  CashFlowReportData,
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CreateMaintenanceRequestInput,
  CreateOtherIncomeInput,
  CreateRecurringExpenseInput,
  CreateStaffSalaryExpenseInput,
  CreateVendorInput,
  ExpenseApprovalRuleData,
  ExpenseAttachmentData,
  ExpenseAttachmentType,
  ExpenseCategoryData,
  ExpenseData,
  ExpenseDetailData,
  ExpenseStatus,
  ExpenseType,
  MaintenanceRequestData,
  MaintenanceStatus,
  MarkExpensePaidInput,
  OtherIncomeData,
  ProfitLossReportData,
  PropertyFinancialReportItem,
  RecurringExpenseData,
  RejectExpenseInput,
  StaffSalaryExpenseData,
  UpdateExpenseCategoryInput,
  UpdateExpenseInput,
  UpdateMaintenanceRequestInput,
  UpdateRecurringExpenseInput,
  UpdateVendorInput,
  UpsertCashFlowAccountInput,
  UpsertExpenseApprovalRuleInput,
  VendorData,
  VendorStatus,
  AssignStaffShiftInput,
  CreateStaffInput,
  CreateStaffLeaveRequestInput,
  CreateStaffPerformanceNoteInput,
  CreateStaffRoleInput,
  CreateStaffShiftInput,
  GenerateStaffPayrollInput,
  MarkStaffAttendanceInput,
  RecordStaffSalaryPaymentInput,
  ReviewStaffLeaveRequestInput,
  StaffAttendanceData,
  StaffAttendanceReportData,
  StaffAttendanceStatus,
  StaffDashboardSummaryData,
  StaffDetailData,
  StaffDocumentData,
  StaffDocumentType,
  StaffEmploymentStatus,
  StaffEmploymentType,
  StaffLeaveBalanceData,
  StaffLeaveRequestData,
  StaffLeaveStatus,
  StaffMemberData,
  StaffPayrollData,
  StaffPayrollStatus,
  StaffPerformanceNoteData,
  StaffRoleData,
  StaffSalaryPaymentData,
  StaffSalaryStructureData,
  StaffShiftAssignmentData,
  StaffShiftData,
  UpdateStaffInput,
  UpdateStaffRoleInput,
  UpdateStaffShiftInput,
  UpdateStaffStatusInput,
  UpsertStaffSalaryStructureInput,
  BiBusinessOverviewData,
  BiDatePreset,
  BiExpenseAnalyticsData,
  BiExportFormat,
  BiFinancialReportsData,
  BiOccupancyAnalyticsData,
  BiPaymentAnalyticsData,
  BiReportGranularity,
  BiReportSection,
  BiRevenueAnalyticsData,
  BiStaffReportsData,
  BiTenantReportsData,
  ComplaintAttachmentData,
  ComplaintCategory,
  ComplaintCommentData,
  ComplaintDetailData,
  ComplaintListPayload,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintSummaryData,
  CreateComplaintCommentInput,
  CreateComplaintInput,
  CreateListingReviewInput,
  CreateMarketplaceEnquiryInput,
  CreateMarketplaceLocationInput,
  CreateOwnerReferralInput,
  EnquiryStatus,
  ListingReviewStatus,
  MarketplaceAdminAnalyticsData,
  MarketplaceEnquiryData,
  MarketplaceLocationData,
  MarketplaceOwnerAnalyticsData,
  MarketplaceSearchPayload,
  MarketplaceSearchQuery,
  MarketplaceSitemapEntry,
  ModerateListingInput,
  ModerateReviewInput,
  AdminExtendSubscriptionInput,
  AdminRefundSubscriptionTxInput,
  CancelSubscriptionInput,
  CouponPreviewResult,
  CreateOrUpdateSubscriptionPlanInput,
  CreatePromotionalCouponInput,
  CreateSubscriptionCheckoutInput,
  CreateSubscriptionCheckoutResult,
  DowngradeSubscriptionInput,
  OwnerSubscriptionDashboardPayload,
  OwnerSubscriptionSummaryData,
  PromotionalCouponData,
  RecordSubscriptionPaymentFailureInput,
  SaasPaymentTransactionData,
  SaasPaymentTransactionStatus,
  SubscriptionBillingCycle,
  SubscriptionInvoiceData,
  SubscriptionPlanData,
  SubscriptionStatus,
  SuperAdminRevenueAnalyticsData,
  VerifySubscriptionPaymentInput,
  OwnerPgListingData,
  OwnerReferralData,
  PgListingPhotoData,
  PgListingReportItem,
  PgListingReviewData,
  PgListingStatus,
  PublicPgListingDetailData,
  ReopenComplaintInput,
  ReportListingOrReviewInput,
  ReviewEligibilityPayload,
  UpdateComplaintInput,
  UpdateListingReviewInput,
  UpdateMarketplaceEnquiryInput,
  UpdateUserPreferencesInput,
  UpsertPgListingInput,
} from '@roomorah/shared-types';

export type ApiClientErrorKind = 'network' | 'timeout' | 'http' | 'parse';

export class ApiClientError extends Error {
  readonly kind: ApiClientErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly requestId?: string;

  constructor(
    message: string,
    options: {
      kind: ApiClientErrorKind;
      status?: number;
      code?: string;
      requestId?: string;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = 'ApiClientError';
    this.kind = options.kind;
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  defaultHeaders?: Record<string, string>;
  credentials?: RequestCredentials;
  clientType?: 'web' | 'mobile';
  getAccessToken?: () => string | null;
  getCsrfToken?: () => string | null;
}

const DEFAULT_TIMEOUT_MS = 10_000;

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const pairs = document.cookie.split(';');
  for (const pair of pairs) {
    const [rawKey, ...rest] = pair.trim().split('=');
    if (rawKey === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export class RoomorahApiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: typeof fetch;
  private readonly defaultHeaders: Record<string, string>;
  private readonly credentials?: RequestCredentials;
  private readonly clientType?: 'web' | 'mobile';
  private readonly getAccessToken?: () => string | null;
  private readonly getCsrfToken?: () => string | null;

  constructor(config: ApiClientConfig) {
    if (!config.baseUrl) {
      throw new Error('RoomorahApiClient requires a non-empty baseUrl');
    }
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = config.fetchImpl;
    this.defaultHeaders = config.defaultHeaders ?? {};
    this.credentials = config.credentials;
    this.clientType = config.clientType;
    this.getAccessToken = config.getAccessToken;
    this.getCsrfToken = config.getCsrfToken;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<ApiSuccessResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const method = (init.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...this.defaultHeaders,
      ...(init.headers as Record<string, string> | undefined),
    };

    if (this.clientType) {
      headers['X-Client-Type'] = this.clientType;
    }

    const accessToken = this.getAccessToken?.();
    if (accessToken && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !accessToken) {
      const csrfToken = this.getCsrfToken?.() ?? readBrowserCookie('rmh_csrf');
      if (csrfToken && !headers['X-CSRF-Token']) {
        headers['X-CSRF-Token'] = csrfToken;
      }
    }

    const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
    if (init.body && !isFormData && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    try {
      const fetchFn = this.fetchImpl ?? globalThis.fetch;
      response = await fetchFn(url, {
        ...init,
        headers,
        credentials: init.credentials ?? this.credentials,
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiClientError('Request timed out while contacting Roomorah API', {
          kind: 'timeout',
          cause: error,
        });
      }
      throw new ApiClientError('Network error while contacting Roomorah API', {
        kind: 'network',
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }

    let payload: ApiSuccessResponse<T> | ApiErrorResponse;
    try {
      payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
    } catch (error) {
      throw new ApiClientError(`Invalid JSON response (HTTP ${response.status})`, {
        kind: 'parse',
        status: response.status,
        cause: error,
      });
    }

    if (!response.ok || !payload.success) {
      const errorPayload = !payload.success ? payload : undefined;
      throw new ApiClientError(
        errorPayload?.error.message ?? `API request failed with status ${response.status}`,
        {
          kind: 'http',
          status: response.status,
          code: errorPayload?.error.code,
          requestId: errorPayload?.meta?.requestId,
        },
      );
    }

    return payload;
  }

  // System & Public
  getHealth(): Promise<ApiSuccessResponse<HealthStatusData>> {
    return this.request<HealthStatusData>('/api/v1/health');
  }

  getReady(): Promise<ApiSuccessResponse<ReadinessStatusData>> {
    return this.request<ReadinessStatusData>('/api/v1/ready');
  }

  getVersion(): Promise<ApiSuccessResponse<VersionInfoData>> {
    return this.request<VersionInfoData>('/api/v1/version');
  }

  submitContactInquiry(
    input: ContactInquiryInput,
  ): Promise<ApiSuccessResponse<ContactInquiryReceipt>> {
    return this.request<ContactInquiryReceipt>('/api/v1/contact', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // Authentication
  register(input: RegisterRequest): Promise<ApiSuccessResponse<AuthSessionData>> {
    return this.request<AuthSessionData>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  login(input: LoginRequest): Promise<ApiSuccessResponse<AuthSessionData>> {
    return this.request<AuthSessionData>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  logout(refreshToken?: string): Promise<ApiSuccessResponse<{ loggedOut: boolean }>> {
    return this.request<{ loggedOut: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
  }

  logoutAll(): Promise<ApiSuccessResponse<{ revokedSessions: number }>> {
    return this.request<{ revokedSessions: number }>('/api/v1/auth/logout-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  refresh(refreshToken?: string): Promise<ApiSuccessResponse<AuthSessionData>> {
    return this.request<AuthSessionData>('/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
  }

  getMe(): Promise<ApiSuccessResponse<AuthSessionData>> {
    return this.request<AuthSessionData>('/api/v1/auth/me');
  }

  forgotPassword(
    input: ForgotPasswordRequest,
  ): Promise<ApiSuccessResponse<{ accepted: boolean; message: string }>> {
    return this.request<{ accepted: boolean; message: string }>('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  resetPassword(
    input: ResetPasswordRequest,
  ): Promise<ApiSuccessResponse<{ passwordReset: boolean }>> {
    return this.request<{ passwordReset: boolean }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  verifyEmail(input: VerifyEmailRequest): Promise<ApiSuccessResponse<{ verified: boolean }>> {
    return this.request<{ verified: boolean }>('/api/v1/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  resendVerification(
    email?: string,
  ): Promise<ApiSuccessResponse<{ sent: boolean; message: string }>> {
    return this.request<{ sent: boolean; message: string }>('/api/v1/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify(email ? { email } : {}),
    });
  }

  // Organizations & Memberships
  createOrganization(input: CreateOrganizationRequest): Promise<
    ApiSuccessResponse<{
      organization: OrganizationSummary;
      activeWorkspace: ActiveWorkspaceContext;
    }>
  > {
    return this.request('/api/v1/organizations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listOrganizations(): Promise<
    ApiSuccessResponse<{ organizations: readonly OrganizationSummary[] }>
  > {
    return this.request('/api/v1/organizations');
  }

  getOrganization(
    organizationId: string,
  ): Promise<ApiSuccessResponse<{ organization: OrganizationSummary }>> {
    return this.request(`/api/v1/organizations/${organizationId}`);
  }

  updateOrganization(
    organizationId: string,
    input: UpdateOrganizationRequest,
  ): Promise<ApiSuccessResponse<{ organization: OrganizationSummary }>> {
    return this.request(`/api/v1/organizations/${organizationId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  switchOrganization(organizationId: string): Promise<ApiSuccessResponse<AuthSessionData>> {
    return this.request(`/api/v1/organizations/${organizationId}/switch`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  listMembers(
    organizationId: string,
  ): Promise<ApiSuccessResponse<{ members: readonly OrganizationMemberItem[] }>> {
    return this.request(`/api/v1/organizations/${organizationId}/members`);
  }

  getMyMembership(organizationId: string): Promise<ApiSuccessResponse<ActiveWorkspaceContext>> {
    return this.request(`/api/v1/organizations/${organizationId}/members/me`);
  }

  listRoles(
    organizationId: string,
  ): Promise<ApiSuccessResponse<{ roles: readonly RoleSummary[] }>> {
    return this.request(`/api/v1/organizations/${organizationId}/roles`);
  }

  listPermissions(
    organizationId: string,
  ): Promise<ApiSuccessResponse<{ permissions: readonly PermissionSummary[] }>> {
    return this.request(`/api/v1/organizations/${organizationId}/permissions`);
  }

  updateMemberRole(
    organizationId: string,
    membershipId: string,
    input: UpdateMemberRoleRequest,
  ): Promise<ApiSuccessResponse<{ member: OrganizationMemberItem }>> {
    return this.request(`/api/v1/organizations/${organizationId}/members/${membershipId}/role`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  // Phase 3: Business Profile & Logo
  getBusinessProfile(): Promise<
    ApiSuccessResponse<{ businessProfile: BusinessProfileData | null }>
  > {
    return this.request('/api/v1/business-profile');
  }

  createBusinessProfile(
    input: UpsertBusinessProfileInput,
  ): Promise<ApiSuccessResponse<{ businessProfile: BusinessProfileData }>> {
    return this.request('/api/v1/business-profile', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateBusinessProfile(
    input: Partial<UpsertBusinessProfileInput>,
  ): Promise<ApiSuccessResponse<{ businessProfile: BusinessProfileData }>> {
    return this.request('/api/v1/business-profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  uploadBusinessLogo(
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ businessProfile: BusinessProfileData }>> {
    return this.request('/api/v1/business-profile/logo', {
      method: 'POST',
      body: formData,
    });
  }

  deleteBusinessLogo(): Promise<ApiSuccessResponse<{ businessProfile: BusinessProfileData }>> {
    return this.request('/api/v1/business-profile/logo', {
      method: 'DELETE',
    });
  }

  getBusinessLogoUrl(cacheBust?: string | number): string {
    const suffix = cacheBust ? `?v=${encodeURIComponent(String(cacheBust))}` : '';
    return `${this.baseUrl}/api/v1/business-profile/logo${suffix}`;
  }

  // Phase 3: Properties & Operational Settings
  listProperties(params?: {
    search?: string;
    status?: PropertyStatus | '';
  }): Promise<ApiSuccessResponse<{ properties: readonly PropertyData[] }>> {
    const query = new URLSearchParams();
    if (params?.search?.trim()) query.set('search', params.search.trim());
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    return this.request(`/api/v1/properties${qs ? `?${qs}` : ''}`);
  }

  createProperty(
    input: CreatePropertyInput,
  ): Promise<ApiSuccessResponse<{ property: PropertyData }>> {
    return this.request('/api/v1/properties', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getProperty(propertyId: string): Promise<ApiSuccessResponse<{ property: PropertyData }>> {
    return this.request(`/api/v1/properties/${propertyId}`);
  }

  updateProperty(
    propertyId: string,
    input: UpdatePropertyInput,
  ): Promise<ApiSuccessResponse<{ property: PropertyData }>> {
    return this.request(`/api/v1/properties/${propertyId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  updatePropertyStatus(
    propertyId: string,
    status: PropertyStatus,
  ): Promise<ApiSuccessResponse<{ property: PropertyData }>> {
    return this.request(`/api/v1/properties/${propertyId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  getPropertySettings(
    propertyId: string,
  ): Promise<ApiSuccessResponse<{ settings: PropertySettingsData }>> {
    return this.request(`/api/v1/properties/${propertyId}/settings`);
  }

  upsertPropertySettings(
    propertyId: string,
    input: UpsertPropertySettingsInput,
  ): Promise<ApiSuccessResponse<{ settings: PropertySettingsData }>> {
    return this.request(`/api/v1/properties/${propertyId}/settings`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  // Phase 3: Organization Financial & Billing Defaults
  getOrganizationPreferences(): Promise<
    ApiSuccessResponse<{ preferences: OrganizationPreferencesData | null }>
  > {
    return this.request('/api/v1/organization-preferences');
  }

  upsertOrganizationPreferences(
    input: UpsertOrganizationPreferencesInput,
  ): Promise<ApiSuccessResponse<{ preferences: OrganizationPreferencesData }>> {
    return this.request('/api/v1/organization-preferences', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  // Phase 3: Onboarding Wizard
  getOnboarding(): Promise<ApiSuccessResponse<OnboardingStatePayload>> {
    return this.request('/api/v1/onboarding');
  }

  updateOnboardingProgress(
    input: UpdateOnboardingProgressInput,
  ): Promise<ApiSuccessResponse<{ progress: OnboardingProgressData }>> {
    return this.request('/api/v1/onboarding/progress', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  completeOnboarding(): Promise<ApiSuccessResponse<{ progress: OnboardingProgressData }>> {
    return this.request('/api/v1/onboarding/complete', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  // Phase 4: Owner Dashboard, Analytics, Activity & Notifications
  private buildQueryString(params?: object): string {
    const query = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          query.set(k, String(v).trim());
        }
      }
    }
    const qs = query.toString();
    return qs ? `?${qs}` : '';
  }

  getDashboardOverview(params?: {
    propertyId?: string;
    period?: DashboardPeriod;
    fromDate?: string;
    toDate?: string;
    search?: string;
  }): Promise<ApiSuccessResponse<DashboardOverviewPayload>> {
    return this.request(`/api/v1/dashboard/overview${this.buildQueryString(params)}`);
  }

  getDashboardKpis(params?: {
    propertyId?: string;
    period?: DashboardPeriod;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<{ kpis: readonly KpiCardItem[]; propertyId: string | null }>> {
    return this.request(`/api/v1/dashboard/kpis${this.buildQueryString(params)}`);
  }

  getDashboardProperties(params?: {
    propertyId?: string;
    search?: string;
    status?: PropertyStatus | '';
    sortBy?: DashboardPropertySortField;
    sortOrder?: SortDirection;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly DashboardPropertyOverviewItem[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/dashboard/properties${this.buildQueryString(params)}`);
  }

  getDashboardActivity(params?: {
    propertyId?: string;
    action?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<DashboardActivityPayload>> {
    return this.request(`/api/v1/dashboard/activity${this.buildQueryString(params)}`);
  }

  getDashboardNotifications(): Promise<ApiSuccessResponse<DashboardNotificationsPayload>> {
    return this.request('/api/v1/dashboard/notifications');
  }

  getMemberNotifications(): Promise<ApiSuccessResponse<DashboardNotificationsPayload>> {
    return this.request('/api/v1/notifications');
  }

  markNotificationRead(
    notificationId: string,
  ): Promise<ApiSuccessResponse<{ unreadCount: number }>> {
    return this.request(`/api/v1/dashboard/notifications/${notificationId}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  }

  markMemberNotificationRead(
    notificationId: string,
  ): Promise<ApiSuccessResponse<{ unreadCount: number }>> {
    return this.request(`/api/v1/notifications/${notificationId}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  }

  markAllNotificationsRead(): Promise<ApiSuccessResponse<{ unreadCount: number }>> {
    return this.request('/api/v1/dashboard/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  markAllMemberNotificationsRead(): Promise<ApiSuccessResponse<{ unreadCount: number }>> {
    return this.request('/api/v1/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  getDashboardAnalytics(params?: {
    propertyId?: string;
    period?: DashboardPeriod;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<DashboardAnalyticsData>> {
    return this.request(`/api/v1/dashboard/analytics${this.buildQueryString(params)}`);
  }

  getDashboardPropertyDistribution(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<DashboardPropertyDistributionData>> {
    return this.request(
      `/api/v1/dashboard/analytics/property-distribution${this.buildQueryString(params)}`,
    );
  }

  getDashboardFinancialAnalytics(params?: {
    propertyId?: string;
    period?: DashboardPeriod;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<DashboardAnalyticsData['financialAnalytics']>> {
    return this.request(`/api/v1/dashboard/analytics/financial${this.buildQueryString(params)}`);
  }

  getDashboardOccupancyAnalytics(params?: {
    propertyId?: string;
    period?: DashboardPeriod;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<DashboardAnalyticsData['occupancyAnalytics']>> {
    return this.request(`/api/v1/dashboard/analytics/occupancy${this.buildQueryString(params)}`);
  }

  updateDashboardPreferences(input: {
    selectedPropertyId?: string | null;
    defaultPeriod?: DashboardPeriod;
  }): Promise<ApiSuccessResponse<{ preference: DashboardPreferenceData }>> {
    return this.request('/api/v1/dashboard/preferences', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  // ===========================================================================
  // Phase 5: Buildings, Floors, Rooms, Beds, Occupancy & Pricing
  // ===========================================================================

  listBuildings(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<{ buildings: BuildingData[] }>> {
    return this.request(`/api/v1/buildings${this.buildQueryString(params)}`);
  }

  createBuilding(
    input: CreateBuildingInput,
  ): Promise<ApiSuccessResponse<{ building: BuildingData }>> {
    return this.request('/api/v1/buildings', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateBuilding(
    buildingId: string,
    input: UpdateBuildingInput,
  ): Promise<ApiSuccessResponse<{ building: BuildingData }>> {
    return this.request(`/api/v1/buildings/${encodeURIComponent(buildingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listFloors(params?: {
    propertyId?: string;
    buildingId?: string;
  }): Promise<ApiSuccessResponse<{ floors: FloorData[] }>> {
    return this.request(`/api/v1/floors${this.buildQueryString(params)}`);
  }

  createFloor(input: CreateFloorInput): Promise<ApiSuccessResponse<{ floor: FloorData }>> {
    return this.request('/api/v1/floors', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateFloor(
    floorId: string,
    input: UpdateFloorInput,
  ): Promise<ApiSuccessResponse<{ floor: FloorData }>> {
    return this.request(`/api/v1/floors/${encodeURIComponent(floorId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listRooms(params?: {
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
  }): Promise<ApiSuccessResponse<RoomListPayload>> {
    return this.request(`/api/v1/rooms${this.buildQueryString(params)}`);
  }

  createRoom(input: CreateRoomInput): Promise<ApiSuccessResponse<{ room: RoomDetailData }>> {
    return this.request('/api/v1/rooms', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getRoom(roomId: string): Promise<ApiSuccessResponse<{ room: RoomDetailData }>> {
    return this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}`);
  }

  updateRoom(
    roomId: string,
    input: UpdateRoomInput,
  ): Promise<ApiSuccessResponse<{ room: RoomDetailData }>> {
    return this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  updateRoomStatus(
    roomId: string,
    status: RoomStatus,
  ): Promise<ApiSuccessResponse<{ room: RoomData }>> {
    return this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  uploadRoomImage(
    roomId: string,
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ room: RoomData }>> {
    return this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}/images`, {
      method: 'POST',
      body: formData,
    });
  }

  deleteRoomImage(
    roomId: string,
    imageId: string,
  ): Promise<ApiSuccessResponse<{ room: RoomData }>> {
    return this.request(
      `/api/v1/rooms/${encodeURIComponent(roomId)}/images/${encodeURIComponent(imageId)}`,
      {
        method: 'DELETE',
      },
    );
  }

  getRoomImageUrl(roomId: string, imageId: string): string {
    return `${this.baseUrl}/api/v1/rooms/${encodeURIComponent(roomId)}/images/${encodeURIComponent(imageId)}`;
  }

  listBeds(params?: {
    propertyId?: string;
    roomId?: string;
    status?: BedStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<BedListPayload>> {
    return this.request(`/api/v1/beds${this.buildQueryString(params)}`);
  }

  createBed(input: CreateBedInput): Promise<ApiSuccessResponse<{ bed: BedData }>> {
    return this.request('/api/v1/beds', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateBed(bedId: string, input: UpdateBedInput): Promise<ApiSuccessResponse<{ bed: BedData }>> {
    return this.request(`/api/v1/beds/${encodeURIComponent(bedId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  updateBedStatus(
    bedId: string,
    input: { status: BedStatus; activeAssignmentId?: string | null; reason?: string | null },
  ): Promise<ApiSuccessResponse<{ bed: BedData }>> {
    return this.request(`/api/v1/beds/${encodeURIComponent(bedId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  getOccupancySummary(params?: {
    propertyId?: string;
    buildingId?: string;
    floorId?: string;
  }): Promise<ApiSuccessResponse<{ summary: RoomAvailabilitySummary }>> {
    return this.request(`/api/v1/occupancy/summary${this.buildQueryString(params)}`);
  }

  listRoomTypePricingDefaults(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<{ defaults: RoomTypePricingDefaultData[] }>> {
    return this.request(`/api/v1/pricing/defaults${this.buildQueryString(params)}`);
  }

  upsertRoomTypePricingDefault(input: UpsertRoomTypePricingDefaultInput): Promise<
    ApiSuccessResponse<{
      pricingDefault: RoomTypePricingDefaultData;
      updatedRoomsCount: number;
    }>
  > {
    return this.request('/api/v1/pricing/defaults', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  listPricingHistory(params?: {
    propertyId?: string;
    roomId?: string;
    bedId?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<PricingHistoryListPayload>> {
    return this.request(`/api/v1/pricing/history${this.buildQueryString(params)}`);
  }

  // ===========================================================================
  // Phase 6: Tenant Registration, Directory, Documents, Notes, Status & Export
  // ===========================================================================

  listTenants(params?: TenantListQuery): Promise<ApiSuccessResponse<TenantListPayload>> {
    return this.request(`/api/v1/tenants${this.buildQueryString(params)}`);
  }

  getTenantSummary(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<{ summary: TenantSummaryData }>> {
    return this.request(`/api/v1/tenants/summary${this.buildQueryString(params)}`);
  }

  createTenant(
    input: CreateTenantInput,
  ): Promise<ApiSuccessResponse<{ tenant: TenantDetailData }>> {
    return this.request('/api/v1/tenants', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getTenant(tenantId: string): Promise<ApiSuccessResponse<{ tenant: TenantDetailData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}`);
  }

  updateTenant(
    tenantId: string,
    input: UpdateTenantInput,
  ): Promise<ApiSuccessResponse<{ tenant: TenantDetailData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  updateTenantStatus(
    tenantId: string,
    input: UpdateTenantStatusInput,
  ): Promise<ApiSuccessResponse<{ tenant: TenantData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  getTenantPhotoUrl(tenantId: string): string {
    return `${this.baseUrl}/api/v1/tenants/${encodeURIComponent(tenantId)}/photo`;
  }

  uploadTenantPhoto(
    tenantId: string,
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ tenant: TenantData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/photo`, {
      method: 'POST',
      body: formData,
    });
  }

  deleteTenantPhoto(tenantId: string): Promise<ApiSuccessResponse<{ tenant: TenantData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/photo`, {
      method: 'DELETE',
    });
  }

  getTenantHistory(tenantId: string): Promise<ApiSuccessResponse<TenantHistoryPayload>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/history`);
  }

  listTenantDocuments(
    tenantId: string,
    params?: { includeArchived?: boolean },
  ): Promise<ApiSuccessResponse<{ documents: TenantDocumentData[] }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/documents${this.buildQueryString(params)}`,
    );
  }

  uploadTenantDocument(
    tenantId: string,
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ document: TenantDocumentData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/documents`, {
      method: 'POST',
      body: formData,
    });
  }

  replaceTenantDocument(
    tenantId: string,
    documentId: string,
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ document: TenantDocumentData }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/documents/${encodeURIComponent(documentId)}/replace`,
      {
        method: 'POST',
        body: formData,
      },
    );
  }

  verifyTenantDocument(
    tenantId: string,
    documentId: string,
    input: VerifyTenantDocumentInput,
  ): Promise<ApiSuccessResponse<{ document: TenantDocumentData }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/documents/${encodeURIComponent(documentId)}/verify`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
  }

  getTenantDocumentSignedUrl(
    tenantId: string,
    documentId: string,
  ): Promise<ApiSuccessResponse<{ signedUrl: string; expiresAt: string }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/documents/${encodeURIComponent(documentId)}/signed-url`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  }

  archiveTenantDocument(
    tenantId: string,
    documentId: string,
  ): Promise<ApiSuccessResponse<{ document: TenantDocumentData }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/documents/${encodeURIComponent(documentId)}`,
      {
        method: 'DELETE',
      },
    );
  }

  listTenantNotes(tenantId: string): Promise<ApiSuccessResponse<{ notes: TenantNoteData[] }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/notes`);
  }

  createTenantNote(
    tenantId: string,
    input: { content: string },
  ): Promise<ApiSuccessResponse<{ note: TenantNoteData }>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/notes`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateTenantNote(
    tenantId: string,
    noteId: string,
    input: { content: string },
  ): Promise<ApiSuccessResponse<{ note: TenantNoteData }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/notes/${encodeURIComponent(noteId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
  }

  deleteTenantNote(
    tenantId: string,
    noteId: string,
  ): Promise<ApiSuccessResponse<{ deleted: boolean }>> {
    return this.request(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/notes/${encodeURIComponent(noteId)}`,
      {
        method: 'DELETE',
      },
    );
  }

  getTenantExportUrl(params?: {
    format?: 'csv' | 'pdf';
    propertyId?: string;
    status?: TenantStatus;
    registeredFrom?: string;
    registeredTo?: string;
    search?: string;
  }): string {
    return `${this.baseUrl}/api/v1/tenants/export${this.buildQueryString(params)}`;
  }

  // Phase 7: Bed Allocations, Reservations, Check-in, Check-out, Transfers & Availability Calendar
  listAllocations(params?: {
    propertyId?: string;
    roomId?: string;
    tenantId?: string;
    status?: AllocationStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<AllocationListPayload>> {
    return this.request(`/api/v1/allocations${this.buildQueryString(params)}`);
  }

  createAllocation(
    input: CreateBedAllocationInput,
  ): Promise<ApiSuccessResponse<{ allocation: BedAllocationDetailData }>> {
    return this.request('/api/v1/allocations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getAllocation(
    allocationId: string,
  ): Promise<ApiSuccessResponse<{ allocation: BedAllocationDetailData }>> {
    return this.request(`/api/v1/allocations/${encodeURIComponent(allocationId)}`);
  }

  updateAllocation(
    allocationId: string,
    input: UpdateBedAllocationInput,
  ): Promise<ApiSuccessResponse<{ allocation: BedAllocationDetailData }>> {
    return this.request(`/api/v1/allocations/${encodeURIComponent(allocationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  cancelAllocation(
    allocationId: string,
    reason: string,
  ): Promise<ApiSuccessResponse<{ allocation: BedAllocationDetailData }>> {
    return this.request(`/api/v1/allocations/${encodeURIComponent(allocationId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  checkInAllocation(
    allocationId: string,
    input: CheckinAllocationInput,
  ): Promise<ApiSuccessResponse<{ allocation: BedAllocationDetailData }>> {
    return this.request(`/api/v1/allocations/${encodeURIComponent(allocationId)}/check-in`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  checkOutAllocation(
    allocationId: string,
    input: CheckoutAllocationInput,
  ): Promise<ApiSuccessResponse<{ allocation: BedAllocationDetailData }>> {
    return this.request(`/api/v1/allocations/${encodeURIComponent(allocationId)}/check-out`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  transferAllocation(
    allocationId: string,
    input: TransferAllocationInput,
  ): Promise<
    ApiSuccessResponse<{
      previousAllocation: BedAllocationDetailData;
      newAllocation: BedAllocationDetailData;
    }>
  > {
    return this.request(`/api/v1/allocations/${encodeURIComponent(allocationId)}/transfer`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listReservations(params?: {
    propertyId?: string;
    roomId?: string;
    tenantId?: string;
    status?: ReservationStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<ReservationListPayload>> {
    return this.request(`/api/v1/reservations${this.buildQueryString(params)}`);
  }

  createReservation(
    input: CreateBedReservationInput,
  ): Promise<ApiSuccessResponse<{ reservation: BedReservationData }>> {
    return this.request('/api/v1/reservations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getReservation(
    reservationId: string,
  ): Promise<ApiSuccessResponse<{ reservation: BedReservationData }>> {
    return this.request(`/api/v1/reservations/${encodeURIComponent(reservationId)}`);
  }

  updateReservation(
    reservationId: string,
    input: UpdateBedReservationInput,
  ): Promise<ApiSuccessResponse<{ reservation: BedReservationData }>> {
    return this.request(`/api/v1/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  cancelReservation(
    reservationId: string,
    reason: string,
  ): Promise<ApiSuccessResponse<{ reservation: BedReservationData }>> {
    return this.request(`/api/v1/reservations/${encodeURIComponent(reservationId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  convertReservation(
    reservationId: string,
    input?: ConvertReservationInput,
  ): Promise<
    ApiSuccessResponse<{
      reservation: BedReservationData;
      allocation: BedAllocationDetailData;
    }>
  > {
    return this.request(`/api/v1/reservations/${encodeURIComponent(reservationId)}/convert`, {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  }

  getAvailabilityOverview(params?: {
    propertyId?: string;
    roomId?: string;
    status?: BedStatus;
  }): Promise<ApiSuccessResponse<AvailabilityOverviewPayload>> {
    return this.request(`/api/v1/availability${this.buildQueryString(params)}`);
  }

  getAvailabilityCalendar(params?: {
    view?: AvailabilityCalendarView;
    anchorDate?: string;
    propertyId?: string;
    roomId?: string;
    status?: BedStatus;
  }): Promise<ApiSuccessResponse<AvailabilityCalendarPayload>> {
    return this.request(`/api/v1/availability/calendar${this.buildQueryString(params)}`);
  }

  getTenantAllocations(tenantId: string): Promise<ApiSuccessResponse<TenantAllocationsPayload>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/allocations`);
  }

  getPropertyOccupancy(propertyId: string): Promise<ApiSuccessResponse<PropertyOccupancyPayload>> {
    return this.request(`/api/v1/properties/${encodeURIComponent(propertyId)}/occupancy`);
  }

  // ===========================================================================
  // Phase 8: Rent Management, Billing Cycles, Invoices, Utilities & Ledgers
  // ===========================================================================

  getRentSettings(params?: {
    scopeType?: RentSettingScopeType;
    propertyId?: string;
    roomId?: string;
    bedId?: string;
    allocationId?: string;
  }): Promise<
    ApiSuccessResponse<{
      settings: readonly RentSettingData[];
      effectiveSetting: RentSettingData | null;
      revisionHistory: readonly RentRevisionHistoryItem[];
    }>
  > {
    return this.request(`/api/v1/rent/settings${this.buildQueryString(params)}`);
  }

  upsertRentSettings(input: UpsertRentSettingInput): Promise<
    ApiSuccessResponse<{
      setting: RentSettingData;
      revision: RentRevisionHistoryItem | null;
    }>
  > {
    return this.request('/api/v1/rent/settings', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  listBillingCycles(params?: {
    propertyId?: string;
    billingPeriodKey?: string;
  }): Promise<ApiSuccessResponse<{ cycles: readonly BillingCycleData[] }>> {
    return this.request(`/api/v1/billing/cycles${this.buildQueryString(params)}`);
  }

  upsertBillingCycle(
    input: UpsertBillingCycleInput,
  ): Promise<ApiSuccessResponse<{ cycle: BillingCycleData }>> {
    return this.request('/api/v1/billing/cycles', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  generateInvoice(
    input: GenerateSingleInvoiceInput,
  ): Promise<ApiSuccessResponse<{ invoice: InvoiceDetailData; created: boolean }>> {
    return this.request('/api/v1/billing/generate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  bulkGenerateInvoices(input: BulkGenerateInvoicesInput): Promise<
    ApiSuccessResponse<{
      job: InvoiceGenerationLogData;
      invoicesCreated: number;
      invoicesSkipped: number;
      failedCount: number;
      invoices: readonly InvoiceData[];
    }>
  > {
    return this.request('/api/v1/billing/generate/bulk', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listGenerationJobs(): Promise<ApiSuccessResponse<{ jobs: readonly InvoiceGenerationLogData[] }>> {
    return this.request('/api/v1/billing/jobs');
  }

  retryGenerationJob(
    jobId: string,
  ): Promise<ApiSuccessResponse<{ job: InvoiceGenerationLogData; invoicesCreated: number }>> {
    return this.request(`/api/v1/billing/jobs/${encodeURIComponent(jobId)}/retry`, {
      method: 'POST',
    });
  }

  listInvoices(params?: {
    propertyId?: string;
    tenantId?: string;
    allocationId?: string;
    billingPeriodKey?: string;
    status?: InvoiceStatus;
    search?: string;
    sortBy?: 'invoiceDate' | 'dueDate' | 'totalAmount' | 'createdAt';
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly InvoiceData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/billing/invoices${this.buildQueryString(params)}`);
  }

  getInvoice(invoiceId: string): Promise<ApiSuccessResponse<{ invoice: InvoiceDetailData }>> {
    return this.request(`/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}`);
  }

  getInvoicePdfUrl(invoiceId: string): string {
    return `${this.baseUrl}/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}/pdf`;
  }

  issueInvoice(invoiceId: string): Promise<ApiSuccessResponse<{ invoice: InvoiceDetailData }>> {
    return this.request(`/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}/issue`, {
      method: 'POST',
    });
  }

  cancelInvoice(
    invoiceId: string,
    reason: string,
    voidInvoice?: boolean,
  ): Promise<ApiSuccessResponse<{ invoice: InvoiceDetailData }>> {
    return this.request(`/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason, voidInvoice: Boolean(voidInvoice) }),
    });
  }

  adjustInvoice(
    invoiceId: string,
    input: AdjustInvoiceInput,
  ): Promise<
    ApiSuccessResponse<{
      adjustment: InvoiceAdjustmentData;
      invoice: InvoiceDetailData;
    }>
  > {
    return this.request(`/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}/adjust`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listAdditionalCharges(params?: {
    propertyId?: string;
    tenantId?: string;
    billingPeriodKey?: string;
    categoryKey?: string;
    status?: ChargeStatus;
  }): Promise<
    ApiSuccessResponse<{
      categories: readonly AdditionalChargeCategoryData[];
      charges: readonly AdditionalChargeData[];
    }>
  > {
    return this.request(`/api/v1/billing/charges${this.buildQueryString(params)}`);
  }

  createAdditionalCharge(
    input: CreateAdditionalChargeInput,
  ): Promise<ApiSuccessResponse<{ charge: AdditionalChargeData }>> {
    return this.request('/api/v1/billing/charges', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateAdditionalCharge(
    chargeId: string,
    input: UpdateAdditionalChargeInput,
  ): Promise<ApiSuccessResponse<{ charge: AdditionalChargeData }>> {
    return this.request(`/api/v1/billing/charges/${encodeURIComponent(chargeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  deleteAdditionalCharge(chargeId: string): Promise<ApiSuccessResponse<{ deleted: boolean }>> {
    return this.request(`/api/v1/billing/charges/${encodeURIComponent(chargeId)}`, {
      method: 'DELETE',
    });
  }

  listUtilityMeters(params?: {
    propertyId?: string;
    roomId?: string;
  }): Promise<ApiSuccessResponse<{ meters: readonly UtilityMeterData[] }>> {
    return this.request(`/api/v1/utilities/meters${this.buildQueryString(params)}`);
  }

  createUtilityMeter(
    input: CreateUtilityMeterInput,
  ): Promise<ApiSuccessResponse<{ meter: UtilityMeterData }>> {
    return this.request('/api/v1/utilities/meters', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listUtilityReadings(params?: {
    meterId?: string;
    propertyId?: string;
    billingPeriodKey?: string;
  }): Promise<
    ApiSuccessResponse<{
      meters: readonly UtilityMeterData[];
      readings: readonly UtilityReadingData[];
    }>
  > {
    return this.request(`/api/v1/utilities/readings${this.buildQueryString(params)}`);
  }

  createUtilityReading(
    input: CreateUtilityReadingInput,
  ): Promise<ApiSuccessResponse<{ reading: UtilityReadingData }>> {
    return this.request('/api/v1/utilities/readings', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listUtilityCharges(params?: {
    propertyId?: string;
    billingPeriodKey?: string;
  }): Promise<ApiSuccessResponse<{ charges: readonly AdditionalChargeData[] }>> {
    return this.request(`/api/v1/utilities/charges${this.buildQueryString(params)}`);
  }

  listBillingDiscounts(params?: {
    tenantId?: string;
    invoiceId?: string;
  }): Promise<ApiSuccessResponse<{ discounts: readonly BillingDiscountData[] }>> {
    return this.request(`/api/v1/billing/discounts${this.buildQueryString(params)}`);
  }

  createBillingDiscount(
    input: CreateBillingDiscountInput,
  ): Promise<ApiSuccessResponse<{ discount: BillingDiscountData }>> {
    return this.request('/api/v1/billing/discounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listLateFees(params?: { propertyId?: string; invoiceId?: string; tenantId?: string }): Promise<
    ApiSuccessResponse<{
      policies: readonly LateFeePolicyData[];
      records: readonly LateFeeRecordData[];
    }>
  > {
    return this.request(`/api/v1/billing/late-fees${this.buildQueryString(params)}`);
  }

  upsertLateFeePolicy(
    input: CreateLateFeePolicyInput,
  ): Promise<ApiSuccessResponse<{ policy: LateFeePolicyData }>> {
    return this.request('/api/v1/billing/late-fees/policies', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  applyLateFees(
    input?: ApplyLateFeeInput,
  ): Promise<ApiSuccessResponse<{ appliedCount: number; records: readonly LateFeeRecordData[] }>> {
    return this.request('/api/v1/billing/late-fees', {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  }

  waiveLateFee(
    lateFeeId: string,
    reason: string,
  ): Promise<ApiSuccessResponse<{ record: LateFeeRecordData }>> {
    return this.request(`/api/v1/billing/late-fees/${encodeURIComponent(lateFeeId)}/waive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  getTenantBillingLedger(
    tenantId: string,
  ): Promise<ApiSuccessResponse<TenantBillingLedgerPayload>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/ledger`);
  }

  getBillingReportsSummary(params?: {
    propertyId?: string;
    billingPeriodKey?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<BillingReportsSummaryData>> {
    return this.request(`/api/v1/billing/reports/summary${this.buildQueryString(params)}`);
  }

  getBillingReportsMonthly(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<{ monthlyTrend: readonly BillingMonthlyTrendPoint[] }>> {
    return this.request(`/api/v1/billing/reports/monthly${this.buildQueryString(params)}`);
  }

  // ===========================================================================
  // Phase 9: Payments, Razorpay Gateway, Receipts, Refunds & Reminders
  // ===========================================================================

  collectPayment(
    input: CreatePaymentInput,
  ): Promise<ApiSuccessResponse<{ payment: PaymentDetailData; created: boolean }>> {
    return this.request('/api/v1/payments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listPayments(params?: {
    propertyId?: string;
    tenantId?: string;
    invoiceId?: string;
    paymentMethod?: PaymentMethod;
    status?: PaymentStatus;
    fromDate?: string;
    toDate?: string;
    search?: string;
    sortBy?: 'paymentDate' | 'amount' | 'createdAt';
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly PaymentData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/payments${this.buildQueryString(params)}`);
  }

  getPayment(paymentId: string): Promise<ApiSuccessResponse<{ payment: PaymentDetailData }>> {
    return this.request(`/api/v1/payments/${encodeURIComponent(paymentId)}`);
  }

  reversePayment(
    paymentId: string,
    reason: string,
  ): Promise<ApiSuccessResponse<{ payment: PaymentDetailData }>> {
    return this.request(`/api/v1/payments/${encodeURIComponent(paymentId)}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  uploadPaymentProof(
    paymentId: string,
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ payment: PaymentData }>> {
    return this.request(`/api/v1/payments/${encodeURIComponent(paymentId)}/proof`, {
      method: 'POST',
      body: formData,
    });
  }

  createRazorpayOrder(
    input: CreateRazorpayOrderInput,
  ): Promise<ApiSuccessResponse<{ order: RazorpayOrderData }>> {
    return this.request('/api/v1/payments/razorpay/order', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  verifyRazorpayPayment(
    input: VerifyRazorpayPaymentInput,
  ): Promise<ApiSuccessResponse<{ payment: PaymentDetailData; created: boolean }>> {
    return this.request('/api/v1/payments/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  simulateSandboxRazorpayPayment(input: {
    razorpayOrderId: string;
  }): Promise<ApiSuccessResponse<{ payment: PaymentDetailData }>> {
    return this.request('/api/v1/payments/razorpay/simulate-sandbox', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getPaymentReceipt(
    paymentId: string,
  ): Promise<ApiSuccessResponse<{ receipt: PaymentReceiptData }>> {
    return this.request(`/api/v1/payments/${encodeURIComponent(paymentId)}/receipt`);
  }

  getPaymentReceiptPdfUrl(receiptId: string): string {
    return `${this.baseUrl}/api/v1/receipts/${encodeURIComponent(receiptId)}/pdf`;
  }

  listReceipts(params?: {
    tenantId?: string;
    invoiceId?: string;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly PaymentReceiptData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/receipts${this.buildQueryString(params)}`);
  }

  getReceipt(receiptId: string): Promise<ApiSuccessResponse<{ receipt: PaymentReceiptData }>> {
    return this.request(`/api/v1/receipts/${encodeURIComponent(receiptId)}`);
  }

  createRefund(
    paymentId: string,
    input: CreateRefundInput,
  ): Promise<ApiSuccessResponse<{ refund: PaymentRefundData; payment: PaymentDetailData }>> {
    return this.request(`/api/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listRefunds(params?: {
    tenantId?: string;
    paymentId?: string;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly PaymentRefundData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/refunds${this.buildQueryString(params)}`);
  }

  getRefund(refundId: string): Promise<ApiSuccessResponse<{ refund: PaymentRefundData }>> {
    return this.request(`/api/v1/refunds/${encodeURIComponent(refundId)}`);
  }

  listReconciliations(): Promise<
    ApiSuccessResponse<{ records: readonly PaymentReconciliationData[] }>
  > {
    return this.request('/api/v1/payments/reconciliation');
  }

  createReconciliation(
    input: CreateReconciliationInput,
  ): Promise<ApiSuccessResponse<{ record: PaymentReconciliationData }>> {
    return this.request('/api/v1/payments/reconciliation', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listUnmatchedPayments(): Promise<ApiSuccessResponse<{ payments: readonly PaymentData[] }>> {
    return this.request('/api/v1/payments/unmatched');
  }

  getTenantPaymentLedger(
    tenantId: string,
  ): Promise<ApiSuccessResponse<TenantPaymentLedgerPayload>> {
    return this.request(`/api/v1/tenants/${encodeURIComponent(tenantId)}/payment-ledger`);
  }

  getPaymentReportsSummary(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<PaymentReportsSummaryData>> {
    return this.request(`/api/v1/payments/reports/summary${this.buildQueryString(params)}`);
  }

  getPaymentCollectionsReport(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<PaymentReportsSummaryData>> {
    return this.request(`/api/v1/payments/reports/collections${this.buildQueryString(params)}`);
  }

  listPaymentReminders(): Promise<
    ApiSuccessResponse<{ reminders: readonly PaymentReminderData[] }>
  > {
    return this.request('/api/v1/payment-reminders');
  }

  upsertPaymentReminder(
    input: UpsertPaymentReminderInput,
  ): Promise<ApiSuccessResponse<{ reminder: PaymentReminderData }>> {
    return this.request('/api/v1/payment-reminders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  dispatchPaymentReminders(): Promise<
    ApiSuccessResponse<{ sentCount: number; skippedCount: number }>
  > {
    return this.request('/api/v1/payment-reminders/dispatch', {
      method: 'POST',
    });
  }

  listPaymentReminderHistory(): Promise<
    ApiSuccessResponse<{ logs: readonly PaymentReminderLogData[] }>
  > {
    return this.request('/api/v1/payment-reminders/history');
  }

  // ===========================================================================
  // Phase 10: Expenses, Categories, Vendors, Recurring, Maintenance, Salaries,
  //           Income, Profit & Loss, Cash Flow & Scheduled Accounting Jobs
  // ===========================================================================

  listExpenseCategories(params?: {
    includeInactive?: boolean;
  }): Promise<ApiSuccessResponse<{ categories: readonly ExpenseCategoryData[] }>> {
    return this.request(`/api/v1/expense-categories${this.buildQueryString(params)}`);
  }

  createExpenseCategory(
    input: CreateExpenseCategoryInput,
  ): Promise<ApiSuccessResponse<{ category: ExpenseCategoryData }>> {
    return this.request('/api/v1/expense-categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateExpenseCategory(
    categoryId: string,
    input: UpdateExpenseCategoryInput,
  ): Promise<ApiSuccessResponse<{ category: ExpenseCategoryData }>> {
    return this.request(`/api/v1/expense-categories/${encodeURIComponent(categoryId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listVendors(params?: {
    status?: VendorStatus;
    search?: string;
  }): Promise<ApiSuccessResponse<{ vendors: readonly VendorData[] }>> {
    return this.request(`/api/v1/vendors${this.buildQueryString(params)}`);
  }

  createVendor(input: CreateVendorInput): Promise<ApiSuccessResponse<{ vendor: VendorData }>> {
    return this.request('/api/v1/vendors', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getVendor(vendorId: string): Promise<ApiSuccessResponse<{ vendor: VendorData }>> {
    return this.request(`/api/v1/vendors/${encodeURIComponent(vendorId)}`);
  }

  updateVendor(
    vendorId: string,
    input: UpdateVendorInput,
  ): Promise<ApiSuccessResponse<{ vendor: VendorData }>> {
    return this.request(`/api/v1/vendors/${encodeURIComponent(vendorId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  getVendorExpenses(vendorId: string): Promise<
    ApiSuccessResponse<{
      vendor: VendorData;
      expenses: readonly ExpenseData[];
    }>
  > {
    return this.request(`/api/v1/vendors/${encodeURIComponent(vendorId)}/expenses`);
  }

  getVendorExportUrl(format: 'csv' | 'pdf' = 'csv'): string {
    return `${this.baseUrl}/api/v1/vendors/export?format=${encodeURIComponent(format)}`;
  }

  getExpenseApprovalRule(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<{ rule: ExpenseApprovalRuleData }>> {
    return this.request(`/api/v1/expenses/approval-rules${this.buildQueryString(params)}`);
  }

  upsertExpenseApprovalRule(
    input: UpsertExpenseApprovalRuleInput,
  ): Promise<ApiSuccessResponse<{ rule: ExpenseApprovalRuleData }>> {
    return this.request('/api/v1/expenses/approval-rules', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  listExpenses(params?: {
    propertyId?: string;
    categoryId?: string;
    vendorId?: string;
    expenseType?: ExpenseType;
    status?: ExpenseStatus;
    fromDate?: string;
    toDate?: string;
    includeArchived?: boolean;
    search?: string;
    sortBy?: 'expenseDate' | 'amount' | 'createdAt';
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly ExpenseData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/expenses${this.buildQueryString(params)}`);
  }

  getExpenseExportUrl(params?: {
    propertyId?: string;
    status?: ExpenseStatus;
    fromDate?: string;
    toDate?: string;
    format?: 'csv' | 'pdf';
  }): string {
    return `${this.baseUrl}/api/v1/expenses/export${this.buildQueryString(params)}`;
  }

  createExpense(
    input: CreateExpenseInput,
  ): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request('/api/v1/expenses', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getExpense(expenseId: string): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}`);
  }

  updateExpense(
    expenseId: string,
    input: UpdateExpenseInput,
  ): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  deleteDraftExpense(expenseId: string): Promise<ApiSuccessResponse<{ deleted: boolean }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}`, {
      method: 'DELETE',
    });
  }

  approveExpense(
    expenseId: string,
    input?: ApproveExpenseInput,
  ): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}/approve`, {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  }

  rejectExpense(
    expenseId: string,
    input: RejectExpenseInput,
  ): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}/reject`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  markExpensePaid(
    expenseId: string,
    input: MarkExpensePaidInput,
  ): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  archiveExpense(expenseId: string): Promise<ApiSuccessResponse<{ expense: ExpenseDetailData }>> {
    return this.request(`/api/v1/expenses/${encodeURIComponent(expenseId)}/archive`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  uploadExpenseAttachment(
    expenseId: string,
    formData: FormData,
    attachmentType: ExpenseAttachmentType = 'supporting_doc',
  ): Promise<ApiSuccessResponse<{ attachment: ExpenseAttachmentData }>> {
    return this.request(
      `/api/v1/expenses/${encodeURIComponent(expenseId)}/attachments?attachmentType=${encodeURIComponent(attachmentType)}`,
      {
        method: 'POST',
        body: formData,
      },
    );
  }

  getExpenseAttachmentUrl(expenseId: string, attachmentId: string): string {
    return `${this.baseUrl}/api/v1/expenses/${encodeURIComponent(expenseId)}/attachments/${encodeURIComponent(attachmentId)}`;
  }

  listRecurringExpenses(): Promise<
    ApiSuccessResponse<{ recurringExpenses: readonly RecurringExpenseData[] }>
  > {
    return this.request('/api/v1/recurring-expenses');
  }

  createRecurringExpense(
    input: CreateRecurringExpenseInput,
  ): Promise<ApiSuccessResponse<{ recurringExpense: RecurringExpenseData }>> {
    return this.request('/api/v1/recurring-expenses', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateRecurringExpense(
    recurringId: string,
    input: UpdateRecurringExpenseInput,
  ): Promise<ApiSuccessResponse<{ recurringExpense: RecurringExpenseData }>> {
    return this.request(`/api/v1/recurring-expenses/${encodeURIComponent(recurringId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  runRecurringExpensesNow(): Promise<
    ApiSuccessResponse<{ processed: number; created: number; skipped: number }>
  > {
    return this.request('/api/v1/recurring-expenses/run', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  listMaintenanceRequests(params?: {
    propertyId?: string;
    roomId?: string;
    status?: MaintenanceStatus;
  }): Promise<ApiSuccessResponse<{ requests: readonly MaintenanceRequestData[] }>> {
    return this.request(`/api/v1/maintenance${this.buildQueryString(params)}`);
  }

  createMaintenanceRequest(
    input: CreateMaintenanceRequestInput,
  ): Promise<ApiSuccessResponse<{ request: MaintenanceRequestData }>> {
    return this.request('/api/v1/maintenance', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateMaintenanceRequest(
    requestId: string,
    input: UpdateMaintenanceRequestInput,
  ): Promise<ApiSuccessResponse<{ request: MaintenanceRequestData }>> {
    return this.request(`/api/v1/maintenance/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listStaffSalaryExpenses(params?: {
    propertyId?: string;
    salaryPeriodKey?: string;
  }): Promise<ApiSuccessResponse<{ salaries: readonly StaffSalaryExpenseData[] }>> {
    return this.request(`/api/v1/salary-expenses${this.buildQueryString(params)}`);
  }

  createStaffSalaryExpense(
    input: CreateStaffSalaryExpenseInput,
  ): Promise<ApiSuccessResponse<{ salary: StaffSalaryExpenseData }>> {
    return this.request('/api/v1/salary-expenses', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listOtherIncome(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<{ records: readonly OtherIncomeData[] }>> {
    return this.request(`/api/v1/accounting/other-income${this.buildQueryString(params)}`);
  }

  createOtherIncome(
    input: CreateOtherIncomeInput,
  ): Promise<ApiSuccessResponse<{ record: OtherIncomeData }>> {
    return this.request('/api/v1/accounting/other-income', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getCashFlowAccount(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<{ account: CashFlowAccountData | null }>> {
    return this.request(`/api/v1/accounting/cash-flow/account${this.buildQueryString(params)}`);
  }

  upsertCashFlowAccount(
    input: UpsertCashFlowAccountInput,
  ): Promise<ApiSuccessResponse<{ account: CashFlowAccountData }>> {
    return this.request('/api/v1/accounting/cash-flow/account', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  getAccountingSummaryReport(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<AccountingSummaryReportData>> {
    return this.request(`/api/v1/accounting/reports/summary${this.buildQueryString(params)}`);
  }

  getProfitLossReport(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<ProfitLossReportData>> {
    return this.request(`/api/v1/accounting/reports/profit-loss${this.buildQueryString(params)}`);
  }

  getCashFlowReport(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    granularity?: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  }): Promise<ApiSuccessResponse<CashFlowReportData>> {
    return this.request(`/api/v1/accounting/reports/cash-flow${this.buildQueryString(params)}`);
  }

  getPropertyFinancialReport(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<{ properties: readonly PropertyFinancialReportItem[] }>> {
    return this.request(`/api/v1/accounting/reports/property${this.buildQueryString(params)}`);
  }

  getExpensesAnalyticsReport(params?: {
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<AccountingSummaryReportData>> {
    return this.request(`/api/v1/accounting/reports/expenses${this.buildQueryString(params)}`);
  }

  listAccountingJobLogs(): Promise<ApiSuccessResponse<{ logs: readonly AccountingJobLogData[] }>> {
    return this.request('/api/v1/accounting/jobs/logs');
  }

  // ===========================================================================
  // Phase 11: Staff & Employee Management, Attendance, Shifts, Leave, Payroll
  // ===========================================================================

  getStaffDashboard(params?: {
    propertyId?: string;
  }): Promise<ApiSuccessResponse<{ summary: StaffDashboardSummaryData }>> {
    return this.request(`/api/v1/staff/dashboard${this.buildQueryString(params)}`);
  }

  listStaffRoles(params?: {
    includeInactive?: boolean;
  }): Promise<ApiSuccessResponse<{ roles: readonly StaffRoleData[] }>> {
    return this.request(`/api/v1/staff/roles${this.buildQueryString(params)}`);
  }

  createStaffRole(
    input: CreateStaffRoleInput,
  ): Promise<ApiSuccessResponse<{ role: StaffRoleData }>> {
    return this.request('/api/v1/staff/roles', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateStaffRole(
    roleId: string,
    input: UpdateStaffRoleInput,
  ): Promise<ApiSuccessResponse<{ role: StaffRoleData }>> {
    return this.request(`/api/v1/staff/roles/${encodeURIComponent(roleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listStaff(params?: {
    propertyId?: string;
    employmentStatus?: StaffEmploymentStatus;
    employmentType?: StaffEmploymentType;
    designation?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly StaffMemberData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/staff${this.buildQueryString(params)}`);
  }

  createStaff(input: CreateStaffInput): Promise<ApiSuccessResponse<{ staff: StaffDetailData }>> {
    return this.request('/api/v1/staff', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getStaff(staffId: string): Promise<ApiSuccessResponse<{ staff: StaffDetailData }>> {
    return this.request(`/api/v1/staff/${encodeURIComponent(staffId)}`);
  }

  updateStaff(
    staffId: string,
    input: UpdateStaffInput,
  ): Promise<ApiSuccessResponse<{ staff: StaffDetailData }>> {
    return this.request(`/api/v1/staff/${encodeURIComponent(staffId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  updateStaffStatus(
    staffId: string,
    input: UpdateStaffStatusInput,
  ): Promise<ApiSuccessResponse<{ staff: StaffDetailData }>> {
    return this.request(`/api/v1/staff/${encodeURIComponent(staffId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  uploadStaffPhoto(
    staffId: string,
    formData: FormData,
  ): Promise<ApiSuccessResponse<{ staff: StaffDetailData }>> {
    return this.request(`/api/v1/staff/${encodeURIComponent(staffId)}/photo`, {
      method: 'POST',
      body: formData,
    });
  }

  getStaffPhotoUrl(staffId: string): string {
    return `${this.baseUrl}/api/v1/staff/${encodeURIComponent(staffId)}/photo`;
  }

  listStaffAttendance(params?: {
    propertyId?: string;
    staffId?: string;
    fromDate?: string;
    toDate?: string;
    status?: StaffAttendanceStatus;
  }): Promise<ApiSuccessResponse<StaffAttendanceReportData>> {
    return this.request(`/api/v1/staff/attendance${this.buildQueryString(params)}`);
  }

  markStaffAttendance(
    input: MarkStaffAttendanceInput,
  ): Promise<ApiSuccessResponse<{ attendance: StaffAttendanceData }>> {
    return this.request('/api/v1/staff/attendance', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listStaffShifts(params?: { propertyId?: string }): Promise<
    ApiSuccessResponse<{
      shifts: readonly StaffShiftData[];
      assignments: readonly StaffShiftAssignmentData[];
    }>
  > {
    return this.request(`/api/v1/staff/shifts${this.buildQueryString(params)}`);
  }

  createStaffShift(
    input: CreateStaffShiftInput,
  ): Promise<ApiSuccessResponse<{ shift: StaffShiftData }>> {
    return this.request('/api/v1/staff/shifts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateStaffShift(
    shiftId: string,
    input: UpdateStaffShiftInput,
  ): Promise<ApiSuccessResponse<{ shift: StaffShiftData }>> {
    return this.request(`/api/v1/staff/shifts/${encodeURIComponent(shiftId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  assignStaffShift(
    input: AssignStaffShiftInput,
  ): Promise<ApiSuccessResponse<{ assignment: StaffShiftAssignmentData }>> {
    return this.request('/api/v1/staff/shifts/assignments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listStaffLeaveRequests(params?: {
    propertyId?: string;
    staffId?: string;
    status?: StaffLeaveStatus;
  }): Promise<
    ApiSuccessResponse<{
      requests: readonly StaffLeaveRequestData[];
      balances: readonly StaffLeaveBalanceData[];
    }>
  > {
    return this.request(`/api/v1/staff/leaves${this.buildQueryString(params)}`);
  }

  createStaffLeaveRequest(
    input: CreateStaffLeaveRequestInput,
  ): Promise<ApiSuccessResponse<{ request: StaffLeaveRequestData }>> {
    return this.request('/api/v1/staff/leaves', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  reviewStaffLeaveRequest(
    requestId: string,
    input: ReviewStaffLeaveRequestInput,
  ): Promise<ApiSuccessResponse<{ request: StaffLeaveRequestData }>> {
    return this.request(`/api/v1/staff/leaves/${encodeURIComponent(requestId)}/review`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listStaffSalaryStructures(params?: {
    staffId?: string;
  }): Promise<ApiSuccessResponse<{ structures: readonly StaffSalaryStructureData[] }>> {
    return this.request(`/api/v1/staff/salary-structures${this.buildQueryString(params)}`);
  }

  upsertStaffSalaryStructure(
    input: UpsertStaffSalaryStructureInput,
  ): Promise<ApiSuccessResponse<{ structure: StaffSalaryStructureData }>> {
    return this.request('/api/v1/staff/salary-structures', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  listStaffPayrolls(params?: {
    propertyId?: string;
    staffId?: string;
    payrollPeriodKey?: string;
    status?: StaffPayrollStatus;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly StaffPayrollData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/staff/payroll${this.buildQueryString(params)}`);
  }

  generateStaffPayroll(input: GenerateStaffPayrollInput): Promise<
    ApiSuccessResponse<{
      generatedCount: number;
      skippedCount: number;
      payrolls: readonly StaffPayrollData[];
    }>
  > {
    return this.request('/api/v1/staff/payroll/generate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  approveStaffPayroll(
    payrollId: string,
  ): Promise<ApiSuccessResponse<{ payroll: StaffPayrollData }>> {
    return this.request(`/api/v1/staff/payroll/${encodeURIComponent(payrollId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  getStaffPayrollSlipPdfUrl(payrollId: string): string {
    return `${this.baseUrl}/api/v1/staff/payroll/${encodeURIComponent(payrollId)}/slip`;
  }

  listStaffSalaryPayments(params?: {
    propertyId?: string;
    staffId?: string;
  }): Promise<ApiSuccessResponse<{ payments: readonly StaffSalaryPaymentData[] }>> {
    return this.request(`/api/v1/staff/salary-payments${this.buildQueryString(params)}`);
  }

  recordStaffSalaryPayment(
    payrollId: string,
    input: RecordStaffSalaryPaymentInput,
  ): Promise<ApiSuccessResponse<{ payment: StaffSalaryPaymentData; payroll: StaffPayrollData }>> {
    return this.request(`/api/v1/staff/payroll/${encodeURIComponent(payrollId)}/payments`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  uploadStaffDocument(
    staffId: string,
    formData: FormData,
    documentType: StaffDocumentType = 'other',
  ): Promise<ApiSuccessResponse<{ document: StaffDocumentData }>> {
    return this.request(
      `/api/v1/staff/${encodeURIComponent(staffId)}/documents?documentType=${encodeURIComponent(documentType)}`,
      {
        method: 'POST',
        body: formData,
      },
    );
  }

  createSignedStaffDocumentUrl(
    staffId: string,
    documentId: string,
  ): Promise<ApiSuccessResponse<{ signedUrl: string; expiresInSeconds: number }>> {
    return this.request(
      `/api/v1/staff/${encodeURIComponent(staffId)}/documents/${encodeURIComponent(documentId)}/signed-url`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  }

  getStaffDocumentUrl(staffId: string, documentId: string): string {
    return `${this.baseUrl}/api/v1/staff/${encodeURIComponent(staffId)}/documents/${encodeURIComponent(documentId)}`;
  }

  archiveStaffDocument(
    staffId: string,
    documentId: string,
  ): Promise<ApiSuccessResponse<{ document: StaffDocumentData }>> {
    return this.request(
      `/api/v1/staff/${encodeURIComponent(staffId)}/documents/${encodeURIComponent(documentId)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  }

  addStaffPerformanceNote(
    staffId: string,
    input: CreateStaffPerformanceNoteInput,
  ): Promise<ApiSuccessResponse<{ note: StaffPerformanceNoteData }>> {
    return this.request(`/api/v1/staff/${encodeURIComponent(staffId)}/notes`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // ===========================================================================
  // Phase 12: Reports, Analytics & Business Intelligence
  // ===========================================================================

  getBiBusinessOverview(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<{ overview: BiBusinessOverviewData }>> {
    return this.request(`/api/v1/reports/overview${this.buildQueryString(params)}`);
  }

  getBiRevenueAnalytics(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    granularity?: BiReportGranularity;
  }): Promise<ApiSuccessResponse<{ revenue: BiRevenueAnalyticsData }>> {
    return this.request(`/api/v1/reports/revenue${this.buildQueryString(params)}`);
  }

  getBiPaymentAnalytics(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<{ payments: BiPaymentAnalyticsData }>> {
    return this.request(`/api/v1/reports/payments${this.buildQueryString(params)}`);
  }

  getBiOccupancyAnalytics(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<{ occupancy: BiOccupancyAnalyticsData }>> {
    return this.request(`/api/v1/reports/occupancy${this.buildQueryString(params)}`);
  }

  getBiExpenseAnalytics(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<ApiSuccessResponse<{ expenses: BiExpenseAnalyticsData }>> {
    return this.request(`/api/v1/reports/expenses${this.buildQueryString(params)}`);
  }

  getBiFinancialReports(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<{ financial: BiFinancialReportsData }>> {
    return this.request(`/api/v1/reports/financial${this.buildQueryString(params)}`);
  }

  getBiTenantReports(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<{ tenants: BiTenantReportsData }>> {
    return this.request(`/api/v1/reports/tenants${this.buildQueryString(params)}`);
  }

  getBiStaffReports(params?: {
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<{ staff: BiStaffReportsData }>> {
    return this.request(`/api/v1/reports/staff${this.buildQueryString(params)}`);
  }

  getBiReportExportUrl(params: {
    reportType: BiReportSection;
    format: BiExportFormat;
    preset?: BiDatePreset;
    propertyId?: string;
    fromDate?: string;
    toDate?: string;
    granularity?: BiReportGranularity;
  }): string {
    return `${this.baseUrl}/api/v1/reports/export${this.buildQueryString(params)}`;
  }

  // =========================================================================
  // Phase 16: Profile Preferences & Complaints Management
  // =========================================================================

  updateProfilePreferences(
    input: UpdateUserPreferencesInput,
  ): Promise<ApiSuccessResponse<AuthSessionData>> {
    return this.request('/api/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listComplaints(params?: {
    status?: ComplaintStatus;
    category?: ComplaintCategory;
    priority?: ComplaintPriority;
    propertyId?: string;
    tenantId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiSuccessResponse<ComplaintListPayload>> {
    return this.request(`/api/v1/complaints${this.buildQueryString(params)}`);
  }

  createComplaint(
    input: CreateComplaintInput,
  ): Promise<ApiSuccessResponse<{ complaint: ComplaintDetailData }>> {
    return this.request('/api/v1/complaints', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getComplaint(
    complaintId: string,
  ): Promise<ApiSuccessResponse<{ complaint: ComplaintDetailData }>> {
    return this.request(`/api/v1/complaints/${complaintId}`);
  }

  updateComplaint(
    complaintId: string,
    input: UpdateComplaintInput,
  ): Promise<ApiSuccessResponse<{ complaint: ComplaintDetailData }>> {
    return this.request(`/api/v1/complaints/${complaintId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  reopenComplaint(
    complaintId: string,
    input: ReopenComplaintInput,
  ): Promise<ApiSuccessResponse<{ complaint: ComplaintDetailData }>> {
    return this.request(`/api/v1/complaints/${complaintId}/reopen`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  addComplaintComment(
    complaintId: string,
    input: CreateComplaintCommentInput,
  ): Promise<ApiSuccessResponse<{ comment: ComplaintCommentData }>> {
    return this.request(`/api/v1/complaints/${complaintId}/comments`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  uploadComplaintAttachment(
    complaintId: string,
    file: File,
  ): Promise<ApiSuccessResponse<{ attachment: ComplaintAttachmentData }>> {
    const form = new FormData();
    form.append('file', file);
    return this.request(`/api/v1/complaints/${complaintId}/attachments`, {
      method: 'POST',
      body: form,
    });
  }

  getComplaintAttachmentDownloadUrl(complaintId: string, attachmentId: string): string {
    return `${this.baseUrl}/api/v1/complaints/${complaintId}/attachments/${attachmentId}/download`;
  }

  // =========================================================================
  // Phase 17: PG Discovery Marketplace, Enquiries, Reviews, Referrals & Admin
  // =========================================================================

  searchMarketplaceListings(
    params?: MarketplaceSearchQuery,
  ): Promise<ApiSuccessResponse<MarketplaceSearchPayload>> {
    return this.request(`/api/v1/marketplace/listings${this.buildQueryString(params)}`);
  }

  getPublicListingDetail(
    stateSlug: string,
    citySlug: string,
    localitySlug: string,
    listingSlug: string,
  ): Promise<ApiSuccessResponse<{ listing: PublicPgListingDetailData }>> {
    return this.request(
      `/api/v1/marketplace/pg/${encodeURIComponent(stateSlug)}/${encodeURIComponent(citySlug)}/${encodeURIComponent(localitySlug)}/${encodeURIComponent(listingSlug)}`,
    );
  }

  getMarketplaceLocations(): Promise<
    ApiSuccessResponse<{ locations: readonly MarketplaceLocationData[] }>
  > {
    return this.request('/api/v1/marketplace/locations');
  }

  getMarketplaceSitemapEntries(): Promise<
    ApiSuccessResponse<{ entries: readonly MarketplaceSitemapEntry[] }>
  > {
    return this.request('/api/v1/marketplace/sitemap');
  }

  submitPublicEnquiry(
    listingId: string,
    input: CreateMarketplaceEnquiryInput,
  ): Promise<ApiSuccessResponse<{ enquiryCode: string; submittedAt: string }>> {
    return this.request(`/api/v1/marketplace/listings/${listingId}/enquiries`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  reportPublicListing(
    listingId: string,
    input: ReportListingOrReviewInput,
  ): Promise<ApiSuccessResponse<{ reported: boolean }>> {
    return this.request(`/api/v1/marketplace/listings/${listingId}/report`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getListingPhotoUrl(listingId: string, photoId: string): string {
    return `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/photos/${photoId}`;
  }

  // Owner Marketplace Publishing & Analytics
  listOwnerListings(): Promise<ApiSuccessResponse<{ listings: readonly OwnerPgListingData[] }>> {
    return this.request('/api/v1/marketplace/owner/listings');
  }

  upsertOwnerListing(
    input: UpsertPgListingInput,
  ): Promise<ApiSuccessResponse<{ listing: OwnerPgListingData }>> {
    return this.request('/api/v1/marketplace/owner/listings', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  publishOwnerListing(
    listingId: string,
  ): Promise<ApiSuccessResponse<{ listing: OwnerPgListingData }>> {
    return this.request(`/api/v1/marketplace/owner/listings/${listingId}/publish`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  unpublishOwnerListing(
    listingId: string,
  ): Promise<ApiSuccessResponse<{ listing: OwnerPgListingData }>> {
    return this.request(`/api/v1/marketplace/owner/listings/${listingId}/unpublish`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  uploadListingPhoto(
    listingId: string,
    file: File,
    altText?: string,
    isCover = false,
  ): Promise<ApiSuccessResponse<{ photo: PgListingPhotoData }>> {
    const form = new FormData();
    form.append('file', file);
    if (altText) form.append('altText', altText);
    form.append('isCover', isCover ? 'true' : 'false');
    return this.request(`/api/v1/marketplace/owner/listings/${listingId}/photos`, {
      method: 'POST',
      body: form,
    });
  }

  deleteListingPhoto(
    listingId: string,
    photoId: string,
  ): Promise<ApiSuccessResponse<{ deleted: boolean }>> {
    return this.request(`/api/v1/marketplace/owner/listings/${listingId}/photos/${photoId}`, {
      method: 'DELETE',
    });
  }

  syncOwnerListingAvailability(
    listingId: string,
  ): Promise<ApiSuccessResponse<{ listing: OwnerPgListingData }>> {
    return this.request(`/api/v1/marketplace/owner/listings/${listingId}/sync-availability`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  getMarketplaceOwnerAnalytics(): Promise<
    ApiSuccessResponse<{ analytics: MarketplaceOwnerAnalyticsData }>
  > {
    return this.request('/api/v1/marketplace/owner/analytics');
  }

  // Owner Enquiry Management
  listOwnerEnquiries(params?: {
    status?: EnquiryStatus;
    listingId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly MarketplaceEnquiryData[];
      summary: Record<EnquiryStatus, number> & { total: number };
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/marketplace/owner/enquiries${this.buildQueryString(params)}`);
  }

  updateOwnerEnquiry(
    enquiryId: string,
    input: UpdateMarketplaceEnquiryInput,
  ): Promise<ApiSuccessResponse<{ enquiry: MarketplaceEnquiryData }>> {
    return this.request(`/api/v1/marketplace/owner/enquiries/${enquiryId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  // Verified Tenant Reviews & Owner Responses
  getReviewEligibility(listingId: string): Promise<ApiSuccessResponse<ReviewEligibilityPayload>> {
    return this.request(`/api/v1/marketplace/listings/${listingId}/reviews/eligibility`);
  }

  createListingReview(
    listingId: string,
    input: CreateListingReviewInput,
  ): Promise<ApiSuccessResponse<{ review: PgListingReviewData }>> {
    return this.request(`/api/v1/marketplace/listings/${listingId}/reviews`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateListingReview(
    reviewId: string,
    input: UpdateListingReviewInput,
  ): Promise<ApiSuccessResponse<{ review: PgListingReviewData }>> {
    return this.request(`/api/v1/marketplace/reviews/${reviewId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  replyToListingReview(
    reviewId: string,
    ownerResponse: string,
  ): Promise<ApiSuccessResponse<{ review: PgListingReviewData }>> {
    return this.request(`/api/v1/marketplace/owner/reviews/${reviewId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ ownerResponse }),
    });
  }

  reportListingReview(
    reviewId: string,
    reason: string,
  ): Promise<ApiSuccessResponse<{ reported: boolean }>> {
    return this.request(`/api/v1/marketplace/reviews/${reviewId}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  // Owner Referrals
  listOwnerReferrals(): Promise<
    ApiSuccessResponse<{
      referralCode: string;
      referrals: readonly OwnerReferralData[];
    }>
  > {
    return this.request('/api/v1/marketplace/owner/referrals');
  }

  createOwnerReferral(
    input: CreateOwnerReferralInput,
  ): Promise<ApiSuccessResponse<{ referral: OwnerReferralData }>> {
    return this.request('/api/v1/marketplace/owner/referrals', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // Marketplace Admin Operations
  listAdminListings(params?: {
    status?: PgListingStatus;
    city?: string;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly OwnerPgListingData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/marketplace/admin/listings${this.buildQueryString(params)}`);
  }

  moderateAdminListing(
    listingId: string,
    input: ModerateListingInput,
  ): Promise<ApiSuccessResponse<{ listing: OwnerPgListingData }>> {
    return this.request(`/api/v1/marketplace/admin/listings/${listingId}/moderate`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listAdminReviews(params?: {
    status?: ListingReviewStatus;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly PgListingReviewData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/marketplace/admin/reviews${this.buildQueryString(params)}`);
  }

  moderateAdminReview(
    reviewId: string,
    input: ModerateReviewInput,
  ): Promise<ApiSuccessResponse<{ review: PgListingReviewData }>> {
    return this.request(`/api/v1/marketplace/admin/reviews/${reviewId}/moderate`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listAdminListingReports(): Promise<
    ApiSuccessResponse<{ reports: readonly PgListingReportItem[] }>
  > {
    return this.request('/api/v1/marketplace/admin/reports');
  }

  resolveAdminListingReport(
    reportId: string,
    status: 'reviewed' | 'dismissed',
    resolutionNote?: string,
  ): Promise<ApiSuccessResponse<{ resolved: boolean }>> {
    return this.request(`/api/v1/marketplace/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, resolutionNote }),
    });
  }

  createAdminMarketplaceLocation(
    input: CreateMarketplaceLocationInput,
  ): Promise<ApiSuccessResponse<{ location: MarketplaceLocationData }>> {
    return this.request('/api/v1/marketplace/admin/locations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getMarketplaceAdminAnalytics(): Promise<
    ApiSuccessResponse<{ analytics: MarketplaceAdminAnalyticsData }>
  > {
    return this.request('/api/v1/marketplace/admin/analytics');
  }

  // ===========================================================================
  // Phase 18: SaaS Subscription Management, Billing, Checkout & Super Admin
  // ===========================================================================

  getPublicSubscriptionPlans(): Promise<
    ApiSuccessResponse<{ plans: readonly SubscriptionPlanData[] }>
  > {
    return this.request('/api/v1/subscriptions/plans');
  }

  getOwnerSubscriptionDashboard(): Promise<ApiSuccessResponse<OwnerSubscriptionDashboardPayload>> {
    return this.request('/api/v1/subscriptions/current');
  }

  previewSubscriptionCoupon(input: {
    planCode: string;
    billingCycle: SubscriptionBillingCycle;
    couponCode: string;
  }): Promise<ApiSuccessResponse<{ preview: CouponPreviewResult }>> {
    return this.request('/api/v1/subscriptions/coupons/preview', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  createSubscriptionCheckout(
    input: CreateSubscriptionCheckoutInput,
  ): Promise<ApiSuccessResponse<CreateSubscriptionCheckoutResult>> {
    return this.request('/api/v1/subscriptions/checkout', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  verifySubscriptionPayment(input: VerifySubscriptionPaymentInput): Promise<
    ApiSuccessResponse<{
      subscription: OwnerSubscriptionSummaryData;
      transaction: SaasPaymentTransactionData;
      invoice: SubscriptionInvoiceData;
      duplicate: boolean;
    }>
  > {
    return this.request('/api/v1/subscriptions/payments/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  simulateSandboxSubscriptionPayment(input: {
    razorpayOrderId: string;
    paymentMethod?: 'upi' | 'card' | 'netbanking' | 'wallet';
  }): Promise<
    ApiSuccessResponse<{
      subscription: OwnerSubscriptionSummaryData;
      transaction: SaasPaymentTransactionData;
      invoice: SubscriptionInvoiceData;
      duplicate: boolean;
    }>
  > {
    return this.request('/api/v1/subscriptions/payments/simulate-sandbox', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  recordSubscriptionPaymentFailure(
    input: RecordSubscriptionPaymentFailureInput,
  ): Promise<ApiSuccessResponse<{ transaction: SaasPaymentTransactionData }>> {
    return this.request('/api/v1/subscriptions/payments/fail', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  renewCurrentSubscription(preferredMethod?: 'upi' | 'card' | 'netbanking' | 'wallet'): Promise<
    ApiSuccessResponse<{
      reactivated?: boolean;
      checkout?: CreateSubscriptionCheckoutResult;
    }>
  > {
    return this.request('/api/v1/subscriptions/renew', {
      method: 'POST',
      body: JSON.stringify({ preferredMethod }),
    });
  }

  downgradeSubscription(
    input: DowngradeSubscriptionInput,
  ): Promise<ApiSuccessResponse<{ subscription: OwnerSubscriptionSummaryData }>> {
    return this.request('/api/v1/subscriptions/downgrade', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  cancelSubscription(
    input?: CancelSubscriptionInput,
  ): Promise<ApiSuccessResponse<{ subscription: OwnerSubscriptionSummaryData }>> {
    return this.request('/api/v1/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  }

  listSubscriptionInvoices(params?: { page?: number; limit?: number }): Promise<
    ApiSuccessResponse<{
      items: readonly SubscriptionInvoiceData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/subscriptions/invoices${this.buildQueryString(params)}`);
  }

  getSubscriptionInvoiceDetail(
    invoiceId: string,
  ): Promise<ApiSuccessResponse<{ invoice: SubscriptionInvoiceData }>> {
    return this.request(`/api/v1/subscriptions/invoices/${encodeURIComponent(invoiceId)}`);
  }

  getSubscriptionInvoicePdfUrl(invoiceId: string): string {
    return `${this.baseUrl}/api/v1/subscriptions/invoices/${encodeURIComponent(invoiceId)}/pdf`;
  }

  async downloadSubscriptionInvoicePdf(invoiceId: string): Promise<Blob> {
    const fetchFn = this.fetchImpl ?? fetch;
    const token = this.getAccessToken?.() ?? null;
    const response = await fetchFn(this.getSubscriptionInvoicePdfUrl(invoiceId), {
      method: 'GET',
      credentials: this.credentials ?? 'include',
      headers: {
        ...this.defaultHeaders,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(this.clientType ? { 'X-Client-Type': this.clientType } : {}),
      },
    });
    if (!response.ok) {
      throw new Error(`Failed to download subscription invoice PDF (${response.status})`);
    }
    return response.blob();
  }

  getSuperAdminSubscriptionAnalytics(): Promise<
    ApiSuccessResponse<{ analytics: SuperAdminRevenueAnalyticsData }>
  > {
    return this.request('/api/v1/subscriptions/admin/analytics');
  }

  listAdminSubscriptionPlans(): Promise<
    ApiSuccessResponse<{ plans: readonly SubscriptionPlanData[] }>
  > {
    return this.request('/api/v1/subscriptions/admin/plans');
  }

  createAdminSubscriptionPlan(
    input: CreateOrUpdateSubscriptionPlanInput,
  ): Promise<ApiSuccessResponse<{ plan: SubscriptionPlanData }>> {
    return this.request('/api/v1/subscriptions/admin/plans', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateAdminSubscriptionPlan(
    planId: string,
    input: Partial<CreateOrUpdateSubscriptionPlanInput>,
  ): Promise<ApiSuccessResponse<{ plan: SubscriptionPlanData }>> {
    return this.request(`/api/v1/subscriptions/admin/plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listAdminSubscriptions(params?: {
    status?: SubscriptionStatus;
    planCode?: string;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly OwnerSubscriptionSummaryData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(
      `/api/v1/subscriptions/admin/subscriptions${this.buildQueryString(params)}`,
    );
  }

  extendAdminSubscription(
    subscriptionId: string,
    input: AdminExtendSubscriptionInput,
  ): Promise<ApiSuccessResponse<{ subscription: OwnerSubscriptionSummaryData }>> {
    return this.request(
      `/api/v1/subscriptions/admin/subscriptions/${encodeURIComponent(subscriptionId)}/extend`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  }

  listAdminPromotionalCoupons(): Promise<
    ApiSuccessResponse<{ coupons: readonly PromotionalCouponData[] }>
  > {
    return this.request('/api/v1/subscriptions/admin/coupons');
  }

  createAdminPromotionalCoupon(
    input: CreatePromotionalCouponInput,
  ): Promise<ApiSuccessResponse<{ coupon: PromotionalCouponData }>> {
    return this.request('/api/v1/subscriptions/admin/coupons', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  toggleAdminPromotionalCoupon(
    couponId: string,
    isActive: boolean,
  ): Promise<ApiSuccessResponse<{ coupon: PromotionalCouponData }>> {
    return this.request(`/api/v1/subscriptions/admin/coupons/${encodeURIComponent(couponId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  }

  listAdminSubscriptionTransactions(params?: {
    status?: SaasPaymentTransactionStatus;
    page?: number;
    limit?: number;
  }): Promise<
    ApiSuccessResponse<{
      items: readonly SaasPaymentTransactionData[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.request(`/api/v1/subscriptions/admin/transactions${this.buildQueryString(params)}`);
  }

  refundAdminSubscriptionTransaction(
    transactionId: string,
    input: AdminRefundSubscriptionTxInput,
  ): Promise<ApiSuccessResponse<{ transaction: SaasPaymentTransactionData }>> {
    return this.request(
      `/api/v1/subscriptions/admin/transactions/${encodeURIComponent(transactionId)}/refund`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  }

  // Helper type references used in public API signatures
  protected _docStatusCheck?: TenantDocumentVerificationStatus;
  protected _allocSummaryCheck?: AllocationDashboardSummaryData;
  protected _complaintSummaryCheck?: ComplaintSummaryData;
}

export function createApiClient(config: ApiClientConfig): RoomorahApiClient {
  return new RoomorahApiClient(config);
}
