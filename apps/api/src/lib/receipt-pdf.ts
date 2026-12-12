import type { PaymentReceiptData } from '@roomorah/shared-types';

function escapePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates an ASCII `%PDF-1.4` binary payment receipt containing full immutable
 * transaction snapshots, outstanding balances, and correction markings if superseded.
 */
export function buildPaymentReceiptPdf(receipt: PaymentReceiptData): Buffer {
  const lines: string[] = [
    `ROOMORAH PAYMENT RECEIPT - ${receipt.receiptNumber}`,
    `Organization : ${receipt.organizationNameSnapshot}`,
    `Property     : ${receipt.propertyDetailsSnapshot}`,
    '----------------------------------------------------------------------------------------',
    `Tenant       : ${receipt.tenantNameSnapshot} (${receipt.tenantCodeSnapshot})`,
    `Invoice Ref  : ${receipt.invoiceNumberSnapshot}`,
    `Payment Date : ${receipt.paymentDate.slice(0, 19).replace('T', ' ')} UTC`,
    `Method       : ${receipt.paymentMethod.toUpperCase()}`,
    `Tx Reference : ${receipt.transactionReference ?? 'N/A'}`,
    `Status       : ${receipt.paymentStatusSnapshot.toUpperCase()}`,
    `Received By  : ${receipt.receivedByName ?? 'Roomorah Automated Gateway'}`,
    '----------------------------------------------------------------------------------------',
    `Previous Outstanding Balance : INR ${receipt.previousOutstanding}`,
    `AMOUNT RECEIVED              : INR ${receipt.amountReceived}`,
    `Remaining Invoice Balance    : INR ${receipt.remainingBalance}`,
    '----------------------------------------------------------------------------------------',
  ];

  if (receipt.supersededByReceiptId || receipt.isCorrection) {
    lines.push(
      receipt.supersededByReceiptId
        ? `NOTICE: This original receipt has been superseded by correction receipt ${receipt.supersededByReceiptId}.`
        : 'NOTICE: This is a correction / reversal adjustment receipt referencing the original transaction.',
    );
  }

  lines.push('Thank you for your payment — Roomorah PG Management SaaS');

  const streamOps = ['BT', '/F1 9 Tf', '40 760 Td', '14 TL'];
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
