import { describe, expect, it } from 'vitest';
import {
  contactInquirySchema,
  createOrganizationSchema,
  forgotPasswordSchema,
  localeSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  themeModeSchema,
  updateMemberRoleSchema,
  verifyEmailSchema,
} from './index.js';

describe('@roomorah/validation', () => {
  it('validates a complete contact inquiry payload', () => {
    const result = contactInquirySchema.safeParse({
      fullName: 'Arjun Kumar',
      email: 'arjun@example.in',
      phone: '+91 9876543210',
      propertyCount: '2-5',
      city: 'Chennai',
      message: 'We manage three PG buildings in Velachery and want to organize rent tracking.',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.fullName).toBe('Arjun Kumar');
      expect(result.data.phone).toBe('+91 9876543210');
    }
  });

  it('rejects invalid email and short message on contact inquiry', () => {
    const result = contactInquirySchema.safeParse({
      fullName: 'A',
      email: 'not-an-email',
      phone: '12345',
      message: 'Hi',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.issues.map((issue) => issue.path[0]);
      expect(fields).toContain('fullName');
      expect(fields).toContain('email');
      expect(fields).toContain('phone');
      expect(fields).toContain('message');
    }
  });

  it('validates registration, password confirmation, and terms acceptance', () => {
    const valid = registerSchema.safeParse({
      fullName: 'Meera Nair',
      email: 'meera@example.in',
      phoneNumber: '9840012345',
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptTerms: true,
    });
    expect(valid.success).toBe(true);

    const mismatch = registerSchema.safeParse({
      fullName: 'Meera Nair',
      email: 'meera@example.in',
      password: 'Password123',
      confirmPassword: 'DifferentPassword',
      acceptTerms: false,
    });
    expect(mismatch.success).toBe(false);
  });

  it('validates login, password reset, email verification, org creation, and role update', () => {
    expect(
      loginSchema.safeParse({ email: 'owner@roomorah.in', password: 'Password123' }).success,
    ).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: 'owner@roomorah.in' }).success).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        token: 'abcdef1234567890abcdef1234567890',
        newPassword: 'NewPassword123',
        confirmPassword: 'NewPassword123',
      }).success,
    ).toBe(true);
    expect(verifyEmailSchema.safeParse({ token: 'abcdef1234567890abcdef1234567890' }).success).toBe(
      true,
    );
    expect(
      createOrganizationSchema.safeParse({ name: 'Sunrise PG Homes', businessType: 'pg' }).success,
    ).toBe(true);
    expect(
      updateMemberRoleSchema.safeParse({
        roleId: '550e8400-e29b-41d4-a716-446655440000',
      }).success,
    ).toBe(true);
  });

  it('allows only supported locales and two theme modes', () => {
    expect(localeSchema.safeParse('en').success).toBe(true);
    expect(localeSchema.safeParse('ta').success).toBe(true);
    expect(localeSchema.safeParse('hi').success).toBe(true);
    expect(localeSchema.safeParse('fr').success).toBe(false);

    expect(themeModeSchema.safeParse('light').success).toBe(true);
    expect(themeModeSchema.safeParse('dark').success).toBe(true);
    expect(themeModeSchema.safeParse('system').success).toBe(false);
  });
});
