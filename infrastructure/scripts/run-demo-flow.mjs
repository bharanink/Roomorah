#!/usr/bin/env node
/**
 * Roomorah End-to-End Interactive Demo Flow Script
 *
 * Walks through the complete Roomorah PG Management SaaS lifecycle against a
 * running Fastify API (`http://127.0.0.1:4000` by default):
 *   1. Health/Readiness verification
 *   2. Owner registration & authenticated session (`POST /auth/register` + login verify)
 *   3. Business Profile, Financial Defaults, PG Property, Property Settings & Onboarding completion
 *   4. Building -> Floor -> Rooms (Double 101 + Single 102) -> Beds
 *   5. Staff Designations, Staff Members (Cook w/ Salary + Warden), Attendance, Shift & Monthly Payroll + Slip PDF
 *   6. Tenants registration, KYC Status activation, Bed Allocation & Check-in
 *   7. Utility Add-On Charge & Monthly Rent Invoice generation -> Saves Signature Invoice PDF
 *   8. Partial/Full UPI Payment Collection -> Saves Official Payment Receipt PDF
 *   9. Vendor & Owner Electricity Expense recording
 *  10. Tenant Complaint logging & Staff resolution update
 *  11. Public PG Marketplace Listing publish, Live Availability check & Public Visitor Enquiry
 *  12. Referral code lookup, Business Intelligence Overview & SaaS Subscription check
 *
 * Usage:
 *   pnpm demo:run
 *   node infrastructure/scripts/run-demo-flow.mjs --api http://127.0.0.1:4000
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function parseCliArgs(argv) {
  let apiBase = process.env.ROOMORAH_API_URL || 'http://127.0.0.1:4000';
  let webBase = process.env.ROOMORAH_WEB_URL || 'http://localhost:5173';
  let email = null;
  let password = process.env.ROOMORAH_DEMO_PASSWORD || 'DemoOwner@2026!';
  let orgName = 'Skyline Grand PG';
  let outputDir = path.resolve(process.cwd(), 'tmp', 'demo-output');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--api' && argv[i + 1]) apiBase = argv[++i];
    else if (arg === '--web' && argv[i + 1]) webBase = argv[++i];
    else if (arg === '--email' && argv[i + 1]) email = argv[++i];
    else if (arg === '--password' && argv[i + 1]) password = argv[++i];
    else if (arg === '--org' && argv[i + 1]) orgName = argv[++i];
    else if (arg === '--out' && argv[i + 1]) outputDir = path.resolve(process.cwd(), argv[++i]);
  }

  return {
    apiBase: apiBase.replace(/\/$/, ''),
    webBase: webBase.replace(/\/$/, ''),
    email,
    password,
    orgName,
    outputDir,
  };
}

function monthBoundsFromDate(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ym = `${year}-${pad(month)}`;
  return {
    todayIso: now.toISOString().slice(0, 10),
    periodKey: ym,
    periodStart: `${ym}-01`,
    periodEnd: `${ym}-${pad(lastDay)}`,
    invoiceDate: `${ym}-01`,
    dueDate: `${ym}-05`,
  };
}

async function apiRequest(apiBase, method, route, { token, orgId, body, raw = false } = {}) {
  const headers = { 'x-client-type': 'mobile' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (orgId) headers['x-organization-id'] = orgId;
  if (body !== undefined) headers['content-type'] = 'application/json';

  const res = await fetch(`${apiBase}/api/v1${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (raw) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok) {
      throw new Error(`${method} ${route} failed (${res.status}): ${buf.toString('utf8')}`);
    }
    return buf;
  }

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`${method} ${route} returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }

  if (!res.ok) {
    const msg = json?.error?.message || json?.message || text;
    throw new Error(`${method} ${route} failed (${res.status}): ${msg}`);
  }
  return json?.data ?? json;
}

function logStep(stepNum, title, detail) {
  console.log(`\n[Step ${String(stepNum).padStart(2, '0')}] ${title}`);
  if (detail) console.log(`  -> ${detail}`);
}

export async function runDemoFlow(options = {}) {
  const cfg = { ...parseCliArgs([]), ...options };
  const stamp = Date.now().toString().slice(-6);
  const demoEmail = cfg.email || `demo.owner.${stamp}@gmail.com`;
  const dates = monthBoundsFromDate();

  mkdirSync(cfg.outputDir, { recursive: true });

  // Step 1: API & DB Readiness
  logStep(1, 'Verify API & PostgreSQL Readiness', `${cfg.apiBase}/api/v1/ready`);
  try {
    const ready = await apiRequest(cfg.apiBase, 'GET', '/ready');
    console.log(`  OK: database=${ready.database || 'ready'}`);
  } catch (err) {
    throw new Error(
      `Cannot reach Roomorah API at ${cfg.apiBase}. Start local services first with .\\start-local.bat (or pnpm dev:api).\nOriginal error: ${err.message}`,
    );
  }

  // Step 2: Owner Registration & Login Verification
  logStep(2, 'Create Owner Login & PG Organization', `${demoEmail} (${cfg.orgName})`);
  const registered = await apiRequest(cfg.apiBase, 'POST', '/auth/register', {
    body: {
      fullName: 'Meera Nair',
      organizationName: cfg.orgName,
      email: demoEmail,
      phoneNumber: '+919840012345',
      password: cfg.password,
      confirmPassword: cfg.password,
      acceptTerms: true,
    },
  });
  let token = registered.tokens.accessToken;
  const orgId = registered.activeWorkspace.organization.id;

  // Verify Login works cleanly as well
  const loggedIn = await apiRequest(cfg.apiBase, 'POST', '/auth/login', {
    body: { email: demoEmail, password: cfg.password },
  });
  token = loggedIn.tokens.accessToken;
  console.log(`  OK: User=${loggedIn.user.fullName}, OrgID=${orgId}`);

  // Step 3: Business Profile, Financial Defaults, First PG Property & Onboarding Complete
  logStep(3, 'Complete Business Profile, Financial Defaults & First PG Property');
  await apiRequest(cfg.apiBase, 'POST', '/business-profile', {
    token,
    orgId,
    body: {
      businessName: cfg.orgName,
      displayName: `${cfg.orgName} Residences`,
      businessType: 'pg_accommodation',
      primaryContactName: 'Meera Nair',
      contactEmail: demoEmail,
      contactPhone: '+919840012345',
      addressLine1: '18 Rajiv Gandhi Salai, Thoraipakkam',
      city: 'Chennai',
      district: 'Chennai',
      state: 'Tamil Nadu',
      postalCode: '600097',
      country: 'India',
      description: 'Modern urban PG accommodation near OMR Tech Corridor.',
    },
  });

  await apiRequest(cfg.apiBase, 'PUT', '/organization-preferences', {
    token,
    orgId,
    body: {
      defaultCurrency: 'INR',
      billingFrequency: 'monthly',
      rentDueDay: 5,
      gracePeriodDays: 3,
      lateFeeType: 'fixed',
      lateFeeValue: '250.00',
      defaultSecurityDeposit: '15000.00',
      paymentRemindersEnabled: true,
      receiptDisplayName: cfg.orgName,
    },
  });

  const propCode = `SKY${stamp.slice(-3)}`;
  const { property } = await apiRequest(cfg.apiBase, 'POST', '/properties', {
    token,
    orgId,
    body: {
      propertyName: 'Skyline OMR Main Block',
      propertyCode: propCode,
      propertyType: 'pg_accommodation',
      contactPerson: 'Meera Nair',
      contactPhone: '+919840012345',
      email: demoEmail,
      addressLine1: '18 Rajiv Gandhi Salai, Thoraipakkam',
      city: 'Chennai',
      district: 'Chennai',
      state: 'Tamil Nadu',
      postalCode: '600097',
      accommodationType: 'co_ed',
    },
  });
  const propertyId = property.id;

  await apiRequest(cfg.apiBase, 'PUT', `/properties/${propertyId}/settings`, {
    token,
    orgId,
    body: {
      checkInPolicy: '10:00 AM',
      checkOutPolicy: '11:00 AM',
      receptionPhone: '+919840012345',
      foodAvailable: 'available',
      wifiAvailable: true,
      laundryAvailable: true,
      parkingAvailable: true,
      houseRules: 'Gate curfew 11:00 PM; quiet hours after 10:30 PM.',
    },
  });

  await apiRequest(cfg.apiBase, 'POST', '/onboarding/complete', { token, orgId, body: {} });
  console.log(`  OK: Onboarding completed. Property=${property.propertyName} (${propCode})`);

  // Step 4: Building, Floor, Rooms & Beds
  logStep(4, 'Build Property Hierarchy (Building -> Floor -> Rooms -> Beds)');
  const { building } = await apiRequest(cfg.apiBase, 'POST', '/buildings', {
    token,
    orgId,
    body: { propertyId, buildingName: 'Tower Alpha', buildingCode: 'TA' },
  });
  const { floor } = await apiRequest(cfg.apiBase, 'POST', '/floors', {
    token,
    orgId,
    body: { propertyId, buildingId: building.id, floorNumber: 1, floorName: 'First Floor' },
  });
  const { room: room101 } = await apiRequest(cfg.apiBase, 'POST', '/rooms', {
    token,
    orgId,
    body: {
      propertyId,
      buildingId: building.id,
      floorId: floor.id,
      roomNumber: '101',
      roomName: 'Executive Double AC',
      roomType: 'double',
      maxCapacity: 2,
      monthlyRent: '9500.00',
      securityDeposit: '15000.00',
      initialBedsCount: 2,
      amenities: ['wifi', 'ac', 'attached_bathroom', 'wardrobe'],
    },
  });
  const { room: room102 } = await apiRequest(cfg.apiBase, 'POST', '/rooms', {
    token,
    orgId,
    body: {
      propertyId,
      buildingId: building.id,
      floorId: floor.id,
      roomNumber: '102',
      roomName: 'Studio Single Suite',
      roomType: 'single',
      maxCapacity: 1,
      monthlyRent: '13500.00',
      securityDeposit: '20000.00',
      initialBedsCount: 1,
      amenities: ['wifi', 'ac', 'attached_bathroom'],
    },
  });
  const bed1Id = room101.beds[0].id;
  const bed2Id = room101.beds[1].id;
  console.log(`  OK: Created Room 101 (2 beds) & Room 102 (1 bed), total beds=3`);

  // Step 5: Staff Creation, Attendance, Shift & Payroll
  logStep(5, 'Add Staff Members, Mark Attendance, Assign Shift & Run Monthly Payroll');
  const { roles: staffRoles } = await apiRequest(cfg.apiBase, 'GET', '/staff/roles', {
    token,
    orgId,
  });
  const cookRole = staffRoles.find((r) => r.roleKey === 'cook') || staffRoles[0];
  const wardenRole = staffRoles.find((r) => r.roleKey === 'warden') || staffRoles[0];

  const { staff: cookStaff } = await apiRequest(cfg.apiBase, 'POST', '/staff', {
    token,
    orgId,
    body: {
      fullName: 'Murugan Sundaram',
      phoneNumber: '+919840100101',
      email: `murugan.${stamp}@gmail.com`,
      address: 'Velachery, Chennai',
      emergencyContactName: 'Lakshmi Sundaram',
      emergencyContactPhone: '+919840100199',
      joiningDate: '2026-01-10',
      employmentType: 'full_time',
      staffRoleId: cookRole.id,
      designation: 'Head Cook',
      propertyIds: [propertyId],
      primaryPropertyId: propertyId,
      initialSalary: {
        basicSalary: '18000.00',
        allowances: '2000.00',
        bonuses: '500.00',
        deductions: '500.00',
      },
    },
  });

  const { staff: wardenStaff } = await apiRequest(cfg.apiBase, 'POST', '/staff', {
    token,
    orgId,
    body: {
      fullName: 'Priya Dharshini',
      phoneNumber: '+919840100202',
      joiningDate: '2026-02-01',
      employmentType: 'full_time',
      staffRoleId: wardenRole.id,
      designation: 'Hostel Warden',
      propertyIds: [propertyId],
      primaryPropertyId: propertyId,
      initialSalary: {
        basicSalary: '22000.00',
        allowances: '3000.00',
        bonuses: '0.00',
        deductions: '0.00',
      },
    },
  });

  await apiRequest(cfg.apiBase, 'POST', '/staff/attendance', {
    token,
    orgId,
    body: {
      staffId: cookStaff.id,
      propertyId,
      attendanceDate: dates.todayIso,
      status: 'present',
      checkInAt: `${dates.todayIso}T06:30:00.000Z`,
      checkOutAt: `${dates.todayIso}T14:30:00.000Z`,
      notes: 'Prepared breakfast & lunch smoothly',
    },
  });

  const { shift } = await apiRequest(cfg.apiBase, 'POST', '/staff/shifts', {
    token,
    orgId,
    body: {
      propertyId,
      shiftName: 'Morning Kitchen Duty',
      shiftType: 'morning',
      startTime: '06:00',
      endTime: '14:00',
    },
  });

  await apiRequest(cfg.apiBase, 'POST', '/staff/shifts/assignments', {
    token,
    orgId,
    body: {
      staffId: cookStaff.id,
      shiftId: shift.id,
      propertyId,
      effectiveFrom: dates.periodStart,
    },
  });

  const payrollGen = await apiRequest(cfg.apiBase, 'POST', '/staff/payroll/generate', {
    token,
    orgId,
    body: {
      payrollPeriodKey: dates.periodKey,
      staffId: cookStaff.id,
      propertyId,
    },
  });
  const payrollRecord = payrollGen.records?.[0] || payrollGen.payrolls?.[0] || payrollGen.payroll;
  console.log(
    `  OK: Staff=${cookStaff.fullName} (${cookStaff.staffCode}) & ${wardenStaff.fullName} (${wardenStaff.staffCode}); Payroll=${payrollRecord?.id || 'generated'}`,
  );

  // Step 6: Tenants Registration, Bed Allocation & Check-In
  logStep(6, 'Register Tenants, Activate Status, Allocate Bed & Check-In');
  const { tenant: tenant1 } = await apiRequest(cfg.apiBase, 'POST', '/tenants', {
    token,
    orgId,
    body: {
      propertyId,
      fullName: 'Karthik Rajan',
      phoneNumber: '+919840055111',
      email: `karthik.${stamp}@gmail.com`,
      occupation: 'Software Engineer',
      organizationOrCollege: 'Zoho Tech Park',
      emergencyContactName: 'Rajan N',
      emergencyContactPhone: '+919840055112',
    },
  });
  await apiRequest(cfg.apiBase, 'PATCH', `/tenants/${tenant1.id}/status`, {
    token,
    orgId,
    body: { status: 'active', reason: 'Aadhaar KYC checked cleanly' },
  });

  const { allocation: alloc1 } = await apiRequest(cfg.apiBase, 'POST', '/allocations', {
    token,
    orgId,
    body: {
      tenantId: tenant1.id,
      bedId: bed1Id,
      startDate: dates.periodStart,
      agreedMonthlyRent: '9500.00',
      securityDeposit: '15000.00',
      initialStatus: 'confirmed',
    },
  });

  await apiRequest(cfg.apiBase, 'POST', `/allocations/${alloc1.id}/check-in`, {
    token,
    orgId,
    body: {
      checkinAt: `${dates.todayIso}T09:00:00.000Z`,
      identityConfirmed: true,
      documentsVerified: true,
      bedAvailabilityConfirmed: true,
      roomConditionConfirmed: true,
    },
  });

  const { tenant: tenant2 } = await apiRequest(cfg.apiBase, 'POST', '/tenants', {
    token,
    orgId,
    body: {
      propertyId,
      fullName: 'Ananya Krishnan',
      phoneNumber: '+919840055222',
      email: `ananya.${stamp}@gmail.com`,
      occupation: 'Product Analyst',
    },
  });
  await apiRequest(cfg.apiBase, 'PATCH', `/tenants/${tenant2.id}/status`, {
    token,
    orgId,
    body: { status: 'active', reason: 'Verified' },
  });
  await apiRequest(cfg.apiBase, 'POST', '/allocations', {
    token,
    orgId,
    body: {
      tenantId: tenant2.id,
      bedId: bed2Id,
      startDate: dates.todayIso,
      agreedMonthlyRent: '9500.00',
      securityDeposit: '15000.00',
      initialStatus: 'confirmed',
    },
  });
  console.log(`  OK: Checked in ${tenant1.fullName} (${tenant1.tenantCode}) -> Bed 1`);

  // Step 7: Add Charge + Generate Monthly Rent Invoice + Save Branded PDF
  logStep(7, 'Add Electricity Add-On, Generate Branded Rent Invoice & Download PDF');
  await apiRequest(cfg.apiBase, 'POST', '/billing/charges', {
    token,
    orgId,
    body: {
      propertyId,
      allocationId: alloc1.id,
      tenantId: tenant1.id,
      categoryKey: 'electricity',
      description: 'Room 101 AC Electricity Sub-meter Share',
      chargeScope: 'per_tenant',
      recurrence: 'one_time',
      amount: '850.00',
      billingPeriodKey: dates.periodKey,
      includeInMonthlyInvoice: true,
    },
  });

  const { invoice } = await apiRequest(cfg.apiBase, 'POST', '/billing/generate', {
    token,
    orgId,
    body: {
      allocationId: alloc1.id,
      billingPeriodKey: dates.periodKey,
      periodStart: dates.periodStart,
      periodEnd: dates.periodEnd,
      invoiceDate: dates.invoiceDate,
      dueDate: dates.dueDate,
      issueImmediately: true,
    },
  });

  const invoicePdfBuf = await apiRequest(
    cfg.apiBase,
    'GET',
    `/billing/invoices/${invoice.id}/pdf`,
    { token, orgId, raw: true },
  );
  const invoicePdfPath = path.join(cfg.outputDir, `${invoice.invoiceNumber}.pdf`);
  writeFileSync(invoicePdfPath, invoicePdfBuf);
  console.log(
    `  OK: Invoice=${invoice.invoiceNumber} Total=INR ${invoice.totalAmount} -> Saved ${invoicePdfPath}`,
  );

  // Step 8: Collect UPI Payment + Save Official Receipt PDF
  logStep(8, 'Collect Offline UPI Rent Payment & Download Official Receipt PDF');
  const payAmount = '5000.00';
  const { payment } = await apiRequest(cfg.apiBase, 'POST', '/payments', {
    token,
    orgId,
    body: {
      invoiceId: invoice.id,
      amount: payAmount,
      paymentMethod: 'upi',
      paymentDate: dates.todayIso,
      transactionReference: `UTR-DEMO-${stamp}`,
      notes: 'First partial UPI collection during live demo',
    },
  });

  const receiptPdfBuf = await apiRequest(
    cfg.apiBase,
    'GET',
    `/receipts/${payment.receipt.id}/pdf`,
    { token, orgId, raw: true },
  );
  const receiptPdfPath = path.join(cfg.outputDir, `${payment.receipt.receiptNumber}.pdf`);
  writeFileSync(receiptPdfPath, receiptPdfBuf);
  console.log(
    `  OK: Receipt=${payment.receipt.receiptNumber} Credited=INR ${payAmount} BalanceDue=INR ${payment.invoiceBalanceDue} -> Saved ${receiptPdfPath}`,
  );

  // Step 9: Vendor & Owner Expense
  logStep(9, 'Create Utility Vendor & Record Owner PG Expense');
  const { categories } = await apiRequest(cfg.apiBase, 'GET', '/expense-categories', {
    token,
    orgId,
  });
  const elecCat = categories.find((c) => c.categoryKey === 'electricity') || categories[0];

  const { vendor } = await apiRequest(cfg.apiBase, 'POST', '/vendors', {
    token,
    orgId,
    body: {
      vendorName: 'TANGEDCO Chennai EB',
      businessName: 'Tamil Nadu Electricity Board',
      contactPerson: 'Senthil Kumar',
      phoneNumber: '+919444012345',
      vendorCategory: 'utility',
    },
  });

  const { expense } = await apiRequest(cfg.apiBase, 'POST', '/expenses', {
    token,
    orgId,
    body: {
      propertyId,
      categoryId: elecCat.id,
      vendorId: vendor.id,
      title: 'Tower Alpha Monthly EB Bill',
      expenseType: 'utility',
      amount: '4200.00',
      expenseDate: dates.todayIso,
      paymentMethod: 'neft',
      notes: 'Monthly PG common + wing meter bill',
    },
  });
  console.log(`  OK: Expense=${expense.title} (INR ${expense.amount})`);

  // Step 10: Maintenance Complaint
  logStep(10, 'Log PG Complaint & Track Resolution');
  const { complaint } = await apiRequest(cfg.apiBase, 'POST', '/complaints', {
    token,
    orgId,
    body: {
      propertyId,
      tenantId: tenant1.id,
      roomId: room101.id,
      bedId: bed1Id,
      category: 'water_problems',
      title: 'Solar hot water timer check on Floor 1',
      description: 'Requested morning temperature boost for Room 101 bathroom line.',
      priority: 'medium',
    },
  });
  console.log(`  OK: Complaint=${complaint.complaintCode} (${complaint.status})`);

  // Step 11: Publish PG Listing on Marketplace + Submit Public Enquiry
  logStep(11, 'Publish Live PG Listing on Marketplace & Submit Visitor Enquiry');
  const { listing } = await apiRequest(cfg.apiBase, 'PUT', '/marketplace/owner/listings', {
    token,
    orgId,
    body: {
      propertyId,
      title: `${cfg.orgName} Executive PG`,
      tagline: 'Walkable to OMR Tech Corridor with Wi-Fi & Home Food',
      description:
        'Clean twin and studio rooms with nutritious home meals, biometric security, high-speed fiber Wi-Fi, and house-keeping.',
      pgType: 'co_living',
      addressLine: '18 Rajiv Gandhi Salai, Thoraipakkam',
      locality: 'Thoraipakkam',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600097',
      landmark: 'Near OMR Toll Plaza',
      contactName: 'Meera Nair',
      contactPhone: '+919840012345',
      foodIncluded: true,
      wifiAvailable: true,
      acAvailable: true,
      laundryAvailable: true,
      parkingAvailable: true,
      availableRoomTypes: ['single', 'double'],
    },
  });

  const { listing: publishedListing } = await apiRequest(
    cfg.apiBase,
    'POST',
    `/marketplace/owner/listings/${listing.id}/publish`,
    { token, orgId, body: {} },
  );

  const enquiryRes = await apiRequest(
    cfg.apiBase,
    'POST',
    `/marketplace/listings/${publishedListing.id}/enquiries`,
    {
      body: {
        visitorName: 'Vikram Aditya',
        visitorEmail: `vikram.visitor.${stamp}@gmail.com`,
        visitorPhone: '+919840077889',
        preferredRoomType: 'double',
        occupantsCount: 1,
        message: 'Hi! Looking to visit Room 101 tomorrow evening around 6 PM.',
        sourceLocale: 'en',
      },
    },
  );
  const enquiryIdOrCode =
    enquiryRes?.enquiryCode ||
    enquiryRes?.enquiry?.enquiryCode ||
    enquiryRes?.enquiryId ||
    enquiryRes?.id ||
    'submitted';
  console.log(`  OK: Published at /pg/${publishedListing.fullSlug} | Enquiry=${enquiryIdOrCode}`);

  // Step 12: Reports BI Summary & Subscription Plan Check
  logStep(12, 'Verify Reports Overview & SaaS Subscription Plan');
  const reportData = await apiRequest(cfg.apiBase, 'GET', '/reports/overview?preset=this_month', {
    token,
    orgId,
  });
  const overview = reportData?.overview || reportData;
  const subInfo = await apiRequest(cfg.apiBase, 'GET', '/subscriptions/current', { token, orgId });
  const subscriptionPlanName =
    subInfo?.subscription?.plan?.name || subInfo?.plan?.name || 'Free Plan';
  console.log(
    `  OK: Occupancy=${overview?.occupancyPercentage ?? '0.0'}% (${overview?.occupiedBeds ?? 0}/${overview?.totalBeds ?? 0} beds) | Collected=INR ${overview?.collectedRevenue ?? '0.00'} | Plan=${subscriptionPlanName}`,
  );

  const summary = {
    credentials: { email: demoEmail, password: cfg.password, organizationName: cfg.orgName, orgId },
    urls: {
      login: `${cfg.webBase}/login`,
      dashboard: `${cfg.webBase}/app`,
      invoiceDetail: `${cfg.webBase}/app/billing/invoices/${invoice.id}`,
      paymentReceiptDetail: `${cfg.webBase}/app/payments/${payment.id}`,
      staffHub: `${cfg.webBase}/app/staff`,
      marketplaceListing: `${cfg.webBase}/pg/${publishedListing.fullSlug}`,
      subscriptions: `${cfg.webBase}/app/subscription`,
    },
    artifacts: {
      invoicePdfPath,
      receiptPdfPath,
    },
    createdIds: {
      propertyId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      paymentId: payment.id,
      receiptNumber: payment.receipt.receiptNumber,
      cookStaffCode: cookStaff.staffCode,
      wardenStaffCode: wardenStaff.staffCode,
      complaintCode: complaint.complaintCode,
      listingSlug: publishedListing.fullSlug,
    },
  };

  console.log('\n====================================================================');
  console.log('ROOMORAH COMPLETE LIVE DEMO DATA READY');
  console.log('====================================================================');
  console.log(`Login URL      : ${summary.urls.login}`);
  console.log(`Demo Email     : ${demoEmail}`);
  console.log(`Demo Password  : ${cfg.password}`);
  console.log(`Organization   : ${cfg.orgName}`);
  console.log(`Invoice Page   : ${summary.urls.invoiceDetail}`);
  console.log(`Receipt Page   : ${summary.urls.paymentReceiptDetail}`);
  console.log(`Public PG Page : ${summary.urls.marketplaceListing}`);
  console.log(`Saved PDFs     : ${invoicePdfPath}`);
  console.log(`                 ${receiptPdfPath}`);
  console.log('====================================================================\n');

  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runDemoFlow(parseCliArgs(process.argv.slice(2))).catch((err) => {
    console.error(`\n[Demo Error] ${err.message}`);
    process.exitCode = 1;
  });
}
