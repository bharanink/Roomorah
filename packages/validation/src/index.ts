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
  .max(128, 'validation.passwordMax');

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

export const localeSchema = z.enum(['en', 'ta', 'hi']);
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
