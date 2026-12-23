import type { PaymentReceiptData } from '@roomorah/shared-types';
import {
  PDF_COLORS,
  PdfPageCanvas,
  buildDocumentSealCode,
  buildMultiPagePdfDocument,
  formatPdfMoney,
  truncateText,
} from './pdf-document.js';

/**
 * Generates a branded executive `%PDF-1.4` payment receipt containing full immutable
 * transaction snapshots, 3-step balance reconciliation boxes, and correction seals.
 */
export function buildPaymentReceiptPdf(receipt: PaymentReceiptData): Buffer {
  const issuedDay = receipt.paymentDate.slice(0, 10);
  const sealCode = buildDocumentSealCode('RCP', receipt.receiptNumber, issuedDay);
  const page = new PdfPageCanvas();

  page.drawBanner({
    brandTitle: receipt.organizationNameSnapshot || 'Roomorah PG',
    brandSubtitle: receipt.propertyDetailsSnapshot,
    docPill: 'OFFICIAL RECEIPT',
    docNumber: receipt.receiptNumber,
    sealCode,
    statusLabel: receipt.paymentStatusSnapshot.replace(/_/g, ' '),
    statusRaw: receipt.paymentStatusSnapshot,
    accentColor: PDF_COLORS.teal,
  });

  // Two-column From / Resident cards
  page.drawInfoCard({
    x: 36,
    topY: 134,
    w: 254,
    h: 94,
    eyebrow: 'Property & Collector',
    title: receipt.organizationNameSnapshot,
    accentColor: PDF_COLORS.teal,
    lines: [
      `Property: ${receipt.propertyDetailsSnapshot}`,
      `Received By: ${receipt.receivedByName ?? 'Roomorah Automated Gateway'}`,
      `Payment Date: ${receipt.paymentDate.slice(0, 19).replace('T', ' ')} UTC`,
    ],
  });

  page.drawInfoCard({
    x: 305,
    topY: 134,
    w: 254,
    h: 94,
    eyebrow: 'Payer / Resident Details',
    title: `${receipt.tenantNameSnapshot} (${receipt.tenantCodeSnapshot})`,
    accentColor: PDF_COLORS.indigo,
    lines: [
      `Invoice Reference: ${receipt.invoiceNumberSnapshot}`,
      `Payment Method: ${receipt.paymentMethod.replace(/_/g, ' ').toUpperCase()}`,
      `Transaction Ref: ${receipt.transactionReference ?? 'Cash / Direct Settlement'}`,
    ],
  });

  // Hero Emerald/Midnight Verification Strip
  page.strokeRect(36, 244, 523, 82, PDF_COLORS.emerald, 1, PDF_COLORS.emeraldSoft);
  page.fillRect(36, 244, 6, 82, PDF_COLORS.emerald);

  page.text('PAYMENT ACKNOWLEDGEMENT', 54, 265, {
    font: 'F2',
    size: 8.5,
    color: PDF_COLORS.emerald,
  });
  page.text(`Receipt No: ${receipt.receiptNumber}`, 54, 286, {
    font: 'F3',
    size: 11,
    color: PDF_COLORS.slate900,
  });
  page.text(
    `Applied cleanly against Invoice ${receipt.invoiceNumberSnapshot} via ${receipt.paymentMethod.toUpperCase()}`,
    54,
    306,
    {
      font: 'F1',
      size: 8.5,
      color: PDF_COLORS.slate700,
    },
  );

  page.text('AMOUNT RECEIVED', 543, 266, {
    font: 'F2',
    size: 8,
    color: PDF_COLORS.slate500,
    align: 'right',
  });
  page.text(formatPdfMoney(receipt.amountReceived), 543, 297, {
    font: 'F2',
    size: 20,
    color: PDF_COLORS.emerald,
    align: 'right',
  });

  // Three-column Balance Reconciliation Boxes
  const boxes = [
    {
      title: 'PREVIOUS OUTSTANDING',
      value: formatPdfMoney(receipt.previousOutstanding),
      accent: PDF_COLORS.slate500,
      bg: PDF_COLORS.slate50,
    },
    {
      title: 'CREDITED PAYMENT',
      value: formatPdfMoney(receipt.amountReceived),
      accent: PDF_COLORS.emerald,
      bg: PDF_COLORS.emeraldSoft,
    },
    {
      title: 'REMAINING BALANCE',
      value: formatPdfMoney(receipt.remainingBalance),
      accent: PDF_COLORS.indigo,
      bg: PDF_COLORS.indigoSoft,
    },
  ];

  let bx = 36;
  const bw = 166;
  for (const box of boxes) {
    page.strokeRect(bx, 344, bw, 68, PDF_COLORS.slate300, 0.8, box.bg);
    page.fillRect(bx, 344, bw, 3, box.accent);
    page.text(box.title, bx + 12, 366, {
      font: 'F2',
      size: 7.5,
      color: box.accent,
    });
    page.text(box.value, bx + 12, 392, {
      font: 'F2',
      size: 13,
      color: PDF_COLORS.slate900,
    });
    bx += bw + 12.5;
  }

  // Immutable Verification or Reversal Notice Card
  if (receipt.supersededByReceiptId || receipt.isCorrection) {
    page.strokeRect(36, 430, 523, 62, PDF_COLORS.rose, 1, PDF_COLORS.roseSoft);
    page.text('NOTICE: REVERSAL OR CORRECTION RECORD', 48, 452, {
      font: 'F2',
      size: 9,
      color: PDF_COLORS.rose,
    });
    page.text(
      truncateText(
        `This payment was reversed or adjusted cleanly in ledger. Reference: ${receipt.supersededByReceiptId ?? 'Adjustment Entry'}`,
        84,
      ),
      48,
      472,
      {
        font: 'F1',
        size: 8.8,
        color: PDF_COLORS.slate900,
      },
    );
  } else {
    page.strokeRect(36, 430, 523, 62, PDF_COLORS.slate300, 0.75, PDF_COLORS.slate50);
    page.text('IMMUTABLE AUDIT GUARANTEE', 48, 452, {
      font: 'F2',
      size: 8.5,
      color: PDF_COLORS.indigo,
    });
    page.text(
      'Confirmed payment receipts cannot be silently altered. Any refund or adjustment creates an audited linked record.',
      48,
      471,
      {
        font: 'F1',
        size: 8.5,
        color: PDF_COLORS.slate700,
      },
    );
  }

  page.drawFooter(
    sealCode,
    'Roomorah Official Payment Receipt | Generated from immutable ledger record',
  );

  return buildMultiPagePdfDocument([page]);
}
