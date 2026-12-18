import type {
  CashFlowReportData,
  ExpenseData,
  ProfitLossReportData,
  VendorData,
} from '@roomorah/shared-types';

function csvCell(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function renderLinesToPdf(lines: readonly string[]): Buffer {
  const streamOps = ['BT', '/F1 8.5 Tf', '36 760 Td', '13 TL'];
  lines.slice(0, 54).forEach((line, index) => {
    const escaped = escapePdfText(line);
    if (index === 0) {
      streamOps.push(`(${escaped}) Tj`);
    } else {
      streamOps.push(`T* (${escaped}) Tj`);
    }
  });
  streamOps.push('ET');
  const contentStream = streamOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'ascii')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const offsets: number[] = [];
  let cursor = Buffer.byteLength(header, 'ascii');
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += Buffer.byteLength(obj, 'ascii');
  }
  const xrefHeader = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  const xrefEntries = offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;

  return Buffer.from(header + objects.join('') + xrefHeader + xrefEntries + trailer, 'ascii');
}

export function buildExpensesCsv(expenses: readonly ExpenseData[]): string {
  const headers = [
    'Expense Code',
    'Title',
    'Category',
    'Type',
    'Property',
    'Vendor',
    'Date',
    'Due Date',
    'Status',
    'Amount (INR)',
    'Paid (INR)',
    'Balance Due (INR)',
    'Reference',
  ];
  const rows = expenses.map((e) =>
    [
      csvCell(e.expenseCode),
      csvCell(e.title),
      csvCell(e.categoryName),
      csvCell(e.expenseType),
      csvCell(e.propertyName ?? 'Organization Overhead'),
      csvCell(e.vendorName ?? ''),
      csvCell(e.expenseDate),
      csvCell(e.dueDate ?? ''),
      csvCell(e.status),
      csvCell(e.amount),
      csvCell(e.paidAmount),
      csvCell(e.balanceDue),
      csvCell(e.referenceNumber ?? ''),
    ].join(','),
  );
  return [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

export function buildExpensesPdf(orgName: string, expenses: readonly ExpenseData[]): Buffer {
  const lines: string[] = [
    `ROOMORAH EXPENSE REGISTER - ${orgName}`,
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    '----------------------------------------------------------------------------------------------',
    'Code           | Title                      | Category       | Date       | Status   | Amount',
    '----------------------------------------------------------------------------------------------',
  ];
  for (const exp of expenses.slice(0, 40)) {
    lines.push(
      `${exp.expenseCode.padEnd(14).slice(0, 14)} | ${exp.title.padEnd(26).slice(0, 26)} | ${exp.categoryName.padEnd(14).slice(0, 14)} | ${exp.expenseDate} | ${exp.status.padEnd(8).slice(0, 8)} | INR ${exp.amount}`,
    );
  }
  return renderLinesToPdf(lines);
}

export function buildVendorsCsv(vendors: readonly VendorData[]): string {
  const headers = [
    'Vendor Code',
    'Vendor Name',
    'Business Name',
    'Category',
    'Phone',
    'Email',
    'GSTIN',
    'Status',
    'Total Billed (INR)',
    'Total Paid (INR)',
    'Outstanding Payable (INR)',
  ];
  const rows = vendors.map((v) =>
    [
      csvCell(v.vendorCode),
      csvCell(v.vendorName),
      csvCell(v.businessName ?? ''),
      csvCell(v.vendorCategory),
      csvCell(v.phoneNumber),
      csvCell(v.email ?? ''),
      csvCell(v.gstin ?? ''),
      csvCell(v.status),
      csvCell(v.totalBilled ?? '0.00'),
      csvCell(v.totalPaid ?? '0.00'),
      csvCell(v.outstandingPayable ?? '0.00'),
    ].join(','),
  );
  return [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

export function buildAccountingReportPdf(
  orgName: string,
  pnl: ProfitLossReportData,
  cashFlow: CashFlowReportData,
): Buffer {
  const lines: string[] = [
    `ROOMORAH FINANCIAL REPORT (ACCRUAL P&L + CASH FLOW) - ${orgName}`,
    `Period: ${pnl.fromDate} to ${pnl.toDate} | Currency: ${pnl.currency}`,
    '----------------------------------------------------------------------------------------------',
    'ACCRUAL-BASIS OPERATING SUMMARY',
    `  Rent Revenue Billed              : INR ${pnl.accrualBasis.rentRevenueBilled}`,
    `  Other Confirmed Income           : INR ${pnl.accrualBasis.otherIncomeConfirmed}`,
    `  Total Accrual Revenue            : INR ${pnl.accrualBasis.totalAccrualRevenue}`,
    `  Operating Expenses (Approved)    : INR ${pnl.accrualBasis.operatingExpensesApproved}`,
    `  Utility Expenses (Approved)      : INR ${pnl.accrualBasis.utilityExpensesApproved}`,
    `  Maintenance Expenses (Approved)  : INR ${pnl.accrualBasis.maintenanceExpensesApproved}`,
    `  Staff Salary Expenses (Approved) : INR ${pnl.accrualBasis.salaryExpensesApproved}`,
    `  Asset Expenses (Approved)        : INR ${pnl.accrualBasis.assetExpensesApproved}`,
    `  Total Approved Expenses          : INR ${pnl.accrualBasis.totalApprovedExpenses}`,
    `  Accrual Operating Surplus/Deficit: INR ${pnl.accrualBasis.accrualOperatingSurplusDeficit}`,
    '----------------------------------------------------------------------------------------------',
    'CASH-BASIS OPERATING SUMMARY & CASH FLOW STATEMENT',
    `  Opening Cash Balance             : INR ${cashFlow.openingCashBalance}`,
    `  Rent Collections Gross           : INR ${pnl.cashBasis.rentCollectionsGross}`,
    `  Less Refunds                     : -INR ${pnl.cashBasis.refundsDeducted}`,
    `  Rent Collections Net             : INR ${cashFlow.moneyReceivedRentNet}`,
    `  Other Income Cash Received       : INR ${cashFlow.moneyReceivedOtherIncome}`,
    `  Less Expense Payments Paid       : -INR ${cashFlow.moneySpentExpenses}`,
    `  Net Cash Movement                : INR ${cashFlow.netCashMovement}`,
    `  Closing Cash Balance             : INR ${cashFlow.closingCashBalance}`,
    '----------------------------------------------------------------------------------------------',
    pnl.methodologyNote.slice(0, 92),
  ];
  return renderLinesToPdf(lines);
}
