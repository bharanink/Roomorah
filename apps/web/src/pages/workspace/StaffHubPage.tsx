import type {
  PaymentMethod,
  PropertyData,
  StaffAttendanceData,
  StaffAttendanceReportData,
  StaffAttendanceStatus,
  StaffDashboardSummaryData,
  StaffDocumentData,
  StaffDocumentType,
  StaffEmploymentStatus,
  StaffEmploymentType,
  StaffLeaveBalanceData,
  StaffLeaveRequestData,
  StaffLeaveStatus,
  StaffLeaveType,
  StaffMemberData,
  StaffPayrollData,
  StaffPayrollStatus,
  StaffRoleData,
  StaffSalaryPaymentData,
  StaffSalaryStructureData,
  StaffShiftAssignmentData,
  StaffShiftData,
  StaffShiftType,
} from '@roomorah/shared-types';
import {
  Award,
  BarChart3,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  IndianRupee,
  LayoutGrid,
  List,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export type StaffHubTab =
  | 'dashboard'
  | 'directory'
  | 'attendance'
  | 'shifts'
  | 'leaves'
  | 'salaryStructures'
  | 'payroll'
  | 'payments'
  | 'documents'
  | 'roles';

const STATUS_BADGE: Record<
  StaffEmploymentStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  active: 'success',
  on_leave: 'warning',
  inactive: 'neutral',
  terminated: 'error',
  archived: 'neutral',
};

const ATTENDANCE_BADGE: Record<
  StaffAttendanceStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  present: 'success',
  absent: 'error',
  half_day: 'warning',
  late: 'brand',
  on_leave: 'info',
  holiday: 'neutral',
};

const LEAVE_BADGE: Record<
  StaffLeaveStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
  cancelled: 'neutral',
};

const PAYROLL_BADGE: Record<
  StaffPayrollStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  draft: 'neutral',
  approved: 'info',
  partially_paid: 'brand',
  paid: 'success',
  cancelled: 'error',
};

const EMPLOYMENT_TYPES: readonly StaffEmploymentType[] = [
  'full_time',
  'part_time',
  'contract',
  'intern',
];

const ATTENDANCE_STATUSES: readonly StaffAttendanceStatus[] = [
  'present',
  'absent',
  'half_day',
  'late',
  'on_leave',
  'holiday',
];

const SHIFT_TYPES: readonly StaffShiftType[] = ['morning', 'evening', 'night', 'custom'];
const LEAVE_TYPES: readonly StaffLeaveType[] = ['casual', 'sick', 'emergency', 'unpaid'];
const DOC_TYPES: readonly StaffDocumentType[] = ['identity', 'contract', 'certificate', 'other'];
const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'bank_transfer',
  'upi',
  'cash',
  'neft',
  'rtgs',
  'imps',
  'cheque',
  'other',
];

function todayIsoDate(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

function currentMonthKey(): string {
  return todayIsoDate().slice(0, 7);
}

function monthStartIso(): string {
  return `${currentMonthKey()}-01`;
}

export function StaffHubPage({ initialTab = 'dashboard' }: { initialTab?: StaffHubTab }) {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<StaffHubTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const canCreateStaff = hasPermission('staff.create') || hasPermission('staff.manage');
  const canMarkAttendance =
    hasPermission('staff.attendance.manage') || hasPermission('staff.manage');
  const canViewAttendance =
    hasPermission('staff.attendance.view') ||
    hasPermission('staff.view') ||
    hasPermission('staff.manage');
  const canViewShifts =
    hasPermission('staff.shifts.view') ||
    hasPermission('staff.view') ||
    hasPermission('staff.manage');
  const canManageShifts = hasPermission('staff.shifts.manage') || hasPermission('staff.manage');
  const canViewLeaves =
    hasPermission('staff.leave.view') ||
    hasPermission('staff.leave.request') ||
    hasPermission('staff.manage');
  const canRequestLeave = hasPermission('staff.leave.request') || hasPermission('staff.manage');
  const canApproveLeave = hasPermission('staff.leave.approve') || hasPermission('staff.manage');
  const canViewPayroll =
    hasPermission('staff.payroll.view') ||
    hasPermission('staff.payroll.manage') ||
    hasPermission('staff.manage');
  const canManagePayroll = hasPermission('staff.payroll.manage') || hasPermission('staff.manage');
  const canManageDocs = hasPermission('staff.documents.manage') || hasPermission('staff.manage');
  const canManageRoles = hasPermission('staff.roles.manage') || hasPermission('staff.manage');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [dashboard, setDashboard] = useState<StaffDashboardSummaryData | null>(null);
  const [roles, setRoles] = useState<readonly StaffRoleData[]>([]);

  // Directory state
  const [staffItems, setStaffItems] = useState<readonly StaffMemberData[]>([]);
  const [staffOptions, setStaffOptions] = useState<readonly StaffMemberData[]>([]);
  const [staffPage, setStaffPage] = useState(1);
  const [staffTotalPages, setStaffTotalPages] = useState(1);
  const [staffTotal, setStaffTotal] = useState(0);
  const [dirSearch, setDirSearch] = useState('');
  const [dirStatus, setDirStatus] = useState<StaffEmploymentStatus | ''>('');
  const [dirType, setDirType] = useState<StaffEmploymentType | ''>('');
  const [dirViewMode, setDirViewMode] = useState<'table' | 'cards'>('table');
  const [addStaffModalOpen, setAddStaffModalOpen] = useState(false);

  // Add Staff modal state
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffAddress, setNewStaffAddress] = useState('');
  const [newStaffJoiningDate, setNewStaffJoiningDate] = useState(todayIsoDate());
  const [newStaffEmploymentType, setNewStaffEmploymentType] =
    useState<StaffEmploymentType>('full_time');
  const [newStaffRoleId, setNewStaffRoleId] = useState('');
  const [newStaffDesignation, setNewStaffDesignation] = useState('');
  const [newStaffPropIds, setNewStaffPropIds] = useState<string[]>([]);
  const [newStaffPrimaryPropId, setNewStaffPrimaryPropId] = useState('');
  const [newStaffBasicSalary, setNewStaffBasicSalary] = useState('');
  const [newStaffAllowances, setNewStaffAllowances] = useState('0.00');
  const [newStaffBonuses, setNewStaffBonuses] = useState('0.00');
  const [newStaffDeductions, setNewStaffDeductions] = useState('0.00');
  const [newStaffEmergencyName, setNewStaffEmergencyName] = useState('');
  const [newStaffEmergencyPhone, setNewStaffEmergencyPhone] = useState('');
  const [newStaffBankName, setNewStaffBankName] = useState('');
  const [newStaffBankAcc, setNewStaffBankAcc] = useState('');
  const [newStaffIfsc, setNewStaffIfsc] = useState('');
  const [newStaffUpi, setNewStaffUpi] = useState('');

  // Roles form
  const [newRoleKey, setNewRoleKey] = useState('');
  const [newRoleDisplayName, setNewRoleDisplayName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');

  // Attendance state
  const [attFromDate, setAttFromDate] = useState(monthStartIso());
  const [attToDate, setAttToDate] = useState(todayIsoDate());
  const [attStaffFilter, setAttStaffFilter] = useState('');
  const [attReport, setAttReport] = useState<StaffAttendanceReportData | null>(null);
  const [attFormStaffId, setAttFormStaffId] = useState('');
  const [attFormDate, setAttFormDate] = useState(todayIsoDate());
  const [attFormStatus, setAttFormStatus] = useState<StaffAttendanceStatus>('present');
  const [attFormNotes, setAttFormNotes] = useState('');

  // Shifts state
  const [shifts, setShifts] = useState<readonly StaffShiftData[]>([]);
  const [shiftAssignments, setShiftAssignments] = useState<readonly StaffShiftAssignmentData[]>([]);
  const [shiftName, setShiftName] = useState('');
  const [shiftType, setShiftType] = useState<StaffShiftType>('morning');
  const [shiftStartTime, setShiftStartTime] = useState('08:00');
  const [shiftEndTime, setShiftEndTime] = useState('16:00');
  const [shiftCrossesMidnight, setShiftCrossesMidnight] = useState(false);
  const [assignShiftStaffId, setAssignShiftStaffId] = useState('');
  const [assignShiftId, setAssignShiftId] = useState('');
  const [assignShiftFrom, setAssignShiftFrom] = useState(todayIsoDate());
  const [assignShiftTo, setAssignShiftTo] = useState('');
  const [shiftConflictMsg, setShiftConflictMsg] = useState<string | null>(null);

  // Leave state
  const [leaveRequests, setLeaveRequests] = useState<readonly StaffLeaveRequestData[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<readonly StaffLeaveBalanceData[]>([]);
  const [leaveStaffId, setLeaveStaffId] = useState('');
  const [leaveType, setLeaveType] = useState<StaffLeaveType>('casual');
  const [leaveStart, setLeaveStart] = useState(todayIsoDate());
  const [leaveEnd, setLeaveEnd] = useState(todayIsoDate());
  const [leaveReason, setLeaveReason] = useState('');
  const [reviewingLeave, setReviewingLeave] = useState<StaffLeaveRequestData | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'rejected' | 'cancelled'>(
    'approved',
  );
  const [reviewComments, setReviewComments] = useState('');

  // Salary structures state
  const [salaryStructures, setSalaryStructures] = useState<readonly StaffSalaryStructureData[]>([]);
  const [salStaffId, setSalStaffId] = useState('');
  const [salBasic, setSalBasic] = useState('15000.00');
  const [salAllowances, setSalAllowances] = useState('2000.00');
  const [salBonuses, setSalBonuses] = useState('0.00');
  const [salDeductions, setSalDeductions] = useState('0.00');
  const [salEffectiveFrom, setSalEffectiveFrom] = useState(todayIsoDate());
  const [salRevisionReason, setSalRevisionReason] = useState('');

  // Payroll & Payments state
  const [payrollPeriodKey, setPayrollPeriodKey] = useState(currentMonthKey());
  const [payrollStaffFilter, setPayrollStaffFilter] = useState('');
  const [payrolls, setPayrolls] = useState<readonly StaffPayrollData[]>([]);
  const [salaryPayments, setSalaryPayments] = useState<readonly StaffSalaryPaymentData[]>([]);
  const [genPeriodKey, setGenPeriodKey] = useState(currentMonthKey());
  const [genStaffId, setGenStaffId] = useState('');
  const [payingPayroll, setPayingPayroll] = useState<StaffPayrollData | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payReference, setPayReference] = useState('');
  const [payLinkExpense, setPayLinkExpense] = useState(true);
  const [payNotes, setPayNotes] = useState('');

  // Documents vault quick manager
  const [docStaffId, setDocStaffId] = useState('');
  const [selectedStaffDocs, setSelectedStaffDocs] = useState<readonly StaffDocumentData[]>([]);
  const [docType, setDocType] = useState<StaffDocumentType>('identity');
  const [docTitle, setDocTitle] = useState('');
  const [docMaskedNum, setDocMaskedNum] = useState('');
  const [docExpiry, setDocExpiry] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        propRes,
        dashRes,
        roleRes,
        dirRes,
        allStaffRes,
        attRes,
        shiftRes,
        leaveRes,
        structRes,
        payRes,
        salPayRes,
      ] = await Promise.all([
        apiClient.listProperties().catch(() => null),
        apiClient
          .getStaffDashboard({ propertyId: selectedPropertyId || undefined })
          .catch(() => null),
        apiClient.listStaffRoles({ includeInactive: true }).catch(() => null),
        apiClient.listStaff({
          propertyId: selectedPropertyId || undefined,
          employmentStatus: dirStatus || undefined,
          employmentType: dirType || undefined,
          search: dirSearch.trim() || undefined,
          page: staffPage,
          limit: 12,
        }),
        apiClient.listStaff({ limit: 100 }).catch(() => null),
        canViewAttendance
          ? apiClient
              .listStaffAttendance({
                propertyId: selectedPropertyId || undefined,
                staffId: attStaffFilter || undefined,
                fromDate: attFromDate || undefined,
                toDate: attToDate || undefined,
              })
              .catch(() => null)
          : Promise.resolve(null),
        canViewShifts
          ? apiClient
              .listStaffShifts({ propertyId: selectedPropertyId || undefined })
              .catch(() => null)
          : Promise.resolve(null),
        canViewLeaves
          ? apiClient
              .listStaffLeaveRequests({ propertyId: selectedPropertyId || undefined })
              .catch(() => null)
          : Promise.resolve(null),
        canViewPayroll
          ? apiClient.listStaffSalaryStructures().catch(() => null)
          : Promise.resolve(null),
        canViewPayroll
          ? apiClient
              .listStaffPayrolls({
                propertyId: selectedPropertyId || undefined,
                staffId: payrollStaffFilter || undefined,
                payrollPeriodKey: payrollPeriodKey || undefined,
                limit: 50,
              })
              .catch(() => null)
          : Promise.resolve(null),
        canViewPayroll
          ? apiClient
              .listStaffSalaryPayments({ propertyId: selectedPropertyId || undefined })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      if (propRes) {
        setProperties(propRes.data.properties);
        if (newStaffPropIds.length === 0 && propRes.data.properties[0]) {
          setNewStaffPropIds([propRes.data.properties[0].id]);
          setNewStaffPrimaryPropId(propRes.data.properties[0].id);
        }
      }
      if (dashRes) setDashboard(dashRes.data.summary);
      if (roleRes) {
        setRoles(roleRes.data.roles);
        if (!newStaffRoleId && roleRes.data.roles[0]) {
          setNewStaffRoleId(roleRes.data.roles[0].id);
          setNewStaffDesignation(roleRes.data.roles[0].displayName);
        }
      }
      setStaffItems(dirRes.data.items);
      setStaffTotal(dirRes.data.total);
      setStaffTotalPages(dirRes.data.totalPages);

      const opts = allStaffRes?.data.items ?? dirRes.data.items;
      setStaffOptions(opts);
      if (opts[0]) {
        if (!attFormStaffId) setAttFormStaffId(opts[0].id);
        if (!assignShiftStaffId) setAssignShiftStaffId(opts[0].id);
        if (!leaveStaffId) setLeaveStaffId(opts[0].id);
        if (!salStaffId) setSalStaffId(opts[0].id);
        if (!docStaffId) setDocStaffId(opts[0].id);
      }

      if (attRes) setAttReport(attRes.data);
      if (shiftRes) {
        setShifts(shiftRes.data.shifts);
        setShiftAssignments(shiftRes.data.assignments);
        if (!assignShiftId && shiftRes.data.shifts[0]) {
          setAssignShiftId(shiftRes.data.shifts[0].id);
        }
      }
      if (leaveRes) {
        setLeaveRequests(leaveRes.data.requests);
        setLeaveBalances(leaveRes.data.balances);
      }
      if (structRes) setSalaryStructures(structRes.data.structures);
      if (payRes) setPayrolls(payRes.data.items);
      if (salPayRes) setSalaryPayments(salPayRes.data.payments);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [
    selectedPropertyId,
    dirStatus,
    dirType,
    dirSearch,
    staffPage,
    canViewAttendance,
    attStaffFilter,
    attFromDate,
    attToDate,
    canViewShifts,
    canViewLeaves,
    canViewPayroll,
    payrollStaffFilter,
    payrollPeriodKey,
    newStaffPropIds.length,
    newStaffRoleId,
    attFormStaffId,
    assignShiftStaffId,
    leaveStaffId,
    salStaffId,
    docStaffId,
    assignShiftId,
    t,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!docStaffId) {
      setSelectedStaffDocs([]);
      return;
    }
    let cancelled = false;
    void apiClient
      .getStaff(docStaffId)
      .then((res) => {
        if (!cancelled) setSelectedStaffDocs(res.data.staff.documents);
      })
      .catch(() => {
        if (!cancelled) setSelectedStaffDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [docStaffId]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim() || !newStaffPhone.trim()) {
      pushToast({
        title: 'Please enter staff full name and phone number',
        type: 'error',
      });
      return;
    }
    if (newStaffPropIds.length === 0) {
      pushToast({
        title: 'Please select at least one assigned property',
        type: 'error',
      });
      return;
    }
    setSubmitting(true);
    const hasBankDetails =
      canManagePayroll &&
      Boolean(
        newStaffBankName.trim() ||
        newStaffBankAcc.trim() ||
        newStaffIfsc.trim() ||
        newStaffUpi.trim(),
      );
    try {
      await apiClient.createStaff({
        fullName: newStaffName.trim(),
        phoneNumber: newStaffPhone.trim(),
        email: newStaffEmail.trim() || undefined,
        address: newStaffAddress.trim() || undefined,
        emergencyContactName: newStaffEmergencyName.trim() || undefined,
        emergencyContactPhone: newStaffEmergencyPhone.trim() || undefined,
        joiningDate: newStaffJoiningDate,
        employmentType: newStaffEmploymentType,
        staffRoleId: newStaffRoleId || undefined,
        designation: newStaffDesignation.trim() || 'Warden',
        propertyIds: newStaffPropIds,
        primaryPropertyId: newStaffPropIds.includes(newStaffPrimaryPropId)
          ? newStaffPrimaryPropId
          : newStaffPropIds[0],
        bankDetails: hasBankDetails
          ? {
              bankAccountName: newStaffBankName.trim() || undefined,
              bankAccountNumber: newStaffBankAcc.trim() || undefined,
              ifscCode: newStaffIfsc.trim() || undefined,
              upiId: newStaffUpi.trim() || undefined,
            }
          : undefined,
        initialSalary:
          canManagePayroll && newStaffBasicSalary.trim()
            ? {
                basicSalary: newStaffBasicSalary.trim(),
                allowances: newStaffAllowances.trim() || '0.00',
                bonuses: newStaffBonuses.trim() || '0.00',
                deductions: newStaffDeductions.trim() || '0.00',
              }
            : undefined,
      });
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      setAddStaffModalOpen(false);
      setNewStaffName('');
      setNewStaffPhone('');
      setNewStaffEmail('');
      setNewStaffAddress('');
      setNewStaffEmergencyName('');
      setNewStaffEmergencyPhone('');
      setNewStaffBasicSalary('');
      setNewStaffBankName('');
      setNewStaffBankAcc('');
      setNewStaffIfsc('');
      setNewStaffUpi('');
      await loadAll();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : t('common.error'),
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleKey.trim() || !newRoleDisplayName.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.createStaffRole({
        roleKey: newRoleKey
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '_'),
        displayName: newRoleDisplayName.trim(),
        description: newRoleDesc.trim() || undefined,
      });
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      setNewRoleKey('');
      setNewRoleDisplayName('');
      setNewRoleDesc('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRole = async (role: StaffRoleData) => {
    if (role.isSystem) return;
    try {
      await apiClient.updateStaffRole(role.id, { isActive: !role.isActive });
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    }
  };

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attFormStaffId || !attFormDate) return;
    setSubmitting(true);
    try {
      await apiClient.markStaffAttendance({
        staffId: attFormStaffId,
        propertyId: selectedPropertyId || undefined,
        attendanceDate: attFormDate,
        status: attFormStatus,
        notes: attFormNotes.trim() || undefined,
      });
      pushToast({ title: t('staff.attendanceToast'), type: 'success' });
      setAttFormNotes('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftName.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.createStaffShift({
        propertyId: selectedPropertyId || undefined,
        shiftName: shiftName.trim(),
        shiftType,
        startTime: shiftStartTime,
        endTime: shiftEndTime,
        crossesMidnight: shiftCrossesMidnight,
      });
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      setShiftName('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignShiftStaffId || !assignShiftId) return;
    setSubmitting(true);
    setShiftConflictMsg(null);
    try {
      await apiClient.assignStaffShift({
        staffId: assignShiftStaffId,
        shiftId: assignShiftId,
        propertyId: selectedPropertyId || undefined,
        effectiveFrom: assignShiftFrom,
        effectiveTo: assignShiftTo.trim() || undefined,
      });
      pushToast({ title: t('staff.shiftAssignedToast'), type: 'success' });
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error');
      setShiftConflictMsg(msg);
      pushToast({ title: msg, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveStaffId || !leaveReason.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.createStaffLeaveRequest({
        staffId: leaveStaffId,
        propertyId: selectedPropertyId || undefined,
        leaveType,
        startDate: leaveStart,
        endDate: leaveEnd,
        reason: leaveReason.trim(),
      });
      pushToast({ title: t('staff.leaveUpdatedToast'), type: 'success' });
      setLeaveReason('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmLeaveReview = async () => {
    if (!reviewingLeave) return;
    setSubmitting(true);
    try {
      await apiClient.reviewStaffLeaveRequest(reviewingLeave.id, {
        decision: reviewDecision,
        comments: reviewComments.trim() || undefined,
      });
      pushToast({ title: t('staff.leaveUpdatedToast'), type: 'success' });
      setReviewingLeave(null);
      setReviewComments('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpsertSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salStaffId || !salRevisionReason.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.upsertStaffSalaryStructure({
        staffId: salStaffId,
        basicSalary: salBasic,
        allowances: salAllowances,
        bonuses: salBonuses,
        deductions: salDeductions,
        effectiveFrom: salEffectiveFrom,
        revisionReason: salRevisionReason.trim(),
      });
      pushToast({ title: t('staff.salarySavedToast'), type: 'success' });
      setSalRevisionReason('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGeneratePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.generateStaffPayroll({
        payrollPeriodKey: genPeriodKey,
        staffId: genStaffId || undefined,
        propertyId: selectedPropertyId || undefined,
      });
      pushToast({
        title: `${t('staff.payrollGeneratedToast')} (${res.data.generatedCount} generated, ${res.data.skippedCount} skipped)`,
        type: 'success',
      });
      setPayrollPeriodKey(genPeriodKey);
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprovePayroll = async (payrollId: string) => {
    setSubmitting(true);
    try {
      await apiClient.approveStaffPayroll(payrollId);
      pushToast({ title: t('staff.payrollGeneratedToast'), type: 'success' });
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordSalaryPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPayroll || !payAmount.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.recordStaffSalaryPayment(payingPayroll.id, {
        amount: payAmount.trim(),
        paymentMethod: payMethod,
        paymentDate: payDate,
        transactionReference: payReference.trim() || undefined,
        notes: payNotes.trim() || undefined,
        linkToExpenseLedger: payLinkExpense,
      });
      pushToast({ title: t('staff.paymentRecordedToast'), type: 'success' });
      setPayingPayroll(null);
      setPayReference('');
      setPayNotes('');
      await loadAll();
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docStaffId || !docTitle.trim() || !docFile) return;
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('documentType', docType);
      formData.append('title', docTitle.trim());
      if (docMaskedNum.trim()) formData.append('documentNumberMasked', docMaskedNum.trim());
      if (docExpiry.trim()) formData.append('expiryDate', docExpiry.trim());
      formData.append('file', docFile);
      await apiClient.uploadStaffDocument(docStaffId, formData, docType);
      pushToast({ title: t('staff.savedToast'), type: 'success' });
      setDocTitle('');
      setDocMaskedNum('');
      setDocExpiry('');
      setDocFile(null);
      const detail = await apiClient.getStaff(docStaffId);
      setSelectedStaffDocs(detail.data.staff.documents);
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadSignedDoc = async (staffId: string, docId: string) => {
    try {
      const signed = await apiClient.createSignedStaffDocumentUrl(staffId, docId);
      window.open(signed.data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    }
  };

  const handleArchiveDoc = async (staffId: string, docId: string) => {
    try {
      await apiClient.archiveStaffDocument(staffId, docId);
      const detail = await apiClient.getStaff(staffId);
      setSelectedStaffDocs(detail.data.staff.documents);
      pushToast({ title: t('staff.savedToast'), type: 'success' });
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : t('common.error'), type: 'error' });
    }
  };

  const allTabDefs: ReadonlyArray<{
    key: StaffHubTab;
    label: string;
    to: string;
    visible: boolean;
  }> = [
    {
      key: 'dashboard',
      label: t('staff.nav.dashboard'),
      to: localizedPath('/app/staff'),
      visible: true,
    },
    {
      key: 'directory',
      label: t('staff.nav.directory'),
      to: localizedPath('/app/staff/directory'),
      visible: true,
    },
    {
      key: 'attendance',
      label: t('staff.nav.attendance'),
      to: localizedPath('/app/staff/attendance'),
      visible: canViewAttendance,
    },
    {
      key: 'shifts',
      label: t('staff.nav.shifts'),
      to: localizedPath('/app/staff/shifts'),
      visible: canViewShifts,
    },
    {
      key: 'leaves',
      label: t('staff.nav.leaves'),
      to: localizedPath('/app/staff/leaves'),
      visible: canViewLeaves,
    },
    {
      key: 'salaryStructures',
      label: t('staff.nav.salaryStructures'),
      to: localizedPath('/app/staff/salary-structures'),
      visible: canViewPayroll,
    },
    {
      key: 'payroll',
      label: t('staff.nav.payroll'),
      to: localizedPath('/app/staff/payroll'),
      visible: canViewPayroll,
    },
    {
      key: 'payments',
      label: t('staff.nav.payments'),
      to: localizedPath('/app/staff/payments'),
      visible: canViewPayroll,
    },
    {
      key: 'documents',
      label: t('staff.nav.documents'),
      to: localizedPath('/app/staff/documents'),
      visible: true,
    },
    {
      key: 'roles',
      label: t('staff.nav.roles'),
      to: localizedPath('/app/staff/roles'),
      visible: true,
    },
  ];
  const tabItems = allTabDefs.filter((tab) => tab.visible);

  const staffSelectOptions = staffOptions.map((s) => ({
    value: s.id,
    label: `${s.staffCode} — ${s.fullName} (${s.designation})`,
  }));

  const propertyOptions = [
    { value: '', label: t('dashboard.topNav.allProperties') },
    ...properties.map((p) => ({
      value: p.id,
      label: `${p.propertyName} (${p.propertyCode})`,
    })),
  ];

  const maxDesigCount = Math.max(1, ...(dashboard?.byDesignation.map((d) => d.count) ?? [1]));

  return (
    <div className="space-y-6">
      <SeoHead
        title={t('seo.staff.title')}
        description={t('seo.staff.description')}
        basePath="/app/staff"
        noindex
      />

      <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="brand">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('workspace.nav.staff')}</span>
            </Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
            {t('staff.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('staff.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-56">
            <Select
              aria-label={t('dashboard.topNav.propertyFilter')}
              options={propertyOptions}
              value={selectedPropertyId}
              onChange={(e) => {
                setSelectedPropertyId(e.target.value);
                setStaffPage(1);
              }}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void loadAll()}
          >
            {t('dashboard.refresh')}
          </Button>
          {canCreateStaff && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setAddStaffModalOpen(true)}
            >
              {t('staff.actions.addStaff')}
            </Button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-line-subtle bg-surface-card p-2">
        {tabItems.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              onClick={() => setActiveTab(tab.key)}
              className={
                active
                  ? 'rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm'
                  : 'rounded-xl px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
              }
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {error && <ErrorState title={t('common.error')} description={error} onRetry={loadAll} />}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : (
        <>
          {/* ============================================================== */}
          {/* TAB 1: STAFF DASHBOARD                                         */}
          {/* ============================================================== */}
          {activeTab === 'dashboard' && dashboard && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <Card>
                  <CardHeader>
                    <CardDescription>{t('staff.kpis.total')}</CardDescription>
                    <CardTitle className="flex items-center justify-between text-2xl font-extrabold">
                      <span>{dashboard.totalEmployees}</span>
                      <Users className="h-5 w-5 text-brand-600" aria-hidden="true" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-ink-muted">
                      {dashboard.activeEmployees} {t('staff.status.active')}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardDescription>{t('staff.kpis.todayPresent')}</CardDescription>
                    <CardTitle className="flex items-center justify-between text-2xl font-extrabold text-emerald-600">
                      <span>{dashboard.presentTodayCount}</span>
                      <UserCheck className="h-5 w-5" aria-hidden="true" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-ink-muted">
                      {t('staff.kpis.todayAbsent')}: {dashboard.absentTodayCount}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardDescription>{t('staff.kpis.onLeave')}</CardDescription>
                    <CardTitle className="flex items-center justify-between text-2xl font-extrabold text-amber-600">
                      <span>{dashboard.employeesOnLeave}</span>
                      <CalendarClock className="h-5 w-5" aria-hidden="true" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-ink-muted">
                      {t('staff.kpis.pendingLeaves')}: {dashboard.pendingLeaveRequestsCount}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardDescription>{t('staff.kpis.upcomingShifts')}</CardDescription>
                    <CardTitle className="flex items-center justify-between text-2xl font-extrabold text-indigo-600">
                      <span>{dashboard.upcomingShiftsCount}</span>
                      <Clock className="h-5 w-5" aria-hidden="true" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-ink-muted">{dashboard.todayDate}</p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardDescription>{t('staff.kpis.monthlyPayroll')}</CardDescription>
                    <CardTitle className="flex items-center justify-between text-xl font-extrabold">
                      <span>
                        {canViewPayroll
                          ? formatCurrency(Number(dashboard.currentMonthPayrollTotal))
                          : '••••'}
                      </span>
                      <IndianRupee className="h-5 w-5 text-tealAccent-600" aria-hidden="true" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-ink-muted">
                      {t('staff.kpis.pendingSalaries')}:{' '}
                      {canViewPayroll
                        ? formatCurrency(Number(dashboard.pendingSalaryPaymentsTotal))
                        : 'Protected'}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3 className="h-5 w-5 text-brand-600" aria-hidden="true" />
                      <span>{t('staff.nav.roles')}</span>
                    </CardTitle>
                    <CardDescription>{t('staff.kpis.total')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {dashboard.byDesignation.length === 0 ? (
                      <p className="text-sm text-ink-muted">{t('staff.empty')}</p>
                    ) : (
                      dashboard.byDesignation.map((row) => (
                        <div key={row.designation} className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-ink-primary">{row.designation}</span>
                            <span className="font-semibold text-ink-secondary">{row.count}</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                            <div
                              className="h-full rounded-full bg-brand-600"
                              style={{
                                width: `${Math.max(12, Math.round((row.count / maxDesigCount) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <CalendarCheck2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                      <span>
                        {t('staff.nav.attendance')} ({dashboard.todayDate})
                      </span>
                    </CardTitle>
                    <CardDescription>
                      {t('staff.kpis.todayPresent')}: {dashboard.presentTodayCount} •{' '}
                      {t('staff.kpis.todayAbsent')}: {dashboard.absentTodayCount}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {dashboard.attendanceBreakdownToday.length === 0 ? (
                      <p className="text-sm text-ink-muted">{t('staff.empty')}</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {dashboard.attendanceBreakdownToday.map((item) => (
                          <div
                            key={item.status}
                            className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-2.5"
                          >
                            <Badge variant={ATTENDANCE_BADGE[item.status]}>
                              {t(`staff.attendance.${item.status}`)}
                            </Badge>
                            <span className="text-base font-bold text-ink-primary">
                              {item.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2">
                      <Link
                        to={localizedPath('/app/staff/directory')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        {t('staff.nav.directory')}
                      </Link>
                      {canMarkAttendance && (
                        <Link
                          to={localizedPath('/app/staff/attendance')}
                          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                        >
                          {t('staff.actions.markAttendance')}
                        </Link>
                      )}
                      {canManagePayroll && (
                        <Link
                          to={localizedPath('/app/staff/payroll')}
                          className={buttonClassName({ variant: 'primary', size: 'sm' })}
                        >
                          {t('staff.actions.generatePayroll')}
                        </Link>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: STAFF DIRECTORY                                         */}
          {/* ============================================================== */}
          {activeTab === 'directory' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="flex flex-wrap items-end gap-3 p-4">
                  <div className="min-w-[200px] flex-1">
                    <Input
                      label={t('common.search')}
                      placeholder="Name, code (STF-...), phone..."
                      value={dirSearch}
                      onChange={(e) => {
                        setDirSearch(e.target.value);
                        setStaffPage(1);
                      }}
                    />
                  </div>
                  <div className="w-44">
                    <Select
                      label={t('common.status')}
                      value={dirStatus}
                      onChange={(e) => {
                        setDirStatus((e.target.value as StaffEmploymentStatus) || '');
                        setStaffPage(1);
                      }}
                      options={[
                        { value: '', label: t('common.all') },
                        { value: 'active', label: t('staff.status.active') },
                        { value: 'on_leave', label: t('staff.status.on_leave') },
                        { value: 'inactive', label: t('staff.status.inactive') },
                        { value: 'terminated', label: t('staff.status.terminated') },
                      ]}
                    />
                  </div>
                  <div className="w-44">
                    <Select
                      label="Employment"
                      value={dirType}
                      onChange={(e) => {
                        setDirType((e.target.value as StaffEmploymentType) || '');
                        setStaffPage(1);
                      }}
                      options={[
                        { value: '', label: t('common.all') },
                        ...EMPLOYMENT_TYPES.map((tKey) => ({
                          value: tKey,
                          label: tKey.replace('_', ' '),
                        })),
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-1 pb-0.5">
                    <Button
                      variant={dirViewMode === 'table' ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setDirViewMode('table')}
                      aria-label="Table view"
                    >
                      <List className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant={dirViewMode === 'cards' ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setDirViewMode('cards')}
                      aria-label="Cards view"
                    >
                      <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {staffItems.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-7 w-7" />}
                  title={t('staff.empty')}
                  description={t('staff.subtitle')}
                  actionLabel={canCreateStaff ? t('staff.actions.addStaff') : undefined}
                  onAction={canCreateStaff ? () => setAddStaffModalOpen(true) : undefined}
                />
              ) : dirViewMode === 'table' ? (
                <Table
                  caption={t('staff.nav.directory')}
                  rowKey={(row) => row.id}
                  rows={staffItems}
                  columns={[
                    {
                      key: 'staff',
                      header: t('staff.nav.directory'),
                      render: (row) => (
                        <div>
                          <Link
                            to={localizedPath(`/app/staff/${row.id}`)}
                            className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
                          >
                            {row.fullName}
                          </Link>
                          <p className="text-xs text-ink-muted">{row.staffCode}</p>
                        </div>
                      ),
                    },
                    {
                      key: 'designation',
                      header: t('staff.nav.roles'),
                      render: (row) => (
                        <div>
                          <p className="font-medium">{row.designation}</p>
                          <p className="text-xs text-ink-muted">
                            {row.employmentType.replace('_', ' ')}
                          </p>
                        </div>
                      ),
                    },
                    {
                      key: 'properties',
                      header: t('workspace.nav.properties'),
                      render: (row) => (
                        <div className="flex flex-wrap gap-1">
                          {row.assignedProperties.map((p) => (
                            <Badge key={p.id} variant={p.isPrimary ? 'brand' : 'neutral'}>
                              {p.propertyCode}
                            </Badge>
                          ))}
                        </div>
                      ),
                    },
                    {
                      key: 'contact',
                      header: t('vendors.phone'),
                      render: (row) => (
                        <div>
                          <p>{row.phoneNumber}</p>
                          {row.email && <p className="text-xs text-ink-muted">{row.email}</p>}
                        </div>
                      ),
                    },
                    {
                      key: 'salary',
                      header: t('staff.nav.salaryStructures'),
                      align: 'right',
                      render: (row) =>
                        row.activeSalaryNetMonthly ? (
                          <span className="font-semibold">
                            {formatCurrency(Number(row.activeSalaryNetMonthly))}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-muted">
                            {row.bankDetailsMasked ? 'Restricted' : 'Not set'}
                          </span>
                        ),
                    },
                    {
                      key: 'status',
                      header: t('common.status'),
                      render: (row) => (
                        <Badge variant={STATUS_BADGE[row.employmentStatus]}>
                          {t(`staff.status.${row.employmentStatus}`)}
                        </Badge>
                      ),
                    },
                    {
                      key: 'actions',
                      header: t('common.actions'),
                      align: 'right',
                      render: (row) => (
                        <Link
                          to={localizedPath(`/app/staff/${row.id}`)}
                          className={buttonClassName({ variant: 'outline', size: 'sm' })}
                        >
                          {t('rooms.actions.viewDetails')}
                        </Link>
                      ),
                    },
                  ]}
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {staffItems.map((row) => (
                    <Card key={row.id}>
                      <CardHeader>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">{row.fullName}</CardTitle>
                            <CardDescription>
                              {row.staffCode} • {row.designation}
                            </CardDescription>
                          </div>
                          <Badge variant={STATUS_BADGE[row.employmentStatus]}>
                            {t(`staff.status.${row.employmentStatus}`)}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2 text-sm">
                        <p className="text-ink-secondary">{row.phoneNumber}</p>
                        <div className="flex flex-wrap gap-1">
                          {row.assignedProperties.map((p) => (
                            <Badge key={p.id} variant={p.isPrimary ? 'brand' : 'neutral'}>
                              {p.propertyName}
                            </Badge>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-2">
                          <span className="text-xs text-ink-muted">
                            {row.activeShiftName ?? 'No active shift'}
                          </span>
                          <Link
                            to={localizedPath(`/app/staff/${row.id}`)}
                            className={buttonClassName({ variant: 'outline', size: 'sm' })}
                          >
                            {t('rooms.actions.viewDetails')}
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              {staffTotalPages > 1 && (
                <Pagination
                  currentPage={staffPage}
                  totalPages={staffTotalPages}
                  onPageChange={setStaffPage}
                  previousLabel={t('common.previous')}
                  nextLabel={t('common.next')}
                  summaryText={`${staffTotal} employees`}
                />
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: ATTENDANCE MANAGEMENT                                   */}
          {/* ============================================================== */}
          {activeTab === 'attendance' && (
            <div className="grid gap-6 lg:grid-cols-3">
              {canMarkAttendance && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('staff.actions.markAttendance')}</CardTitle>
                    <CardDescription>
                      Prevents duplicate daily records for the same employee and date.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleMarkAttendance} className="space-y-3">
                      <Select
                        label={t('salaries.employeeName')}
                        value={attFormStaffId}
                        onChange={(e) => setAttFormStaffId(e.target.value)}
                        options={staffSelectOptions}
                      />
                      <Input
                        type="date"
                        label={t('expenses.form.date')}
                        value={attFormDate}
                        onChange={(e) => setAttFormDate(e.target.value)}
                        required
                      />
                      <Select
                        label={t('common.status')}
                        value={attFormStatus}
                        onChange={(e) => setAttFormStatus(e.target.value as StaffAttendanceStatus)}
                        options={ATTENDANCE_STATUSES.map((st) => ({
                          value: st,
                          label: t(`staff.attendance.${st}`),
                        }))}
                      />
                      <Textarea
                        label={t('expenses.form.notes')}
                        value={attFormNotes}
                        onChange={(e) => setAttFormNotes(e.target.value)}
                        rows={2}
                      />
                      <Button type="submit" loading={submitting} className="w-full">
                        {t('staff.actions.markAttendance')}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div
                className={
                  canMarkAttendance ? 'space-y-4 lg:col-span-2' : 'space-y-4 lg:col-span-3'
                }
              >
                <Card>
                  <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
                    <Select
                      label={t('salaries.employeeName')}
                      value={attStaffFilter}
                      onChange={(e) => setAttStaffFilter(e.target.value)}
                      options={[{ value: '', label: t('common.all') }, ...staffSelectOptions]}
                    />
                    <Input
                      type="date"
                      label={t('dashboard.period.from')}
                      value={attFromDate}
                      onChange={(e) => setAttFromDate(e.target.value)}
                    />
                    <Input
                      type="date"
                      label={t('dashboard.period.to')}
                      value={attToDate}
                      onChange={(e) => setAttToDate(e.target.value)}
                    />
                  </CardContent>
                </Card>

                {attReport && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-5">
                      <Card>
                        <CardContent className="p-3">
                          <p className="text-xs text-ink-muted">{t('staff.attendance.present')}</p>
                          <p className="text-xl font-bold text-emerald-600">
                            {attReport.presentCount}
                          </p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-3">
                          <p className="text-xs text-ink-muted">{t('staff.attendance.absent')}</p>
                          <p className="text-xl font-bold text-rose-600">{attReport.absentCount}</p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-3">
                          <p className="text-xs text-ink-muted">{t('staff.attendance.half_day')}</p>
                          <p className="text-xl font-bold text-amber-600">
                            {attReport.halfDayCount}
                          </p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-3">
                          <p className="text-xs text-ink-muted">{t('staff.attendance.late')}</p>
                          <p className="text-xl font-bold text-brand-600">{attReport.lateCount}</p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-3">
                          <p className="text-xs text-ink-muted">{t('staff.attendance.on_leave')}</p>
                          <p className="text-xl font-bold text-sky-600">{attReport.onLeaveCount}</p>
                        </CardContent>
                      </Card>
                    </div>

                    <Table
                      caption={t('staff.nav.attendance')}
                      rowKey={(row: StaffAttendanceData) => row.id}
                      rows={attReport.items}
                      columns={[
                        {
                          key: 'date',
                          header: t('expenses.form.date'),
                          render: (r) => r.attendanceDate,
                        },
                        {
                          key: 'staff',
                          header: t('salaries.employeeName'),
                          render: (r) => `${r.staffName} (${r.staffCode})`,
                        },
                        {
                          key: 'status',
                          header: t('common.status'),
                          render: (r) => (
                            <Badge variant={ATTENDANCE_BADGE[r.status]}>
                              {t(`staff.attendance.${r.status}`)}
                            </Badge>
                          ),
                        },
                        {
                          key: 'property',
                          header: t('workspace.nav.properties'),
                          render: (r) => r.propertyName ?? '—',
                        },
                        {
                          key: 'notes',
                          header: t('expenses.form.notes'),
                          render: (r) => r.notes ?? '—',
                        },
                      ]}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: SHIFT MANAGEMENT                                        */}
          {/* ============================================================== */}
          {activeTab === 'shifts' && (
            <div className="space-y-6">
              {canManageShifts && (
                <div className="grid gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{t('staff.actions.createShift')}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={handleCreateShift} className="space-y-3">
                        <Input
                          label="Shift Name"
                          placeholder="Morning Kitchen Shift"
                          value={shiftName}
                          onChange={(e) => setShiftName(e.target.value)}
                          required
                        />
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Select
                            label="Shift Type"
                            value={shiftType}
                            onChange={(e) => setShiftType(e.target.value as StaffShiftType)}
                            options={SHIFT_TYPES.map((st) => ({
                              value: st,
                              label: st.toUpperCase(),
                            }))}
                          />
                          <Input
                            type="time"
                            label="Start"
                            value={shiftStartTime}
                            onChange={(e) => setShiftStartTime(e.target.value)}
                            required
                          />
                          <Input
                            type="time"
                            label="End"
                            value={shiftEndTime}
                            onChange={(e) => setShiftEndTime(e.target.value)}
                            required
                          />
                        </div>
                        <label className="flex items-center gap-2 text-sm text-ink-secondary">
                          <input
                            type="checkbox"
                            checked={shiftCrossesMidnight}
                            onChange={(e) => setShiftCrossesMidnight(e.target.checked)}
                          />
                          <span>Overnight / crosses midnight</span>
                        </label>
                        <Button type="submit" loading={submitting}>
                          {t('staff.actions.createShift')}
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{t('staff.actions.assignShift')}</CardTitle>
                      <CardDescription>
                        PostgreSQL trigger and API enforce non-overlapping shift schedules.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={handleAssignShift} className="space-y-3">
                        {shiftConflictMsg && (
                          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
                            {shiftConflictMsg}
                          </div>
                        )}
                        <Select
                          label={t('salaries.employeeName')}
                          value={assignShiftStaffId}
                          onChange={(e) => setAssignShiftStaffId(e.target.value)}
                          options={staffSelectOptions}
                        />
                        <Select
                          label="Shift"
                          value={assignShiftId}
                          onChange={(e) => setAssignShiftId(e.target.value)}
                          options={shifts.map((sh) => ({
                            value: sh.id,
                            label: `${sh.shiftName} (${sh.startTime}-${sh.endTime})`,
                          }))}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input
                            type="date"
                            label="Effective From"
                            value={assignShiftFrom}
                            onChange={(e) => setAssignShiftFrom(e.target.value)}
                            required
                          />
                          <Input
                            type="date"
                            label="Effective To (Optional)"
                            value={assignShiftTo}
                            onChange={(e) => setAssignShiftTo(e.target.value)}
                          />
                        </div>
                        <Button type="submit" loading={submitting}>
                          {t('staff.actions.assignShift')}
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                </div>
              )}

              <Table
                caption={t('staff.nav.shifts')}
                rowKey={(a) => a.id}
                rows={shiftAssignments}
                columns={[
                  {
                    key: 'staff',
                    header: t('salaries.employeeName'),
                    render: (a) => `${a.staffName} (${a.staffCode})`,
                  },
                  {
                    key: 'shift',
                    header: t('staff.nav.shifts'),
                    render: (a) => `${a.shiftName} (${a.startTime} - ${a.endTime})`,
                  },
                  {
                    key: 'dates',
                    header: 'Window',
                    render: (a) => `${a.effectiveFrom} -> ${a.effectiveTo ?? 'Ongoing'}`,
                  },
                  {
                    key: 'property',
                    header: t('workspace.nav.properties'),
                    render: (a) => a.propertyName ?? 'Organization-wide',
                  },
                ]}
              />
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: LEAVE MANAGEMENT                                        */}
          {/* ============================================================== */}
          {activeTab === 'leaves' && (
            <div className="grid gap-6 lg:grid-cols-3">
              {canRequestLeave && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('staff.actions.requestLeave')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleRequestLeave} className="space-y-3">
                      <Select
                        label={t('salaries.employeeName')}
                        value={leaveStaffId}
                        onChange={(e) => setLeaveStaffId(e.target.value)}
                        options={staffSelectOptions}
                      />
                      <Select
                        label="Leave Type"
                        value={leaveType}
                        onChange={(e) => setLeaveType(e.target.value as StaffLeaveType)}
                        options={LEAVE_TYPES.map((lt) => ({
                          value: lt,
                          label: t(`staff.leave.${lt}`),
                        }))}
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          type="date"
                          label="Start Date"
                          value={leaveStart}
                          onChange={(e) => setLeaveStart(e.target.value)}
                          required
                        />
                        <Input
                          type="date"
                          label="End Date"
                          value={leaveEnd}
                          onChange={(e) => setLeaveEnd(e.target.value)}
                          required
                        />
                      </div>
                      <Textarea
                        label="Reason"
                        value={leaveReason}
                        onChange={(e) => setLeaveReason(e.target.value)}
                        required
                        rows={2}
                      />
                      <Button type="submit" loading={submitting} className="w-full">
                        {t('staff.actions.requestLeave')}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div
                className={canRequestLeave ? 'space-y-4 lg:col-span-2' : 'space-y-4 lg:col-span-3'}
              >
                <Table
                  caption={t('staff.nav.leaves')}
                  rowKey={(r) => r.id}
                  rows={leaveRequests}
                  columns={[
                    {
                      key: 'code',
                      header: t('salaries.employeeName'),
                      render: (r) => (
                        <div>
                          <p className="font-medium">{r.staffName}</p>
                          <p className="text-xs text-ink-muted">{r.requestCode}</p>
                        </div>
                      ),
                    },
                    {
                      key: 'type',
                      header: 'Leave Type',
                      render: (r) => t(`staff.leave.${r.leaveType}`),
                    },
                    {
                      key: 'dates',
                      header: 'Dates',
                      render: (r) => `${r.startDate} to ${r.endDate} (${r.totalDays}d)`,
                    },
                    {
                      key: 'status',
                      header: t('common.status'),
                      render: (r) => <Badge variant={LEAVE_BADGE[r.status]}>{r.status}</Badge>,
                    },
                    {
                      key: 'actions',
                      header: t('common.actions'),
                      align: 'right',
                      render: (r) =>
                        r.status === 'pending' && canApproveLeave ? (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="primary"
                              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                              onClick={() => {
                                setReviewingLeave(r);
                                setReviewDecision('approved');
                              }}
                            >
                              {t('staff.actions.approveLeave')}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              leftIcon={<XCircle className="h-3.5 w-3.5" />}
                              onClick={() => {
                                setReviewingLeave(r);
                                setReviewDecision('rejected');
                              }}
                            >
                              {t('staff.actions.rejectLeave')}
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">{r.reviewedByName ?? '—'}</span>
                        ),
                    },
                  ]}
                />

                {leaveBalances.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Annual Leave Balances</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {leaveBalances.slice(0, 12).map((b) => (
                        <div
                          key={b.id}
                          className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3 text-xs"
                        >
                          <p className="font-semibold text-ink-primary">
                            {t(`staff.leave.${b.leaveType}`)} ({b.leaveYear})
                          </p>
                          <p className="mt-1 text-ink-secondary">
                            Remaining: <strong>{b.remainingDays}</strong> / {b.allocatedDays}d
                          </p>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 6: SALARY STRUCTURES                                       */}
          {/* ============================================================== */}
          {activeTab === 'salaryStructures' && (
            <div className="grid gap-6 lg:grid-cols-3">
              {canManagePayroll && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('staff.nav.salaryStructures')}</CardTitle>
                    <CardDescription>
                      Revisions append immutable audit history without altering past payrolls.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleUpsertSalary} className="space-y-3">
                      <Select
                        label={t('salaries.employeeName')}
                        value={salStaffId}
                        onChange={(e) => setSalStaffId(e.target.value)}
                        options={staffSelectOptions}
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          label="Basic Salary (INR)"
                          value={salBasic}
                          onChange={(e) => setSalBasic(e.target.value)}
                          required
                        />
                        <Input
                          label="Allowances (INR)"
                          value={salAllowances}
                          onChange={(e) => setSalAllowances(e.target.value)}
                        />
                        <Input
                          label="Bonuses (INR)"
                          value={salBonuses}
                          onChange={(e) => setSalBonuses(e.target.value)}
                        />
                        <Input
                          label="Fixed Deductions (INR)"
                          value={salDeductions}
                          onChange={(e) => setSalDeductions(e.target.value)}
                        />
                      </div>
                      <Input
                        type="date"
                        label="Effective From"
                        value={salEffectiveFrom}
                        onChange={(e) => setSalEffectiveFrom(e.target.value)}
                        required
                      />
                      <Input
                        label="Revision Reason"
                        placeholder="Annual increment / role change"
                        value={salRevisionReason}
                        onChange={(e) => setSalRevisionReason(e.target.value)}
                        required
                      />
                      <Button type="submit" loading={submitting} className="w-full">
                        {t('common.save')}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className={canManagePayroll ? 'lg:col-span-2' : 'lg:col-span-3'}>
                {!canViewPayroll ? (
                  <Card>
                    <CardContent className="flex items-center gap-3 p-6 text-sm text-ink-secondary">
                      <Lock className="h-5 w-5 text-amber-600" />
                      <span>Restricted by RBAC salary & payroll permissions.</span>
                    </CardContent>
                  </Card>
                ) : (
                  <Table
                    caption={t('staff.nav.salaryStructures')}
                    rowKey={(s) => s.id}
                    rows={salaryStructures}
                    columns={[
                      {
                        key: 'staff',
                        header: t('salaries.employeeName'),
                        render: (s) => `${s.staffName} (${s.staffCode})`,
                      },
                      {
                        key: 'basic',
                        header: 'Basic',
                        align: 'right',
                        render: (s) => formatCurrency(Number(s.basicSalary)),
                      },
                      {
                        key: 'allowances',
                        header: 'Allowances',
                        align: 'right',
                        render: (s) => formatCurrency(Number(s.allowances)),
                      },
                      {
                        key: 'deductions',
                        header: 'Deductions',
                        align: 'right',
                        render: (s) => formatCurrency(Number(s.deductions)),
                      },
                      {
                        key: 'net',
                        header: t('salaries.netPayable'),
                        align: 'right',
                        render: (s) => (
                          <strong>{formatCurrency(Number(s.netMonthlySalary))}</strong>
                        ),
                      },
                      {
                        key: 'effective',
                        header: 'Effective',
                        render: (s) => s.effectiveFrom,
                      },
                    ]}
                  />
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 7: PAYROLL & SALARY SLIPS                                  */}
          {/* ============================================================== */}
          {activeTab === 'payroll' && (
            <div className="space-y-4">
              {canManagePayroll && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t('staff.actions.generatePayroll')}
                    </CardTitle>
                    <CardDescription>
                      Automatically factors daily attendance, half-days, and approved unpaid leave.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleGeneratePayroll} className="grid gap-3 sm:grid-cols-4">
                      <Input
                        label="Payroll Period (YYYY-MM)"
                        value={genPeriodKey}
                        onChange={(e) => setGenPeriodKey(e.target.value)}
                        pattern="\d{4}-\d{2}"
                        required
                      />
                      <Select
                        label={t('salaries.employeeName')}
                        value={genStaffId}
                        onChange={(e) => setGenStaffId(e.target.value)}
                        options={[
                          { value: '', label: 'All eligible staff' },
                          ...staffSelectOptions,
                        ]}
                      />
                      <Select
                        label="Filter Table Period"
                        value={payrollPeriodKey}
                        onChange={(e) => setPayrollPeriodKey(e.target.value)}
                        options={[
                          { value: '', label: 'All months' },
                          { value: currentMonthKey(), label: currentMonthKey() },
                          ...(genPeriodKey && genPeriodKey !== currentMonthKey()
                            ? [{ value: genPeriodKey, label: genPeriodKey }]
                            : []),
                        ]}
                      />
                      <div className="flex items-end">
                        <Button type="submit" loading={submitting} className="w-full">
                          {t('staff.actions.generatePayroll')}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
                  <Input
                    label="Filter Period (YYYY-MM)"
                    value={payrollPeriodKey}
                    onChange={(e) => setPayrollPeriodKey(e.target.value)}
                    placeholder="2026-12"
                  />
                  <Select
                    label={t('salaries.employeeName')}
                    value={payrollStaffFilter}
                    onChange={(e) => setPayrollStaffFilter(e.target.value)}
                    options={[{ value: '', label: t('common.all') }, ...staffSelectOptions]}
                  />
                </CardContent>
              </Card>

              <Table
                caption={t('staff.nav.payroll')}
                rowKey={(p) => p.id}
                rows={payrolls}
                columns={[
                  {
                    key: 'staff',
                    header: t('salaries.employeeName'),
                    render: (p) => (
                      <div>
                        <p className="font-semibold">{p.staffName}</p>
                        <p className="text-xs text-ink-muted">
                          {p.payrollCode} • {p.payrollPeriodKey}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'gross',
                    header: 'Gross / Att Ded',
                    align: 'right',
                    render: (p) => (
                      <div>
                        <p>{formatCurrency(Number(p.grossEarnings))}</p>
                        <p className="text-xs text-rose-600">
                          -{formatCurrency(Number(p.attendanceDeduction))}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'net',
                    header: t('salaries.netPayable'),
                    align: 'right',
                    render: (p) => (
                      <div>
                        <p className="font-bold">{formatCurrency(Number(p.netPayable))}</p>
                        <p className="text-xs text-ink-muted">
                          Due: {formatCurrency(Number(p.balanceDue))}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: t('common.status'),
                    render: (p) => <Badge variant={PAYROLL_BADGE[p.status]}>{p.status}</Badge>,
                  },
                  {
                    key: 'actions',
                    header: t('common.actions'),
                    align: 'right',
                    render: (p) => (
                      <div className="flex justify-end gap-1.5">
                        {p.status === 'draft' && canManagePayroll && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleApprovePayroll(p.id)}
                          >
                            {t('staff.actions.approvePayroll')}
                          </Button>
                        )}
                        {(p.status === 'approved' || p.status === 'partially_paid') &&
                          canManagePayroll && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setPayingPayroll(p);
                                setPayAmount(p.balanceDue);
                              }}
                            >
                              {t('staff.actions.recordPayment')}
                            </Button>
                          )}
                        <a
                          href={apiClient.getStaffPayrollSlipPdfUrl(p.id)}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonClassName({ variant: 'outline', size: 'sm' })}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>PDF</span>
                        </a>
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 8: SALARY PAYMENTS                                         */}
          {/* ============================================================== */}
          {activeTab === 'payments' && (
            <div className="space-y-4">
              <Table
                caption={t('staff.nav.payments')}
                rowKey={(p) => p.id}
                rows={salaryPayments}
                columns={[
                  {
                    key: 'code',
                    header: 'Payment Ref',
                    render: (p) => (
                      <div>
                        <p className="font-semibold">{p.paymentCode}</p>
                        <p className="text-xs text-ink-muted">{p.payrollCode}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'staff',
                    header: t('salaries.employeeName'),
                    render: (p) => `${p.staffName} (${p.staffCode})`,
                  },
                  {
                    key: 'method',
                    header: 'Method & Date',
                    render: (p) => `${p.paymentMethod} • ${p.paymentDate}`,
                  },
                  {
                    key: 'amount',
                    header: t('expenses.form.amount'),
                    align: 'right',
                    render: (p) => <strong>{formatCurrency(Number(p.amount))}</strong>,
                  },
                  {
                    key: 'ledger',
                    header: 'Accounting Ledger',
                    render: (p) =>
                      p.expenseId ? (
                        <Link
                          to={localizedPath(`/app/expenses/${p.expenseId}`)}
                          className="text-xs font-semibold text-brand-600 hover:underline"
                        >
                          Synced to Expenses
                        </Link>
                      ) : (
                        <span className="text-xs text-ink-muted">Payroll only</span>
                      ),
                  },
                ]}
              />
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 9: PRIVATE STAFF DOCUMENTS VAULT                           */}
          {/* ============================================================== */}
          {activeTab === 'documents' && (
            <div className="grid gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
                    <span>{t('staff.nav.documents')}</span>
                  </CardTitle>
                  <CardDescription>
                    Private encrypted storage using HMAC-signed short-lived download URLs.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Select
                    label={t('salaries.employeeName')}
                    value={docStaffId}
                    onChange={(e) => setDocStaffId(e.target.value)}
                    options={staffSelectOptions}
                  />
                  {canManageDocs && (
                    <form onSubmit={handleUploadDocument} className="space-y-3 pt-2">
                      <Select
                        label="Document Type"
                        value={docType}
                        onChange={(e) => setDocType(e.target.value as StaffDocumentType)}
                        options={DOC_TYPES.map((dt) => ({ value: dt, label: dt.toUpperCase() }))}
                      />
                      <Input
                        label="Document Title"
                        placeholder="Aadhaar Masked / Contract"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        required
                      />
                      <Input
                        label="Masked Ref Number (Optional)"
                        placeholder="XXXX-XXXX-4512"
                        value={docMaskedNum}
                        onChange={(e) => setDocMaskedNum(e.target.value)}
                      />
                      <Input
                        type="date"
                        label="Expiry Date (Optional)"
                        value={docExpiry}
                        onChange={(e) => setDocExpiry(e.target.value)}
                      />
                      <Input
                        type="file"
                        label="Select File (PDF / PNG / JPEG)"
                        accept=".pdf,image/png,image/jpeg"
                        onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                        required
                      />
                      <Button type="submit" loading={submitting} className="w-full">
                        Upload Private Document
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>

              <div className="lg:col-span-2">
                {selectedStaffDocs.length === 0 ? (
                  <EmptyState
                    icon={<FileText className="h-7 w-7" />}
                    title="No private documents uploaded yet"
                    description="Upload contracts, IDs, or certificates for secure signed retrieval."
                  />
                ) : (
                  <Table
                    caption={t('staff.nav.documents')}
                    rowKey={(d) => d.id}
                    rows={selectedStaffDocs}
                    columns={[
                      {
                        key: 'title',
                        header: 'Document',
                        render: (d) => (
                          <div>
                            <p className="font-semibold">{d.title}</p>
                            <p className="text-xs text-ink-muted">
                              {d.documentType} • {d.fileName}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'ref',
                        header: 'Masked Ref',
                        render: (d) => d.documentNumberMasked ?? '—',
                      },
                      {
                        key: 'actions',
                        header: t('common.actions'),
                        align: 'right',
                        render: (d) => (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              leftIcon={<Download className="h-3.5 w-3.5" />}
                              onClick={() => void handleDownloadSignedDoc(d.staffId, d.id)}
                            >
                              Signed Download
                            </Button>
                            {canManageDocs && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => void handleArchiveDoc(d.staffId, d.id)}
                              >
                                Archive
                              </Button>
                            )}
                          </div>
                        ),
                      },
                    ]}
                  />
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 10: STAFF ROLES / DESIGNATIONS                             */}
          {/* ============================================================== */}
          {activeTab === 'roles' && (
            <div className="grid gap-6 lg:grid-cols-3">
              {canManageRoles && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Award className="h-5 w-5 text-brand-600" aria-hidden="true" />
                      <span>{t('staff.nav.roles')}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleCreateRole} className="space-y-3">
                      <Input
                        label="Role Key"
                        placeholder="night_supervisor"
                        value={newRoleKey}
                        onChange={(e) => setNewRoleKey(e.target.value)}
                        required
                      />
                      <Input
                        label="Display Name"
                        placeholder="Night Supervisor"
                        value={newRoleDisplayName}
                        onChange={(e) => setNewRoleDisplayName(e.target.value)}
                        required
                      />
                      <Textarea
                        label="Description"
                        value={newRoleDesc}
                        onChange={(e) => setNewRoleDesc(e.target.value)}
                        rows={2}
                      />
                      <Button type="submit" loading={submitting} className="w-full">
                        Add Custom Designation
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className={canManageRoles ? 'lg:col-span-2' : 'lg:col-span-3'}>
                <Table
                  caption={t('staff.nav.roles')}
                  rowKey={(r) => r.id}
                  rows={roles}
                  columns={[
                    {
                      key: 'name',
                      header: t('staff.nav.roles'),
                      render: (r) => (
                        <div>
                          <p className="font-semibold">{r.displayName}</p>
                          <p className="text-xs text-ink-muted">{r.roleKey}</p>
                        </div>
                      ),
                    },
                    {
                      key: 'type',
                      header: 'Scope',
                      render: (r) => (
                        <Badge variant={r.isSystem ? 'brand' : 'neutral'}>
                          {r.isSystem ? 'System' : 'Custom'}
                        </Badge>
                      ),
                    },
                    {
                      key: 'status',
                      header: t('common.status'),
                      render: (r) => (
                        <Badge variant={r.isActive ? 'success' : 'neutral'}>
                          {r.isActive ? t('staff.status.active') : t('staff.status.inactive')}
                        </Badge>
                      ),
                    },
                    {
                      key: 'actions',
                      header: t('common.actions'),
                      align: 'right',
                      render: (r) =>
                        !r.isSystem && canManageRoles ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggleRole(r)}
                          >
                            {r.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        ) : (
                          <span className="text-xs text-ink-muted">Seeded default</span>
                        ),
                    },
                  ]}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* ================================================================== */}
      {/* MODAL: ADD STAFF MEMBER                                            */}
      {/* ================================================================== */}
      <Modal
        open={addStaffModalOpen}
        onClose={() => setAddStaffModalOpen(false)}
        title={t('staff.actions.addStaff')}
        size="lg"
      >
        <form onSubmit={handleAddStaff} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t('salaries.employeeName')}
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              required
            />
            <Input
              label={t('vendors.phone')}
              value={newStaffPhone}
              onChange={(e) => setNewStaffPhone(e.target.value)}
              required
            />
            <Input
              type="email"
              label={t('contact.form.email')}
              value={newStaffEmail}
              onChange={(e) => setNewStaffEmail(e.target.value)}
            />
            <Input
              type="date"
              label="Joining Date"
              value={newStaffJoiningDate}
              onChange={(e) => setNewStaffJoiningDate(e.target.value)}
              required
            />
            <Select
              label={t('staff.nav.roles')}
              value={newStaffRoleId}
              onChange={(e) => {
                setNewStaffRoleId(e.target.value);
                const found = roles.find((r) => r.id === e.target.value);
                if (found) setNewStaffDesignation(found.displayName);
              }}
              options={roles.map((r) => ({ value: r.id, label: r.displayName }))}
            />
            <Input
              label="Designation Title"
              value={newStaffDesignation}
              onChange={(e) => setNewStaffDesignation(e.target.value)}
              required
            />
            <Select
              label="Employment Type"
              value={newStaffEmploymentType}
              onChange={(e) => setNewStaffEmploymentType(e.target.value as StaffEmploymentType)}
              options={EMPLOYMENT_TYPES.map((tKey) => ({
                value: tKey,
                label: tKey.replace('_', ' '),
              }))}
            />
            <Input
              label="Emergency Contact Name"
              value={newStaffEmergencyName}
              onChange={(e) => setNewStaffEmergencyName(e.target.value)}
            />
            <Input
              label="Emergency Contact Phone"
              value={newStaffEmergencyPhone}
              onChange={(e) => setNewStaffEmergencyPhone(e.target.value)}
            />
          </div>

          <Input
            label="Address"
            value={newStaffAddress}
            onChange={(e) => setNewStaffAddress(e.target.value)}
          />

          <div className="space-y-1.5">
            <p className="text-sm font-medium text-ink-primary">Assigned Properties</p>
            <div className="flex flex-wrap gap-2">
              {properties.map((p) => {
                const checked = newStaffPropIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className="flex items-center gap-1.5 rounded-lg border border-line-subtle px-2.5 py-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setNewStaffPropIds((prev) => [...prev, p.id]);
                          if (!newStaffPrimaryPropId) setNewStaffPrimaryPropId(p.id);
                        } else {
                          setNewStaffPropIds((prev) => prev.filter((id) => id !== p.id));
                        }
                      }}
                    />
                    <span>{p.propertyName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {canManagePayroll && (
            <div className="space-y-2 rounded-xl border border-line-subtle bg-surface-subtle/40 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Initial Salary & Bank (Optional)
              </p>
              <div className="grid gap-2 sm:grid-cols-4">
                <Input
                  label="Basic"
                  value={newStaffBasicSalary}
                  onChange={(e) => setNewStaffBasicSalary(e.target.value)}
                  placeholder="15000.00"
                />
                <Input
                  label="Allowances"
                  value={newStaffAllowances}
                  onChange={(e) => setNewStaffAllowances(e.target.value)}
                />
                <Input
                  label="Bonuses"
                  value={newStaffBonuses}
                  onChange={(e) => setNewStaffBonuses(e.target.value)}
                />
                <Input
                  label="Deductions"
                  value={newStaffDeductions}
                  onChange={(e) => setNewStaffDeductions(e.target.value)}
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  label="Account Holder"
                  value={newStaffBankName}
                  onChange={(e) => setNewStaffBankName(e.target.value)}
                />
                <Input
                  label="Account Number (Masked)"
                  value={newStaffBankAcc}
                  onChange={(e) => setNewStaffBankAcc(e.target.value)}
                />
                <Input
                  label="IFSC"
                  value={newStaffIfsc}
                  onChange={(e) => setNewStaffIfsc(e.target.value)}
                />
                <Input
                  label="UPI ID"
                  value={newStaffUpi}
                  onChange={(e) => setNewStaffUpi(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setAddStaffModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submitting}>
              {t('staff.actions.addStaff')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ================================================================== */}
      {/* MODAL: REVIEW LEAVE REQUEST                                        */}
      {/* ================================================================== */}
      <Modal
        open={Boolean(reviewingLeave)}
        onClose={() => setReviewingLeave(null)}
        title={
          reviewDecision === 'approved'
            ? t('staff.actions.approveLeave')
            : t('staff.actions.rejectLeave')
        }
      >
        <div className="space-y-3">
          {reviewingLeave && (
            <p className="text-sm text-ink-secondary">
              {reviewingLeave.staffName} • {reviewingLeave.startDate} to {reviewingLeave.endDate} (
              {reviewingLeave.totalDays} days)
            </p>
          )}
          <Textarea
            label="Approval / Rejection Comments"
            value={reviewComments}
            onChange={(e) => setReviewComments(e.target.value)}
            rows={3}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewingLeave(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={reviewDecision === 'rejected' ? 'danger' : 'primary'}
              loading={submitting}
              onClick={() => void handleConfirmLeaveReview()}
            >
              {reviewDecision === 'approved'
                ? t('staff.actions.approveLeave')
                : t('staff.actions.rejectLeave')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ================================================================== */}
      {/* MODAL: RECORD SALARY PAYMENT                                       */}
      {/* ================================================================== */}
      <Modal
        open={Boolean(payingPayroll)}
        onClose={() => setPayingPayroll(null)}
        title={t('staff.actions.recordPayment')}
      >
        <form onSubmit={handleRecordSalaryPayment} className="space-y-3">
          {payingPayroll && (
            <p className="text-sm text-ink-secondary">
              {payingPayroll.staffName} ({payingPayroll.payrollPeriodKey}) — Balance due:{' '}
              <strong>{formatCurrency(Number(payingPayroll.balanceDue))}</strong>
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Amount (INR)"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              required
            />
            <Select
              label="Payment Method"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
              options={PAYMENT_METHODS.map((pm) => ({
                value: pm,
                label: pm.replace('_', ' ').toUpperCase(),
              }))}
            />
            <Input
              type="date"
              label="Payment Date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              required
            />
            <Input
              label="Transaction Ref"
              value={payReference}
              onChange={(e) => setPayReference(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={payLinkExpense}
              onChange={(e) => setPayLinkExpense(e.target.checked)}
            />
            <span>Sync disbursement to Phase 10 Expense & Cash Flow ledger</span>
          </label>
          <Textarea
            label={t('expenses.form.notes')}
            value={payNotes}
            onChange={(e) => setPayNotes(e.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setPayingPayroll(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submitting}>
              {t('staff.actions.recordPayment')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
