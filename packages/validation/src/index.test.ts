import { describe, expect, it } from 'vitest';
import {
  businessProfileSchema,
  contactInquirySchema,
  createOrganizationSchema,
  dashboardActivityQuerySchema,
  dashboardFilterQuerySchema,
  dashboardPreferencesUpdateSchema,
  dashboardPropertiesQuerySchema,
  forgotPasswordSchema,
  localeSchema,
  loginSchema,
  onboardingProgressSchema,
  organizationPreferencesSchema,
  propertySchema,
  propertySettingsSchema,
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

  it('validates Phase 3 business profile, property, settings, financial defaults, and onboarding schemas', () => {
    expect(
      businessProfileSchema.safeParse({
        businessName: 'Sunrise PG Homes',
        displayName: 'Sunrise PG',
        businessType: 'pg_accommodation',
        primaryContactName: 'Karthik S',
        contactEmail: 'karthik@example.in',
        contactPhone: '9840012345',
        addressLine1: '12 Velachery Main Road',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600042',
        country: 'India',
      }).success,
    ).toBe(true);

    const propResult = propertySchema.safeParse({
      propertyName: 'Sunrise Men PG - Block A',
      propertyCode: 'sun-01',
      propertyType: 'pg_accommodation',
      contactPerson: 'Suresh',
      contactPhone: '+91 9840012345',
      addressLine1: '45 Anna Salai',
      city: 'Chennai',
      district: 'Chennai',
      state: 'Tamil Nadu',
      postalCode: '600002',
      country: 'India',
      accommodationType: 'male',
    });
    expect(propResult.success).toBe(true);
    if (propResult.success) {
      expect(propResult.data.propertyCode).toBe('SUN-01');
    }

    expect(
      propertySettingsSchema.safeParse({
        checkInPolicy: '12:00 PM onwards',
        checkOutPolicy: '11:00 AM',
        foodAvailable: 'available',
        wifiAvailable: true,
        laundryAvailable: true,
        parkingAvailable: false,
      }).success,
    ).toBe(true);

    expect(
      organizationPreferencesSchema.safeParse({
        defaultCurrency: 'INR',
        billingFrequency: 'monthly',
        rentDueDay: 5,
        gracePeriodDays: 3,
        lateFeeType: 'percentage',
        lateFeeValue: '120.00',
        defaultSecurityDeposit: '10000.00',
        paymentRemindersEnabled: true,
        receiptDisplayName: 'Sunrise PG',
      }).success,
    ).toBe(false);

    expect(
      organizationPreferencesSchema.safeParse({
        defaultCurrency: 'INR',
        billingFrequency: 'monthly',
        rentDueDay: 5,
        gracePeriodDays: 3,
        lateFeeType: 'fixed',
        lateFeeValue: '250.00',
        defaultSecurityDeposit: '10000.00',
        paymentRemindersEnabled: true,
        receiptDisplayName: 'Sunrise PG',
      }).success,
    ).toBe(true);

    expect(
      onboardingProgressSchema.safeParse({ currentStep: 3, completedSteps: [1, 2] }).success,
    ).toBe(true);
  });

  it('validates Phase 4 dashboard filters, sorting, activity pagination, and preferences', () => {
    expect(
      dashboardFilterQuerySchema.safeParse({
        propertyId: '550e8400-e29b-41d4-a716-446655440000',
        period: '30d',
      }).success,
    ).toBe(true);

    // Inverted custom date range rejected
    expect(
      dashboardFilterQuerySchema.safeParse({
        period: 'custom',
        fromDate: '2026-12-10',
        toDate: '2026-12-01',
      }).success,
    ).toBe(false);

    // Custom period without dates rejected
    expect(dashboardFilterQuerySchema.safeParse({ period: 'custom' }).success).toBe(false);

    expect(
      dashboardPropertiesQuerySchema.safeParse({
        sortBy: 'name',
        sortOrder: 'asc',
        page: 1,
        limit: 20,
      }).success,
    ).toBe(true);

    expect(
      dashboardActivityQuerySchema.safeParse({
        page: 2,
        limit: 15,
      }).success,
    ).toBe(true);

    expect(
      dashboardPreferencesUpdateSchema.safeParse({
        selectedPropertyId: null,
        defaultPeriod: '90d',
      }).success,
    ).toBe(false);

    expect(
      dashboardPreferencesUpdateSchema.safeParse({
        selectedPropertyId: null,
        defaultPeriod: '3m',
      }).success,
    ).toBe(true);
  });
});
