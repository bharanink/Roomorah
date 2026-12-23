import type { InvoiceDetailData } from '@roomorah/shared-types';
import {
  PDF_COLORS,
  type PdfColor,
  PdfPageCanvas,
  buildDocumentSealCode,
  buildMultiPagePdfDocument,
  formatPdfMoney,
  truncateText,
} from './pdf-document.js';

/**
 * Generates a branded executive `%PDF-1.4` rent statement & tax invoice
 * featuring Roomorah's midnight-indigo banner, verification seal, architectural cards,
 * striped line-item ledger, proration callouts, and balance summary block.
 */
export function buildInvoicePdf(invoice: InvoiceDetailData): Buffer {
  const sealCode = buildDocumentSealCode('INV', invoice.invoiceNumber, invoice.invoiceDate);
  const pages: PdfPageCanvas[] = [];

  const drawHeader = (page: PdfPageCanvas, pageLabel?: string) => {
    page.drawBanner({
      brandTitle: invoice.organizationNameSnapshot || 'Roomorah PG',
      brandSubtitle: `${invoice.propertyNameSnapshot} | ${invoice.propertyAddressSnapshot}`,
      docPill: pageLabel ? `RENT INVOICE (${pageLabel})` : 'RENT INVOICE',
      docNumber: invoice.invoiceNumber,
      sealCode,
      statusLabel: invoice.status.replace(/_/g, ' '),
      statusRaw: invoice.status,
      accentColor: PDF_COLORS.indigo,
    });
  };

  const page1 = new PdfPageCanvas();
  pages.push(page1);
  drawHeader(page1);

  // Two-column From / To Architectural Cards
  page1.drawInfoCard({
    x: 36,
    topY: 132,
    w: 254,
    h: 92,
    eyebrow: 'Issued By / Property',
    title: invoice.organizationNameSnapshot,
    accentColor: PDF_COLORS.indigo,
    lines: [
      `Property: ${invoice.propertyNameSnapshot}`,
      invoice.propertyAddressSnapshot,
      `Period: ${invoice.periodStart} to ${invoice.periodEnd}`,
      `Cycle Key: ${invoice.billingPeriodKey}`,
    ],
  });

  page1.drawInfoCard({
    x: 305,
    topY: 132,
    w: 254,
    h: 92,
    eyebrow: 'Billed To / Resident',
    title: `${invoice.tenantNameSnapshot} (${invoice.tenantCodeSnapshot})`,
    accentColor: PDF_COLORS.teal,
    lines: [
      `Accommodation: Room ${invoice.roomNumberSnapshot} | Bed ${invoice.bedLabelSnapshot}`,
      `Invoice Date: ${invoice.invoiceDate}`,
      `Payment Due Date: ${invoice.dueDate}`,
      `Status: ${invoice.status.replace(/_/g, ' ').toUpperCase()}`,
    ],
  });

  let cursorY = 236;

  // Proration Notice Banner (when applicable)
  if (invoice.prorationDetails.isProrated) {
    page1.strokeRect(36, cursorY, 523, 36, PDF_COLORS.amber, 0.85, PDF_COLORS.amberSoft);
    page1.text('PRORATED BILLING NOTICE', 46, cursorY + 14, {
      font: 'F2',
      size: 7.5,
      color: PDF_COLORS.amber,
    });
    page1.text(
      truncateText(
        `Method: ${invoice.prorationDetails.method} | ${invoice.prorationDetails.eligibleDays}/${invoice.prorationDetails.totalDaysInPeriod} eligible days from agreed monthly rent ${formatPdfMoney(invoice.baseMonthlyRent)}`,
        86,
      ),
      46,
      cursorY + 27,
      {
        font: 'F1',
        size: 8.5,
        color: PDF_COLORS.slate900,
      },
    );
    cursorY += 48;
  }

  // Line-Item Ledger Table Header
  const drawTableHeader = (p: PdfPageCanvas, startY: number): number => {
    p.strokeRect(36, startY, 523, 24, PDF_COLORS.slate300, 0.75, PDF_COLORS.indigoSoft);
    p.text('LINE ITEM DESCRIPTION', 46, startY + 15.5, {
      font: 'F2',
      size: 8,
      color: PDF_COLORS.indigoDark,
    });
    p.text('QTY', 402, startY + 15.5, {
      font: 'F2',
      size: 8,
      color: PDF_COLORS.indigoDark,
      align: 'right',
    });
    p.text('AMOUNT (INR)', 547, startY + 15.5, {
      font: 'F2',
      size: 8,
      color: PDF_COLORS.indigoDark,
      align: 'right',
    });
    return startY + 24;
  };

  cursorY = drawTableHeader(page1, cursorY);

  let currentPage = page1;
  const maxRowsBottom = 560;
  let rowIndex = 0;

  for (const item of invoice.items) {
    if (cursorY + 24 > maxRowsBottom && currentPage === page1) {
      currentPage.drawFooter(sealCode, 'Continued on page 2');
      const nextPage = new PdfPageCanvas();
      pages.push(nextPage);
      drawHeader(nextPage, 'Page 2');
      cursorY = drawTableHeader(nextPage, 134);
      currentPage = nextPage;
      rowIndex = 0;
    }

    const rowBg = rowIndex % 2 === 1 ? PDF_COLORS.slate50 : PDF_COLORS.white;
    currentPage.fillRect(36, cursorY, 523, 22, rowBg);
    currentPage.drawLine(36, cursorY + 22, 559, cursorY + 22, PDF_COLORS.slate100, 0.6);

    currentPage.text(truncateText(item.description, 56), 46, cursorY + 14.5, {
      font: 'F1',
      size: 8.8,
      color: PDF_COLORS.slate900,
    });
    currentPage.text(String(item.quantity), 402, cursorY + 14.5, {
      font: 'F3',
      size: 8.5,
      color: PDF_COLORS.slate700,
      align: 'right',
    });
    currentPage.text(formatPdfMoney(item.amount), 547, cursorY + 14.5, {
      font: 'F2',
      size: 8.8,
      color: PDF_COLORS.slate900,
      align: 'right',
    });

    cursorY += 22;
    rowIndex += 1;
  }

  // Border around full table section
  currentPage.drawLine(36, cursorY, 559, cursorY, PDF_COLORS.slate300, 0.8);
  cursorY += 16;

  // Ensure Summary fits cleanly above footer (footer starts at 782)
  if (cursorY + 188 > 772) {
    currentPage.drawFooter(sealCode, 'Summary continued on next page');
    const summaryPage = new PdfPageCanvas();
    pages.push(summaryPage);
    drawHeader(summaryPage, `Page ${pages.length}`);
    currentPage = summaryPage;
    cursorY = 136;
  }

  // Left Reference Card
  currentPage.strokeRect(36, cursorY, 248, 128, PDF_COLORS.slate300, 0.75, PDF_COLORS.slate50);
  currentPage.fillRect(36, cursorY, 248, 3, PDF_COLORS.teal);
  currentPage.text('AGREEMENT & LEDGER SNAPSHOT', 48, cursorY + 18, {
    font: 'F2',
    size: 7.5,
    color: PDF_COLORS.teal,
  });
  const refLines = [
    `Base Monthly Rent: ${formatPdfMoney(invoice.baseMonthlyRent)}`,
    `Prorated Rent: ${formatPdfMoney(invoice.proratedRent)}`,
    `Previous Outstanding Ref: ${formatPdfMoney(invoice.previousOutstandingReference)}`,
    'Historical pricing snapshot locked at issue time.',
    'Pay via UPI / Cash / Razorpay & quote invoice no.',
  ];
  let refY = cursorY + 36;
  for (const line of refLines) {
    currentPage.text(truncateText(line, 43), 48, refY, {
      font: 'F1',
      size: 8.2,
      color: PDF_COLORS.slate700,
    });
    refY += 16;
  }

  // Right Totals Breakdown & Hero Balance Due Card
  const sumX = 300;
  const sumW = 259;
  currentPage.strokeRect(sumX, cursorY, sumW, 134, PDF_COLORS.slate300, 0.85, PDF_COLORS.white);

  const summaryRows: Array<{ label: string; value: string; color?: PdfColor }> = [
    { label: 'Additional Charges', value: formatPdfMoney(invoice.additionalChargesTotal) },
    {
      label: 'Discounts',
      value: `-${formatPdfMoney(invoice.discountTotal)}`,
      color: PDF_COLORS.emerald,
    },
    {
      label: 'Late Fees & Adjustments',
      value: `${formatPdfMoney(invoice.lateFeeTotal)} / ${formatPdfMoney(invoice.adjustmentsTotal)}`,
    },
    {
      label: `${invoice.taxLabel ?? 'Tax'} (${invoice.taxRatePercent}%)`,
      value: formatPdfMoney(invoice.taxAmount),
    },
    { label: 'Total Invoice Amount', value: formatPdfMoney(invoice.totalAmount) },
    {
      label: 'Amount Paid to Date',
      value: formatPdfMoney(invoice.amountPaid),
      color: PDF_COLORS.emerald,
    },
  ];

  let sy = cursorY + 17;
  for (const row of summaryRows) {
    currentPage.text(truncateText(row.label, 28), sumX + 12, sy, {
      font: 'F1',
      size: 8.3,
      color: PDF_COLORS.slate500,
    });
    currentPage.text(row.value, sumX + sumW - 12, sy, {
      font: 'F2',
      size: 8.5,
      color: row.color ?? PDF_COLORS.slate900,
      align: 'right',
    });
    sy += 17;
  }

  // Midnight Indigo Balance Due Hero Strip inside Summary Card
  currentPage.fillRect(sumX, cursorY + 122, sumW, 38, PDF_COLORS.indigoDark);
  currentPage.text('BALANCE DUE', sumX + 12, cursorY + 145, {
    font: 'F2',
    size: 9.5,
    color: { r: 0.78, g: 0.82, b: 0.99 },
  });
  currentPage.text(formatPdfMoney(invoice.balanceDue), sumX + sumW - 12, cursorY + 146, {
    font: 'F2',
    size: 13.5,
    color: PDF_COLORS.white,
    align: 'right',
  });

  currentPage.drawFooter(sealCode, 'Roomorah Immutable Rent Invoice | Auto-generated statement');

  return buildMultiPagePdfDocument(pages);
}
