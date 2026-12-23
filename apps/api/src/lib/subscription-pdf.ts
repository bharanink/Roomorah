import type { SubscriptionInvoiceData } from '@roomorah/shared-types';

function escapePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a `%PDF-1.4` binary GST tax invoice for a Roomorah SaaS subscription,
 * containing Roomorah branding, customer details, plan details, billing period,
 * Indian CGST/SGST tax breakdown, status, and payment gateway reference.
 */
export function buildSubscriptionInvoicePdf(invoice: SubscriptionInvoiceData): Buffer {
  const lines: string[] = [
    `ROOMORAH SAAS TAX INVOICE - ${invoice.invoiceNumber}`,
    'Supplier : Roomorah Technologies (PG Management SaaS Platform)',
    'SAC Code : 998314 (Cloud Software & SaaS Platform Services) | Country: India',
    '----------------------------------------------------------------------------------------',
    `Customer : ${invoice.customerNameSnapshot}`,
    `Email    : ${invoice.customerEmailSnapshot ?? 'N/A'} | Customer GSTIN: ${invoice.customerGstinSnapshot ?? 'Unregistered'}`,
    `Plan     : ${invoice.planNameSnapshot} (${invoice.billingCycle.toUpperCase()})`,
    `Period   : ${invoice.periodStart.slice(0, 10)} to ${invoice.periodEnd.slice(0, 10)}`,
    `Issued   : ${invoice.issuedAt.slice(0, 10)} | Due: ${invoice.dueAt.slice(0, 10)} | Status: ${invoice.status.toUpperCase()}`,
    `Gateway  : ${invoice.gatewayReference ?? 'Pending Verification'}`,
    '----------------------------------------------------------------------------------------',
    `Subscription Subtotal             : INR ${invoice.subtotalAmount}`,
    `Promotional Discount              : -INR ${invoice.discountAmount}`,
    `Taxable Value                     : INR ${invoice.taxableAmount}`,
    `CGST (${invoice.cgstRatePercent}%)                      : INR ${invoice.cgstAmount}`,
    `SGST (${invoice.sgstRatePercent}%)                      : INR ${invoice.sgstAmount}`,
    `Total Tax (GST)                   : INR ${invoice.taxAmount}`,
    '----------------------------------------------------------------------------------------',
    `TOTAL INVOICE AMOUNT              : INR ${invoice.totalAmount}`,
    `AMOUNT PAID                       : INR ${invoice.amountPaid}`,
    '----------------------------------------------------------------------------------------',
    invoice.paidAt
      ? `Paid Timestamp: ${invoice.paidAt.slice(0, 19).replace('T', ' ')} UTC`
      : 'Payment pending completion via verified Razorpay gateway.',
    'Thank you for powering your PG business with Roomorah!',
  ];

  const streamOps = ['BT', '/F1 8.5 Tf', '36 760 Td', '14 TL'];
  lines.forEach((line, index) => {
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
