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
