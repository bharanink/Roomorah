import type {
  AccountingJobLogData,
  AccountingSummaryReportData,
  CashFlowAccountData,
  CashFlowReportData,
  ExpenseApprovalRuleData,
  ExpenseCategoryData,
  ExpenseData,
  ExpenseDomain,
  ExpenseStatus,
  ExpenseType,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceRequestData,
  OtherIncomeCategory,
  OtherIncomeData,
  PaymentMethod,
  ProfitLossReportData,
  PropertyData,
  RecurringExpenseData,
  RecurringExpenseFrequency,
  RoomData,
  StaffSalaryExpenseData,
  StaffSalaryStatus,
  VendorData,
} from '@roomorah/shared-types';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  IndianRupee,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Users,
  type Wallet,
  Wrench,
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
  Pagination,
  Select,
  Skeleton,
  Table,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { webEnv } from '../../config/env';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export type ExpensesHubTab =
  | 'dashboard'
  | 'list'
  | 'add'
  | 'categories'
  | 'vendors'
  | 'recurring'
  | 'maintenance'
  | 'salaries'
  | 'reports';

const STATUS_BADGE: Record<
  ExpenseStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info'
> = {
  draft: 'neutral',
  pending_approval: 'warning',
  approved: 'info',
  paid: 'success',
  partially_paid: 'brand',
  overdue: 'error',
  cancelled: 'neutral',
  rejected: 'error',
  archived: 'neutral',
};

const EXPENSE_TYPES: readonly ExpenseType[] = [
  'operating',
  'utility',
  'maintenance',
  'salary',
  'asset',
];

const EXPENSE_STATUSES: readonly ExpenseStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'partially_paid',
  'paid',
  'overdue',
  'rejected',
  'cancelled',
];

const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'upi',
  'bank_transfer',
  'neft',
  'rtgs',
  'imps',
  'cheque',
  'other',
];

const MAINTENANCE_CATEGORIES: readonly MaintenanceCategory[] = [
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
];

const MAINTENANCE_PRIORITIES: readonly MaintenancePriority[] = ['low', 'medium', 'high', 'urgent'];

const OTHER_INCOME_CATEGORIES: readonly OtherIncomeCategory[] = [
  'laundry_extra',
  'vending',
  'parking',
  'security_deposit_forfeit',
  'late_fee_manual',
  'miscellaneous',
];

export function ExpensesHubPage({ initialTab = 'dashboard' }: { initialTab?: ExpensesHubTab }) {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<ExpensesHubTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const monthStartIso = `${todayIso.slice(0, 7)}-01`;

  // Shared context data
  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [rooms, setRooms] = useState<readonly RoomData[]>([]);
  const [categories, setCategories] = useState<readonly ExpenseCategoryData[]>([]);
  const [vendors, setVendors] = useState<readonly VendorData[]>([]);
  const [approvalRule, setApprovalRule] = useState<ExpenseApprovalRuleData | null>(null);

  // Dashboard & List state
  const [summary, setSummary] = useState<AccountingSummaryReportData | null>(null);
  const [expenses, setExpenses] = useState<readonly ExpenseData[]>([]);
  const [expensePage, setExpensePage] = useState(1);
  const [expenseTotalPages, setExpenseTotalPages] = useState(1);
  const [filterPropId, setFilterPropId] = useState('');
  const [filterStatus, setFilterStatus] = useState<ExpenseStatus | ''>('');
  const [filterType, setFilterType] = useState<ExpenseType | ''>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);

  // Add Expense form
  const [formTitle, setFormTitle] = useState('');
  const [formPropId, setFormPropId] = useState('');
  const [formCatId, setFormCatId] = useState('');
  const [formVendorId, setFormVendorId] = useState('');
  const [formType, setFormType] = useState<ExpenseType>('operating');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formDueDate, setFormDueDate] = useState('');
  const [formRef, setFormRef] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formSubmitApproval, setFormSubmitApproval] = useState(true);

  // Custom Category & Approval Rule state
  const [catKey, setCatKey] = useState('');
  const [catName, setCatName] = useState('');
  const [catParentId, setCatParentId] = useState('');
  const [catDomain, setCatDomain] = useState<ExpenseDomain>('operating');
  const [ruleSingleMax, setRuleSingleMax] = useState('5000.00');
  const [ruleMultiThresh, setRuleMultiThresh] = useState('15000.00');
  const [ruleSoD, setRuleSoD] = useState(true);
  const [ruleManagerAppr, setRuleManagerAppr] = useState(true);

  // Vendor form & statement state
  const [vendorSearch, setVendorSearch] = useState('');
  const [vName, setVName] = useState('');
  const [vBiz, setVBiz] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vEmail, setVEmail] = useState('');
  const [vGstin, setVGstin] = useState('');
  const [vCategory, setVCategory] = useState('general');
  const [vBankHolder, setVBankHolder] = useState('');
  const [vBankAcct, setVBankAcct] = useState('');
  const [vIfsc, setVIfsc] = useState('');
  const [vUpi, setVUpi] = useState('');
  const [selectedVendorStatement, setSelectedVendorStatement] = useState<{
    vendor: VendorData;
    expenses: readonly ExpenseData[];
  } | null>(null);

  // Recurring & Job Logs state
  const [recurringList, setRecurringList] = useState<readonly RecurringExpenseData[]>([]);
  const [jobLogs, setJobLogs] = useState<readonly AccountingJobLogData[]>([]);
  const [recTitle, setRecTitle] = useState('');
  const [recPropId, setRecPropId] = useState('');
  const [recCatId, setRecCatId] = useState('');
  const [recVendorId, setRecVendorId] = useState('');
  const [recFreq, setRecFreq] = useState<RecurringExpenseFrequency>('monthly');
  const [recIntervalDays, setRecIntervalDays] = useState('30');
  const [recAmount, setRecAmount] = useState('');
  const [recStartDate, setRecStartDate] = useState(todayIso);

  // Maintenance state
  const [maintenanceList, setMaintenanceList] = useState<readonly MaintenanceRequestData[]>([]);
  const [mntTitle, setMntTitle] = useState('');
  const [mntPropId, setMntPropId] = useState('');
  const [mntRoomId, setMntRoomId] = useState('');
  const [mntVendorId, setMntVendorId] = useState('');
  const [mntCat, setMntCat] = useState<MaintenanceCategory>('plumbing');
  const [mntPriority, setMntPriority] = useState<MaintenancePriority>('medium');
  const [mntEstCost, setMntEstCost] = useState('0.00');
  const [mntDesc, setMntDesc] = useState('');
  const [completeActuals, setCompleteActuals] = useState<Record<string, string>>({});

  // Staff Salaries state
  const [salariesList, setSalariesList] = useState<readonly StaffSalaryExpenseData[]>([]);
  const [salPropId, setSalPropId] = useState('');
  const [salEmpRef, setSalEmpRef] = useState('');
  const [salEmpName, setSalEmpName] = useState('');
  const [salRole, setSalRole] = useState('Caretaker');
  const [salPeriod, setSalPeriod] = useState(todayIso.slice(0, 7));
  const [salBase, setSalBase] = useState('');
  const [salAllow, setSalAllow] = useState('0.00');
  const [salDed, setSalDed] = useState('0.00');
  const [salStatus, setSalStatus] = useState<StaffSalaryStatus>('paid');
  const [salRef, setSalRef] = useState('');

  // Accounting Reports & Cash Flow & Other Income state
  const [reportFrom, setReportFrom] = useState(monthStartIso);
  const [reportTo, setReportTo] = useState(todayIso);
  const [reportPropId, setReportPropId] = useState('');
  const [pnlReport, setPnlReport] = useState<ProfitLossReportData | null>(null);
  const [cashFlowReport, setCashFlowReport] = useState<CashFlowReportData | null>(null);
  const [cashAccount, setCashAccount] = useState<CashFlowAccountData | null>(null);
  const [openingBalInput, setOpeningBalInput] = useState('0.00');
  const [openingDateInput, setOpeningDateInput] = useState(monthStartIso);
  const [otherIncomes, setOtherIncomes] = useState<readonly OtherIncomeData[]>([]);
  const [incTitle, setIncTitle] = useState('');
  const [incCat, setIncCat] = useState<OtherIncomeCategory>('laundry_extra');
  const [incAmount, setIncAmount] = useState('');
  const [incDate, setIncDate] = useState(todayIso);
  const [incMethod, setIncMethod] = useState<PaymentMethod>('upi');
  const [incPropId, setIncPropId] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const canViewReports =
    hasPermission('accounting.reports.view') || hasPermission('expenses.manage');
  const canViewSalaries =
    hasPermission('salary_expenses.view') || hasPermission('salary_expenses.manage');

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [propsRes, catsRes, vendorsRes, ruleRes, expRes, sumRes] = await Promise.all([
        hasPermission('properties.view') ? apiClient.listProperties().catch(() => null) : null,
        apiClient.listExpenseCategories({ includeInactive: true }).catch(() => null),
        apiClient.listVendors({ search: vendorSearch || undefined }).catch(() => null),
        apiClient.getExpenseApprovalRule().catch(() => null),
        apiClient.listExpenses({
          propertyId: filterPropId || undefined,
          status: filterStatus || undefined,
          expenseType: filterType || undefined,
          search: searchTerm || undefined,
          includeArchived,
          page: expensePage,
          limit: 15,
        }),
        apiClient
          .getAccountingSummaryReport({
            propertyId: filterPropId || undefined,
          })
          .catch(() => null),
      ]);

      if (propsRes) setProperties(propsRes.data.properties);
      if (catsRes) {
        setCategories(catsRes.data.categories);
        if (!formCatId && catsRes.data.categories.length > 0) {
          setFormCatId(catsRes.data.categories[0]!.id);
          setRecCatId(catsRes.data.categories[0]!.id);
        }
      }
      if (vendorsRes) setVendors(vendorsRes.data.vendors);
      if (ruleRes) {
        setApprovalRule(ruleRes.data.rule);
        setRuleSingleMax(ruleRes.data.rule.singleLevelMaxAmount);
        setRuleMultiThresh(ruleRes.data.rule.multiLevelThresholdAmount);
        setRuleSoD(ruleRes.data.rule.enforceSegregationOfDuties);
        setRuleManagerAppr(ruleRes.data.rule.managerApprovalEnabled);
      }
      setExpenses(expRes.data.items);
      setExpenseTotalPages(expRes.data.totalPages);
      if (sumRes) setSummary(sumRes.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load expenses data');
    } finally {
      setLoading(false);
    }
  }, [
    hasPermission,
    vendorSearch,
    filterPropId,
    filterStatus,
    filterType,
    searchTerm,
    includeArchived,
    expensePage,
    formCatId,
  ]);

  const loadTabSpecific = useCallback(async () => {
    try {
      if (activeTab === 'recurring') {
        const [recRes, logsRes] = await Promise.all([
          apiClient.listRecurringExpenses(),
          apiClient.listAccountingJobLogs().catch(() => null),
        ]);
        setRecurringList(recRes.data.recurringExpenses);
        if (logsRes) setJobLogs(logsRes.data.logs);
      } else if (activeTab === 'maintenance') {
        const [mntRes, roomRes] = await Promise.all([
          apiClient.listMaintenanceRequests({
            propertyId: filterPropId || undefined,
          }),
          hasPermission('rooms.view')
            ? apiClient.listRooms({ limit: 100 }).catch(() => null)
            : null,
        ]);
        setMaintenanceList(mntRes.data.requests);
        if (roomRes) setRooms(roomRes.data.items);
      } else if (activeTab === 'salaries' && canViewSalaries) {
        const salRes = await apiClient.listStaffSalaryExpenses({
          propertyId: filterPropId || undefined,
        });
        setSalariesList(salRes.data.salaries);
      } else if (activeTab === 'reports' && canViewReports) {
        const [pnlRes, cfRes, accRes, incRes] = await Promise.all([
          apiClient.getProfitLossReport({
            propertyId: reportPropId || undefined,
            fromDate: reportFrom,
            toDate: reportTo,
          }),
          apiClient.getCashFlowReport({
            propertyId: reportPropId || undefined,
            fromDate: reportFrom,
            toDate: reportTo,
          }),
          apiClient.getCashFlowAccount({ propertyId: reportPropId || undefined }),
          apiClient.listOtherIncome({
            propertyId: reportPropId || undefined,
            fromDate: reportFrom,
            toDate: reportTo,
          }),
        ]);
        setPnlReport(pnlRes.data);
        setCashFlowReport(cfRes.data);
        setCashAccount(accRes.data.account);
        if (accRes.data.account) {
          setOpeningBalInput(accRes.data.account.openingBalance);
          setOpeningDateInput(accRes.data.account.openingBalanceDate);
        }
        setOtherIncomes(incRes.data.records);
      }
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Unable to load tab data',
        type: 'error',
      });
    }
  }, [
    activeTab,
    filterPropId,
    hasPermission,
    canViewSalaries,
    canViewReports,
    reportPropId,
    reportFrom,
    reportTo,
    pushToast,
  ]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    void loadTabSpecific();
  }, [loadTabSpecific]);

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiClient.createExpense({
        propertyId: formPropId || null,
        categoryId: formCatId,
        vendorId: formVendorId || null,
        title: formTitle.trim(),
        expenseType: formType,
        amount: formAmount.trim(),
        expenseDate: formDate,
        dueDate: formDueDate || null,
        referenceNumber: formRef.trim() || null,
        notes: formNotes.trim() || null,
        submitForApproval: formSubmitApproval,
      });
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      setFormTitle('');
      setFormAmount('');
      setFormRef('');
      setFormNotes('');
      setActiveTab('list');
      await loadCoreData();
      if (created.data.expense.id) {
        // Keep focus responsive
      }
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to create expense',
        type: 'error',
      });
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createExpenseCategory({
        parentCategoryId: catParentId || null,
        categoryKey: catKey
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_'),
        displayName: catName.trim(),
        expenseDomain: catDomain,
      });
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      setCatKey('');
      setCatName('');
      await loadCoreData();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to create category',
        type: 'error',
      });
    }
  };

  const handleToggleCategoryActive = async (cat: ExpenseCategoryData) => {
    try {
      await apiClient.updateExpenseCategory(cat.id, { isActive: !cat.isActive });
      await loadCoreData();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to update category',
        type: 'error',
      });
    }
  };

  const handleSaveApprovalRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.upsertExpenseApprovalRule({
        ruleName: approvalRule?.ruleName ?? 'Default Organization Policy',
        singleLevelMaxAmount: ruleSingleMax,
        multiLevelThresholdAmount: ruleMultiThresh,
        enforceSegregationOfDuties: ruleSoD,
        managerApprovalEnabled: ruleManagerAppr,
        isActive: true,
      });
      pushToast({ title: t('expenses.approvedToast'), type: 'success' });
      await loadCoreData();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to update approval policy',
        type: 'error',
      });
    }
  };

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createVendor({
        vendorName: vName.trim(),
        businessName: vBiz.trim() || null,
        phoneNumber: vPhone.trim(),
        email: vEmail.trim() || null,
        gstin: vGstin.trim() || null,
        vendorCategory: vCategory.trim() || 'general',
        paymentDetails:
          vBankHolder || vBankAcct || vIfsc || vUpi
            ? {
                bankAccountName: vBankHolder.trim() || null,
                bankAccountNumber: vBankAcct.trim() || null,
                ifscCode: vIfsc.trim() || null,
                upiId: vUpi.trim() || null,
              }
            : undefined,
      });
      pushToast({ title: t('vendors.savedToast'), type: 'success' });
      setVName('');
      setVBiz('');
      setVPhone('');
      setVEmail('');
      setVGstin('');
      setVBankHolder('');
      setVBankAcct('');
      setVIfsc('');
      setVUpi('');
      await loadCoreData();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to save vendor',
        type: 'error',
      });
    }
  };

  const handleInspectVendor = async (vendorId: string) => {
    try {
      const res = await apiClient.getVendorExpenses(vendorId);
      setSelectedVendorStatement(res.data);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to load vendor statement',
        type: 'error',
      });
    }
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createRecurringExpense({
        propertyId: recPropId || null,
        categoryId: recCatId,
        vendorId: recVendorId || null,
        title: recTitle.trim(),
        expenseType: 'operating',
        frequency: recFreq,
        customIntervalDays: recFreq === 'custom' ? Number(recIntervalDays) : null,
        expectedAmount: recAmount.trim(),
        startDate: recStartDate,
        autoApprove: false,
      });
      pushToast({ title: t('recurring.savedToast'), type: 'success' });
      setRecTitle('');
      setRecAmount('');
      await loadTabSpecific();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to save recurring schedule',
        type: 'error',
      });
    }
  };

  const handleRunRecurring = async () => {
    try {
      const res = await apiClient.runRecurringExpensesNow();
      pushToast({
        title: `${t('recurring.runNow')}: ${res.data.created} created (${res.data.skipped} skipped)`,
        type: 'success',
      });
      await Promise.all([loadCoreData(), loadTabSpecific()]);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to run schedules',
        type: 'error',
      });
    }
  };

  const handleToggleRecurring = async (r: RecurringExpenseData) => {
    try {
      await apiClient.updateRecurringExpense(r.id, { isActive: !r.isActive });
      await loadTabSpecific();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to update schedule',
        type: 'error',
      });
    }
  };

  const handleCreateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createMaintenanceRequest({
        propertyId: mntPropId || (properties[0]?.id ?? ''),
        roomId: mntRoomId || null,
        vendorId: mntVendorId || null,
        title: mntTitle.trim(),
        description: mntDesc.trim() || null,
        maintenanceCategory: mntCat,
        priority: mntPriority,
        estimatedCost: mntEstCost || '0.00',
        recordExpense: false,
      });
      pushToast({ title: t('maintenance.savedToast'), type: 'success' });
      setMntTitle('');
      setMntDesc('');
      await loadTabSpecific();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to create maintenance request',
        type: 'error',
      });
    }
  };

  const handleCompleteMaintenance = async (req: MaintenanceRequestData) => {
    const cost = (completeActuals[req.id] || req.estimatedCost || '0.00').trim();
    try {
      await apiClient.updateMaintenanceRequest(req.id, {
        status: 'completed',
        actualCost: cost,
        completionDate: todayIso,
        recordExpense: Number(cost) > 0,
      });
      pushToast({ title: t('maintenance.savedToast'), type: 'success' });
      await Promise.all([loadCoreData(), loadTabSpecific()]);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to complete maintenance request',
        type: 'error',
      });
    }
  };

  const handleCreateSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createStaffSalaryExpense({
        propertyId: salPropId || null,
        employeeReference: salEmpRef.trim(),
        employeeName: salEmpName.trim(),
        roleLabel: salRole.trim(),
        salaryPeriodKey: salPeriod.trim(),
        baseSalary: salBase.trim(),
        allowances: salAllow || '0.00',
        deductions: salDed || '0.00',
        paymentStatus: salStatus,
        paymentDate: salStatus === 'paid' ? todayIso : null,
        referenceNumber: salRef.trim() || null,
        createLinkedExpense: true,
      });
      pushToast({ title: t('salaries.savedToast'), type: 'success' });
      setSalEmpRef('');
      setSalEmpName('');
      setSalBase('');
      setSalRef('');
      await Promise.all([loadCoreData(), loadTabSpecific()]);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to record salary expense',
        type: 'error',
      });
    }
  };

  const handleSaveCashAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.upsertCashFlowAccount({
        propertyId: reportPropId || null,
        accountName: cashAccount?.accountName ?? 'PG Operating Cash Account',
        openingBalance: openingBalInput,
        openingBalanceDate: openingDateInput,
      });
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      await loadTabSpecific();
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to update opening balance',
        type: 'error',
      });
    }
  };

  const handleCreateOtherIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createOtherIncome({
        propertyId: incPropId || reportPropId || null,
        incomeCategory: incCat,
        title: incTitle.trim(),
        amount: incAmount.trim(),
        receivedDate: incDate,
        paymentMethod: incMethod,
      });
      pushToast({ title: t('expenses.savedToast'), type: 'success' });
      setIncTitle('');
      setIncAmount('');
      await Promise.all([loadCoreData(), loadTabSpecific()]);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to save other income',
        type: 'error',
      });
    }
  };

  const allTabs: readonly {
    key: ExpensesHubTab;
    label: string;
    visible: boolean;
    icon: typeof Wallet;
  }[] = [
    { key: 'dashboard', label: t('expenses.nav.dashboard'), visible: true, icon: BarChart3 },
    { key: 'list', label: t('expenses.nav.list'), visible: true, icon: FileText },
    {
      key: 'add',
      label: t('expenses.nav.add'),
      visible: hasPermission('expenses.create') || hasPermission('expenses.manage'),
      icon: Plus,
    },
    { key: 'categories', label: t('expenses.nav.categories'), visible: true, icon: Settings2 },
    { key: 'vendors', label: t('expenses.nav.vendors'), visible: true, icon: Building2 },
    {
      key: 'recurring',
      label: t('expenses.nav.recurring'),
      visible: hasPermission('recurring_expenses.manage') || hasPermission('expenses.view'),
      icon: RefreshCw,
    },
    {
      key: 'maintenance',
      label: t('expenses.nav.maintenance'),
      visible: hasPermission('maintenance.manage') || hasPermission('expenses.view'),
      icon: Wrench,
    },
    {
      key: 'salaries',
      label: t('expenses.nav.salaries'),
      visible: canViewSalaries,
      icon: Users,
    },
    {
      key: 'reports',
      label: t('expenses.nav.reports'),
      visible: canViewReports,
      icon: IndianRupee,
    },
  ];
  const tabs = allTabs.filter((tab) => tab.visible);

  return (
    <>
      <SeoHead
        title={t('seo.expenses.title')}
        description={t('seo.expenses.description')}
        basePath="/app/expenses"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink-primary">
              {t('expenses.title')}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('expenses.subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(hasPermission('accounting.reports.export') || hasPermission('expenses.manage')) && (
              <>
                <a
                  href={apiClient.getExpenseExportUrl({
                    propertyId: filterPropId || undefined,
                    status: filterStatus || undefined,
                    format: 'csv',
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t('expenses.actions.exportCsv')}</span>
                </a>
                <a
                  href={apiClient.getExpenseExportUrl({
                    propertyId: filterPropId || undefined,
                    status: filterStatus || undefined,
                    format: 'pdf',
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t('expenses.actions.exportPdf')}</span>
                </a>
              </>
            )}
          </div>
        </div>

        <nav
          aria-label={t('expenses.title')}
          className="flex flex-wrap gap-2 border-b border-line-subtle pb-3"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-brand-600 text-white dark:bg-brand-500'
                    : 'bg-surface-card text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {errorMsg && (
          <ErrorState
            title={t('expenses.title')}
            description={errorMsg}
            onRetry={() => void loadCoreData()}
          />
        )}

        {loading && !summary ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <Skeleton key={idx} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : null}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && summary && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-ink-muted">
                    {t('expenses.kpis.totalApproved')}
                  </p>
                  <p className="mt-2 text-xl font-bold text-ink-primary">
                    {formatCurrency(Number(summary.totalExpensesApproved))}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-ink-muted">
                    {t('expenses.kpis.thisMonth')}
                  </p>
                  <p className="mt-2 text-xl font-bold text-ink-primary">
                    {formatCurrency(Number(summary.thisMonthExpenses))}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-ink-muted">{t('expenses.kpis.paid')}</p>
                  <p className="mt-2 text-xl font-bold text-rose-600 dark:text-rose-400">
                    {formatCurrency(Number(summary.totalExpensesPaid))}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-ink-muted">{t('expenses.kpis.payable')}</p>
                  <p className="mt-2 text-xl font-bold text-amber-600 dark:text-amber-400">
                    {formatCurrency(Number(summary.totalExpensesPayable))}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-ink-muted">
                    {t('expenses.kpis.pendingApprovals')}
                  </p>
                  <p className="mt-2 text-xl font-bold text-ink-primary">
                    {summary.pendingApprovalCount}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-ink-muted">
                    {t('expenses.kpis.netCashBalance')}
                  </p>
                  <p
                    className={`mt-2 text-xl font-bold ${
                      Number(summary.netCashOperatingBalance) >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatCurrency(Number(summary.netCashOperatingBalance))}
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>{t('expenses.nav.categories')}</CardTitle>
                  <CardDescription>
                    {summary.fromDate} → {summary.toDate}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {summary.byCategory.length === 0 ? (
                    <EmptyState title={t('expenses.empty')} description={t('expenses.subtitle')} />
                  ) : (
                    <div className="space-y-3">
                      {summary.byCategory.slice(0, 6).map((c) => {
                        const maxTotal = Math.max(
                          1,
                          ...summary.byCategory.map((item) => Number(item.totalAmount)),
                        );
                        const pct = Math.min(
                          100,
                          Math.round((Number(c.totalAmount) / maxTotal) * 100),
                        );
                        return (
                          <div key={c.categoryId} className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="font-medium text-ink-primary">{c.categoryName}</span>
                              <span className="font-semibold text-ink-secondary">
                                {formatCurrency(Number(c.totalAmount))}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                              <div
                                className="h-full rounded-full bg-brand-600 dark:bg-brand-500"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('accounting.reports.cashTitle')}</CardTitle>
                  <CardDescription>{t('expenses.subtitle')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {summary.monthlyTrend.length === 0 ? (
                    <EmptyState title={t('expenses.empty')} description={t('expenses.subtitle')} />
                  ) : (
                    summary.monthlyTrend.slice(-6).map((pt) => (
                      <div
                        key={pt.monthKey}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle p-3 text-sm"
                      >
                        <span className="font-semibold text-ink-primary">{pt.monthKey}</span>
                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatCurrency(Number(pt.cashInflows))}
                          </span>
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatCurrency(Number(pt.expenseOutflows))}
                          </span>
                          <Badge variant={Number(pt.netCashMovement) >= 0 ? 'success' : 'warning'}>
                            {formatCurrency(Number(pt.netCashMovement))}
                          </Badge>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: EXPENSE LIST */}
        {activeTab === 'list' && (
          <div className="space-y-4">
            <Card>
              <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                  <Input
                    aria-label={t('common.search')}
                    placeholder={t('expenses.form.title')}
                    className="pl-9"
                    value={searchTerm}
                    onChange={(e) => {
                      setExpensePage(1);
                      setSearchTerm(e.target.value);
                    }}
                  />
                </div>
                <Select
                  aria-label={t('properties.title')}
                  value={filterPropId}
                  onChange={(e) => {
                    setExpensePage(1);
                    setFilterPropId(e.target.value);
                  }}
                  options={[
                    { value: '', label: t('dashboard.topNav.allProperties') },
                    ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                  ]}
                />
                <Select
                  aria-label={t('billing.invoices.status')}
                  value={filterStatus}
                  onChange={(e) => {
                    setExpensePage(1);
                    setFilterStatus((e.target.value as ExpenseStatus) || '');
                  }}
                  options={[
                    { value: '', label: t('billing.invoices.status') },
                    ...EXPENSE_STATUSES.map((st) => ({
                      value: st,
                      label: t(`expenses.status.${st}` as Parameters<typeof t>[0]),
                    })),
                  ]}
                />
                <Select
                  aria-label={t('expenses.form.type')}
                  value={filterType}
                  onChange={(e) => {
                    setExpensePage(1);
                    setFilterType((e.target.value as ExpenseType) || '');
                  }}
                  options={[
                    { value: '', label: t('expenses.form.type') },
                    ...EXPENSE_TYPES.map((tp) => ({ value: tp, label: tp.toUpperCase() })),
                  ]}
                />
                <label className="flex items-center gap-2 text-sm text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={includeArchived}
                    onChange={(e) => setIncludeArchived(e.target.checked)}
                    className="h-4 w-4 rounded border-line-strong"
                  />
                  <span>{t('expenses.status.archived')}</span>
                </label>
              </CardContent>
            </Card>

            {expenses.length === 0 ? (
              <EmptyState title={t('expenses.empty')} description={t('expenses.subtitle')} />
            ) : (
              <>
                <div className="hidden md:block">
                  <Table<ExpenseData>
                    caption={t('expenses.nav.list')}
                    rows={expenses}
                    rowKey={(row) => row.id}
                    columns={[
                      {
                        key: 'code',
                        header: '#',
                        render: (row) => (
                          <div>
                            <p className="font-semibold text-ink-primary">{row.expenseCode}</p>
                            <p className="text-xs text-ink-muted">{row.expenseDate}</p>
                          </div>
                        ),
                      },
                      {
                        key: 'title',
                        header: t('expenses.form.title'),
                        render: (row) => (
                          <div>
                            <p className="font-semibold text-ink-primary">{row.title}</p>
                            <p className="text-xs text-ink-secondary">
                              {row.categoryName}
                              {row.vendorName ? ` · ${row.vendorName}` : ''}
                              {row.propertyName ? ` · ${row.propertyName}` : ''}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'amount',
                        header: t('expenses.form.amount'),
                        align: 'right',
                        render: (row) => (
                          <div className="text-right">
                            <p className="font-bold text-ink-primary">
                              {formatCurrency(Number(row.amount))}
                            </p>
                            {Number(row.balanceDue) > 0 && (
                              <p className="text-xs text-amber-600 dark:text-amber-400">
                                {formatCurrency(Number(row.balanceDue))} due
                              </p>
                            )}
                          </div>
                        ),
                      },
                      {
                        key: 'status',
                        header: t('billing.invoices.status'),
                        render: (row) => (
                          <Badge variant={STATUS_BADGE[row.status]}>
                            {t(`expenses.status.${row.status}` as Parameters<typeof t>[0])}
                          </Badge>
                        ),
                      },
                      {
                        key: 'actions',
                        header: t('common.actions'),
                        align: 'right',
                        render: (row) => (
                          <Link
                            to={localizedPath(`/app/expenses/${row.id}`)}
                            className={buttonClassName({ variant: 'outline', size: 'sm' })}
                          >
                            {t('common.view')}
                          </Link>
                        ),
                      },
                    ]}
                  />
                </div>

                <div className="space-y-3 md:hidden">
                  {expenses.map((row) => (
                    <Card key={row.id}>
                      <CardContent className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs text-ink-muted">{row.expenseCode}</p>
                            <p className="font-semibold text-ink-primary">{row.title}</p>
                          </div>
                          <Badge variant={STATUS_BADGE[row.status]}>
                            {t(`expenses.status.${row.status}` as Parameters<typeof t>[0])}
                          </Badge>
                        </div>
                        <p className="text-xs text-ink-secondary">
                          {row.categoryName} · {row.expenseDate}
                        </p>
                        <div className="flex items-center justify-between pt-2">
                          <span className="font-bold text-ink-primary">
                            {formatCurrency(Number(row.amount))}
                          </span>
                          <Link
                            to={localizedPath(`/app/expenses/${row.id}`)}
                            className={buttonClassName({ variant: 'outline', size: 'sm' })}
                          >
                            {t('common.view')}
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {expenseTotalPages > 1 && (
                  <Pagination
                    currentPage={expensePage}
                    totalPages={expenseTotalPages}
                    onPageChange={setExpensePage}
                    previousLabel={t('common.previous')}
                    nextLabel={t('common.next')}
                    summaryText={t('common.pageOf', {
                      current: expensePage,
                      total: expenseTotalPages,
                    })}
                  />
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 3: ADD EXPENSE */}
        {activeTab === 'add' && (
          <Card>
            <CardHeader>
              <CardTitle>{t('expenses.nav.add')}</CardTitle>
              <CardDescription>{t('expenses.subtitle')}</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => void handleCreateExpense(e)}
                className="grid gap-4 md:grid-cols-2"
              >
                <Input
                  label={t('expenses.form.title')}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  required
                />
                <Select
                  label={t('expenses.form.category')}
                  value={formCatId}
                  onChange={(e) => setFormCatId(e.target.value)}
                  options={categories.map((c) => ({
                    value: c.id,
                    label: c.parentCategoryName
                      ? `${c.parentCategoryName} / ${c.displayName}`
                      : c.displayName,
                  }))}
                  required
                />
                <Select
                  label={t('properties.title')}
                  value={formPropId}
                  onChange={(e) => setFormPropId(e.target.value)}
                  options={[
                    { value: '', label: t('dashboard.topNav.allProperties') },
                    ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                  ]}
                />
                <Select
                  label={t('expenses.form.vendor')}
                  value={formVendorId}
                  onChange={(e) => setFormVendorId(e.target.value)}
                  options={[
                    { value: '', label: '-' },
                    ...vendors.map((v) => ({ value: v.id, label: v.vendorName })),
                  ]}
                />
                <Select
                  label={t('expenses.form.type')}
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as ExpenseType)}
                  options={EXPENSE_TYPES.map((tp) => ({ value: tp, label: tp.toUpperCase() }))}
                />
                <Input
                  label={t('expenses.form.amount')}
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="2500.00"
                  required
                />
                <Input
                  type="date"
                  label={t('expenses.form.date')}
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  required
                />
                <Input
                  type="date"
                  label={t('expenses.form.dueDate')}
                  value={formDueDate}
                  onChange={(e) => setFormDueDate(e.target.value)}
                />
                <Input
                  label={t('expenses.form.reference')}
                  value={formRef}
                  onChange={(e) => setFormRef(e.target.value)}
                />
                <div className="flex items-center gap-2 pt-6">
                  <input
                    id="submit-approval-chk"
                    type="checkbox"
                    checked={formSubmitApproval}
                    onChange={(e) => setFormSubmitApproval(e.target.checked)}
                    className="h-4 w-4 rounded border-line-strong"
                  />
                  <label
                    htmlFor="submit-approval-chk"
                    className="text-sm font-medium text-ink-primary"
                  >
                    {t('expenses.form.submitApproval')}
                  </label>
                </div>
                <div className="md:col-span-2">
                  <Textarea
                    label={t('expenses.form.notes')}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                  />
                </div>
                <div className="md:col-span-2">
                  <Button type="submit">{t('expenses.form.createBtn')}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* TAB 4: CATEGORIES & APPROVAL POLICY */}
        {activeTab === 'categories' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('expenses.nav.categories')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {hasPermission('expenses.categories.manage') && (
                  <form
                    onSubmit={(e) => void handleCreateCategory(e)}
                    className="grid gap-3 border-b border-line-subtle pb-4 sm:grid-cols-2"
                  >
                    <Input
                      label={t('expenses.form.title')}
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      required
                    />
                    <Input
                      label="Category Key"
                      value={catKey}
                      onChange={(e) => setCatKey(e.target.value)}
                      placeholder="solar_upkeep"
                      required
                    />
                    <Select
                      label="Parent Category"
                      value={catParentId}
                      onChange={(e) => setCatParentId(e.target.value)}
                      options={[
                        { value: '', label: 'Top-Level Category' },
                        ...categories
                          .filter((c) => !c.parentCategoryId)
                          .map((c) => ({ value: c.id, label: c.displayName })),
                      ]}
                    />
                    <Select
                      label={t('expenses.form.type')}
                      value={catDomain}
                      onChange={(e) => setCatDomain(e.target.value as ExpenseDomain)}
                      options={EXPENSE_TYPES.map((tp) => ({ value: tp, label: tp.toUpperCase() }))}
                    />
                    <div className="sm:col-span-2">
                      <Button type="submit" size="sm">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>{t('common.save')}</span>
                      </Button>
                    </div>
                  </form>
                )}

                <div className="max-h-96 space-y-2 overflow-y-auto">
                  {categories.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-lg border border-line-subtle p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">
                          {c.parentCategoryName
                            ? `${c.parentCategoryName} / ${c.displayName}`
                            : c.displayName}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {c.categoryKey} · {c.expenseDomain}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={c.isActive ? 'success' : 'neutral'}>
                          {c.isSystem ? 'System' : c.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                        {!c.isSystem && hasPermission('expenses.categories.manage') && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggleCategoryActive(c)}
                          >
                            {c.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span>Approval Thresholds & Segregation of Duties</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleSaveApprovalRule(e)} className="space-y-4">
                  <Input
                    label="Single-Level Limit (INR)"
                    value={ruleSingleMax}
                    onChange={(e) => setRuleSingleMax(e.target.value)}
                    disabled={!hasPermission('expenses.categories.manage')}
                  />
                  <Input
                    label="Multi-Level Escalation Threshold (INR)"
                    value={ruleMultiThresh}
                    onChange={(e) => setRuleMultiThresh(e.target.value)}
                    disabled={!hasPermission('expenses.categories.manage')}
                  />
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={ruleSoD}
                      onChange={(e) => setRuleSoD(e.target.checked)}
                      disabled={!hasPermission('expenses.categories.manage')}
                    />
                    <span>
                      Enforce Segregation of Duties (creators cannot approve own expenses)
                    </span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={ruleManagerAppr}
                      onChange={(e) => setRuleManagerAppr(e.target.checked)}
                      disabled={!hasPermission('expenses.categories.manage')}
                    />
                    <span>Allow Property Manager Level 1 approval below threshold</span>
                  </label>
                  {hasPermission('expenses.categories.manage') && (
                    <Button type="submit">{t('common.save')}</Button>
                  )}
                </form>
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 5: VENDORS */}
        {activeTab === 'vendors' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="w-72">
                <Input
                  placeholder={t('vendors.name')}
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                />
              </div>
              {hasPermission('vendors.manage') && (
                <a
                  href={apiClient.getVendorExportUrl('csv')}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t('expenses.actions.exportCsv')}</span>
                </a>
              )}
            </div>

            {hasPermission('vendors.manage') && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('vendors.add')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => void handleCreateVendor(e)}
                    className="grid gap-3 md:grid-cols-3"
                  >
                    <Input
                      label={t('vendors.name')}
                      value={vName}
                      onChange={(e) => setVName(e.target.value)}
                      required
                    />
                    <Input
                      label={t('vendors.business')}
                      value={vBiz}
                      onChange={(e) => setVBiz(e.target.value)}
                    />
                    <Input
                      label={t('vendors.phone')}
                      value={vPhone}
                      onChange={(e) => setVPhone(e.target.value)}
                      required
                    />
                    <Input
                      label={t('tenants.form.email')}
                      value={vEmail}
                      onChange={(e) => setVEmail(e.target.value)}
                    />
                    <Input
                      label={t('vendors.gstin')}
                      value={vGstin}
                      onChange={(e) => setVGstin(e.target.value)}
                    />
                    <Input
                      label={t('vendors.category')}
                      value={vCategory}
                      onChange={(e) => setVCategory(e.target.value)}
                    />
                    <Input
                      label="Bank Account Holder"
                      value={vBankHolder}
                      onChange={(e) => setVBankHolder(e.target.value)}
                    />
                    <Input
                      label="Bank Account Number"
                      value={vBankAcct}
                      onChange={(e) => setVBankAcct(e.target.value)}
                    />
                    <Input
                      label="IFSC Code"
                      value={vIfsc}
                      onChange={(e) => setVIfsc(e.target.value)}
                    />
                    <Input label="UPI ID" value={vUpi} onChange={(e) => setVUpi(e.target.value)} />
                    <div className="flex items-end md:col-span-2">
                      <Button type="submit">{t('vendors.add')}</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {vendors.length === 0 ? (
              <EmptyState title={t('vendors.title')} description={t('vendors.empty')} />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {vendors.map((v) => (
                  <Card key={v.id}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-xs text-ink-muted">{v.vendorCode}</p>
                          <h3 className="font-bold text-ink-primary">{v.vendorName}</h3>
                          <p className="text-xs text-ink-secondary">
                            {v.phoneNumber}
                            {v.gstin ? ` · GSTIN ${v.gstin}` : ''}
                          </p>
                        </div>
                        <Badge variant={v.status === 'active' ? 'success' : 'neutral'}>
                          {v.vendorCategory}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-subtle/50 p-2 text-xs">
                        <div>
                          <p className="text-ink-muted">Billed</p>
                          <p className="font-semibold">{formatCurrency(Number(v.totalBilled))}</p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Paid</p>
                          <p className="font-semibold text-emerald-600">
                            {formatCurrency(Number(v.totalPaid))}
                          </p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Payable</p>
                          <p className="font-semibold text-amber-600">
                            {formatCurrency(Number(v.outstandingPayable))}
                          </p>
                        </div>
                      </div>
                      {v.paymentDetailsMasked ? (
                        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('vendors.bankRestricted')}</span>
                        </p>
                      ) : v.paymentDetails ? (
                        <p className="text-xs text-ink-secondary">
                          {v.paymentDetails.bankAccountNumber
                            ? `Acct: ${v.paymentDetails.bankAccountNumber}`
                            : ''}
                          {v.paymentDetails.ifscCode ? ` · IFSC: ${v.paymentDetails.ifscCode}` : ''}
                          {v.paymentDetails.upiId ? ` · UPI: ${v.paymentDetails.upiId}` : ''}
                        </p>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleInspectVendor(v.id)}
                      >
                        {t('common.view')} Statement
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {selectedVendorStatement && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle>{selectedVendorStatement.vendor.vendorName} — Ledger</CardTitle>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedVendorStatement(null)}
                  >
                    Close
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2">
                  {selectedVendorStatement.expenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between rounded-lg border border-line-subtle p-3 text-sm"
                    >
                      <span>
                        {exp.expenseCode} · {exp.title} ({exp.expenseDate})
                      </span>
                      <span className="font-semibold">{formatCurrency(Number(exp.amount))}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* TAB 6: RECURRING SCHEDULES */}
        {activeTab === 'recurring' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold text-ink-primary">{t('recurring.title')}</h2>
              {hasPermission('recurring_expenses.manage') && (
                <Button onClick={() => void handleRunRecurring()}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('recurring.runNow')}</span>
                </Button>
              )}
            </div>

            {hasPermission('recurring_expenses.manage') && (
              <Card>
                <CardContent className="p-4">
                  <form
                    onSubmit={(e) => void handleCreateRecurring(e)}
                    className="grid gap-3 md:grid-cols-3"
                  >
                    <Input
                      label={t('expenses.form.title')}
                      value={recTitle}
                      onChange={(e) => setRecTitle(e.target.value)}
                      required
                    />
                    <Select
                      label={t('expenses.form.category')}
                      value={recCatId}
                      onChange={(e) => setRecCatId(e.target.value)}
                      options={categories.map((c) => ({ value: c.id, label: c.displayName }))}
                      required
                    />
                    <Select
                      label={t('properties.title')}
                      value={recPropId}
                      onChange={(e) => setRecPropId(e.target.value)}
                      options={[
                        { value: '', label: t('dashboard.topNav.allProperties') },
                        ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                      ]}
                    />
                    <Select
                      label={t('expenses.form.vendor')}
                      value={recVendorId}
                      onChange={(e) => setRecVendorId(e.target.value)}
                      options={[
                        { value: '', label: '-' },
                        ...vendors.map((v) => ({ value: v.id, label: v.vendorName })),
                      ]}
                    />
                    <Select
                      label={t('recurring.frequency')}
                      value={recFreq}
                      onChange={(e) => setRecFreq(e.target.value as RecurringExpenseFrequency)}
                      options={['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom'].map(
                        (f) => ({
                          value: f,
                          label: f.toUpperCase(),
                        }),
                      )}
                    />
                    {recFreq === 'custom' && (
                      <Input
                        type="number"
                        label="Interval (Days)"
                        value={recIntervalDays}
                        onChange={(e) => setRecIntervalDays(e.target.value)}
                      />
                    )}
                    <Input
                      label={t('expenses.form.amount')}
                      value={recAmount}
                      onChange={(e) => setRecAmount(e.target.value)}
                      required
                    />
                    <Input
                      type="date"
                      label={t('recurring.nextDate')}
                      value={recStartDate}
                      onChange={(e) => setRecStartDate(e.target.value)}
                      required
                    />
                    <div className="flex items-end">
                      <Button type="submit">{t('common.save')}</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              {recurringList.map((r) => (
                <Card key={r.id}>
                  <CardContent className="flex items-center justify-between p-4">
                    <div>
                      <p className="text-xs text-ink-muted">
                        {r.scheduleCode} · {r.frequency}
                      </p>
                      <p className="font-semibold text-ink-primary">{r.title}</p>
                      <p className="text-xs text-ink-secondary">
                        {formatCurrency(Number(r.expectedAmount))} · Next: {r.nextExecutionDate}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleToggleRecurring(r)}
                    >
                      {r.isActive ? 'Pause' : 'Resume'}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>

            {jobLogs.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Scheduler Job Logs</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {jobLogs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="flex justify-between rounded-lg border border-line-subtle p-2.5 text-xs"
                    >
                      <span>
                        {log.jobType} ({log.runKey})
                      </span>
                      <span>
                        Processed: {log.itemsProcessed} · Created: {log.itemsCreated} · {log.status}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* TAB 7: MAINTENANCE */}
        {activeTab === 'maintenance' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{t('maintenance.title')}</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => void handleCreateMaintenance(e)}
                  className="grid gap-3 md:grid-cols-3"
                >
                  <Select
                    label={t('properties.title')}
                    value={mntPropId || (properties[0]?.id ?? '')}
                    onChange={(e) => setMntPropId(e.target.value)}
                    options={properties.map((p) => ({ value: p.id, label: p.propertyName }))}
                    required
                  />
                  <Select
                    label={t('workspace.nav.roomsBeds')}
                    value={mntRoomId}
                    onChange={(e) => setMntRoomId(e.target.value)}
                    options={[
                      { value: '', label: '-' },
                      ...rooms.map((r) => ({
                        value: r.id,
                        label: `${r.roomNumber} (${r.roomName})`,
                      })),
                    ]}
                  />
                  <Select
                    label={t('expenses.form.vendor')}
                    value={mntVendorId}
                    onChange={(e) => setMntVendorId(e.target.value)}
                    options={[
                      { value: '', label: '-' },
                      ...vendors.map((v) => ({ value: v.id, label: v.vendorName })),
                    ]}
                  />
                  <Input
                    label={t('expenses.form.title')}
                    value={mntTitle}
                    onChange={(e) => setMntTitle(e.target.value)}
                    required
                  />
                  <Select
                    label={t('maintenance.category')}
                    value={mntCat}
                    onChange={(e) => setMntCat(e.target.value as MaintenanceCategory)}
                    options={MAINTENANCE_CATEGORIES.map((c) => ({
                      value: c,
                      label: c.toUpperCase(),
                    }))}
                  />
                  <Select
                    label={t('maintenance.priority')}
                    value={mntPriority}
                    onChange={(e) => setMntPriority(e.target.value as MaintenancePriority)}
                    options={MAINTENANCE_PRIORITIES.map((p) => ({
                      value: p,
                      label: p.toUpperCase(),
                    }))}
                  />
                  <Input
                    label={t('maintenance.estimatedCost')}
                    value={mntEstCost}
                    onChange={(e) => setMntEstCost(e.target.value)}
                  />
                  <Input
                    label={t('expenses.form.notes')}
                    value={mntDesc}
                    onChange={(e) => setMntDesc(e.target.value)}
                  />
                  <div className="flex items-end">
                    <Button type="submit">{t('common.save')}</Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <div className="space-y-3">
              {maintenanceList.map((m) => (
                <Card key={m.id}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs text-ink-muted">
                        {m.requestCode} · {m.propertyName}
                        {m.roomNumber ? ` · Room ${m.roomNumber}` : ''}
                      </p>
                      <p className="font-bold text-ink-primary">{m.title}</p>
                      <p className="text-xs text-ink-secondary">
                        Est: {formatCurrency(Number(m.estimatedCost))}
                        {m.actualCost ? ` · Actual: ${formatCurrency(Number(m.actualCost))}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={m.status === 'completed' ? 'success' : 'warning'}>
                        {m.status}
                      </Badge>
                      {m.status !== 'completed' && m.status !== 'cancelled' && (
                        <>
                          <Input
                            aria-label={t('maintenance.actualCost')}
                            placeholder={m.estimatedCost}
                            className="w-28"
                            value={completeActuals[m.id] ?? ''}
                            onChange={(e) =>
                              setCompleteActuals((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                          />
                          <Button size="sm" onClick={() => void handleCompleteMaintenance(m)}>
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>Complete & Link Expense</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* TAB 8: STAFF SALARIES */}
        {activeTab === 'salaries' && canViewSalaries && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{t('salaries.title')}</CardTitle>
                <CardDescription>{t('salaries.disclaimer')}</CardDescription>
              </CardHeader>
              {hasPermission('salary_expenses.manage') && (
                <CardContent>
                  <form
                    onSubmit={(e) => void handleCreateSalary(e)}
                    className="grid gap-3 md:grid-cols-3"
                  >
                    <Select
                      label={t('properties.title')}
                      value={salPropId}
                      onChange={(e) => setSalPropId(e.target.value)}
                      options={[
                        { value: '', label: t('dashboard.topNav.allProperties') },
                        ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                      ]}
                    />
                    <Input
                      label={t('salaries.employeeRef')}
                      value={salEmpRef}
                      onChange={(e) => setSalEmpRef(e.target.value)}
                      required
                    />
                    <Input
                      label={t('salaries.employeeName')}
                      value={salEmpName}
                      onChange={(e) => setSalEmpName(e.target.value)}
                      required
                    />
                    <Input
                      label={t('salaries.role')}
                      value={salRole}
                      onChange={(e) => setSalRole(e.target.value)}
                      required
                    />
                    <Input
                      label={t('salaries.period')}
                      value={salPeriod}
                      onChange={(e) => setSalPeriod(e.target.value)}
                      required
                    />
                    <Input
                      label="Base Salary (INR)"
                      value={salBase}
                      onChange={(e) => setSalBase(e.target.value)}
                      required
                    />
                    <Input
                      label="Allowances (INR)"
                      value={salAllow}
                      onChange={(e) => setSalAllow(e.target.value)}
                    />
                    <Input
                      label="Deductions (INR)"
                      value={salDed}
                      onChange={(e) => setSalDed(e.target.value)}
                    />
                    <Select
                      label={t('billing.invoices.status')}
                      value={salStatus}
                      onChange={(e) => setSalStatus(e.target.value as StaffSalaryStatus)}
                      options={['pending', 'approved', 'paid'].map((st) => ({
                        value: st,
                        label: st.toUpperCase(),
                      }))}
                    />
                    <Input
                      label={t('expenses.form.reference')}
                      value={salRef}
                      onChange={(e) => setSalRef(e.target.value)}
                    />
                    <div className="flex items-end md:col-span-2">
                      <Button type="submit">{t('common.save')}</Button>
                    </div>
                  </form>
                </CardContent>
              )}
            </Card>

            <div className="space-y-2">
              {salariesList.map((s) => (
                <Card key={s.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink-primary">
                        {s.employeeName} ({s.employeeReference}) · {s.roleLabel}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Period: {s.salaryPeriodKey}{' '}
                        {s.expenseCode ? `· Linked ${s.expenseCode}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-ink-primary">
                        {formatCurrency(Number(s.netPayable))}
                      </span>
                      <Badge variant={s.paymentStatus === 'paid' ? 'success' : 'warning'}>
                        {s.paymentStatus}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* TAB 9: REPORTS (P&L, CASH FLOW, OTHER INCOME) */}
        {activeTab === 'reports' && canViewReports && (
          <div className="space-y-6">
            <Card>
              <CardContent className="grid gap-3 p-4 sm:grid-cols-4">
                <Select
                  label={t('properties.title')}
                  value={reportPropId}
                  onChange={(e) => setReportPropId(e.target.value)}
                  options={[
                    { value: '', label: t('dashboard.topNav.allProperties') },
                    ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                  ]}
                />
                <Input
                  type="date"
                  label={t('dashboard.period.from')}
                  value={reportFrom}
                  onChange={(e) => setReportFrom(e.target.value)}
                />
                <Input
                  type="date"
                  label={t('dashboard.period.to')}
                  value={reportTo}
                  onChange={(e) => setReportTo(e.target.value)}
                />
                <div className="flex items-end">
                  <a
                    href={`${webEnv.apiBaseUrl}/api/v1/accounting/reports/export/pdf?fromDate=${reportFrom}&toDate=${reportTo}${reportPropId ? `&propertyId=${reportPropId}` : ''}`}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonClassName({ variant: 'primary', size: 'md' })}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{t('expenses.actions.exportPdf')}</span>
                  </a>
                </div>
              </CardContent>
            </Card>

            {pnlReport && (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>{t('accounting.reports.accrualTitle')}</CardTitle>
                    <CardDescription>{pnlReport.methodologyNote}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Rent Billed (Accrual)</span>
                      <span className="font-semibold">
                        {formatCurrency(Number(pnlReport.accrualBasis.rentRevenueBilled))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Confirmed Non-Rent Income</span>
                      <span className="font-semibold">
                        {formatCurrency(Number(pnlReport.accrualBasis.otherIncomeConfirmed))}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-line-subtle pt-2 font-bold">
                      <span>Total Approved Expenses</span>
                      <span>
                        {formatCurrency(Number(pnlReport.accrualBasis.totalApprovedExpenses))}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-brand-600">
                      <span>Accrual Operating Margin</span>
                      <span>
                        {formatCurrency(
                          Number(pnlReport.accrualBasis.accrualOperatingSurplusDeficit),
                        )}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t('accounting.reports.cashTitle')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Net Rent Collected (after Refunds)</span>
                      <span className="font-semibold">
                        {formatCurrency(Number(pnlReport.cashBasis.rentCollectionsNet))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Refunds Deducted</span>
                      <span className="font-semibold text-rose-600">
                        -{formatCurrency(Number(pnlReport.cashBasis.refundsDeducted))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Expense Settlements Paid</span>
                      <span className="font-semibold text-rose-600">
                        {formatCurrency(Number(pnlReport.cashBasis.expensePaymentsMade))}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-line-subtle pt-2 font-bold">
                      <span>Net Cash Flow</span>
                      <span>{formatCurrency(Number(pnlReport.cashBasis.netCashFlow))}</span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {cashFlowReport && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('accounting.reports.cashFlowTitle')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-lg bg-surface-subtle/50 p-3">
                      <p className="text-xs text-ink-muted">
                        {t('accounting.reports.openingBalance')}
                      </p>
                      <p className="mt-1 text-lg font-bold">
                        {formatCurrency(Number(cashFlowReport.openingCashBalance))}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-subtle/50 p-3">
                      <p className="text-xs text-ink-muted">
                        {t('accounting.reports.moneyReceived')}
                      </p>
                      <p className="mt-1 text-lg font-bold text-emerald-600">
                        {formatCurrency(Number(cashFlowReport.totalMoneyReceived))}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-subtle/50 p-3">
                      <p className="text-xs text-ink-muted">{t('accounting.reports.moneySpent')}</p>
                      <p className="mt-1 text-lg font-bold text-rose-600">
                        {formatCurrency(Number(cashFlowReport.moneySpentExpenses))}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-subtle/50 p-3">
                      <p className="text-xs text-ink-muted">
                        {t('accounting.reports.closingBalance')}
                      </p>
                      <p className="mt-1 text-lg font-bold text-ink-primary">
                        {formatCurrency(Number(cashFlowReport.closingCashBalance))}
                      </p>
                    </div>
                  </div>

                  {hasPermission('expenses.manage') && (
                    <form
                      onSubmit={(e) => void handleSaveCashAccount(e)}
                      className="grid gap-3 border-t border-line-subtle pt-4 sm:grid-cols-3"
                    >
                      <Input
                        label={t('accounting.reports.openingBalance')}
                        value={openingBalInput}
                        onChange={(e) => setOpeningBalInput(e.target.value)}
                      />
                      <Input
                        type="date"
                        label="Opening Date"
                        value={openingDateInput}
                        onChange={(e) => setOpeningDateInput(e.target.value)}
                      />
                      <div className="flex items-end">
                        <Button type="submit" size="sm">
                          {t('common.save')}
                        </Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle>{t('accounting.reports.otherIncomeTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {(hasPermission('expenses.create') || hasPermission('expenses.manage')) && (
                  <form
                    onSubmit={(e) => void handleCreateOtherIncome(e)}
                    className="grid gap-3 md:grid-cols-3"
                  >
                    <Input
                      label={t('expenses.form.title')}
                      value={incTitle}
                      onChange={(e) => setIncTitle(e.target.value)}
                      required
                    />
                    <Select
                      label="Category"
                      value={incCat}
                      onChange={(e) => setIncCat(e.target.value as OtherIncomeCategory)}
                      options={OTHER_INCOME_CATEGORIES.map((c) => ({
                        value: c,
                        label: c.replaceAll('_', ' ').toUpperCase(),
                      }))}
                    />
                    <Input
                      label={t('expenses.form.amount')}
                      value={incAmount}
                      onChange={(e) => setIncAmount(e.target.value)}
                      required
                    />
                    <Input
                      type="date"
                      label={t('expenses.form.date')}
                      value={incDate}
                      onChange={(e) => setIncDate(e.target.value)}
                      required
                    />
                    <Select
                      label="Method"
                      value={incMethod}
                      onChange={(e) => setIncMethod(e.target.value as PaymentMethod)}
                      options={PAYMENT_METHODS.map((m) => ({ value: m, label: m.toUpperCase() }))}
                    />
                    <Select
                      label={t('properties.title')}
                      value={incPropId}
                      onChange={(e) => setIncPropId(e.target.value)}
                      options={[
                        { value: '', label: t('dashboard.topNav.allProperties') },
                        ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                      ]}
                    />
                    <div className="md:col-span-3">
                      <Button type="submit" size="sm">
                        {t('common.save')}
                      </Button>
                    </div>
                  </form>
                )}
                {otherIncomes.map((inc) => (
                  <div
                    key={inc.id}
                    className="flex justify-between rounded-lg border border-line-subtle p-3 text-sm"
                  >
                    <span>
                      {inc.incomeCode} · {inc.title} ({inc.receivedDate})
                    </span>
                    <span className="font-semibold text-emerald-600">
                      +{formatCurrency(Number(inc.amount))}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
