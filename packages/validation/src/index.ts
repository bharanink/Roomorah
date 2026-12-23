import { z } from 'zod';

const indianPhoneRegex = /^(\+91[-\s]?)?[6-9]\d{9}$/;

export const contactInquirySchema = z.object({
  fullName: z.string().trim().min(2, 'validation.fullNameMin').max(100, 'validation.fullNameMax'),
  email: z.string().trim().email('validation.emailInvalid').max(160),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => !value || indianPhoneRegex.test(value), 'validation.phoneInvalid'),
  propertyCount: z.enum(['1', '2-5', '6-15', '16+']).optional(),
  city: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  message: z.string().trim().min(10, 'validation.messageMin').max(2000, 'validation.messageMax'),
});

export type ContactInquirySchemaInput = z.input<typeof contactInquirySchema>;
export type ContactInquirySchemaOutput = z.output<typeof contactInquirySchema>;

// =============================================================================
// Phase 2: Auth, Multi-Tenancy & RBAC Schemas
// =============================================================================

export const passwordPolicySchema = z
  .string()
  .min(8, 'validation.passwordMin')
  .max(128, 'validation.passwordMax')
  .refine(
    (val) => /[a-z]/.test(val) && /[A-Z]/.test(val) && /\d/.test(val),
    'validation.passwordComplexity',
  );

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'validation.fullNameMin').max(120, 'validation.fullNameMax'),
    email: z.string().trim().email('validation.emailInvalid').max(255),
    phoneNumber: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === '' ? undefined : value))
      .refine((value) => !value || indianPhoneRegex.test(value), 'validation.phoneInvalid'),
    organizationName: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === '' ? undefined : value))
      .refine(
        (value) => !value || (value.length >= 2 && value.length <= 160),
        'validation.organizationNameMin',
      ),
    password: passwordPolicySchema,
    confirmPassword: z.string().min(1, 'validation.confirmPasswordRequired'),
    acceptTerms: z.boolean().refine((val) => val === true, 'validation.acceptTermsRequired'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'validation.passwordsMismatch',
    path: ['confirmPassword'],
  });

export type RegisterSchemaOutput = z.output<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email('validation.emailInvalid').max(255),
  password: z.string().min(1, 'validation.passwordRequired'),
});

export type LoginSchemaOutput = z.output<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('validation.emailInvalid').max(255),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'validation.tokenInvalid'),
    newPassword: passwordPolicySchema,
    confirmPassword: z.string().min(1, 'validation.confirmPasswordRequired'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'validation.passwordsMismatch',
    path: ['confirmPassword'],
  });

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, 'validation.tokenInvalid'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(16).optional(),
});

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'validation.organizationNameMin')
    .max(160, 'validation.organizationNameMax'),
  businessType: z.enum(['pg', 'hostel', 'coliving', 'rental']).default('pg'),
});

export const updateOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'validation.organizationNameMin')
      .max(160, 'validation.organizationNameMax')
      .optional(),
    businessType: z.enum(['pg', 'hostel', 'coliving', 'rental']).optional(),
  })
  .refine((val) => val.name !== undefined || val.businessType !== undefined, {
    message: 'validation.atLeastOneField',
  });

export const updateMemberRoleSchema = z.object({
  roleId: z.string().uuid('validation.roleIdInvalid'),
});

export const uuidParamSchema = z.string().uuid();

export const localeSchema = z.enum([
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
]);

export const updateUserPreferencesSchema = z
  .object({
    preferredLanguage: localeSchema.optional(),
    preferredTheme: z.enum(['light', 'dark']).optional(),
  })
  .refine(
    (val) => val.preferredLanguage !== undefined || val.preferredTheme !== undefined,
    'validation.atLeastOneField',
  );
export const themeModeSchema = z.enum(['light', 'dark']);

// =============================================================================
// Phase 3: Business Profile, Properties, Settings, Preferences & Onboarding
// =============================================================================

export const businessPropertyTypeSchema = z.enum([
  'pg_accommodation',
  'hostel',
  'coliving',
  'rental_property',
  'service_apartment',
]);

export const accommodationGenderTypeSchema = z.enum(['male', 'female', 'co_ed', 'not_specified']);

export const propertyStatusSchema = z.enum(['active', 'inactive', 'under_maintenance']);

export const foodAvailabilitySchema = z.enum(['available', 'not_available', 'optional']);

export const lateFeeTypeSchema = z.enum(['fixed', 'percentage', 'none']);

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((val) => (val === '' || val === undefined ? null : val));

const optionalPhoneString = z
  .string()
  .trim()
  .nullish()
  .transform((val) => (val === '' || val === undefined ? null : val))
  .refine((val) => !val || indianPhoneRegex.test(val), 'validation.phoneInvalid');

const optionalWebsiteString = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((val) => (val === '' || val === undefined ? null : val))
  .refine((val) => {
    if (!val) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'validation.websiteInvalid');

const optionalEmailString = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((val) => (val === '' || val === undefined ? null : val))
  .refine((val) => !val || z.string().email().safeParse(val).success, 'validation.emailInvalid');

const monetaryDecimalRegex = /^\d{1,10}(\.\d{1,2})?$/;

export const businessProfileSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, 'validation.organizationNameMin')
    .max(160, 'validation.organizationNameMax'),
  displayName: z
    .string()
    .trim()
    .min(2, 'validation.displayNameMin')
    .max(160, 'validation.organizationNameMax'),
  businessType: businessPropertyTypeSchema.default('pg_accommodation'),
  primaryContactName: z.string().trim().min(2, 'validation.fullNameMin').max(120),
  contactEmail: z.string().trim().email('validation.emailInvalid').max(255),
  contactPhone: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  alternatePhone: optionalPhoneString,
  website: optionalWebsiteString,
  addressLine1: z.string().trim().min(3, 'validation.addressMin').max(255),
  addressLine2: optionalTrimmedString(255),
  city: z.string().trim().min(2, 'validation.cityMin').max(100),
  district: z.string().trim().min(2, 'validation.districtMin').max(100),
  state: z.string().trim().min(2, 'validation.stateMin').max(100),
  postalCode: z.string().trim().min(4, 'validation.postalCodeInvalid').max(20),
  country: z.string().trim().min(2).max(80).default('India'),
  description: optionalTrimmedString(2000),
});

export type BusinessProfileSchemaOutput = z.output<typeof businessProfileSchema>;

export const updateBusinessProfileSchema = businessProfileSchema
  .partial()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const propertySchema = z.object({
  propertyName: z.string().trim().min(2, 'validation.propertyNameMin').max(160),
  propertyCode: z
    .string()
    .trim()
    .min(2, 'validation.propertyCodeMin')
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'validation.propertyCodeFormat')
    .transform((v) => v.toUpperCase()),
  propertyType: businessPropertyTypeSchema.default('pg_accommodation'),
  description: optionalTrimmedString(2000),
  contactPerson: z.string().trim().min(2, 'validation.fullNameMin').max(120),
  contactPhone: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  email: optionalEmailString,
  addressLine1: z.string().trim().min(3, 'validation.addressMin').max(255),
  addressLine2: optionalTrimmedString(255),
  city: z.string().trim().min(2, 'validation.cityMin').max(100),
  district: z.string().trim().min(2, 'validation.districtMin').max(100),
  state: z.string().trim().min(2, 'validation.stateMin').max(100),
  postalCode: z.string().trim().min(4, 'validation.postalCodeInvalid').max(20),
  country: z.string().trim().min(2).max(80).default('India'),
  accommodationType: accommodationGenderTypeSchema.default('not_specified'),
});

export type PropertySchemaOutput = z.output<typeof propertySchema>;

export const updatePropertySchema = propertySchema
  .partial()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const updatePropertyStatusSchema = z.object({
  status: propertyStatusSchema,
});

export const propertySettingsSchema = z.object({
  checkInPolicy: z.string().trim().min(2, 'validation.policyMin').max(120),
  checkOutPolicy: z.string().trim().min(2, 'validation.policyMin').max(120),
  receptionPhone: optionalPhoneString,
  emergencyContact: optionalTrimmedString(120),
  visitorPolicy: optionalTrimmedString(1000),
  foodAvailable: foodAvailabilitySchema.default('optional'),
  wifiAvailable: z.boolean().default(true),
  laundryAvailable: z.boolean().default(false),
  parkingAvailable: z.boolean().default(false),
  houseRules: optionalTrimmedString(2000),
});

export type PropertySettingsSchemaOutput = z.output<typeof propertySettingsSchema>;

export const organizationPreferencesSchema = z
  .object({
    defaultCurrency: z.literal('INR').default('INR'),
    billingFrequency: z.literal('monthly').default('monthly'),
    rentDueDay: z.coerce
      .number()
      .int()
      .min(1, 'validation.dueDayRange')
      .max(28, 'validation.dueDayRange'),
    gracePeriodDays: z.coerce
      .number()
      .int()
      .min(0, 'validation.gracePeriodRange')
      .max(30, 'validation.gracePeriodRange'),
    lateFeeType: lateFeeTypeSchema.default('none'),
    lateFeeValue: z.string().trim().regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
    defaultSecurityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
    paymentRemindersEnabled: z.boolean().default(true),
    receiptDisplayName: z.string().trim().min(2, 'validation.displayNameMin').max(160),
  })
  .superRefine((data, ctx) => {
    if (data.lateFeeType === 'percentage' && Number(data.lateFeeValue) > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lateFeeValue'],
        message: 'validation.percentageMax100',
      });
    }
  });

export type OrganizationPreferencesSchemaOutput = z.output<typeof organizationPreferencesSchema>;

export const onboardingProgressSchema = z.object({
  currentStep: z.coerce.number().int().min(1).max(6),
  completedSteps: z.array(z.number().int().min(1).max(6)).max(6),
});

export const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024;
export const ALLOWED_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

// =============================================================================
// Phase 4: Owner Dashboard, Analytics, Activity & Notification Filters
// =============================================================================

export const dashboardPeriodSchema = z.enum(['7d', '30d', '3m', '6m', '12m', 'custom']);

const optionalDateStringSchema = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || !Number.isNaN(Date.parse(val)), 'validation.dateRangeInvalid');

export const dashboardFilterQuerySchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
    period: dashboardPeriodSchema.default('30d'),
    fromDate: optionalDateStringSchema,
    toDate: optionalDateStringSchema,
    search: z.string().trim().max(120).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.fromDate && data.toDate) {
      const fromMs = Date.parse(data.fromDate);
      const toMs = Date.parse(data.toDate);
      if (fromMs > toMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toDate'],
          message: 'validation.dateRangeInvalid',
        });
      }
      const diffDays = (toMs - fromMs) / (1000 * 60 * 60 * 24);
      if (diffDays > 730) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toDate'],
          message: 'validation.dateRangeInvalid',
        });
      }
    }
    if (data.period === 'custom' && (!data.fromDate || !data.toDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fromDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const dashboardPropertiesQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  search: z.string().trim().max(120).optional(),
  status: propertyStatusSchema.optional(),
  sortBy: z.enum(['name', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const dashboardActivityQuerySchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
    action: z.string().trim().max(80).optional(),
    fromDate: optionalDateStringSchema,
    toDate: optionalDateStringSchema,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .superRefine((data, ctx) => {
    if (data.fromDate && data.toDate && Date.parse(data.fromDate) > Date.parse(data.toDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const dashboardPreferencesUpdateSchema = z
  .object({
    selectedPropertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    defaultPeriod: dashboardPeriodSchema.optional(),
  })
  .refine((val) => val.selectedPropertyId !== undefined || val.defaultPeriod !== undefined, {
    message: 'validation.atLeastOneField',
  });

// =============================================================================
// Phase 5: Buildings, Floors, Rooms, Beds, Pricing & Availability Schemas
// =============================================================================

export const structureEntityStatusSchema = z.enum(['active', 'inactive', 'archived']);
export const roomTypeSchema = z.enum(['single', 'double', 'triple', 'dormitory', 'custom']);
export const roomStatusSchema = z.enum(['active', 'maintenance', 'inactive', 'archived']);
export const bedStatusSchema = z.enum([
  'available',
  'occupied',
  'reserved',
  'maintenance',
  'inactive',
]);

const optionalMonetarySchema = z
  .string()
  .trim()
  .nullish()
  .transform((val) => (val === '' || val === undefined ? null : val))
  .refine((val) => !val || monetaryDecimalRegex.test(val), 'validation.monetaryInvalid');

const patchableTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((val) => (val === undefined ? undefined : val === '' ? null : val));

const patchableMonetarySchema = z
  .string()
  .trim()
  .nullish()
  .transform((val) => (val === undefined ? undefined : val === '' ? null : val))
  .refine((val) => !val || monetaryDecimalRegex.test(val), 'validation.monetaryInvalid');

export const buildingSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid'),
  buildingName: z.string().trim().min(2, 'validation.buildingNameMin').max(120),
  buildingCode: z
    .string()
    .trim()
    .min(2, 'validation.buildingCodeMin')
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'validation.buildingCodeFormat')
    .transform((v) => v.toUpperCase()),
  description: optionalTrimmedString(1000),
});

export const updateBuildingSchema = z
  .object({
    buildingName: z.string().trim().min(2, 'validation.buildingNameMin').max(120).optional(),
    buildingCode: z
      .string()
      .trim()
      .min(2, 'validation.buildingCodeMin')
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, 'validation.buildingCodeFormat')
      .transform((v) => v.toUpperCase())
      .optional(),
    description: patchableTrimmedString(1000),
    status: structureEntityStatusSchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const floorSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid'),
  buildingId: z.string().uuid('validation.buildingIdInvalid'),
  floorNumber: z.coerce
    .number()
    .int()
    .min(-5, 'validation.floorNumberRange')
    .max(100, 'validation.floorNumberRange'),
  floorName: z.string().trim().min(2, 'validation.floorNameMin').max(80),
  description: optionalTrimmedString(1000),
});

export const updateFloorSchema = z
  .object({
    floorNumber: z.coerce
      .number()
      .int()
      .min(-5, 'validation.floorNumberRange')
      .max(100, 'validation.floorNumberRange')
      .optional(),
    floorName: z.string().trim().min(2, 'validation.floorNameMin').max(80).optional(),
    description: patchableTrimmedString(1000),
    status: structureEntityStatusSchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const roomSchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid'),
    buildingId: z.string().uuid('validation.buildingIdInvalid'),
    floorId: z.string().uuid('validation.floorIdInvalid'),
    roomNumber: z
      .string()
      .trim()
      .min(1, 'validation.roomNumberMin')
      .max(40)
      .regex(/^[A-Za-z0-9_/-]+$/, 'validation.roomNumberFormat')
      .transform((v) => v.toUpperCase()),
    roomName: optionalTrimmedString(120),
    roomType: roomTypeSchema.default('single'),
    maxCapacity: z.coerce
      .number()
      .int()
      .min(1, 'validation.capacityRange')
      .max(50, 'validation.capacityRange'),
    monthlyRent: z.string().trim().regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
    securityDeposit: optionalMonetarySchema,
    description: optionalTrimmedString(2000),
    amenities: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
    initialBedsCount: z.coerce.number().int().min(0).max(50).default(0),
  })
  .superRefine((data, ctx) => {
    if (data.initialBedsCount > data.maxCapacity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initialBedsCount'],
        message: 'validation.bedsExceedCapacity',
      });
    }
  });

export const updateRoomSchema = z
  .object({
    floorId: z.string().uuid('validation.floorIdInvalid').optional(),
    roomNumber: z
      .string()
      .trim()
      .min(1, 'validation.roomNumberMin')
      .max(40)
      .regex(/^[A-Za-z0-9_/-]+$/, 'validation.roomNumberFormat')
      .transform((v) => v.toUpperCase())
      .optional(),
    roomName: patchableTrimmedString(120),
    roomType: roomTypeSchema.optional(),
    maxCapacity: z.coerce
      .number()
      .int()
      .min(1, 'validation.capacityRange')
      .max(50, 'validation.capacityRange')
      .optional(),
    monthlyRent: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    securityDeposit: patchableMonetarySchema,
    description: patchableTrimmedString(2000),
    amenities: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
    pricingReason: patchableTrimmedString(255),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const updateRoomStatusSchema = z.object({
  status: roomStatusSchema,
});

export const bedSchema = z.object({
  roomId: z.string().uuid('validation.roomIdInvalid'),
  bedCode: z
    .string()
    .trim()
    .min(2, 'validation.bedCodeMin')
    .max(40)
    .regex(/^[A-Za-z0-9_/-]+$/, 'validation.bedCodeFormat')
    .transform((v) => v.toUpperCase()),
  bedLabel: z.string().trim().min(1, 'validation.bedLabelMin').max(80),
  monthlyRent: z.string().trim().regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
  securityDeposit: optionalMonetarySchema,
  description: optionalTrimmedString(1000),
});

export const updateBedSchema = z
  .object({
    bedCode: z
      .string()
      .trim()
      .min(2, 'validation.bedCodeMin')
      .max(40)
      .regex(/^[A-Za-z0-9_/-]+$/, 'validation.bedCodeFormat')
      .transform((v) => v.toUpperCase())
      .optional(),
    bedLabel: z.string().trim().min(1, 'validation.bedLabelMin').max(80).optional(),
    monthlyRent: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    securityDeposit: patchableMonetarySchema,
    description: patchableTrimmedString(1000),
    pricingReason: patchableTrimmedString(255),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const updateBedStatusSchema = z.object({
  status: bedStatusSchema,
  activeAssignmentId: z.string().uuid().nullable().optional(),
  reason: optionalTrimmedString(255),
});

export const roomTypePricingDefaultSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  roomType: roomTypeSchema,
  defaultMonthlyRent: z.string().trim().regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
  defaultSecurityDeposit: optionalMonetarySchema,
  applyToExistingRooms: z.boolean().default(false),
  reason: optionalTrimmedString(255),
});

export const roomListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  buildingId: z.string().uuid('validation.buildingIdInvalid').optional(),
  floorId: z.string().uuid('validation.floorIdInvalid').optional(),
  roomType: roomTypeSchema.optional(),
  status: roomStatusSchema.optional(),
  availability: z.enum(['all', 'has_available', 'full']).default('all'),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(['roomNumber', 'monthlyRent', 'createdAt']).default('roomNumber'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const bedListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  roomId: z.string().uuid('validation.roomIdInvalid').optional(),
  status: bedStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// =============================================================================
// Phase 6: Tenant Registration, Profile, Documents, Notes & Status Schemas
// =============================================================================

export const tenantStatusSchema = z.enum([
  'pending',
  'active',
  'inactive',
  'blacklisted',
  'archived',
]);

export const tenantGenderSchema = z.enum(['male', 'female', 'other', 'prefer_not_to_say']);

export const tenantDocumentTypeSchema = z.enum([
  'aadhaar',
  'government_id',
  'passport',
  'driving_licence',
  'college_id',
  'company_id',
  'passport_photo',
  'rental_agreement',
  'other',
]);

export const tenantDocumentVerificationStatusSchema = z.enum([
  'pending',
  'verified',
  'rejected',
  'expired',
]);

const optionalIsoDaySchema = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v === '' || v === undefined ? null : v))
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'validation.dateInvalid');

const patchableDateStringSchema = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v))
  .refine(
    (v) => v === undefined || v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
    'validation.dateInvalid',
  );

const optionalEmailSchema = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((v) => (v === '' || v === undefined ? null : v))
  .refine((v) => !v || z.string().email().safeParse(v).success, 'validation.emailInvalid');

const patchableEmailSchema = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v))
  .refine(
    (v) => v === undefined || v === null || z.string().email().safeParse(v).success,
    'validation.emailInvalid',
  );

const patchablePhoneString = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v))
  .refine((v) => !v || indianPhoneRegex.test(v), 'validation.phoneInvalid');

const customFieldsRecordSchema = z.record(
  z.string().trim().min(1).max(60),
  z.union([z.string().max(250), z.number(), z.boolean(), z.null()]),
);

export const emergencyContactInputSchema = z.object({
  contactName: z.string().trim().min(2, 'validation.fullNameMin').max(160),
  relationship: z.string().trim().min(2, 'validation.relationshipMin').max(80),
  phoneNumber: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  alternatePhone: optionalPhoneString,
  address: optionalTrimmedString(500),
  isPrimary: z.boolean().default(true),
});

export const guardianInputSchema = z.object({
  guardianName: z.string().trim().min(2, 'validation.fullNameMin').max(160),
  relationship: z.string().trim().min(2, 'validation.relationshipMin').max(80),
  phoneNumber: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  address: optionalTrimmedString(500),
  isPrimary: z.boolean().default(true),
});

export const createTenantSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  fullName: z.string().trim().min(2, 'validation.fullNameMin').max(160),
  dateOfBirth: optionalIsoDaySchema,
  gender: tenantGenderSchema.nullable().optional(),
  phoneNumber: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  alternatePhone: optionalPhoneString,
  email: optionalEmailSchema,
  currentAddress: optionalTrimmedString(500),
  permanentAddress: optionalTrimmedString(500),
  occupation: optionalTrimmedString(120),
  organizationOrCollege: optionalTrimmedString(160),
  designationOrCourse: optionalTrimmedString(120),
  customFields: customFieldsRecordSchema.optional().default({}),
  emergencyContacts: z.array(emergencyContactInputSchema).max(5).optional().default([]),
  guardians: z.array(guardianInputSchema).max(5).optional().default([]),
});

export const updateTenantSchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    fullName: z.string().trim().min(2, 'validation.fullNameMin').max(160).optional(),
    dateOfBirth: patchableDateStringSchema,
    gender: tenantGenderSchema.nullable().optional(),
    phoneNumber: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid').optional(),
    alternatePhone: patchablePhoneString,
    email: patchableEmailSchema,
    currentAddress: patchableTrimmedString(500),
    permanentAddress: patchableTrimmedString(500),
    occupation: patchableTrimmedString(120),
    organizationOrCollege: patchableTrimmedString(160),
    designationOrCourse: patchableTrimmedString(120),
    customFields: customFieldsRecordSchema.optional(),
    emergencyContacts: z.array(emergencyContactInputSchema).max(5).optional(),
    guardians: z.array(guardianInputSchema).max(5).optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const updateTenantStatusSchema = z
  .object({
    status: tenantStatusSchema,
    reason: optionalTrimmedString(500),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'blacklisted' && (!data.reason || data.reason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'validation.blacklistReasonRequired',
      });
    }
  });

export const tenantDocumentMetaSchema = z.object({
  documentType: tenantDocumentTypeSchema,
  documentLabel: z.string().trim().min(2, 'validation.documentLabelMin').max(160),
  expiryDate: optionalIsoDaySchema,
});

export const verifyTenantDocumentSchema = z.object({
  verificationStatus: tenantDocumentVerificationStatusSchema,
  verificationNotes: optionalTrimmedString(500),
});

export const tenantNoteSchema = z.object({
  content: z.string().trim().min(2, 'validation.noteContentMin').max(2000),
});

export const tenantListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  status: tenantStatusSchema.optional(),
  registeredFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  registeredTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(['fullName', 'registeredAt', 'tenantCode']).default('registeredAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const tenantExportQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']).default('csv'),
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  status: tenantStatusSchema.optional(),
  registeredFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  registeredTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  search: z.string().trim().max(120).optional(),
});

// =============================================================================
// Phase 7: Bed Allocations, Reservations, Check-in, Check-out, Transfers & Calendar
// =============================================================================

const isoDaySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.dateInvalid');

const isoDateTimeOrDaySchema = z
  .string()
  .trim()
  .refine(
    (v) => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(v),
    'validation.dateInvalid',
  );

export const allocationStatusSchema = z.enum([
  'reserved',
  'confirmed',
  'checked_in',
  'checked_out',
  'cancelled',
  'expired',
  'transferred',
]);

export const reservationStatusSchema = z.enum([
  'pending',
  'confirmed',
  'checked_in',
  'cancelled',
  'expired',
]);

export const checkoutRoomConditionSchema = z.enum([
  'good',
  'needs_cleaning',
  'damaged',
  'maintenance_required',
]);

export const availabilityCalendarViewSchema = z.enum(['daily', 'weekly', 'monthly']);

export const checklistItemSchema = z.object({
  itemName: z.string().trim().min(1).max(120),
  condition: optionalTrimmedString(120),
  returned: z.boolean().optional(),
  notes: optionalTrimmedString(300),
});

export const createBedAllocationSchema = z
  .object({
    tenantId: z.string().uuid('validation.tenantIdInvalid'),
    bedId: z.string().uuid('validation.bedIdInvalid'),
    startDate: isoDaySchema,
    expectedEndDate: optionalIsoDaySchema,
    agreedMonthlyRent: z.string().trim().regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
    securityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional()
      .default('0.00'),
    initialStatus: z.enum(['reserved', 'confirmed']).default('confirmed'),
    specialInstructions: optionalTrimmedString(1000),
    assignedStaffUserId: z.string().uuid().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.expectedEndDate && data.expectedEndDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expectedEndDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const updateBedAllocationSchema = z
  .object({
    startDate: isoDaySchema.optional(),
    expectedEndDate: patchableDateStringSchema,
    agreedMonthlyRent: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    securityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    specialInstructions: patchableTrimmedString(1000),
    assignedStaffUserId: z.string().uuid().nullable().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.expectedEndDate && data.expectedEndDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expectedEndDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const cancelAllocationSchema = z.object({
  reason: z.string().trim().min(5, 'validation.cancellationReasonMin').max(500),
});

export const checkinAllocationSchema = z
  .object({
    checkinAt: isoDateTimeOrDaySchema.optional(),
    expectedCheckoutDate: patchableDateStringSchema,
    agreedMonthlyRent: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    securityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    identityConfirmed: z.boolean(),
    documentsVerified: z.boolean(),
    bedAvailabilityConfirmed: z.boolean(),
    roomConditionConfirmed: z.boolean(),
    roomConditionNotes: optionalTrimmedString(1000),
    inventoryChecklist: z.array(checklistItemSchema).max(30).optional().default([]),
    specialInstructions: optionalTrimmedString(1000),
    assignedStaffUserId: z.string().uuid().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      !data.identityConfirmed ||
      !data.documentsVerified ||
      !data.bedAvailabilityConfirmed ||
      !data.roomConditionConfirmed
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identityConfirmed'],
        message: 'validation.checkinChecklistRequired',
      });
    }
  });

export const checkoutAllocationSchema = z.object({
  checkoutAt: isoDateTimeOrDaySchema.optional(),
  checkoutReason: z.string().trim().min(3, 'validation.checkoutReasonMin').max(160),
  roomCondition: checkoutRoomConditionSchema,
  resultingBedStatus: z.enum(['available', 'maintenance']).optional(),
  damageNotes: optionalTrimmedString(1000),
  outstandingBalanceReference: optionalTrimmedString(160),
  inventoryReturnChecklist: z.array(checklistItemSchema).max(30).optional().default([]),
  additionalNotes: optionalTrimmedString(1000),
  staffUserId: z.string().uuid().nullable().optional(),
});

export const transferAllocationSchema = z.object({
  toBedId: z.string().uuid('validation.bedIdInvalid'),
  effectiveDate: isoDaySchema,
  transferReason: z.string().trim().min(5, 'validation.transferReasonMin').max(500),
  agreedMonthlyRent: z
    .string()
    .trim()
    .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
    .optional(),
  securityDeposit: z
    .string()
    .trim()
    .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
    .optional(),
  specialInstructions: optionalTrimmedString(1000),
});

export const createBedReservationSchema = z
  .object({
    tenantId: z.string().uuid('validation.tenantIdInvalid'),
    bedId: z.string().uuid('validation.bedIdInvalid'),
    reservationStartDate: isoDaySchema,
    expectedMoveInDate: isoDaySchema,
    expiryDate: isoDaySchema,
    agreedMonthlyRent: z.string().trim().regex(monetaryDecimalRegex, 'validation.monetaryInvalid'),
    securityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional()
      .default('0.00'),
    status: z.enum(['pending', 'confirmed']).default('pending'),
    notes: optionalTrimmedString(1000),
  })
  .superRefine((data, ctx) => {
    if (data.expectedMoveInDate < data.reservationStartDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expectedMoveInDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
    if (data.expiryDate < data.reservationStartDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiryDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const updateBedReservationSchema = z
  .object({
    status: z.enum(['pending', 'confirmed']).optional(),
    expectedMoveInDate: isoDaySchema.optional(),
    expiryDate: isoDaySchema.optional(),
    agreedMonthlyRent: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    securityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    notes: patchableTrimmedString(1000),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const convertReservationSchema = z
  .object({
    startDate: isoDaySchema.optional(),
    expectedEndDate: patchableDateStringSchema,
    agreedMonthlyRent: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    securityDeposit: z
      .string()
      .trim()
      .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
      .optional(),
    specialInstructions: optionalTrimmedString(1000),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.expectedEndDate && data.expectedEndDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expectedEndDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const allocationListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  roomId: z.string().uuid('validation.roomIdInvalid').optional(),
  tenantId: z.string().uuid('validation.tenantIdInvalid').optional(),
  status: allocationStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const reservationListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  roomId: z.string().uuid('validation.roomIdInvalid').optional(),
  tenantId: z.string().uuid('validation.tenantIdInvalid').optional(),
  status: reservationStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const availabilityQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  roomId: z.string().uuid('validation.roomIdInvalid').optional(),
  status: bedStatusSchema.optional(),
});

export const availabilityCalendarQuerySchema = z.object({
  view: availabilityCalendarViewSchema.default('weekly'),
  anchorDate: isoDaySchema.optional(),
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  roomId: z.string().uuid('validation.roomIdInvalid').optional(),
  status: bedStatusSchema.optional(),
});

// =============================================================================
// Phase 8: Rent Configuration, Billing Cycles, Invoices, Utilities & Ledgers
// =============================================================================

export const rentSettingScopeSchema = z.enum([
  'organization',
  'property',
  'room',
  'bed',
  'allocation',
]);
export const rentBillingFrequencySchema = z.enum(['monthly', 'weekly', 'custom']);
export const prorationMethodSchema = z.enum(['actual_days', 'fixed_30']);
export const billingLateFeeTypeSchema = z.enum([
  'none',
  'fixed',
  'percentage',
  'daily',
  'one_time',
]);
export const billingCycleTypeSchema = z.enum(['calendar_month', 'fixed_monthly_date', 'custom']);
export const invoiceStatusSchema = z.enum([
  'draft',
  'issued',
  'partially_paid',
  'paid',
  'overdue',
  'cancelled',
  'void',
]);
export const invoiceAdjustmentTypeSchema = z.enum([
  'credit_note',
  'debit_adjustment',
  'discount',
  'late_fee',
  'waiver',
]);
export const chargeScopeSchema = z.enum(['fixed', 'per_tenant', 'per_bed', 'meter_based']);
export const chargeRecurrenceSchema = z.enum(['one_time', 'recurring']);
export const chargeStatusSchema = z.enum(['pending', 'billed', 'cancelled']);
export const utilityTypeSchema = z.enum(['electricity', 'water', 'gas']);
export const utilityAllocationMethodSchema = z.enum(['equal', 'per_bed', 'custom']);
export const billingDiscountTypeSchema = z.enum([
  'fixed',
  'percentage',
  'promotional',
  'owner_adjustment',
]);

const percentageStringSchema = z
  .string()
  .trim()
  .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
  .refine((v) => Number(v) >= 0 && Number(v) <= 100, 'validation.percentageMax100');

const positiveMonetarySchema = z
  .string()
  .trim()
  .regex(monetaryDecimalRegex, 'validation.monetaryInvalid')
  .refine((v) => Number(v) > 0, 'validation.amountPositive');

const nonNegativeMonetarySchema = z
  .string()
  .trim()
  .regex(monetaryDecimalRegex, 'validation.monetaryInvalid');

export const upsertRentSettingSchema = z
  .object({
    scopeType: rentSettingScopeSchema,
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    roomId: z.string().uuid('validation.roomIdInvalid').nullable().optional(),
    bedId: z.string().uuid('validation.bedIdInvalid').nullable().optional(),
    allocationId: z.string().uuid().nullable().optional(),
    billingFrequency: rentBillingFrequencySchema.optional().default('monthly'),
    monthlyRent: patchableMonetarySchema,
    weeklyRent: patchableMonetarySchema,
    customCycleDays: z.coerce.number().int().min(1).max(366).nullable().optional(),
    billingStartDay: z.coerce.number().int().min(1).max(28).optional().default(1),
    invoiceGenerationDay: z.coerce.number().int().min(1).max(28).optional().default(1),
    paymentDueDay: z.coerce.number().int().min(1).max(28).optional().default(5),
    gracePeriodDays: z.coerce.number().int().min(0).max(30).optional().default(3),
    lateFeeType: billingLateFeeTypeSchema.optional().default('none'),
    lateFeeValue: nonNegativeMonetarySchema.optional().default('0.00'),
    securityDepositReference: nonNegativeMonetarySchema.optional().default('0.00'),
    prorationMethod: prorationMethodSchema.optional().default('actual_days'),
    taxRatePercent: percentageStringSchema.optional().default('0.00'),
    taxLabel: optionalTrimmedString(40),
    maxDiscountPercent: percentageStringSchema.optional().default('100.00'),
    maxDiscountAmount: patchableMonetarySchema,
    autoGenerateEnabled: z.boolean().optional().default(true),
    billFutureReservations: z.boolean().optional().default(false),
    autoIncludeRecurringCharges: z.boolean().optional().default(true),
    allowOverpaymentCredit: z.boolean().optional().default(false),
    effectiveFrom: isoDaySchema.optional(),
    notes: optionalTrimmedString(1000),
    reason: optionalTrimmedString(255),
  })
  .superRefine((data, ctx) => {
    if (data.scopeType === 'property' && !data.propertyId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['propertyId'],
        message: 'validation.propertyIdInvalid',
      });
    }
    if (data.scopeType === 'room' && !data.roomId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roomId'],
        message: 'validation.roomIdInvalid',
      });
    }
    if (data.scopeType === 'bed' && !data.bedId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bedId'],
        message: 'validation.bedIdInvalid',
      });
    }
    if (data.scopeType === 'allocation' && !data.allocationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['allocationId'],
        message: 'validation.allocationIdInvalid',
      });
    }
    if (data.lateFeeType === 'percentage' && Number(data.lateFeeValue) > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lateFeeValue'],
        message: 'validation.percentageMax100',
      });
    }
  });

export const upsertBillingCycleSchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    cycleName: z.string().trim().min(2).max(80),
    cycleType: billingCycleTypeSchema.default('calendar_month'),
    billingPeriodKey: z.string().trim().min(4).max(32),
    billingStartDay: z.coerce.number().int().min(1).max(28).default(1),
    generationDay: z.coerce.number().int().min(1).max(28).default(1),
    dueDay: z.coerce.number().int().min(1).max(28).default(5),
    periodStart: isoDaySchema,
    periodEnd: isoDaySchema,
    generationDate: isoDaySchema,
    dueDate: isoDaySchema,
  })
  .superRefine((data, ctx) => {
    if (data.periodEnd < data.periodStart || data.dueDate < data.periodStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['periodEnd'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const generateSingleInvoiceSchema = z
  .object({
    allocationId: z.string().uuid('validation.allocationIdInvalid'),
    billingPeriodKey: z.string().trim().min(4).max(32),
    periodStart: isoDaySchema,
    periodEnd: isoDaySchema,
    invoiceDate: isoDaySchema.optional(),
    dueDate: isoDaySchema.optional(),
    issueImmediately: z.boolean().optional().default(true),
    idempotencyKey: z.string().trim().min(4).max(160).optional(),
    notes: optionalTrimmedString(1000),
  })
  .superRefine((data, ctx) => {
    if (data.periodEnd < data.periodStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['periodEnd'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const bulkGenerateInvoicesSchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    billingPeriodKey: z.string().trim().min(4).max(32),
    periodStart: isoDaySchema,
    periodEnd: isoDaySchema,
    invoiceDate: isoDaySchema.optional(),
    dueDate: isoDaySchema.optional(),
    issueImmediately: z.boolean().optional().default(true),
    includeFutureReservations: z.boolean().optional(),
    idempotencyKey: z.string().trim().min(4).max(160).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.periodEnd < data.periodStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['periodEnd'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const cancelInvoiceSchema = z.object({
  reason: z.string().trim().min(5, 'validation.cancellationReasonMin').max(500),
  markVoid: z.boolean().optional().default(false),
});

export const adjustInvoiceSchema = z.object({
  adjustmentType: invoiceAdjustmentTypeSchema,
  amount: positiveMonetarySchema,
  reason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
});

export const createAdditionalChargeSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  categoryKey: z.string().trim().min(2).max(40),
  description: z.string().trim().min(2).max(255),
  chargeScope: chargeScopeSchema.default('per_tenant'),
  recurrence: chargeRecurrenceSchema.default('one_time'),
  amount: nonNegativeMonetarySchema,
  billingPeriodKey: z.string().trim().min(4).max(32),
  tenantId: z.string().uuid('validation.tenantIdInvalid').nullable().optional(),
  allocationId: z.string().uuid().nullable().optional(),
  bedId: z.string().uuid().nullable().optional(),
  includeInMonthlyInvoice: z.boolean().default(true),
});

export const updateAdditionalChargeSchema = z
  .object({
    description: z.string().trim().min(2).max(255).optional(),
    amount: nonNegativeMonetarySchema.optional(),
    includeInMonthlyInvoice: z.boolean().optional(),
    status: chargeStatusSchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'validation.atLeastOneField',
  });

export const createUtilityMeterSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid'),
  roomId: z.string().uuid('validation.roomIdInvalid').nullable().optional(),
  meterNumber: z.string().trim().min(2).max(64),
  utilityType: utilityTypeSchema.default('electricity'),
  meterName: z.string().trim().min(2).max(120),
  allocationMethod: utilityAllocationMethodSchema.default('per_bed'),
  unitRate: nonNegativeMonetarySchema,
});

export const createUtilityReadingSchema = z
  .object({
    meterId: z.string().uuid(),
    billingPeriodKey: z.string().trim().min(4).max(32),
    readingDate: isoDaySchema,
    previousReading: nonNegativeMonetarySchema.optional(),
    currentReading: nonNegativeMonetarySchema,
    pricePerUnit: nonNegativeMonetarySchema.optional(),
    allocationMethod: utilityAllocationMethodSchema.optional(),
    customShares: z
      .array(
        z.object({
          tenantId: z.string().uuid('validation.tenantIdInvalid'),
          shareAmount: nonNegativeMonetarySchema,
        }),
      )
      .optional(),
    isCorrection: z.boolean().optional().default(false),
    correctionReason: optionalTrimmedString(500),
  })
  .superRefine((data, ctx) => {
    if (
      data.previousReading !== undefined &&
      !data.isCorrection &&
      Number(data.currentReading) < Number(data.previousReading)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['currentReading'],
        message: 'validation.readingBelowPrevious',
      });
    }
    if (data.isCorrection && (!data.correctionReason || data.correctionReason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctionReason'],
        message: 'validation.reasonRequired',
      });
    }
  });

export const createBillingDiscountSchema = z
  .object({
    tenantId: z.string().uuid('validation.tenantIdInvalid'),
    allocationId: z.string().uuid().nullable().optional(),
    invoiceId: z.string().uuid().nullable().optional(),
    discountType: billingDiscountTypeSchema,
    value: positiveMonetarySchema,
    reason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
    validFrom: optionalIsoDaySchema,
    validTo: optionalIsoDaySchema,
  })
  .superRefine((data, ctx) => {
    if (data.discountType === 'percentage' && Number(data.value) > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'validation.percentageMax100',
      });
    }
    if (data.validFrom && data.validTo && data.validTo < data.validFrom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['validTo'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const createLateFeePolicySchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    policyName: z.string().trim().min(2).max(120),
    feeType: z.enum(['fixed', 'percentage', 'daily', 'one_time']),
    feeValue: positiveMonetarySchema,
    gracePeriodDays: z.coerce.number().int().min(0).max(30).default(3),
    maxCapAmount: optionalMonetarySchema,
  })
  .superRefine((data, ctx) => {
    if (data.feeType === 'percentage' && Number(data.feeValue) > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['feeValue'],
        message: 'validation.percentageMax100',
      });
    }
  });

export const applyLateFeeSchema = z.object({
  invoiceId: z.string().uuid().nullable().optional(),
  policyId: z.string().uuid().nullable().optional(),
  appliedForDate: isoDaySchema.optional(),
});

export const waiveLateFeeSchema = z.object({
  reason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
});

export const invoiceListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  tenantId: z.string().uuid('validation.tenantIdInvalid').optional(),
  status: invoiceStatusSchema.optional(),
  billingPeriodKey: z.string().trim().max(32).optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(['dueDate', 'invoiceDate', 'totalAmount', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const billingReportQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  billingPeriodKey: z.string().trim().max(32).optional(),
  months: z.coerce.number().int().min(1).max(24).default(6),
});

// =============================================================================
// Phase 9: Payments, Razorpay Gateway, Receipts, Refunds, Reconciliation & Reminders
// =============================================================================

export const paymentMethodSchema = z.enum([
  'cash',
  'upi',
  'bank_transfer',
  'neft',
  'rtgs',
  'imps',
  'cheque',
  'payment_gateway',
  'other',
]);

export const paymentStatusSchema = z.enum([
  'initiated',
  'pending',
  'successful',
  'failed',
  'reversed',
  'partially_refunded',
  'refunded',
]);

export const refundTypeSchema = z.enum(['full', 'partial']);
export const refundChannelSchema = z.enum([
  'gateway_razorpay',
  'offline_cash',
  'offline_bank',
  'offline_upi',
]);
export const reconciliationSourceSchema = z.enum([
  'razorpay_settlement',
  'upi_utr',
  'bank_statement',
  'manual',
]);
export const reconciliationStatusSchema = z.enum([
  'matched',
  'unmatched',
  'duplicate',
  'discrepancy',
  'manual_resolved',
]);

export const createPaymentSchema = z
  .object({
    invoiceId: z.string().uuid('validation.invoiceIdInvalid'),
    amount: positiveMonetarySchema,
    paymentMethod: paymentMethodSchema,
    customMethodLabel: optionalTrimmedString(80),
    transactionReference: optionalTrimmedString(160),
    paymentDate: z.string().datetime().optional().or(isoDaySchema.optional()),
    notes: optionalTrimmedString(1000),
    idempotencyKey: optionalTrimmedString(160),
    invoiceItemAllocations: z
      .array(
        z.object({
          invoiceItemId: z.string().uuid(),
          amount: positiveMonetarySchema,
        }),
      )
      .optional(),
    allowOverpayment: z.boolean().optional().default(false),
    isOffline: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.paymentMethod === 'other' && !data.customMethodLabel) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customMethodLabel'],
        message: 'validation.reasonRequired',
      });
    }
    if (
      ['upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cheque'].includes(data.paymentMethod) &&
      data.transactionReference !== undefined &&
      data.transactionReference !== null &&
      data.transactionReference.length > 0 &&
      data.transactionReference.length < 3
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['transactionReference'],
        message: 'validation.reasonRequired',
      });
    }
  });

export const createRazorpayOrderSchema = z.object({
  invoiceId: z.string().uuid('validation.invoiceIdInvalid'),
  amount: positiveMonetarySchema.optional(),
  notes: optionalTrimmedString(500),
});

export const verifyRazorpayPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(16).max(256),
});

export const reversePaymentSchema = z.object({
  reason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
});

export const createRefundSchema = z.object({
  amount: positiveMonetarySchema,
  refundType: refundTypeSchema,
  refundChannel: refundChannelSchema,
  reason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
  refundReference: optionalTrimmedString(160),
});

export const createReconciliationSchema = z.object({
  paymentId: z.string().uuid().nullable().optional(),
  matchSource: reconciliationSourceSchema,
  externalReference: z.string().trim().min(2).max(160),
  matchedAmount: nonNegativeMonetarySchema,
  reconciliationStatus: reconciliationStatusSchema,
  notes: optionalTrimmedString(500),
});

export const upsertPaymentReminderSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  scheduleName: z.string().trim().min(2).max(120),
  upcomingDueDays: z.coerce.number().int().min(0).max(30).default(3),
  remindDueToday: z.boolean().default(true),
  overdueIntervalDays: z.coerce.number().int().min(1).max(30).default(3),
  remindPartialBalance: z.boolean().default(true),
  channelInApp: z.boolean().default(true),
  channelEmail: z.boolean().default(true),
  channelWhatsapp: z.boolean().default(false),
  isEnabled: z.boolean().default(true),
  optedOutTenantIds: z.array(z.string().uuid()).optional().default([]),
});

export const paymentListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  tenantId: z.string().uuid('validation.tenantIdInvalid').optional(),
  invoiceId: z.string().uuid('validation.invoiceIdInvalid').optional(),
  paymentMethod: paymentMethodSchema.optional(),
  status: paymentStatusSchema.optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(['paymentDate', 'amount', 'createdAt']).default('paymentDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const receiptListQuerySchema = z.object({
  tenantId: z.string().uuid('validation.tenantIdInvalid').optional(),
  invoiceId: z.string().uuid('validation.invoiceIdInvalid').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const refundListQuerySchema = z.object({
  tenantId: z.string().uuid('validation.tenantIdInvalid').optional(),
  paymentId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const paymentReportQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
});

// =============================================================================
// Phase 10: Expenses, Categories, Vendors, Recurring, Maintenance, Salaries, P&L & Cash Flow
// =============================================================================

export const expenseDomainSchema = z.enum([
  'operating',
  'utility',
  'maintenance',
  'salary',
  'asset',
  'overhead',
]);

export const expenseTypeSchema = z.enum(['operating', 'utility', 'maintenance', 'salary', 'asset']);

export const expenseStatusSchema = z.enum([
  'draft',
  'pending_approval',
  'approved',
  'paid',
  'partially_paid',
  'overdue',
  'cancelled',
  'rejected',
  'archived',
]);

export const expenseAttachmentTypeSchema = z.enum([
  'bill_pdf',
  'invoice_image',
  'payment_receipt',
  'maintenance_before_photo',
  'maintenance_after_photo',
  'supporting_doc',
]);

export const vendorStatusSchema = z.enum(['active', 'inactive', 'archived']);
export const recurringFrequencySchema = z.enum([
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'custom',
]);
export const maintenanceCategorySchema = z.enum([
  'furniture',
  'beds',
  'mattresses',
  'fans',
  'ac',
  'plumbing',
  'electrical',
  'appliances',
  'structural',
  'other',
]);
export const maintenancePrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);
export const maintenanceStatusSchema = z.enum(['open', 'in_progress', 'completed', 'cancelled']);
export const staffSalaryStatusSchema = z.enum([
  'pending',
  'approved',
  'paid',
  'partially_paid',
  'cancelled',
]);
export const otherIncomeCategorySchema = z.enum([
  'security_deposit_forfeit',
  'laundry_extra',
  'vending',
  'parking',
  'late_fee_manual',
  'miscellaneous',
]);

export const createExpenseCategorySchema = z.object({
  parentCategoryId: z.string().uuid().nullable().optional(),
  categoryKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/),
  displayName: z.string().trim().min(2).max(120),
  description: optionalTrimmedString(500),
  expenseDomain: expenseDomainSchema.default('operating'),
  allowedRoleNames: z.array(z.string().trim().min(2).max(64)).optional().default([]),
});

export const updateExpenseCategorySchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  description: optionalTrimmedString(500),
  expenseDomain: expenseDomainSchema.optional(),
  isActive: z.boolean().optional(),
  allowedRoleNames: z.array(z.string().trim().min(2).max(64)).optional(),
});

export const vendorPaymentDetailsSchema = z.object({
  bankAccountName: optionalTrimmedString(120),
  bankAccountNumber: optionalTrimmedString(40),
  ifscCode: optionalTrimmedString(20),
  upiId: optionalTrimmedString(120),
  paymentPreference: optionalTrimmedString(60),
});

export const createVendorSchema = z.object({
  vendorName: z.string().trim().min(2).max(160),
  businessName: optionalTrimmedString(180),
  contactPerson: optionalTrimmedString(120),
  phoneNumber: z.string().trim().min(7, 'validation.vendorPhoneInvalid').max(32),
  email: z.string().trim().email().max(255).nullable().optional().or(z.literal('')),
  address: optionalTrimmedString(500),
  gstin: optionalTrimmedString(32),
  vendorCategory: z.string().trim().min(2).max(64).default('general'),
  paymentDetails: vendorPaymentDetailsSchema.optional(),
  notes: optionalTrimmedString(1000),
});

export const updateVendorSchema = createVendorSchema.partial().extend({
  status: vendorStatusSchema.optional(),
});

export const createExpenseSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().nullable().optional(),
  vendorId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2, 'validation.expenseTitleInvalid').max(180),
  description: optionalTrimmedString(1500),
  expenseType: expenseTypeSchema.default('operating'),
  amount: positiveMonetarySchema,
  paymentMethod: paymentMethodSchema.nullable().optional(),
  expenseDate: isoDaySchema,
  dueDate: optionalIsoDaySchema,
  submitForApproval: z.boolean().optional().default(true),
  markPaidImmediately: z.boolean().optional().default(false),
  paidAmount: positiveMonetarySchema.optional(),
  referenceNumber: optionalTrimmedString(160),
  billingPeriodKey: optionalTrimmedString(32),
  utilityProvider: optionalTrimmedString(160),
  utilityMeterId: z.string().uuid().nullable().optional(),
  notes: optionalTrimmedString(1500),
  idempotencyKey: optionalTrimmedString(160),
});

export const updateExpenseSchema = createExpenseSchema.partial();

export const approveExpenseSchema = z.object({
  comments: optionalTrimmedString(500),
});

export const rejectExpenseSchema = z.object({
  reason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
});

export const markExpensePaidSchema = z.object({
  amount: positiveMonetarySchema,
  paymentMethod: paymentMethodSchema,
  paymentDate: z.string().datetime().optional().or(isoDaySchema.optional()),
  referenceNumber: optionalTrimmedString(160),
  notes: optionalTrimmedString(500),
});

export const upsertExpenseApprovalRuleSchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    ruleName: z.string().trim().min(2).max(120),
    singleLevelMaxAmount: nonNegativeMonetarySchema,
    multiLevelThresholdAmount: nonNegativeMonetarySchema,
    enforceSegregationOfDuties: z.boolean().default(true),
    managerApprovalEnabled: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (Number(data.multiLevelThresholdAmount) < Number(data.singleLevelMaxAmount)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['multiLevelThresholdAmount'],
        message: 'validation.amountInvalid',
      });
    }
  });

export const createRecurringExpenseSchema = z
  .object({
    propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
    categoryId: z.string().uuid(),
    vendorId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(2, 'validation.expenseTitleInvalid').max(180),
    description: optionalTrimmedString(1000),
    expenseType: expenseTypeSchema.default('operating'),
    frequency: recurringFrequencySchema,
    customIntervalDays: z.coerce.number().int().min(1).max(365).nullable().optional(),
    expectedAmount: positiveMonetarySchema,
    startDate: isoDaySchema,
    endDate: optionalIsoDaySchema,
    autoApprove: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.frequency === 'custom' && !data.customIntervalDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customIntervalDays'],
        message: 'validation.reasonRequired',
      });
    }
  });

export const updateRecurringExpenseSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  description: optionalTrimmedString(1000),
  expectedAmount: positiveMonetarySchema.optional(),
  frequency: recurringFrequencySchema.optional(),
  customIntervalDays: z.coerce.number().int().min(1).max(365).nullable().optional(),
  endDate: optionalIsoDaySchema,
  nextExecutionDate: isoDaySchema.optional(),
  autoApprove: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const createMaintenanceRequestSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid'),
  roomId: z.string().uuid().nullable().optional(),
  bedId: z.string().uuid().nullable().optional(),
  vendorId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2, 'validation.expenseTitleInvalid').max(180),
  description: optionalTrimmedString(1500),
  maintenanceCategory: maintenanceCategorySchema,
  priority: maintenancePrioritySchema.default('medium'),
  estimatedCost: nonNegativeMonetarySchema.default('0.00'),
  actualCost: nonNegativeMonetarySchema.nullable().optional(),
  requestedDate: isoDaySchema.optional(),
  completionDate: optionalIsoDaySchema,
  recordExpense: z.boolean().optional().default(false),
  expenseCategoryId: z.string().uuid().optional(),
  assetType: optionalTrimmedString(64),
});

export const updateMaintenanceRequestSchema = z.object({
  vendorId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(180).optional(),
  description: optionalTrimmedString(1500),
  priority: maintenancePrioritySchema.optional(),
  estimatedCost: nonNegativeMonetarySchema.optional(),
  actualCost: nonNegativeMonetarySchema.nullable().optional(),
  status: maintenanceStatusSchema.optional(),
  completionDate: optionalIsoDaySchema,
  recordExpense: z.boolean().optional(),
  expenseCategoryId: z.string().uuid().optional(),
  assetType: optionalTrimmedString(64),
});

export const createStaffSalaryExpenseSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  employeeReference: z.string().trim().min(2).max(64),
  employeeName: z.string().trim().min(2).max(160),
  roleLabel: z.string().trim().min(2).max(80),
  salaryPeriodKey: z.string().trim().min(4).max(32),
  baseSalary: positiveMonetarySchema,
  allowances: nonNegativeMonetarySchema.default('0.00'),
  deductions: nonNegativeMonetarySchema.default('0.00'),
  paymentStatus: staffSalaryStatusSchema.default('pending'),
  paymentDate: optionalIsoDaySchema,
  referenceNumber: optionalTrimmedString(160),
  notes: optionalTrimmedString(1000),
  createLinkedExpense: z.boolean().optional().default(true),
});

export const createOtherIncomeSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  incomeCategory: otherIncomeCategorySchema,
  title: z.string().trim().min(2, 'validation.expenseTitleInvalid').max(180),
  description: optionalTrimmedString(1000),
  amount: positiveMonetarySchema,
  receivedDate: isoDaySchema,
  paymentMethod: paymentMethodSchema,
  referenceNumber: optionalTrimmedString(160),
  notes: optionalTrimmedString(1000),
});

export const upsertCashFlowAccountSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  accountName: z.string().trim().min(2).max(120),
  openingBalance: nonNegativeMonetarySchema,
  openingBalanceDate: isoDaySchema,
  notes: optionalTrimmedString(500),
});

export const expenseListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  categoryId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  expenseType: expenseTypeSchema.optional(),
  status: expenseStatusSchema.optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
  includeArchived: z.coerce.boolean().optional().default(false),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(['expenseDate', 'amount', 'createdAt']).default('expenseDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const accountingReportQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
  granularity: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
});

// ============================================================================
// Phase 11 Validation: Staff, Attendance, Shifts, Leave, Payroll & Documents
// ============================================================================

export const staffEmploymentTypeSchema = z.enum(['full_time', 'part_time', 'contract', 'intern']);
export const staffEmploymentStatusSchema = z.enum([
  'active',
  'on_leave',
  'inactive',
  'terminated',
  'archived',
]);
export const staffAttendanceStatusSchema = z.enum([
  'present',
  'absent',
  'half_day',
  'late',
  'on_leave',
  'holiday',
]);
export const staffShiftTypeSchema = z.enum(['morning', 'evening', 'night', 'custom']);
export const staffLeaveTypeSchema = z.enum(['casual', 'sick', 'emergency', 'unpaid']);
export const staffLeaveStatusSchema = z.enum(['pending', 'approved', 'rejected', 'cancelled']);
export const staffPayrollStatusSchema = z.enum([
  'draft',
  'approved',
  'partially_paid',
  'paid',
  'cancelled',
]);
export const staffDocumentTypeSchema = z.enum(['identity', 'contract', 'certificate', 'other']);
export const staffPerformanceNoteTypeSchema = z.enum([
  'performance',
  'commendation',
  'warning',
  'general',
]);

export const staffBankDetailsSchema = z.object({
  bankAccountName: optionalTrimmedString(120),
  bankAccountNumber: optionalTrimmedString(40),
  ifscCode: optionalTrimmedString(20),
  upiId: optionalTrimmedString(120),
});

export const createStaffRoleSchema = z.object({
  roleKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/),
  displayName: z.string().trim().min(2).max(120),
  description: optionalTrimmedString(500),
  rbacRoleName: optionalTrimmedString(64),
  defaultPermissions: z.array(z.string().trim().min(2).max(80)).optional().default([]),
});

export const updateStaffRoleSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  description: optionalTrimmedString(500),
  isActive: z.boolean().optional(),
  defaultPermissions: z.array(z.string().trim().min(2).max(80)).optional(),
});

export const createStaffSchema = z.object({
  userId: z.string().uuid().nullable().optional(),
  fullName: z.string().trim().min(2, 'validation.fullNameRequired').max(160),
  phoneNumber: z.string().trim().min(7, 'validation.phoneInvalid').max(32),
  email: z
    .string()
    .trim()
    .email('validation.emailInvalid')
    .max(255)
    .nullable()
    .optional()
    .or(z.literal('')),
  address: optionalTrimmedString(500),
  emergencyContactName: optionalTrimmedString(120),
  emergencyContactPhone: optionalTrimmedString(32),
  emergencyContactRelation: optionalTrimmedString(64),
  joiningDate: isoDaySchema,
  employmentType: staffEmploymentTypeSchema.default('full_time'),
  staffRoleId: z.string().uuid().nullable().optional(),
  designation: z.string().trim().min(2).max(80),
  propertyIds: z.array(z.string().uuid('validation.propertyIdInvalid')).min(1).max(25),
  primaryPropertyId: z.string().uuid('validation.propertyIdInvalid').nullable().optional(),
  bankDetails: staffBankDetailsSchema.optional(),
  notes: optionalTrimmedString(1000),
  initialSalary: z
    .object({
      basicSalary: positiveMonetarySchema,
      allowances: nonNegativeMonetarySchema.default('0.00'),
      bonuses: nonNegativeMonetarySchema.default('0.00'),
      deductions: nonNegativeMonetarySchema.default('0.00'),
    })
    .optional(),
});

export const updateStaffSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160).optional(),
    phoneNumber: z.string().trim().min(7).max(32).optional(),
    email: z.string().trim().email().max(255).nullable().optional().or(z.literal('')),
    address: optionalTrimmedString(500),
    emergencyContactName: optionalTrimmedString(120),
    emergencyContactPhone: optionalTrimmedString(32),
    emergencyContactRelation: optionalTrimmedString(64),
    relievingDate: optionalIsoDaySchema,
    employmentType: staffEmploymentTypeSchema.optional(),
    staffRoleId: z.string().uuid().nullable().optional(),
    designation: z.string().trim().min(2).max(80).optional(),
    propertyIds: z.array(z.string().uuid()).min(1).max(25).optional(),
    primaryPropertyId: z.string().uuid().nullable().optional(),
    bankDetails: staffBankDetailsSchema.optional(),
    notes: optionalTrimmedString(1000),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

export const updateStaffStatusSchema = z.object({
  employmentStatus: staffEmploymentStatusSchema,
  relievingDate: optionalIsoDaySchema,
  reason: optionalTrimmedString(500),
});

export const markStaffAttendanceSchema = z
  .object({
    staffId: z.string().uuid(),
    propertyId: z.string().uuid().nullable().optional(),
    attendanceDate: isoDaySchema,
    status: staffAttendanceStatusSchema,
    checkInAt: z.string().datetime().nullable().optional(),
    checkOutAt: z.string().datetime().nullable().optional(),
    notes: optionalTrimmedString(500),
  })
  .superRefine((data, ctx) => {
    if (data.checkInAt && data.checkOutAt && new Date(data.checkOutAt) < new Date(data.checkInAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkOutAt'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

const shiftTimeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createStaffShiftSchema = z.object({
  propertyId: z.string().uuid().nullable().optional(),
  shiftName: z.string().trim().min(2).max(120),
  shiftType: staffShiftTypeSchema,
  startTime: z.string().regex(shiftTimeRegex, 'Expected HH:MM 24h time'),
  endTime: z.string().regex(shiftTimeRegex, 'Expected HH:MM 24h time'),
  crossesMidnight: z.boolean().optional().default(false),
  description: optionalTrimmedString(500),
});

export const updateStaffShiftSchema = createStaffShiftSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const assignStaffShiftSchema = z
  .object({
    staffId: z.string().uuid(),
    shiftId: z.string().uuid(),
    propertyId: z.string().uuid().nullable().optional(),
    effectiveFrom: isoDaySchema,
    effectiveTo: optionalIsoDaySchema,
    notes: optionalTrimmedString(500),
  })
  .superRefine((data, ctx) => {
    if (data.effectiveTo && data.effectiveTo < data.effectiveFrom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['effectiveTo'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const createStaffLeaveRequestSchema = z
  .object({
    staffId: z.string().uuid(),
    propertyId: z.string().uuid().nullable().optional(),
    leaveType: staffLeaveTypeSchema,
    startDate: isoDaySchema,
    endDate: isoDaySchema,
    reason: z.string().trim().min(3, 'validation.reasonRequired').max(1000),
  })
  .superRefine((data, ctx) => {
    if (data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'validation.dateRangeInvalid',
      });
    }
  });

export const reviewStaffLeaveRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'cancelled']),
  comments: optionalTrimmedString(500),
});

export const upsertStaffSalaryStructureSchema = z.object({
  staffId: z.string().uuid(),
  basicSalary: positiveMonetarySchema,
  allowances: nonNegativeMonetarySchema.default('0.00'),
  bonuses: nonNegativeMonetarySchema.default('0.00'),
  deductions: nonNegativeMonetarySchema.default('0.00'),
  effectiveFrom: isoDaySchema,
  revisionReason: z.string().trim().min(3, 'validation.reasonRequired').max(500),
  notes: optionalTrimmedString(1000),
});

export const generateStaffPayrollSchema = z.object({
  payrollPeriodKey: z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM period key'),
  staffId: z.string().uuid().nullable().optional(),
  propertyId: z.string().uuid().nullable().optional(),
  notes: optionalTrimmedString(1000),
});

export const recordStaffSalaryPaymentSchema = z.object({
  amount: positiveMonetarySchema,
  paymentMethod: paymentMethodSchema,
  paymentDate: isoDaySchema,
  transactionReference: optionalTrimmedString(160),
  notes: optionalTrimmedString(500),
  linkToExpenseLedger: z.boolean().optional().default(true),
});

export const createStaffPerformanceNoteSchema = z.object({
  noteType: staffPerformanceNoteTypeSchema.default('performance'),
  rating: z.coerce.number().int().min(1).max(5).nullable().optional(),
  noteContent: z.string().trim().min(3).max(2000),
});

export const staffDocumentMetaSchema = z.object({
  documentType: staffDocumentTypeSchema.default('other'),
  title: z.string().trim().min(2).max(160),
  documentNumberMasked: optionalTrimmedString(64),
  expiryDate: optionalIsoDaySchema,
});

export const staffListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  employmentStatus: staffEmploymentStatusSchema.optional(),
  employmentType: staffEmploymentTypeSchema.optional(),
  designation: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const attendanceReportQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  staffId: z.string().uuid().optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
  status: staffAttendanceStatusSchema.optional(),
});

export const payrollListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  staffId: z.string().uuid().optional(),
  payrollPeriodKey: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  status: staffPayrollStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const leaveListQuerySchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  staffId: z.string().uuid().optional(),
  status: staffLeaveStatusSchema.optional(),
});

// ============================================================================
// Phase 12 Validation: Reports, Analytics & Business Intelligence
// ============================================================================

export const biDatePresetSchema = z.enum([
  'today',
  'this_week',
  'this_month',
  'last_month',
  'this_year',
  'custom',
]);

export const biReportGranularitySchema = z.enum(['daily', 'weekly', 'monthly', 'annual']);
export const biExportFormatSchema = z.enum(['pdf', 'xlsx', 'csv']);
export const biReportSectionSchema = z.enum([
  'overview',
  'revenue',
  'payments',
  'occupancy',
  'expenses',
  'financial',
  'tenants',
  'staff',
]);

const biBaseFilterObject = z.object({
  preset: biDatePresetSchema.optional().default('this_month'),
  propertyId: z.string().uuid('validation.propertyIdInvalid').optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
});

function validateBiDateBounds(
  data: { preset?: string; fromDate?: string | null; toDate?: string | null },
  ctx: z.RefinementCtx,
) {
  if (data.fromDate && data.toDate && data.toDate < data.fromDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['toDate'],
      message: 'validation.dateRangeInvalid',
    });
  }
  if (data.preset === 'custom' && (!data.fromDate || !data.toDate)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fromDate'],
      message: 'validation.dateRangeInvalid',
    });
  }
}

export const biReportQuerySchema = biBaseFilterObject.superRefine(validateBiDateBounds);

export const biRevenueQuerySchema = biBaseFilterObject
  .extend({
    granularity: biReportGranularitySchema.optional().default('monthly'),
  })
  .superRefine(validateBiDateBounds);

export const biPaginatedReportQuerySchema = biBaseFilterObject
  .extend({
    search: z.string().trim().max(120).optional(),
    status: z.string().trim().max(40).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine(validateBiDateBounds);

export const biExportQuerySchema = biBaseFilterObject
  .extend({
    reportType: biReportSectionSchema.default('overview'),
    format: biExportFormatSchema.default('pdf'),
    granularity: biReportGranularitySchema.optional().default('monthly'),
  })
  .superRefine(validateBiDateBounds);

// ============================================================================
// Phase 16 Validation: Complaints Management
// ============================================================================

export const complaintCategorySchema = z.enum([
  'water_problems',
  'electricity_problems',
  'wifi_internet',
  'food_quality',
  'room_cleaning',
  'bathroom_plumbing',
  'maintenance',
  'security',
  'other',
]);

export const complaintPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);

export const complaintStatusSchema = z.enum([
  'submitted',
  'acknowledged',
  'in_progress',
  'resolved',
  'reopened',
]);

export const createComplaintSchema = z.object({
  propertyId: z.string().uuid().optional(),
  tenantId: z.string().uuid().optional(),
  roomId: z.string().uuid().optional(),
  bedId: z.string().uuid().optional(),
  category: complaintCategorySchema,
  title: z.string().trim().min(3, 'validation.complaintTitleMin').max(180),
  description: z.string().trim().min(5, 'validation.complaintDescMin').max(3000),
  priority: complaintPrioritySchema.optional().default('medium'),
});

export const updateComplaintSchema = z
  .object({
    status: complaintStatusSchema.optional(),
    priority: complaintPrioritySchema.optional(),
    ownerResponse: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .optional()
      .transform((val) => (val === '' ? null : val)),
    note: z.string().trim().max(500).optional(),
  })
  .refine(
    (val) =>
      val.status !== undefined ||
      val.priority !== undefined ||
      val.ownerResponse !== undefined ||
      val.note !== undefined,
    'validation.atLeastOneField',
  );

export const reopenComplaintSchema = z.object({
  reason: z.string().trim().min(3, 'validation.complaintReopenReasonMin').max(1000),
});

export const createComplaintCommentSchema = z.object({
  commentText: z.string().trim().min(1, 'validation.complaintCommentMin').max(2000),
});

export const complaintListQuerySchema = z.object({
  status: complaintStatusSchema.optional(),
  category: complaintCategorySchema.optional(),
  priority: complaintPrioritySchema.optional(),
  propertyId: z.string().uuid().optional(),
  tenantId: z.string().uuid().optional(),
  fromDate: optionalIsoDaySchema,
  toDate: optionalIsoDaySchema,
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// =============================================================================
// Phase 17: PG Discovery Marketplace, Enquiries, Reviews, Referrals & Admin
// =============================================================================

export const pgMarketplaceTypeSchema = z.enum(['boys', 'girls', 'co_living']);

export const pgListingStatusSchema = z.enum([
  'draft',
  'pending_review',
  'published',
  'rejected',
  'suspended',
]);

export const marketplaceRoomTypeSchema = z.enum([
  'single',
  'double',
  'triple',
  'four_sharing',
  'dormitory',
]);

export const marketplaceSortBySchema = z.enum([
  'relevance',
  'rent_asc',
  'rent_desc',
  'newest',
  'availability',
]);

export const enquiryStatusSchema = z.enum([
  'new',
  'contacted',
  'visit_scheduled',
  'interested',
  'converted',
  'not_interested',
  'closed',
]);

export const upsertPgListingSchema = z.object({
  propertyId: z.string().uuid('validation.propertyIdInvalid'),
  title: z.string().trim().min(3, 'validation.listingTitleMin').max(180),
  tagline: optionalTrimmedString(220),
  description: z.string().trim().min(15, 'validation.listingDescMin').max(4000),
  pgType: pgMarketplaceTypeSchema,
  addressLine: z.string().trim().min(5, 'validation.addressMin').max(300),
  locality: z.string().trim().min(2, 'validation.localityMin').max(120),
  city: z.string().trim().min(2, 'validation.cityMin').max(100),
  state: z.string().trim().min(2, 'validation.stateMin').max(100),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{4,10}$/, 'validation.postalCodeInvalid'),
  landmark: optionalTrimmedString(160),
  googleMapsUrl: optionalWebsiteString,
  latitude: z.coerce.number().min(-90).max(90).nullish(),
  longitude: z.coerce.number().min(-180).max(180).nullish(),
  contactName: z.string().trim().min(2, 'validation.fullNameMin').max(120),
  contactPhone: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  contactWhatsapp: optionalPhoneString,
  contactEmail: optionalEmailSchema,
  monthlyRentMin: z.coerce.number().min(0).max(500000).optional(),
  monthlyRentMax: z.coerce.number().min(0).max(500000).optional(),
  securityDeposit: z.coerce.number().min(0).max(1000000).optional(),
  foodIncluded: z.boolean().default(false),
  wifiAvailable: z.boolean().default(true),
  laundryAvailable: z.boolean().default(false),
  parkingAvailable: z.boolean().default(false),
  acAvailable: z.boolean().default(false),
  attachedBathroom: z.boolean().default(false),
  availableRoomTypes: z.array(marketplaceRoomTypeSchema).max(5).default([]),
  facilities: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  rules: z.array(z.string().trim().min(2).max(200)).max(30).default([]),
  sourceLocale: localeSchema.default('en'),
});

export const marketplaceSearchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  locality: z.string().trim().max(120).optional(),
  state: z.string().trim().max(100).optional(),
  pincode: z.string().trim().max(20).optional(),
  landmark: z.string().trim().max(160).optional(),
  pgType: pgMarketplaceTypeSchema.optional(),
  minRent: z.coerce.number().min(0).max(500000).optional(),
  maxRent: z.coerce.number().min(0).max(500000).optional(),
  minAvailableBeds: z.coerce.number().int().min(1).max(100).optional(),
  foodIncluded: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional(),
  ),
  wifiAvailable: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional(),
  ),
  laundryAvailable: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional(),
  ),
  parkingAvailable: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional(),
  ),
  acAvailable: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional(),
  ),
  attachedBathroom: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional(),
  ),
  roomType: marketplaceRoomTypeSchema.optional(),
  sortBy: marketplaceSortBySchema.default('relevance'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const createMarketplaceEnquirySchema = z.object({
  visitorName: z.string().trim().min(2, 'validation.fullNameMin').max(120),
  visitorEmail: z.string().trim().email('validation.emailInvalid').max(255),
  visitorPhone: z.string().trim().regex(indianPhoneRegex, 'validation.phoneInvalid'),
  preferredMoveInDate: optionalIsoDaySchema,
  preferredRoomType: z
    .enum(['any', 'single', 'double', 'triple', 'four_sharing', 'dormitory'])
    .default('any'),
  occupantsCount: z.coerce.number().int().min(1).max(20).default(1),
  message: z.string().trim().min(5, 'validation.enquiryMessageMin').max(1500),
  sourceLocale: localeSchema.default('en'),
});

export const updateMarketplaceEnquirySchema = z
  .object({
    status: enquiryStatusSchema.optional(),
    followUpNotes: patchableTrimmedString(2000),
  })
  .refine((val) => val.status !== undefined || val.followUpNotes !== undefined, {
    message: 'validation.atLeastOneField',
  });

export const createListingReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(3, 'validation.reviewTitleMin').max(160),
  commentText: z.string().trim().min(10, 'validation.reviewCommentMin').max(2000),
});

export const updateListingReviewSchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5).optional(),
    title: z.string().trim().min(3, 'validation.reviewTitleMin').max(160).optional(),
    commentText: z.string().trim().min(10, 'validation.reviewCommentMin').max(2000).optional(),
  })
  .refine(
    (val) => val.rating !== undefined || val.title !== undefined || val.commentText !== undefined,
    { message: 'validation.atLeastOneField' },
  );

export const moderateListingSchema = z.object({
  action: z.enum(['approve', 'reject', 'suspend', 'reinstate']),
  reason: z.string().trim().max(1000).optional(),
});

export const moderateReviewSchema = z.object({
  action: z.enum(['approve', 'reject', 'flag']),
  note: z.string().trim().max(1000).optional(),
});

export const reportContentSchema = z.object({
  reporterName: z.string().trim().min(2).max(120),
  reporterEmail: z.string().trim().email('validation.emailInvalid').max(255),
  reason: z.string().trim().min(5).max(1000),
});

export const createOwnerReferralSchema = z.object({
  referredName: z.string().trim().min(2, 'validation.fullNameMin').max(120),
  referredEmail: z.string().trim().email('validation.emailInvalid').max(255),
  referredPhone: optionalPhoneString,
});

export const createMarketplaceLocationSchema = z.object({
  stateName: z.string().trim().min(2).max(100),
  cityName: z.string().trim().min(2).max(100),
  localityName: optionalTrimmedString(120),
  landmarkName: optionalTrimmedString(160),
  landmarkType: z.enum(['it_park', 'college', 'metro', 'hub']).default('hub'),
  seoTitle: optionalTrimmedString(180),
  seoDescription: optionalTrimmedString(320),
});

// =============================================================================
// Phase 18: SaaS Subscription Management, Coupons, Checkouts & Super Admin
// =============================================================================

export const subscriptionBillingCycleSchema = z.enum(['monthly', 'yearly']);

export const subscriptionStatusSchema = z.enum([
  'active',
  'trialing',
  'past_due',
  'grace_period',
  'expired',
  'cancelled',
]);

export const createSubscriptionCheckoutSchema = z.object({
  planCode: z.string().trim().min(2).max(40),
  billingCycle: subscriptionBillingCycleSchema.default('monthly'),
  couponCode: optionalTrimmedString(40),
  preferredMethod: z.enum(['upi', 'card', 'netbanking', 'wallet']).optional(),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const previewCouponSchema = z.object({
  planCode: z.string().trim().min(2).max(40),
  billingCycle: subscriptionBillingCycleSchema.default('monthly'),
  couponCode: z.string().trim().min(2).max(40),
});

export const verifySubscriptionPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(16).max(256),
  paymentMethod: z.enum(['upi', 'card', 'netbanking', 'wallet']).optional(),
});

export const recordSubscriptionPaymentFailureSchema = z.object({
  razorpayOrderId: z.string().trim().min(4).max(120),
  failureCode: optionalTrimmedString(80),
  failureReason: z.string().trim().min(2).max(500),
});

export const downgradeSubscriptionSchema = z.object({
  targetPlanCode: z.string().trim().min(2).max(40),
  billingCycle: subscriptionBillingCycleSchema.optional(),
  immediate: z.boolean().default(false),
  reason: optionalTrimmedString(500),
});

export const cancelSubscriptionSchema = z.object({
  immediate: z.boolean().default(false),
  reason: optionalTrimmedString(500),
});

export const upsertSubscriptionPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_-]{1,40}$/)
    .optional(),
  name: z.string().trim().min(2).max(80),
  tagline: z.string().trim().max(160).default(''),
  description: z.string().trim().max(1000).default(''),
  billingCycleDefault: subscriptionBillingCycleSchema.default('monthly'),
  monthlyPriceInr: z.coerce.number().min(0).max(1000000),
  yearlyPriceInr: z.coerce.number().min(0).max(10000000),
  taxRatePercent: z.coerce.number().min(0).max(50).default(18),
  maxProperties: z.coerce.number().int().min(1).max(10000).nullish(),
  maxRooms: z.coerce.number().int().min(1).max(100000).nullish(),
  maxBeds: z.coerce.number().int().min(1).max(500000).nullish(),
  maxTenants: z.coerce.number().int().min(1).max(500000).nullish(),
  maxStaffAccounts: z.coerce.number().int().min(1).max(10000).nullish(),
  featureFlags: z
    .object({
      advancedReports: z.boolean().optional(),
      paymentTracking: z.boolean().optional(),
      expenseManagement: z.boolean().optional(),
      emailNotifications: z.boolean().optional(),
      automatedReminders: z.boolean().optional(),
      prioritySupport: z.boolean().optional(),
      advancedRoleManagement: z.boolean().optional(),
      customConfig: z.boolean().optional(),
      apiExports: z.boolean().optional(),
    })
    .optional(),
  gracePeriodDays: z.coerce.number().int().min(0).max(60).default(7),
  trialDays: z.coerce.number().int().min(0).max(90).default(0),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(10),
  isActive: z.boolean().default(true),
  isPublic: z.boolean().default(true),
});

export const createPromotionalCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .transform((s) => s.toUpperCase()),
  description: z.string().trim().max(500).default(''),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.coerce.number().positive().max(100000),
  maxDiscountInr: z.coerce.number().positive().max(100000).nullish(),
  minAmountInr: z.coerce.number().min(0).max(1000000).default(0),
  applicablePlanCodes: z.array(z.string().trim().min(2).max(40)).nullish(),
  maxRedemptions: z.coerce.number().int().min(1).max(1000000).nullish(),
  validUntil: z.string().trim().max(64).nullish(),
  isActive: z.boolean().default(true),
});

export const adminExtendSubscriptionSchema = z.object({
  extendDays: z.coerce.number().int().min(1).max(1095),
  targetPlanCode: z.string().trim().min(2).max(40).optional(),
  reason: z.string().trim().min(4).max(500),
});

export const adminRefundSubscriptionTxSchema = z.object({
  amountInr: z.coerce.number().positive().max(10000000).optional(),
  reason: z.string().trim().min(4).max(500),
});
