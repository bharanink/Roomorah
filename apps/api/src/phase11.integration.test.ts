import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { withTenantContext } from './lib/prisma.js';
import { TestRazorpayAdapter } from './lib/razorpay.js';
import { InMemoryLogoStorageAdapter } from './lib/storage.js';
import { InMemoryWhatsappAdapter } from './lib/whatsapp.js';

function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (address && typeof address === 'object') {
        const port = address.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not allocate ephemeral port')));
      }
    });
  });
}

function loadOrderedMigrations(): Array<{ name: string; sql: string }> {
  const migrationsDir = path.resolve(process.cwd(), '../../supabase/migrations');
  return readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort()
    .map((name) => ({
      name,
      sql: readFileSync(path.join(migrationsDir, name), 'utf-8'),
    }));
}

function buildMultipartBody(
  fieldName: string,
  filename: string,
  mimeType: string,
  content: Buffer,
  fields?: Record<string, string>,
) {
  const boundary = '----RoomorahPhase11TestBoundary';
  const parts: Buffer[] = [];
  if (fields) {
    for (const [key, val] of Object.entries(fields)) {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`,
          'utf8',
        ),
      );
    }
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8',
    ),
  );
  parts.push(content);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat(parts),
  };
}

// Minimal valid 1x1 PNG bytes for magic-byte upload verification
const VALID_TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

const VALID_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'utf8',
);

function getIstTodayIso(): string {
  const now = new Date();
  const istMs = now.getTime() + 330 * 60_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

describe('Phase 11: Staff Management, Designations, Attendance, Shifts, Leave Balances, Salary Structures, Payroll, Payments, Private Docs, Dashboard & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Clean upgrade path: apply Phases 1..10 (0001..0064 + seed) -> Phase 11 (0065..0071 + seed)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0064_draft_expense_audit_unlink.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0065_')) {
      await db.exec(m.sql);
    }
    await db.exec(seedSql);

    socketServer = new PGLiteSocketServer({
      db,
      host: '127.0.0.1',
      port,
      maxConnections: 6,
    });
    await socketServer.start();

    const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=3`;
    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4021',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase11-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_roomorah_p11',
      RAZORPAY_KEY_SECRET: 'roomorah_p11_secret_key_for_hmac_tests',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_p11_webhook_secret_hmac',
      WHATSAPP_PROVIDER: 'local',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    const storage = new InMemoryLogoStorageAdapter();

    app = await buildApp({
      env,
      prisma,
      emailAdapter: new InMemoryEmailAdapter(),
      logoStorage: storage,
      razorpayAdapter: new TestRazorpayAdapter({
        keyId: env.RAZORPAY_KEY_ID,
        keySecret: env.RAZORPAY_KEY_SECRET,
        webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      }),
      whatsappAdapter: new InMemoryWhatsappAdapter(),
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await socketServer.stop();
    await db.close();
  });

  async function registerOwner(email: string, orgName: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName: `${orgName} Owner`,
        email,
        phoneNumber: '+919876543210',
        password: 'Password@123!',
        confirmPassword: 'Password@123!',
        acceptTerms: true,
        organizationName: orgName,
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json().data;
    return {
      userId: body.user.id as string,
      orgId: body.activeWorkspace.organization.id as string,
      token: body.tokens.accessToken as string,
    };
  }

  async function registerOrgMemberWithRole(
    owner: { userId: string; orgId: string; token: string },
    email: string,
    roleName: string,
  ) {
    const other = await registerOwner(email, `${roleName} Temp PG`);
    const roleRow = await prisma.role.findFirstOrThrow({
      where: { name: roleName, isSystemRole: true },
    });
    await prisma.organizationMembership.create({
      data: {
        organizationId: owner.orgId,
        userId: other.userId,
        roleId: roleRow.id,
        status: 'active',
      },
    });
    const switchRes = await app.inject({
      method: 'POST',
      url: `/api/v1/organizations/${owner.orgId}/switch`,
      headers: { authorization: `Bearer ${other.token}`, 'x-client-type': 'mobile' },
    });
    expect(switchRes.statusCode).toBe(200);
    return {
      userId: other.userId,
      token: switchRes.json().data.tokens.accessToken as string,
    };
  }

  it('executes end-to-end Phase 11 Staff CRUD, Designations, Multi-Property Access Control, Attendance, Shifts + DB Overlap Trigger, Leave Balances, Salary Revisions, Payroll Math & PDF Slip, Partial/Full Salary Payments + Expense Ledger Sync, Private Docs, Dashboard Summary, RBAC & Forced RLS', async () => {
    const ownerA = await registerOwner('phase11.owner.a@roomorah.in', 'Guindy Nest PG');
    const ownerB = await registerOwner('phase11.owner.b@roomorah.in', 'Tambaram Stay PG');
    const managerA = await registerOrgMemberWithRole(
      ownerA,
      'phase11.pm@roomorah.in',
      'PROPERTY_MANAGER',
    );
    const wardenA = await registerOrgMemberWithRole(ownerA, 'phase11.warden@roomorah.in', 'WARDEN');
    const tenantA = await registerOrgMemberWithRole(ownerA, 'phase11.tenant@roomorah.in', 'TENANT');

    // -------------------------------------------------------------------------
    // 1. Setup 2 properties in Org A for multi-property assignment & isolation
    // -------------------------------------------------------------------------
    const propARes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyName: 'Guindy Men Hostel A',
        propertyCode: 'GNY01',
        propertyType: 'pg_accommodation',
        contactPerson: 'Arjun',
        contactPhone: '+919840011001',
        addressLine1: '10 Anna Salai',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600032',
        accommodationType: 'male',
      },
    });
    expect(propARes.statusCode).toBe(201);
    const propAId = propARes.json().data.property.id as string;

    const propBRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyName: 'Adyar Women PG B',
        propertyCode: 'ADY02',
        propertyType: 'pg_accommodation',
        contactPerson: 'Priya',
        contactPhone: '+919840011002',
        addressLine1: '42 LB Road',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600020',
        accommodationType: 'female',
      },
    });
    expect(propBRes.statusCode).toBe(201);
    const propBId = propBRes.json().data.property.id as string;

    // -------------------------------------------------------------------------
    // 2. Staff Designations (seeded + custom)
    // -------------------------------------------------------------------------
    const rolesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/staff/roles',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(rolesRes.statusCode).toBe(200);
    const seededRoles = rolesRes.json().data.roles as Array<{
      id: string;
      roleKey: string;
      displayName: string;
      isSystemRole: boolean;
    }>;
    expect(seededRoles.length).toBeGreaterThanOrEqual(5);
    const cookRole = seededRoles.find((r) => r.roleKey === 'cook')!;
    const wardenRole = seededRoles.find((r) => r.roleKey === 'warden')!;
    expect(cookRole).toBeDefined();
    expect(wardenRole).toBeDefined();

    const customRoleRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/roles',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        roleKey: 'electrician_tech',
        displayName: 'Electrical Technician',
        description: 'Handles inverter, DG and room electrical maintenance',
      },
    });
    expect(customRoleRes.statusCode).toBe(201);
    const customRoleId = customRoleRes.json().data.role.id as string;

    const dupCustomRoleRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/roles',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        roleKey: 'electrician_tech',
        displayName: 'Duplicate Tech',
      },
    });
    expect(dupCustomRoleRes.statusCode).toBe(409);

    const updateRoleRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/staff/roles/${customRoleId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { displayName: 'Senior Electrical Technician' },
    });
    expect(updateRoleRes.statusCode).toBe(200);
    expect(updateRoleRes.json().data.role.displayName).toBe('Senior Electrical Technician');

    // -------------------------------------------------------------------------
    // 3. Register Staff Members (Property A, Property B, and linked Warden user)
    // -------------------------------------------------------------------------
    // Staff 1 on Property A (Cook, initial salary INR 20,000.00 gross / INR 19,500.00 net)
    const staff1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Murugan Sundaram',
        phoneNumber: '+919840100101',
        email: 'murugan@guindypg.in',
        address: 'Saidapet, Chennai',
        emergencyContactName: 'Lakshmi Sundaram',
        emergencyContactPhone: '+919840100199',
        emergencyContactRelation: 'Spouse',
        joiningDate: '2026-01-10',
        employmentType: 'full_time',
        staffRoleId: cookRole.id,
        designation: 'Head Cook',
        propertyIds: [propAId],
        primaryPropertyId: propAId,
        bankDetails: {
          bankAccountName: 'Murugan Sundaram',
          bankAccountNumber: 'XXXXXX4321',
          ifscCode: 'IDIB000G001',
          upiId: 'murugan@okaxis',
        },
        initialSalary: {
          basicSalary: '18000.00',
          allowances: '2000.00',
          bonuses: '0.00',
          deductions: '500.00',
        },
      },
    });
    expect(staff1Res.statusCode).toBe(201);
    const staff1Id = staff1Res.json().data.staff.id as string;
    const staff1Code = staff1Res.json().data.staff.staffCode as string;
    expect(staff1Code).toMatch(/^STF-/);
    expect(staff1Res.json().data.staff.salaryStructure.netMonthlySalary).toBe('19500.00');
    expect(staff1Res.json().data.staff.bankDetails.bankAccountName).toBe('Murugan Sundaram');

    // Staff 2 on Property B only (Security)
    const staff2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Ramesh Babu',
        phoneNumber: '+919840100202',
        joiningDate: '2026-02-01',
        employmentType: 'full_time',
        designation: 'Night Security',
        propertyIds: [propBId],
        primaryPropertyId: propBId,
      },
    });
    expect(staff2Res.statusCode).toBe(201);
    const staff2Id = staff2Res.json().data.staff.id as string;

    // Warden staff record linked to wardenA.userId and assigned ONLY to Property A
    const wardenStaffRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        userId: wardenA.userId,
        fullName: 'Senthil Warden',
        phoneNumber: '+919840100303',
        joiningDate: '2026-01-05',
        employmentType: 'full_time',
        staffRoleId: wardenRole.id,
        designation: 'Property Warden',
        propertyIds: [propAId],
        primaryPropertyId: propAId,
      },
    });
    expect(wardenStaffRes.statusCode).toBe(201);

    // -------------------------------------------------------------------------
    // 4. Photo upload + Multi-property isolation + RBAC masking checks
    // -------------------------------------------------------------------------
    const invalidPhoto = buildMultipartBody(
      'file',
      'evil.txt',
      'image/png',
      Buffer.from('not-a-png-header', 'utf8'),
    );
    const badPhotoRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/photo`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': invalidPhoto.contentType,
      },
      payload: invalidPhoto.payload,
    });
    expect(badPhotoRes.statusCode).toBe(400);

    const goodPhoto = buildMultipartBody('file', 'murugan.png', 'image/png', VALID_TINY_PNG);
    const upPhotoRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/photo`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': goodPhoto.contentType,
      },
      payload: goodPhoto.payload,
    });
    expect(upPhotoRes.statusCode).toBe(200);
    expect(upPhotoRes.json().data.staff.hasPhoto).toBe(true);

    const dlPhotoRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff1Id}/photo`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(dlPhotoRes.statusCode).toBe(200);
    expect(dlPhotoRes.headers['cache-control']).toBe('private, no-store');

    // Warden can view Staff 1 (Property A) with bank & salary masked
    const wardenViewStaff1 = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff1Id}`,
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenViewStaff1.statusCode).toBe(200);
    expect(wardenViewStaff1.json().data.staff.bankDetails).toBeNull();
    expect(wardenViewStaff1.json().data.staff.salaryStructure).toBeNull();
    expect(wardenViewStaff1.json().data.staff.payrolls).toEqual([]);

    // Warden CANNOT view Staff 2 (Property B) -> 403 cross-property block
    const wardenViewStaff2 = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff2Id}`,
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenViewStaff2.statusCode).toBe(403);

    // Warden CANNOT filter list by Property B -> 403
    const wardenFilterPropB = await app.inject({
      method: 'GET',
      url: `/api/v1/staff?propertyId=${propBId}`,
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenFilterPropB.statusCode).toBe(403);

    // Tenant CANNOT access staff API -> 403
    const tenantBlockedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${tenantA.token}` },
    });
    expect(tenantBlockedRes.statusCode).toBe(403);

    // Owner B (Org B) CANNOT view Org A staff -> 404
    const crossOrgStaffRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff1Id}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(crossOrgStaffRes.statusCode).toBe(404);

    // Status update & reactivation lifecycle
    const pauseStatusRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/staff/${staff2Id}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { employmentStatus: 'on_leave', reason: 'Annual hometown visit' },
    });
    expect(pauseStatusRes.statusCode).toBe(200);
    expect(pauseStatusRes.json().data.staff.employmentStatus).toBe('on_leave');

    const activateRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/staff/${staff2Id}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { employmentStatus: 'active', reason: 'Returned to duty' },
    });
    expect(activateRes.statusCode).toBe(200);
    expect(activateRes.json().data.staff.employmentStatus).toBe('active');

    // -------------------------------------------------------------------------
    // 5. Attendance Management (duplicate prevention + property-scope check + report)
    // -------------------------------------------------------------------------
    const todayIso = getIstTodayIso();
    const attPresentRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        attendanceDate: todayIso,
        status: 'present',
        checkInAt: `${todayIso}T06:00:00.000Z`,
        checkOutAt: `${todayIso}T14:30:00.000Z`,
        notes: 'Morning kitchen duty completed',
      },
    });
    expect(attPresentRes.statusCode).toBe(201);
    expect(attPresentRes.json().data.attendance.workMinutes).toBe(510);

    // Duplicate attendance on same staff & date -> 409
    const dupAttRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        attendanceDate: todayIso,
        status: 'late',
      },
    });
    expect(dupAttRes.statusCode).toBe(409);

    // Warden marking attendance for Property B staff -> 403
    const crossPropAttRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        staffId: staff2Id,
        propertyId: propBId,
        attendanceDate: todayIso,
        status: 'absent',
      },
    });
    expect(crossPropAttRes.statusCode).toBe(403);

    // Add test-month attendance for payroll calculation in 2026-11 (30-day month):
    // 2026-11-05 absent (1 day), 2026-11-06 half_day (0.5 day), 2026-11-07 present (0 deduction)
    const novAbsent = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        attendanceDate: '2026-11-05',
        status: 'absent',
      },
    });
    expect(novAbsent.statusCode).toBe(201);

    const novHalf = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        attendanceDate: '2026-11-06',
        status: 'half_day',
      },
    });
    expect(novHalf.statusCode).toBe(201);

    const novPresent = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        attendanceDate: '2026-11-07',
        status: 'present',
      },
    });
    expect(novPresent.statusCode).toBe(201);

    const attReportRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/attendance?staffId=${staff1Id}&fromDate=2026-11-01&toDate=2026-11-30`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(attReportRes.statusCode).toBe(200);
    expect(attReportRes.json().data).toMatchObject({
      totalRecords: 3,
      presentCount: 1,
      halfDayCount: 1,
      absentCount: 1,
    });

    // -------------------------------------------------------------------------
    // 6. Shift Management & Overlap Conflict Prevention (Service + DB Trigger)
    // -------------------------------------------------------------------------
    const morningShiftRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/shifts',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId: propAId,
        shiftName: 'Morning Kitchen Shift',
        shiftType: 'morning',
        startTime: '06:00',
        endTime: '14:00',
      },
    });
    expect(morningShiftRes.statusCode).toBe(201);
    const morningShiftId = morningShiftRes.json().data.shift.id as string;

    const overlapDayShiftRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/shifts',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId: propAId,
        shiftName: 'Midday Overlap Shift',
        shiftType: 'custom',
        startTime: '10:00',
        endTime: '18:00',
      },
    });
    expect(overlapDayShiftRes.statusCode).toBe(201);
    const overlapDayShiftId = overlapDayShiftRes.json().data.shift.id as string;

    const assign1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/shifts/assignments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        shiftId: morningShiftId,
        propertyId: propAId,
        effectiveFrom: '2026-11-01',
      },
    });
    expect(assign1Res.statusCode).toBe(201);

    // Overlapping time & date window assignment rejected with 409
    const overlapAssignRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/shifts/assignments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        shiftId: overlapDayShiftId,
        propertyId: propAId,
        effectiveFrom: '2026-12-01',
        effectiveTo: '2027-01-15',
      },
    });
    expect(overlapAssignRes.statusCode).toBe(409);

    // Verify DB trigger app.enforce_staff_shift_no_overlap() rejects direct overlapping insert too
    await expect(
      withTenantContext(
        prisma,
        'roomorah_app',
        { userId: ownerA.userId, organizationId: ownerA.orgId },
        async (tx) => {
          await tx.staffShiftAssignment.create({
            data: {
              organizationId: ownerA.orgId,
              staffId: staff1Id,
              shiftId: overlapDayShiftId,
              propertyId: propAId,
              effectiveFrom: new Date('2026-11-15T00:00:00.000Z'),
              effectiveTo: new Date('2026-11-20T00:00:00.000Z'),
              isActive: true,
              assignedByUserId: ownerA.userId,
            },
          });
        },
      ),
    ).rejects.toThrow();

    // -------------------------------------------------------------------------
    // 7. Leave Management & Balance Deduction
    // -------------------------------------------------------------------------
    const leaveCasualRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/leaves',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        leaveType: 'casual',
        startDate: '2026-11-10',
        endDate: '2026-11-11',
        reason: 'Family function out of town',
      },
    });
    expect(leaveCasualRes.statusCode).toBe(201);
    const casualReqId = leaveCasualRes.json().data.request.id as string;
    expect(leaveCasualRes.json().data.request.totalDays).toBe('2.0');

    // Approve casual leave (Manager has staff.leave.approve)
    const approveCasualRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/leaves/${casualReqId}/review`,
      headers: { authorization: `Bearer ${managerA.token}` },
      payload: { decision: 'approved', comments: 'Approved by property manager' },
    });
    expect(approveCasualRes.statusCode).toBe(200);
    expect(approveCasualRes.json().data.request.status).toBe('approved');

    // Re-reviewing already-approved request fails -> 409
    const reReviewRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/leaves/${casualReqId}/review`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { decision: 'rejected' },
    });
    expect(reReviewRes.statusCode).toBe(409);

    // Verify casual leave balance deducted from 12.0 -> 10.0 remaining
    const leavesListRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/leaves?staffId=${staff1Id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(leavesListRes.statusCode).toBe(200);
    const casualBal = (
      leavesListRes.json().data.balances as Array<{
        leaveYear: number;
        leaveType: string;
        usedDays: string;
        remainingDays: string;
      }>
    ).find((b) => b.leaveYear === 2026 && b.leaveType === 'casual');
    expect(casualBal).toMatchObject({ usedDays: '2.0', remainingDays: '10.0' });

    // Excessive sick leave (> 8.0 days) blocked upfront -> 409
    const excessiveSickRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/leaves',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        leaveType: 'sick',
        startDate: '2026-12-01',
        endDate: '2026-12-12',
        reason: 'Extended recovery',
      },
    });
    expect(excessiveSickRes.statusCode).toBe(409);

    // Pending leave request for dashboard count + 1-day approved unpaid leave in 2026-11 (2026-11-20)
    const unpaidLeaveRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/leaves',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propAId,
        leaveType: 'unpaid',
        startDate: '2026-11-20',
        endDate: '2026-11-20',
        reason: 'Personal unpaid day off',
      },
    });
    expect(unpaidLeaveRes.statusCode).toBe(201);
    const approveUnpaidRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/leaves/${unpaidLeaveRes.json().data.request.id}/review`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { decision: 'approved' },
    });
    expect(approveUnpaidRes.statusCode).toBe(200);

    // Leave 1 pending leave on Staff 2 for Dashboard pendingLeaveRequests
    const pendingLeaveStaff2 = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/leaves',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff2Id,
        propertyId: propBId,
        leaveType: 'emergency',
        startDate: '2026-12-20',
        endDate: '2026-12-20',
        reason: 'Urgent family errand',
      },
    });
    expect(pendingLeaveStaff2.statusCode).toBe(201);

    // -------------------------------------------------------------------------
    // 8. Salary Revision History + Monthly Payroll Computation & PDF Salary Slip
    // -------------------------------------------------------------------------
    const revRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/staff/salary-structures',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        basicSalary: '20000.00',
        allowances: '2000.00',
        bonuses: '1000.00',
        deductions: '500.00',
        effectiveFrom: '2026-11-01',
        revisionReason: 'Festival season increment + kitchen bonus',
      },
    });
    expect(revRes.statusCode).toBe(200);
    expect(revRes.json().data.structure.netMonthlySalary).toBe('22500.00');

    // Warden CANNOT access salary structures or payroll -> 403
    const wardenSalaryBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/staff/salary-structures',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenSalaryBlocked.statusCode).toBe(403);

    // Generate 2026-11 payroll for Staff 1:
    // 30 days in 2026-11. Gross = 23000.00 (2300000 paise). Fixed deduction = 500.00.
    // Daily rate = round(2300000 / 30) = 76667 paise. Unpaid = 2.5 units -> round(2.5 * 76667) = 191668 paise (1916.68).
    // Net payable = 23000.00 - 500.00 - 1916.68 = 20583.32!
    const genPayrollRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/payroll/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        payrollPeriodKey: '2026-11',
        staffId: staff1Id,
      },
    });
    expect(genPayrollRes.statusCode).toBe(201);
    expect(genPayrollRes.json().data.generatedCount).toBe(1);
    const payroll1 = genPayrollRes.json().data.payrolls[0];
    expect(payroll1.grossEarnings).toBe('23000.00');
    expect(payroll1.otherDeductions).toBe('500.00');
    expect(payroll1.attendanceDeduction).toBe('1916.68');
    expect(payroll1.netPayable).toBe('20583.32');
    expect(payroll1.balanceDue).toBe('20583.32');
    expect(payroll1.status).toBe('draft');

    // Re-running generation for specific staffId returns 409; bulk generation skips already-generated
    const dupSingleGenRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/payroll/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        payrollPeriodKey: '2026-11',
        staffId: staff1Id,
      },
    });
    expect(dupSingleGenRes.statusCode).toBe(409);

    const dupBulkGenRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/payroll/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        payrollPeriodKey: '2026-11',
      },
    });
    expect(dupBulkGenRes.statusCode).toBe(201);
    expect(dupBulkGenRes.json().data.generatedCount).toBe(0);
    expect(dupBulkGenRes.json().data.skippedCount).toBeGreaterThanOrEqual(1);

    // Updating salary AFTER payroll generation must preserve historical payroll amounts
    const postPayrollRev = await app.inject({
      method: 'PUT',
      url: '/api/v1/staff/salary-structures',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        basicSalary: '25000.00',
        allowances: '3000.00',
        bonuses: '1000.00',
        deductions: '500.00',
        effectiveFrom: '2026-12-01',
        revisionReason: 'December appraisal',
      },
    });
    expect(postPayrollRev.statusCode).toBe(200);

    // Draft payroll cannot accept payments -> 409
    const draftPayFailRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/payroll/${payroll1.id}/payments`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '5000.00',
        paymentMethod: 'upi',
        paymentDate: '2026-12-02',
      },
    });
    expect(draftPayFailRes.statusCode).toBe(409);

    // Approve payroll -> status approved
    const approvePayrollRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/payroll/${payroll1.id}/approve`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(approvePayrollRes.statusCode).toBe(200);
    expect(approvePayrollRes.json().data.payroll.status).toBe('approved');
    expect(approvePayrollRes.json().data.payroll.netPayable).toBe('20583.32');

    // Download PDF salary slip
    const slipRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/payroll/${payroll1.id}/slip`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(slipRes.statusCode).toBe(200);
    expect(slipRes.headers['content-type']).toBe('application/pdf');
    expect(slipRes.headers['cache-control']).toBe('private, no-store');
    expect(slipRes.payload.startsWith('%PDF-1.4')).toBe(true);
    expect(slipRes.payload).toContain(staff1Code);

    // -------------------------------------------------------------------------
    // 9. Partial & Full Salary Payments + Overpayment Protection + Expense Sync
    // -------------------------------------------------------------------------
    const partPayRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/payroll/${payroll1.id}/payments`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '10000.00',
        paymentMethod: 'bank_transfer',
        paymentDate: '2026-12-03',
        transactionReference: 'NEFT-20261203-001',
        notes: 'First salary installment',
        linkToExpenseLedger: true,
      },
    });
    expect(partPayRes.statusCode).toBe(201);
    expect(partPayRes.json().data.payroll.status).toBe('partially_paid');
    expect(partPayRes.json().data.payroll.paidAmount).toBe('10000.00');
    expect(partPayRes.json().data.payroll.balanceDue).toBe('10583.32');
    expect(partPayRes.json().data.payment.expenseId).toBeTruthy();

    // Verify synced Phase 10 Expense record exists
    const linkedExp = await prisma.expense.findUnique({
      where: { id: partPayRes.json().data.payment.expenseId },
    });
    expect(linkedExp).not.toBeNull();
    expect(linkedExp!.expenseType).toBe('salary');
    expect(linkedExp!.status).toBe('paid');
    expect(linkedExp!.amount.toFixed(2)).toBe('10000.00');

    // Overpayment exceeding remaining 10583.33 rejected -> 409
    const overPayRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/payroll/${payroll1.id}/payments`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '12000.00',
        paymentMethod: 'upi',
        paymentDate: '2026-12-04',
      },
    });
    expect(overPayRes.statusCode).toBe(409);

    // Final settlement brings balanceDue to 0.00 & status to paid
    const finalPayRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/payroll/${payroll1.id}/payments`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '10583.32',
        paymentMethod: 'upi',
        paymentDate: '2026-12-05',
        transactionReference: 'UPI-20261205-FINAL',
        linkToExpenseLedger: true,
      },
    });
    expect(finalPayRes.statusCode).toBe(201);
    expect(finalPayRes.json().data.payroll.status).toBe('paid');
    expect(finalPayRes.json().data.payroll.paidAmount).toBe('20583.32');
    expect(finalPayRes.json().data.payroll.balanceDue).toBe('0.00');

    const salPayListRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/salary-payments?staffId=${staff1Id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(salPayListRes.statusCode).toBe(200);
    expect(salPayListRes.json().data.payments).toHaveLength(2);

    // -------------------------------------------------------------------------
    // 10. Private Documents, Signed URL Security & Performance Notes
    // -------------------------------------------------------------------------
    const badDoc = buildMultipartBody(
      'file',
      'fake.pdf',
      'application/pdf',
      Buffer.from('MZ-not-a-pdf', 'utf8'),
      { documentType: 'identity', title: 'Invalid File' },
    );
    const badDocRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/documents`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': badDoc.contentType,
      },
      payload: badDoc.payload,
    });
    expect(badDocRes.statusCode).toBe(400);

    const goodDoc = buildMultipartBody('file', 'aadhaar.pdf', 'application/pdf', VALID_PDF_BYTES, {
      documentType: 'identity',
      title: 'Aadhaar Card Masked Copy',
      documentNumberMasked: 'XXXX-XXXX-4512',
    });
    const upDocRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/documents`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': goodDoc.contentType,
      },
      payload: goodDoc.payload,
    });
    expect(upDocRes.statusCode).toBe(201);
    const docId = upDocRes.json().data.document.id as string;

    // Unauthenticated download without token must fail -> 401
    const unauthDlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff1Id}/documents/${docId}/download`,
    });
    expect(unauthDlRes.statusCode).toBe(401);

    // Tampered signed token fails -> 401
    const tamperedDlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff1Id}/documents/${docId}/download?token=tampered.token.value`,
    });
    expect(tamperedDlRes.statusCode).toBe(401);

    // Signed URL succeeds with Cache-Control: private, no-store
    const signRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/documents/${docId}/signed-url`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(signRes.statusCode).toBe(200);
    const signedUrlObj = new URL(signRes.json().data.signedUrl as string);
    const signedDlRes = await app.inject({
      method: 'GET',
      url: `${signedUrlObj.pathname}${signedUrlObj.search}`,
    });
    expect(signedDlRes.statusCode).toBe(200);
    expect(signedDlRes.headers['cache-control']).toBe('private, no-store');

    const noteRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/notes`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        noteType: 'commendation',
        rating: 5,
        noteContent: 'Maintains hygienic kitchen standards and zero waste.',
      },
    });
    expect(noteRes.statusCode).toBe(201);

    // Verify detail profile contains 2 salary revisions, performance note, document, activity logs
    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/staff/${staff1Id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(detailRes.statusCode).toBe(200);
    const staffDetail = detailRes.json().data.staff;
    expect(staffDetail.salaryRevisions.length).toBeGreaterThanOrEqual(2);
    expect(staffDetail.performanceNotes).toHaveLength(1);
    expect(staffDetail.documents).toHaveLength(1);
    expect(staffDetail.activityLogs.length).toBeGreaterThanOrEqual(5);

    // Archive document hides it from active documents
    const archDocRes = await app.inject({
      method: 'POST',
      url: `/api/v1/staff/${staff1Id}/documents/${docId}/archive`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(archDocRes.statusCode).toBe(200);

    // -------------------------------------------------------------------------
    // 11. Owner Dashboard Integration & Standalone Staff Dashboard
    // -------------------------------------------------------------------------
    const staffDashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/staff/dashboard',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(staffDashRes.statusCode).toBe(200);
    expect(staffDashRes.json().data.summary).toMatchObject({
      totalEmployees: 3,
      activeEmployees: 3,
      presentTodayCount: 1,
      pendingLeaveRequestsCount: 1,
      upcomingShiftsCount: 1,
    });

    const ownerDashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(ownerDashRes.statusCode).toBe(200);
    expect(ownerDashRes.json().data.staffSummary).toMatchObject({
      totalEmployees: 3,
      activeEmployees: 3,
      pendingLeaveRequestsCount: 1,
    });

    // -------------------------------------------------------------------------
    // 12. PostgreSQL Forced RLS Verification under roomorah_app across all 16 tables
    // -------------------------------------------------------------------------
    await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => {
        const counts = await Promise.all([
          tx.staffRole.count({ where: { organizationId: ownerA.orgId } }),
          tx.staff.count(),
          tx.staffPropertyAssignment.count(),
          tx.staffAttendance.count(),
          tx.staffShift.count(),
          tx.staffShiftAssignment.count(),
          tx.staffLeaveBalance.count(),
          tx.staffLeaveRequest.count(),
          tx.staffSalaryStructure.count(),
          tx.staffSalaryRevision.count(),
          tx.staffPayroll.count(),
          tx.staffPayrollItem.count(),
          tx.staffSalaryPayment.count(),
          tx.staffDocument.count(),
          tx.staffPerformanceNote.count(),
          tx.staffActivityLog.count(),
        ]);
        expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        // System roles (organization_id IS NULL) remain readable to authenticated orgs
        const sysRoleCount = await tx.staffRole.count({ where: { organizationId: null } });
        expect(sysRoleCount).toBe(5);
      },
    );
  }, 60_000);
});
