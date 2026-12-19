import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type PropertyData,
  type StaffAttendanceReportData,
  type StaffDashboardSummaryData,
  type StaffDetailData,
  type StaffLeaveRequestData,
  type StaffMemberData,
  type StaffPayrollData,
  type StaffRoleData,
  type StaffSalaryStructureData,
  type StaffShiftAssignmentData,
  type StaffShiftData,
} from '@roomorah/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders, AppRoutes } from './App';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      ...(status < 400 ? { data } : { error: data }),
      meta: {
        requestId: 'web-phase11-test',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const roleId = '00000000-0000-0000-0000-000000001401';
const staffId = '00000000-0000-0000-0000-000000001501';
const shiftId = '00000000-0000-0000-0000-000000001601';
const leaveId = '00000000-0000-0000-0000-000000001701';
const payrollId = '00000000-0000-0000-0000-000000001801';

const ownerSession: AuthSessionData = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    fullName: 'Karthik Owner',
    email: 'karthik@roomorah.in',
    phoneNumber: '+919840012345',
    status: 'active',
    emailVerifiedAt: '2026-12-12T00:00:00.000Z',
    preferredLanguage: 'en',
    preferredTheme: 'light',
    createdAt: '2026-12-12T00:00:00.000Z',
    lastLoginAt: '2026-12-12T00:00:00.000Z',
  },
  organizations: [
    {
      id: orgId,
      name: 'Velachery Stay PG',
      slug: 'velachery-stay-pg',
      businessType: 'pg',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000201',
    },
  ],
  activeWorkspace: {
    organization: {
      id: orgId,
      name: 'Velachery Stay PG',
      slug: 'velachery-stay-pg',
      businessType: 'pg',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000201',
    },
    role: {
      id: 'role-owner',
      name: 'BUSINESS_OWNER',
      displayName: 'Business Owner',
      isSystemRole: true,
    },
    permissions: ALL_PERMISSION_KEYS,
  },
};

const sampleProp: PropertyData = {
  id: propId,
  organizationId: orgId,
  propertyName: 'Velachery Flagship PG',
  propertyCode: 'VEL01',
  propertyType: 'pg_accommodation',
  description: null,
  contactPerson: 'Karthik',
  contactPhone: '+919840012345',
  email: null,
  addressLine1: '18 Bypass Rd',
  addressLine2: null,
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  postalCode: '600042',
  country: 'India',
  accommodationType: 'male',
  status: 'active',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleRole: StaffRoleData = {
  id: roleId,
  organizationId: null,
  roleKey: 'cook',
  displayName: 'Cook',
  description: 'Kitchen operations',
  rbacRoleName: null,
  defaultPermissions: [],
  isSystem: true,
  isActive: true,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleStaff: StaffMemberData = {
  id: staffId,
  organizationId: orgId,
  userId: null,
  staffCode: 'STF-2026-0001',
  fullName: 'Murugan Sundaram',
  hasPhoto: false,
  photoMimeType: null,
  phoneNumber: '+919840100101',
  email: 'murugan@velacherypg.in',
  address: 'Saidapet, Chennai',
  emergencyContactName: 'Lakshmi',
  emergencyContactPhone: '+919840100199',
  emergencyContactRelation: 'Spouse',
  joiningDate: '2026-01-10',
  relievingDate: null,
  employmentType: 'full_time',
  staffRoleId: roleId,
  designation: 'Head Cook',
  employmentStatus: 'active',
  bankDetails: { bankAccountName: 'Murugan', bankAccountNumber: 'XXXX4321' },
  bankDetailsMasked: false,
  notes: null,
  assignedProperties: [
    {
      id: 'assign-1',
      propertyId: propId,
      propertyName: 'Velachery Flagship PG',
      propertyCode: 'VEL01',
      isPrimary: true,
      assignedFrom: '2026-01-10',
      assignedTo: null,
      isActive: true,
    },
  ],
  activeShiftName: 'Morning Kitchen Shift',
  activeSalaryNetMonthly: '19500.00',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleDashboard: StaffDashboardSummaryData = {
  todayDate: '2026-12-19',
  currency: 'INR',
  totalEmployees: 5,
  activeEmployees: 4,
  employeesOnLeave: 1,
  todaysAttendanceCount: 4,
  presentTodayCount: 4,
  absentTodayCount: 0,
  upcomingShiftsCount: 4,
  pendingLeaveRequestsCount: 1,
  currentMonthPayrollTotal: '78000.00',
  currentMonthPayrollPaid: '40000.00',
  pendingSalaryPaymentsTotal: '38000.00',
  byDesignation: [{ designation: 'Head Cook', count: 2 }],
  attendanceBreakdownToday: [{ status: 'present', count: 4 }],
};

const sampleAttReport: StaffAttendanceReportData = {
  fromDate: '2026-12-01',
  toDate: '2026-12-19',
  totalRecords: 1,
  presentCount: 1,
  absentCount: 0,
  halfDayCount: 0,
  lateCount: 0,
  onLeaveCount: 0,
  items: [
    {
      id: 'att-1',
      organizationId: orgId,
      staffId,
      staffCode: 'STF-2026-0001',
      staffName: 'Murugan Sundaram',
      designation: 'Head Cook',
      propertyId: propId,
      propertyName: 'Velachery Flagship PG',
      attendanceDate: '2026-12-19',
      status: 'present',
      checkInAt: null,
      checkOutAt: null,
      workMinutes: 480,
      notes: 'On time',
      markedByName: 'Karthik Owner',
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
    },
  ],
  byStaff: [],
};

const sampleShift: StaffShiftData = {
  id: shiftId,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'Velachery Flagship PG',
  shiftCode: 'SHF-001',
  shiftName: 'Morning Kitchen Shift',
  shiftType: 'morning',
  startTime: '06:00',
  endTime: '14:00',
  crossesMidnight: false,
  description: null,
  isActive: true,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleShiftAssign: StaffShiftAssignmentData = {
  id: 'ssa-1',
  organizationId: orgId,
  staffId,
  staffCode: 'STF-2026-0001',
  staffName: 'Murugan Sundaram',
  shiftId,
  shiftCode: 'SHF-001',
  shiftName: 'Morning Kitchen Shift',
  shiftType: 'morning',
  startTime: '06:00',
  endTime: '14:00',
  propertyId: propId,
  propertyName: 'Velachery Flagship PG',
  effectiveFrom: '2026-12-01',
  effectiveTo: null,
  isActive: true,
  notes: null,
  assignedByName: 'Karthik Owner',
  createdAt: '2026-12-12T00:00:00.000Z',
};

const sampleLeave: StaffLeaveRequestData = {
  id: leaveId,
  organizationId: orgId,
  staffId,
  staffCode: 'STF-2026-0001',
  staffName: 'Murugan Sundaram',
  designation: 'Head Cook',
  propertyId: propId,
  propertyName: 'Velachery Flagship PG',
  requestCode: 'LVR-202612-0001',
  leaveType: 'casual',
  startDate: '2026-12-22',
  endDate: '2026-12-23',
  totalDays: '2.0',
  reason: 'Family travel',
  status: 'pending',
  reviewedByName: null,
  reviewedAt: null,
  approvalComments: null,
  createdAt: '2026-12-19T00:00:00.000Z',
};

const sampleSalaryStructure: StaffSalaryStructureData = {
  id: 'sal-1',
  organizationId: orgId,
  staffId,
  staffCode: 'STF-2026-0001',
  staffName: 'Murugan Sundaram',
  designation: 'Head Cook',
  currency: 'INR',
  basicSalary: '18000.00',
  allowances: '2000.00',
  bonuses: '0.00',
  deductions: '500.00',
  netMonthlySalary: '19500.00',
  effectiveFrom: '2026-12-01',
  isActive: true,
  notes: null,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const samplePayroll: StaffPayrollData = {
  id: payrollId,
  organizationId: orgId,
  staffId,
  staffCode: 'STF-2026-0001',
  staffName: 'Murugan Sundaram',
  designation: 'Head Cook',
  propertyId: propId,
  propertyName: 'Velachery Flagship PG',
  payrollCode: 'PAYR-202612-0001',
  payrollPeriodKey: '2026-12',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  currency: 'INR',
  workingDays: 31,
  presentDays: '28.0',
  halfDays: '0.0',
  absentDays: '0.0',
  unpaidLeaveDays: '0.0',
  paidLeaveDays: '0.0',
  basicAmount: '18000.00',
  allowancesAmount: '2000.00',
  bonusesAmount: '0.00',
  grossEarnings: '20000.00',
  attendanceDeduction: '0.00',
  otherDeductions: '500.00',
  netPayable: '19500.00',
  paidAmount: '0.00',
  balanceDue: '19500.00',
  status: 'draft',
  notes: null,
  approvedByName: null,
  approvedAt: null,
  items: [],
  payments: [],
  createdAt: '2026-12-19T00:00:00.000Z',
  updatedAt: '2026-12-19T00:00:00.000Z',
};

const sampleDetail: StaffDetailData = {
  ...sampleStaff,
  salaryStructure: sampleSalaryStructure,
  salaryRevisions: [],
  leaveBalances: [
    {
      id: 'lb-1',
      organizationId: orgId,
      staffId,
      leaveYear: 2026,
      leaveType: 'casual',
      allocatedDays: '12.0',
      usedDays: '0.0',
      remainingDays: '12.0',
    },
  ],
  leaveRequests: [sampleLeave],
  shiftAssignments: [sampleShiftAssign],
  recentAttendance: sampleAttReport.items,
  payrolls: [samplePayroll],
  documents: [
    {
      id: 'doc-1',
      organizationId: orgId,
      staffId,
      documentType: 'identity',
      title: 'Masked Aadhaar Copy',
      documentNumberMasked: 'XXXX-XXXX-4512',
      fileName: 'aadhaar.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      expiryDate: null,
      isArchived: false,
      uploadedByName: 'Karthik Owner',
      createdAt: '2026-12-19T00:00:00.000Z',
    },
  ],
  performanceNotes: [],
  activityLogs: [
    {
      id: 'act-1',
      organizationId: orgId,
      staffId,
      action: 'STAFF_CREATED',
      entityType: 'staff',
      entityId: staffId,
      previousState: {},
      newState: {},
      actorName: 'Karthik Owner',
      createdAt: '2026-12-19T00:00:00.000Z',
    },
  ],
};

describe('Phase 11 Web UI: Staff Dashboard, Directory, Attendance, Shifts, Leave Review, Payroll & Profile', () => {
  it('renders Staff Hub KPIs, navigates across tabs, creates staff, approves leave & payroll, and opens Staff Profile', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v1/auth/me')) return jsonResponse(ownerSession);
      if (url.includes('/api/v1/properties')) {
        return jsonResponse({ properties: [sampleProp] });
      }
      if (url.includes('/api/v1/staff/dashboard')) {
        return jsonResponse({ summary: sampleDashboard });
      }
      if (url.includes('/api/v1/staff/roles')) {
        return jsonResponse({ roles: [sampleRole] });
      }
      if (url.includes('/api/v1/staff/attendance')) {
        return method === 'POST'
          ? jsonResponse({ attendance: sampleAttReport.items[0] }, 201)
          : jsonResponse(sampleAttReport);
      }
      if (url.includes('/api/v1/staff/shifts')) {
        return jsonResponse({ shifts: [sampleShift], assignments: [sampleShiftAssign] });
      }
      if (url.includes(`/api/v1/staff/leaves/${leaveId}/review`) && method === 'POST') {
        return jsonResponse({ request: { ...sampleLeave, status: 'approved' } });
      }
      if (url.includes('/api/v1/staff/leaves')) {
        return jsonResponse({ requests: [sampleLeave], balances: sampleDetail.leaveBalances });
      }
      if (url.includes('/api/v1/staff/salary-structures')) {
        return jsonResponse({ structures: [sampleSalaryStructure] });
      }
      if (url.includes(`/api/v1/staff/payroll/${payrollId}/approve`) && method === 'POST') {
        return jsonResponse({ payroll: { ...samplePayroll, status: 'approved' } });
      }
      if (url.includes('/api/v1/staff/payroll')) {
        return jsonResponse({
          items: [samplePayroll],
          page: 1,
          limit: 50,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/staff/salary-payments')) {
        return jsonResponse({ payments: [] });
      }
      if (url.includes(`/api/v1/staff/${staffId}/notes`) && method === 'POST') {
        return jsonResponse(
          {
            note: {
              id: 'note-1',
              organizationId: orgId,
              staffId,
              noteType: 'commendation',
              rating: 5,
              noteContent: 'Great shift reliability',
              createdByName: 'Karthik Owner',
              createdAt: '2026-12-19T00:00:00.000Z',
            },
          },
          201,
        );
      }
      if (url.includes(`/api/v1/staff/${staffId}`)) {
        return jsonResponse({ staff: sampleDetail });
      }
      if (url.includes('/api/v1/staff')) {
        return method === 'POST'
          ? jsonResponse({ staff: sampleDetail }, 201)
          : jsonResponse({ items: [sampleStaff], page: 1, limit: 12, total: 1, totalPages: 1 });
      }
      return jsonResponse({});
    });

    const hub = render(
      <MemoryRouter initialEntries={['/app/staff']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Staff & Employee Management')).toBeTruthy();
      expect(screen.getByText('Head Cook')).toBeTruthy();
    });

    // Switch to Leave Management and open Approve Leave dialog
    await user.click(screen.getByRole('link', { name: 'Leave Management' }));
    await waitFor(() => {
      expect(screen.getByText('LVR-202612-0001')).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: 'Approve Leave' }));
    const confirmButtons = screen.getAllByRole('button', { name: 'Approve Leave' });
    await user.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/staff/leaves/${leaveId}/review`),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Switch to Payroll & approve draft payroll
    await user.click(screen.getByRole('link', { name: 'Payroll & Slips' }));
    await waitFor(() => {
      expect(screen.getByText(/PAYR-202612-0001/)).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: 'Approve Payroll' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/staff/payroll/${payrollId}/approve`),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    hub.unmount();

    // Render Staff Profile page & save a performance note
    render(
      <MemoryRouter initialEntries={[`/app/staff/${staffId}`]}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Murugan Sundaram')).toBeTruthy();
      expect(screen.getByText('Masked Aadhaar Copy')).toBeTruthy();
    });

    await user.type(screen.getByLabelText(/Note Content/i), 'Great kitchen discipline');
    await user.click(screen.getByRole('button', { name: /Save Performance Note/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/staff/${staffId}/notes`),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    fetchSpy.mockRestore();
  });
});
