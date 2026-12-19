import { describe, expect, it } from 'vitest';
import {
  availabilityCalendarQuerySchema,
  bedListQuerySchema,
  bedSchema,
  buildingSchema,
  businessProfileSchema,
  cancelAllocationSchema,
  checkinAllocationSchema,
  checkoutAllocationSchema,
  contactInquirySchema,
  createBedAllocationSchema,
  createBedReservationSchema,
  createOrganizationSchema,
  createTenantSchema,
  dashboardActivityQuerySchema,
  dashboardFilterQuerySchema,
  dashboardPreferencesUpdateSchema,
  dashboardPropertiesQuerySchema,
  floorSchema,
  forgotPasswordSchema,
  localeSchema,
  loginSchema,
  onboardingProgressSchema,
  organizationPreferencesSchema,
  propertySchema,
  propertySettingsSchema,
  registerSchema,
  resetPasswordSchema,
  roomListQuerySchema,
  roomSchema,
  roomTypePricingDefaultSchema,
  tenantExportQuerySchema,
  tenantListQuerySchema,
  tenantNoteSchema,
  themeModeSchema,
  transferAllocationSchema,
  updateBedAllocationSchema,
  updateBedStatusSchema,
  updateMemberRoleSchema,
  updateRoomSchema,
  updateTenantSchema,
  updateTenantStatusSchema,
  verifyEmailSchema,
  verifyTenantDocumentSchema,
  adjustInvoiceSchema,
  bulkGenerateInvoicesSchema,
  createAdditionalChargeSchema,
  createBillingDiscountSchema,
  createLateFeePolicySchema,
  createUtilityMeterSchema,
  createUtilityReadingSchema,
  generateSingleInvoiceSchema,
  upsertBillingCycleSchema,
  upsertRentSettingSchema,
  createPaymentSchema,
  createRazorpayOrderSchema,
  createReconciliationSchema,
  createRefundSchema,
  reversePaymentSchema,
  upsertPaymentReminderSchema,
  verifyRazorpayPaymentSchema,
  createExpenseCategorySchema,
  createExpenseSchema,
  createMaintenanceRequestSchema,
  createOtherIncomeSchema,
  createRecurringExpenseSchema,
  createStaffSalaryExpenseSchema,
  createVendorSchema,
  markExpensePaidSchema,
  rejectExpenseSchema,
  upsertCashFlowAccountSchema,
  upsertExpenseApprovalRuleSchema,
  assignStaffShiftSchema,
  createStaffLeaveRequestSchema,
  createStaffPerformanceNoteSchema,
  createStaffRoleSchema,
  createStaffSchema,
  createStaffShiftSchema,
  generateStaffPayrollSchema,
  markStaffAttendanceSchema,
  recordStaffSalaryPaymentSchema,
  reviewStaffLeaveRequestSchema,
  updateStaffStatusSchema,
  upsertStaffSalaryStructureSchema,
  biReportQuerySchema,
  biRevenueQuerySchema,
  biPaginatedReportQuerySchema,
  biExportQuerySchema,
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

  it('allows only supported locales (all 20) and two theme modes', () => {
    expect(localeSchema.safeParse('en').success).toBe(true);
    expect(localeSchema.safeParse('ta').success).toBe(true);
    expect(localeSchema.safeParse('hi').success).toBe(true);
    expect(localeSchema.safeParse('fr').success).toBe(true);
    expect(localeSchema.safeParse('ar').success).toBe(true);
    expect(localeSchema.safeParse('ja').success).toBe(true);
    expect(localeSchema.safeParse('xx').success).toBe(false);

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

  it('validates Phase 5 building, floor, room, bed, and pricing schemas accurately', () => {
    const propertyId = '550e8400-e29b-41d4-a716-446655440000';
    const buildingId = '550e8400-e29b-41d4-a716-446655440001';
    const floorId = '550e8400-e29b-41d4-a716-446655440002';
    const roomId = '550e8400-e29b-41d4-a716-446655440003';

    const bld = buildingSchema.safeParse({
      propertyId,
      buildingName: 'Main Block',
      buildingCode: 'blk-a',
    });
    expect(bld.success).toBe(true);
    if (bld.success) {
      expect(bld.data.buildingCode).toBe('BLK-A');
    }

    expect(
      floorSchema.safeParse({
        propertyId,
        buildingId,
        floorNumber: 1,
        floorName: 'First Floor',
      }).success,
    ).toBe(true);
    expect(
      floorSchema.safeParse({
        propertyId,
        buildingId,
        floorNumber: -9,
        floorName: 'Deep Basement',
      }).success,
    ).toBe(false);

    // initialBedsCount > maxCapacity must fail
    expect(
      roomSchema.safeParse({
        propertyId,
        buildingId,
        floorId,
        roomNumber: '101',
        roomType: 'double',
        maxCapacity: 2,
        initialBedsCount: 3,
        monthlyRent: '8500.00',
      }).success,
    ).toBe(false);

    const validRoom = roomSchema.safeParse({
      propertyId,
      buildingId,
      floorId,
      roomNumber: 'a-101',
      roomType: 'double',
      maxCapacity: 2,
      initialBedsCount: 2,
      monthlyRent: '8500.00',
      securityDeposit: '10000.00',
      amenities: ['wifi', 'ac'],
    });
    expect(validRoom.success).toBe(true);
    if (validRoom.success) {
      expect(validRoom.data.roomNumber).toBe('A-101');
    }

    expect(
      updateRoomSchema.safeParse({ monthlyRent: '9000.00', pricingReason: 'Annual revision' })
        .success,
    ).toBe(true);
    expect(updateRoomSchema.safeParse({}).success).toBe(false);

    expect(
      bedSchema.safeParse({
        roomId,
        bedCode: 'bed-101-a',
        bedLabel: 'Bed A',
        monthlyRent: '8500.00',
      }).success,
    ).toBe(true);

    expect(updateBedStatusSchema.safeParse({ status: 'maintenance' }).success).toBe(true);
    expect(
      roomTypePricingDefaultSchema.safeParse({
        roomType: 'triple',
        defaultMonthlyRent: '7200.00',
        applyToExistingRooms: true,
      }).success,
    ).toBe(true);

    expect(
      roomListQuerySchema.safeParse({ availability: 'has_available', sortBy: 'monthlyRent' })
        .success,
    ).toBe(true);
    expect(bedListQuerySchema.safeParse({ status: 'available', page: 1, limit: 25 }).success).toBe(
      true,
    );
  });

  it('validates Phase 6 tenant registration, patch preservation, blacklist reason rule, notes & exports', () => {
    const valid = createTenantSchema.safeParse({
      fullName: 'Karthik Raj',
      phoneNumber: '+919876543210',
      email: 'karthik@example.in',
      occupation: 'Software Engineer',
      organizationOrCollege: 'Roomorah Labs',
      emergencyContacts: [
        {
          contactName: 'Ramesh Raj',
          relationship: 'Father',
          phoneNumber: '+919840011223',
        },
      ],
      guardians: [
        {
          guardianName: 'Lakshmi Raj',
          relationship: 'Mother',
          phoneNumber: '+919840022334',
        },
      ],
    });
    expect(valid.success).toBe(true);

    // Omitted PATCH fields stay undefined and empty PATCH is rejected
    expect(updateTenantSchema.safeParse({}).success).toBe(false);
    const patchOnlyName = updateTenantSchema.safeParse({ fullName: 'Karthik R' });
    expect(patchOnlyName.success).toBe(true);
    if (patchOnlyName.success) {
      expect(patchOnlyName.data.email).toBeUndefined();
    }

    // Blacklisting without a reason must fail validation
    expect(updateTenantStatusSchema.safeParse({ status: 'blacklisted' }).success).toBe(false);
    expect(
      updateTenantStatusSchema.safeParse({
        status: 'blacklisted',
        reason: 'Repeated property damage violation',
      }).success,
    ).toBe(true);

    expect(
      verifyTenantDocumentSchema.safeParse({
        verificationStatus: 'verified',
        verificationNotes: 'Original Aadhaar inspected',
      }).success,
    ).toBe(true);

    expect(tenantNoteSchema.safeParse({ content: 'Prefers top bunk bed' }).success).toBe(true);
    expect(tenantNoteSchema.safeParse({ content: 'a' }).success).toBe(false);
    expect(tenantListQuerySchema.safeParse({ sortBy: 'fullName', sortOrder: 'asc' }).success).toBe(
      true,
    );
    expect(tenantExportQuerySchema.safeParse({ format: 'pdf', status: 'active' }).success).toBe(
      true,
    );
  });

  it('validates Phase 7 bed allocation, reservation, check-in checklist, check-out, transfer & calendar schemas', () => {
    const tenantId = '550e8400-e29b-41d4-a716-446655440010';
    const bedId = '550e8400-e29b-41d4-a716-446655440020';

    expect(
      createBedAllocationSchema.safeParse({
        tenantId,
        bedId,
        startDate: '2026-12-15',
        expectedEndDate: '2027-06-15',
        agreedMonthlyRent: '9500.00',
        securityDeposit: '15000.00',
        initialStatus: 'confirmed',
      }).success,
    ).toBe(true);

    // Expected end before start rejected
    expect(
      createBedAllocationSchema.safeParse({
        tenantId,
        bedId,
        startDate: '2026-12-15',
        expectedEndDate: '2026-12-10',
        agreedMonthlyRent: '9500.00',
      }).success,
    ).toBe(false);

    expect(updateBedAllocationSchema.safeParse({}).success).toBe(false);
    expect(cancelAllocationSchema.safeParse({ reason: 'ok' }).success).toBe(false);
    expect(cancelAllocationSchema.safeParse({ reason: 'Tenant postponed move-in' }).success).toBe(
      true,
    );

    // Check-in requires all 4 checklist confirmations
    expect(
      checkinAllocationSchema.safeParse({
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: false,
      }).success,
    ).toBe(false);
    expect(
      checkinAllocationSchema.safeParse({
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
        inventoryChecklist: [{ itemName: 'Room Key', condition: 'good' }],
      }).success,
    ).toBe(true);

    expect(
      checkoutAllocationSchema.safeParse({
        checkoutReason: 'Relocating city',
        roomCondition: 'good',
      }).success,
    ).toBe(true);

    expect(
      transferAllocationSchema.safeParse({
        toBedId: bedId,
        effectiveDate: '2026-12-20',
        transferReason: 'Upgrading to single AC room',
      }).success,
    ).toBe(true);

    expect(
      createBedReservationSchema.safeParse({
        tenantId,
        bedId,
        reservationStartDate: '2026-12-15',
        expectedMoveInDate: '2026-12-20',
        expiryDate: '2026-12-22',
        agreedMonthlyRent: '8500.00',
      }).success,
    ).toBe(true);

    expect(availabilityCalendarQuerySchema.safeParse({ view: 'monthly' }).success).toBe(true);
  });

  it('validates Phase 8 rent settings, billing cycles, invoices, utilities, discounts & late fee schemas', () => {
    const id = '11111111-1111-4111-8111-111111111111';

    expect(
      upsertRentSettingSchema.safeParse({
        scopeType: 'organization',
        monthlyRent: '8500.00',
        prorationMethod: 'actual_days',
        taxRatePercent: '12.00',
        taxLabel: 'GST',
      }).success,
    ).toBe(true);

    expect(
      upsertBillingCycleSchema.safeParse({
        cycleName: 'December 2026',
        cycleType: 'calendar_month',
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        generationDate: '2026-12-01',
        dueDate: '2026-12-05',
      }).success,
    ).toBe(true);

    expect(
      generateSingleInvoiceSchema.safeParse({
        allocationId: id,
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        issueImmediately: true,
      }).success,
    ).toBe(true);

    expect(
      bulkGenerateInvoicesSchema.safeParse({
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      }).success,
    ).toBe(true);

    expect(
      adjustInvoiceSchema.safeParse({
        adjustmentType: 'credit_note',
        amount: '500.00',
        reason: 'Prorated water interruption credit',
      }).success,
    ).toBe(true);

    expect(
      createAdditionalChargeSchema.safeParse({
        categoryKey: 'food',
        description: 'Monthly mess meals',
        chargeScope: 'per_tenant',
        recurrence: 'recurring',
        amount: '3000.00',
        billingPeriodKey: '2026-12',
        tenantId: id,
      }).success,
    ).toBe(true);

    expect(
      createUtilityMeterSchema.safeParse({
        propertyId: id,
        meterNumber: 'EB-101',
        utilityType: 'electricity',
        meterName: 'Room 101 Submeter',
        allocationMethod: 'equal',
        unitRate: '8.50',
      }).success,
    ).toBe(true);

    expect(
      createUtilityReadingSchema.safeParse({
        meterId: id,
        billingPeriodKey: '2026-12',
        readingDate: '2026-12-31',
        previousReading: '1250.00',
        currentReading: '1100.00',
        isCorrection: false,
      }).success,
    ).toBe(false);

    expect(
      createUtilityReadingSchema.safeParse({
        meterId: id,
        billingPeriodKey: '2026-12',
        readingDate: '2026-12-31',
        previousReading: '1250.00',
        currentReading: '1390.00',
      }).success,
    ).toBe(true);

    expect(
      createBillingDiscountSchema.safeParse({
        tenantId: id,
        discountType: 'percentage',
        value: '120',
        reason: 'Invalid percentage',
      }).success,
    ).toBe(false);

    expect(
      createLateFeePolicySchema.safeParse({
        policyName: 'Standard Daily Fee',
        feeType: 'daily',
        feeValue: '50.00',
        gracePeriodDays: 5,
      }).success,
    ).toBe(true);
  });

  it('validates Phase 9 payment collection, Razorpay verification, refunds, reconciliation & reminder schemas', () => {
    const id = '11111111-1111-4111-8111-111111111111';

    expect(
      createPaymentSchema.safeParse({
        invoiceId: id,
        amount: '3000.00',
        paymentMethod: 'upi',
        transactionReference: 'UTR12345678',
      }).success,
    ).toBe(true);

    expect(
      createPaymentSchema.safeParse({
        invoiceId: id,
        amount: '0.00',
        paymentMethod: 'cash',
      }).success,
    ).toBe(false);

    expect(
      createRazorpayOrderSchema.safeParse({
        invoiceId: id,
        amount: '8000.00',
      }).success,
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSchema.safeParse({
        razorpayOrderId: 'order_test_1234',
        razorpayPaymentId: 'pay_test_1234',
        razorpaySignature: '0123456789abcdef0123456789abcdef',
      }).success,
    ).toBe(true);

    expect(
      createRefundSchema.safeParse({
        amount: '1000.00',
        refundType: 'partial',
        refundChannel: 'offline_bank',
        reason: 'Overpaid adjustment refunded',
      }).success,
    ).toBe(true);

    expect(reversePaymentSchema.safeParse({ reason: 'Cheque bounced' }).success).toBe(true);

    expect(
      createReconciliationSchema.safeParse({
        paymentId: id,
        matchSource: 'upi_utr',
        externalReference: 'UTR12345678',
        matchedAmount: '3000.00',
        reconciliationStatus: 'matched',
      }).success,
    ).toBe(true);

    expect(
      upsertPaymentReminderSchema.safeParse({
        scheduleName: 'Standard Monthly Reminder',
        upcomingDueDays: 3,
        channelEmail: true,
      }).success,
    ).toBe(true);
  });

  it('validates Phase 10 expenses, categories, vendors, recurring, maintenance, salaries & accounting schemas', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    expect(
      createExpenseCategorySchema.safeParse({
        categoryKey: 'diesel_generator',
        displayName: 'Diesel Generator Fuel',
        expenseDomain: 'utility',
      }).success,
    ).toBe(true);

    expect(
      createVendorSchema.safeParse({
        vendorName: 'Sri Murugan Traders',
        phoneNumber: '+919840011223',
        gstin: '33AAACS1234F1Z5',
        paymentDetails: { upiId: 'murugan@upi' },
      }).success,
    ).toBe(true);

    expect(
      createExpenseSchema.safeParse({
        categoryId: id,
        vendorId: id,
        title: 'EB Electricity Bill Dec',
        expenseType: 'utility',
        amount: '4500.00',
        expenseDate: '2026-12-10',
        dueDate: '2026-12-20',
      }).success,
    ).toBe(true);

    expect(
      markExpensePaidSchema.safeParse({
        amount: '2500.00',
        paymentMethod: 'upi',
        referenceNumber: 'UTR887766',
      }).success,
    ).toBe(true);

    expect(
      rejectExpenseSchema.safeParse({ reason: 'Missing GST invoice attachment' }).success,
    ).toBe(true);

    expect(
      upsertExpenseApprovalRuleSchema.safeParse({
        ruleName: 'PG Policy',
        singleLevelMaxAmount: '5000.00',
        multiLevelThresholdAmount: '15000.00',
      }).success,
    ).toBe(true);

    expect(
      createRecurringExpenseSchema.safeParse({
        categoryId: id,
        title: 'Fiber Broadband Bill',
        frequency: 'monthly',
        expectedAmount: '2499.00',
        startDate: '2026-12-01',
      }).success,
    ).toBe(true);

    expect(
      createMaintenanceRequestSchema.safeParse({
        propertyId: id,
        title: 'AC Gas Refill Room 101',
        maintenanceCategory: 'ac',
        priority: 'high',
        estimatedCost: '1800.00',
      }).success,
    ).toBe(true);

    expect(
      createStaffSalaryExpenseSchema.safeParse({
        employeeReference: 'EMP-001',
        employeeName: 'Ramesh Warden',
        roleLabel: 'Warden',
        salaryPeriodKey: '2026-12',
        baseSalary: '18000.00',
        allowances: '1000.00',
        deductions: '500.00',
      }).success,
    ).toBe(true);

    expect(
      createOtherIncomeSchema.safeParse({
        incomeCategory: 'parking',
        title: 'Two-Wheeler Visitor Parking',
        amount: '1500.00',
        receivedDate: '2026-12-10',
        paymentMethod: 'cash',
      }).success,
    ).toBe(true);

    expect(
      upsertCashFlowAccountSchema.safeParse({
        accountName: 'HDFC Operating PG Account',
        openingBalance: '50000.00',
        openingBalanceDate: '2026-12-01',
      }).success,
    ).toBe(true);
  });

  it('validates Phase 11 staff, attendance, shift, leave, salary structure, payroll, and salary payment schemas', () => {
    const id = '550e8400-e29b-41d4-a716-446655440099';
    expect(
      createStaffRoleSchema.safeParse({
        roleKey: 'night_warden',
        displayName: 'Night Warden',
      }).success,
    ).toBe(true);

    expect(
      createStaffSchema.safeParse({
        fullName: 'Senthil Murugan',
        phoneNumber: '+919840011223',
        email: 'senthil@roomorah.in',
        joiningDate: '2026-12-01',
        designation: 'Warden',
        propertyIds: [id],
        initialSalary: {
          basicSalary: '18000.00',
          allowances: '2000.00',
        },
      }).success,
    ).toBe(true);

    expect(
      updateStaffStatusSchema.safeParse({ employmentStatus: 'inactive', reason: 'Seasonal break' })
        .success,
    ).toBe(true);

    expect(
      markStaffAttendanceSchema.safeParse({
        staffId: id,
        attendanceDate: '2026-12-19',
        status: 'present',
      }).success,
    ).toBe(true);

    expect(
      createStaffShiftSchema.safeParse({
        shiftName: 'Morning Shift',
        shiftType: 'morning',
        startTime: '06:00',
        endTime: '14:00',
      }).success,
    ).toBe(true);

    expect(
      assignStaffShiftSchema.safeParse({
        staffId: id,
        shiftId: id,
        effectiveFrom: '2026-12-01',
        effectiveTo: '2026-11-01',
      }).success,
    ).toBe(false);

    expect(
      createStaffLeaveRequestSchema.safeParse({
        staffId: id,
        leaveType: 'casual',
        startDate: '2026-12-20',
        endDate: '2026-12-22',
        reason: 'Family function out of town',
      }).success,
    ).toBe(true);

    expect(
      reviewStaffLeaveRequestSchema.safeParse({
        decision: 'approved',
        comments: 'Backup warden assigned',
      }).success,
    ).toBe(true);

    expect(
      upsertStaffSalaryStructureSchema.safeParse({
        staffId: id,
        basicSalary: '18000.00',
        allowances: '2500.00',
        bonuses: '500.00',
        deductions: '200.00',
        effectiveFrom: '2026-12-01',
        revisionReason: 'Annual appraisal',
      }).success,
    ).toBe(true);

    expect(generateStaffPayrollSchema.safeParse({ payrollPeriodKey: '2026-12' }).success).toBe(
      true,
    );
    expect(
      recordStaffSalaryPaymentSchema.safeParse({
        amount: '18000.00',
        paymentMethod: 'bank_transfer',
        paymentDate: '2026-12-19',
        transactionReference: 'NEFT-SAL-001',
      }).success,
    ).toBe(true);

    expect(
      createStaffPerformanceNoteSchema.safeParse({
        noteType: 'commendation',
        rating: 5,
        noteContent: 'Excellent floor discipline and resident coordination',
      }).success,
    ).toBe(true);
  });

  it('validates Phase 12 BI report presets, custom date bounds, granularities, pagination, and export formats', () => {
    const id = '00000000-0000-0000-0000-000000000601';

    expect(
      biReportQuerySchema.safeParse({
        preset: 'this_month',
        propertyId: id,
      }).success,
    ).toBe(true);

    expect(
      biReportQuerySchema.safeParse({
        preset: 'custom',
        fromDate: '2026-12-15',
        toDate: '2026-12-01',
      }).success,
    ).toBe(false);

    expect(
      biReportQuerySchema.safeParse({
        preset: 'custom',
      }).success,
    ).toBe(false);

    expect(
      biRevenueQuerySchema.safeParse({
        preset: 'this_year',
        granularity: 'weekly',
      }).success,
    ).toBe(true);

    expect(
      biPaginatedReportQuerySchema.safeParse({
        preset: 'last_month',
        search: 'VEL01',
        page: 2,
        limit: 25,
      }).success,
    ).toBe(true);

    expect(
      biExportQuerySchema.safeParse({
        reportType: 'financial',
        format: 'xlsx',
        preset: 'this_month',
      }).success,
    ).toBe(true);

    expect(
      biExportQuerySchema.safeParse({
        reportType: 'overview',
        format: 'doc',
      }).success,
    ).toBe(false);
  });
});
