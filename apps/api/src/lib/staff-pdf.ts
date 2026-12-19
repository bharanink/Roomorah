import type { StaffPayrollData } from '@roomorah/shared-types';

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

export function buildSalarySlipPdf(orgName: string, payroll: StaffPayrollData): Buffer {
  const lines: string[] = [
    `ROOMORAH PAYROLL SALARY SLIP - ${orgName}`,
    `================================================================`,
    `Payroll Code : ${payroll.payrollCode}    Period : ${payroll.payrollPeriodKey}`,
    `Date Range   : ${payroll.periodStart} to ${payroll.periodEnd}`,
    `Status       : ${payroll.status.toUpperCase()}`,
    `----------------------------------------------------------------`,
    `Employee     : ${payroll.staffName} (${payroll.staffCode})`,
    `Designation  : ${payroll.designation}`,
    `Property     : ${payroll.propertyName ?? 'Organization-Wide'}`,
    `----------------------------------------------------------------`,
    `ATTENDANCE & LEAVE SUMMARY`,
    `Working Days : ${payroll.workingDays}   Present : ${payroll.presentDays}   Half : ${payroll.halfDays}`,
    `Absent Days  : ${payroll.absentDays}   Unpaid Leave : ${payroll.unpaidLeaveDays}   Paid Leave : ${payroll.paidLeaveDays}`,
    `----------------------------------------------------------------`,
    `EARNINGS & DEDUCTIONS (${payroll.currency})`,
    `Basic Salary         : INR ${payroll.basicAmount}`,
    `Allowances           : INR ${payroll.allowancesAmount}`,
    `Bonuses              : INR ${payroll.bonusesAmount}`,
    `Gross Earnings       : INR ${payroll.grossEarnings}`,
    `Attendance Deduction : INR ${payroll.attendanceDeduction}`,
    `Other Deductions     : INR ${payroll.otherDeductions}`,
    `----------------------------------------------------------------`,
    `NET PAYABLE          : INR ${payroll.netPayable}`,
    `PAID TO DATE         : INR ${payroll.paidAmount}`,
    `BALANCE DUE          : INR ${payroll.balanceDue}`,
    `----------------------------------------------------------------`,
  ];

  if (payroll.payments.length > 0) {
    lines.push('RECORDED SALARY PAYMENTS:');
    for (const pay of payroll.payments.slice(0, 8)) {
      lines.push(
        `  - ${pay.paymentCode} | ${pay.paymentDate} | ${pay.paymentMethod.toUpperCase()} | INR ${pay.amount}${pay.transactionReference ? ` | Ref: ${pay.transactionReference}` : ''}`,
      );
    }
  } else {
    lines.push('RECORDED SALARY PAYMENTS: None yet');
  }

  return renderLinesToPdf(lines);
}
