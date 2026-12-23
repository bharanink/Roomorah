import type { SubscriptionInvoiceData } from '@roomorah/shared-types';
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
 * Generates a branded executive `%PDF-1.4` Indian GST tax invoice for a Roomorah
 * SaaS subscription, detailing SAC 998314 service line items, CGST/SGST tax split,
 * gateway verification references, and digital verification seal.
 */
export function buildSubscriptionInvoicePdf(invoice: SubscriptionInvoiceData): Buffer {
  const issuedDay = invoice.issuedAt.slice(0, 10);
  const sealCode = buildDocumentSealCode('SUB', invoice.invoiceNumber, issuedDay);
  const page = new PdfPageCanvas();

  page.drawBanner({
    brandTitle: 'Roomorah Technologies',
    brandSubtitle: 'PG Management SaaS Platform | SAC 998314 (Cloud Software)',
    docPill: 'GST TAX INVOICE',
    docNumber: invoice.invoiceNumber,
    sealCode,
    statusLabel: invoice.status.replace(/_/g, ' '),
    statusRaw: invoice.status,
    accentColor: PDF_COLORS.indigo,
  });

  // Two-column Supplier & Customer GST Cards
  page.drawInfoCard({
    x: 36,
    topY: 134,
    w: 254,
    h: 96,
    eyebrow: 'Supplier / Platform',
    title: 'Roomorah Technologies (India)',
    accentColor: PDF_COLORS.indigo,
    lines: [
      'SAC Code: 998314 (Cloud Software & SaaS)',
      `Gateway Ref: ${invoice.gatewayReference ?? 'Pending Verification'}`,
      `Billing Cycle: ${invoice.billingCycle.toUpperCase()}`,
      `Tax Regime: Intra/Inter-State GST Split`,
    ],
  });

  page.drawInfoCard({
    x: 305,
    topY: 134,
    w: 254,
    h: 96,
    eyebrow: 'Billed Subscriber / Customer',
    title: invoice.customerNameSnapshot,
    accentColor: PDF_COLORS.teal,
    lines: [
      `Email: ${invoice.customerEmailSnapshot ?? 'N/A'}`,
      `Customer GSTIN: ${invoice.customerGstinSnapshot ?? 'Unregistered'}`,
      `Issued: ${invoice.issuedAt.slice(0, 10)} | Due: ${invoice.dueAt.slice(0, 10)}`,
      `Period: ${invoice.periodStart.slice(0, 10)} to ${invoice.periodEnd.slice(0, 10)}`,
    ],
  });

  // Plan Banner Strip
  page.strokeRect(36, 244, 523, 42, PDF_COLORS.slate300, 0.75, PDF_COLORS.tealSoft);
  page.fillRect(36, 244, 5, 42, PDF_COLORS.teal);
  page.text('SUBSCRIPTION PLAN', 50, 261, {
    font: 'F2',
    size: 7.5,
    color: PDF_COLORS.teal,
  });
  page.text(
    `${invoice.planNameSnapshot} (${invoice.billingCycle.toUpperCase()}) | Service Window: ${invoice.periodStart.slice(0, 10)} to ${invoice.periodEnd.slice(0, 10)}`,
    50,
    276,
    {
      font: 'F2',
      size: 9.5,
      color: PDF_COLORS.slate900,
    },
  );

  // Tax & Fee Computation Table
  const tableY = 302;
  page.strokeRect(36, tableY, 523, 24, PDF_COLORS.slate300, 0.75, PDF_COLORS.indigoSoft);
  page.text('CHARGES & GST COMPUTATION', 46, tableY + 15.5, {
    font: 'F2',
    size: 8,
    color: PDF_COLORS.indigoDark,
  });
  page.text('RATE / CODE', 392, tableY + 15.5, {
    font: 'F2',
    size: 8,
    color: PDF_COLORS.indigoDark,
    align: 'right',
  });
  page.text('AMOUNT (INR)', 547, tableY + 15.5, {
    font: 'F2',
    size: 8,
    color: PDF_COLORS.indigoDark,
    align: 'right',
  });

  const rows: Array<{
    desc: string;
    meta: string;
    amount: string;
    color?: PdfColor;
  }> = [
    {
      desc: `Roomorah ${invoice.planNameSnapshot} Subscription`,
      meta: invoice.billingCycle.toUpperCase(),
      amount: formatPdfMoney(invoice.subtotalAmount),
    },
    {
      desc: 'Promotional / Coupon Discount',
      meta: 'Applied Credit',
      amount: `-${formatPdfMoney(invoice.discountAmount)}`,
      color: PDF_COLORS.emerald,
    },
    {
      desc: 'Taxable SaaS Service Value',
      meta: 'SAC 998314',
      amount: formatPdfMoney(invoice.taxableAmount),
    },
    {
      desc: 'Central Goods & Services Tax (CGST)',
      meta: `${invoice.cgstRatePercent}%`,
      amount: formatPdfMoney(invoice.cgstAmount),
    },
    {
      desc: 'State Goods & Services Tax (SGST)',
      meta: `${invoice.sgstRatePercent}%`,
      amount: formatPdfMoney(invoice.sgstAmount),
    },
    {
      desc: 'Total Goods & Services Tax (GST)',
      meta: `${Number(invoice.cgstRatePercent) + Number(invoice.sgstRatePercent)}% Total`,
      amount: formatPdfMoney(invoice.taxAmount),
    },
  ];

  let ry = tableY + 24;
  rows.forEach((row, index) => {
    const bg = index % 2 === 1 ? PDF_COLORS.slate50 : PDF_COLORS.white;
    page.fillRect(36, ry, 523, 24, bg);
    page.drawLine(36, ry + 24, 559, ry + 24, PDF_COLORS.slate100, 0.6);

    page.text(truncateText(row.desc, 50), 46, ry + 15.5, {
      font: 'F1',
      size: 9,
      color: PDF_COLORS.slate900,
    });
    page.text(row.meta, 392, ry + 15.5, {
      font: 'F3',
      size: 8.5,
      color: PDF_COLORS.slate700,
      align: 'right',
    });
    page.text(row.amount, 547, ry + 15.5, {
      font: 'F2',
      size: 9,
      color: row.color ?? PDF_COLORS.slate900,
      align: 'right',
    });
    ry += 24;
  });

  page.drawLine(36, ry, 559, ry, PDF_COLORS.slate300, 0.8);
  ry += 18;

  // Settlement Summary Box on right + Tax Compliance note on left
  page.strokeRect(36, ry, 250, 102, PDF_COLORS.slate300, 0.75, PDF_COLORS.slate50);
  page.fillRect(36, ry, 250, 3, PDF_COLORS.indigo);
  page.text('TAX & VERIFICATION NOTE', 48, ry + 20, {
    font: 'F2',
    size: 7.5,
    color: PDF_COLORS.indigo,
  });
  page.text('Issued digitally by Roomorah Technologies.', 48, ry + 38, {
    font: 'F1',
    size: 8.3,
    color: PDF_COLORS.slate700,
  });
  page.text(
    `Paid At: ${invoice.paidAt ? `${invoice.paidAt.slice(0, 19).replace('T', ' ')} UTC` : 'Unpaid'}`,
    48,
    ry + 54,
    {
      font: 'F1',
      size: 8.3,
      color: PDF_COLORS.slate700,
    },
  );
  page.text(`Gateway Tx: ${truncateText(invoice.gatewayReference ?? 'Pending', 28)}`, 48, ry + 70, {
    font: 'F3',
    size: 8,
    color: PDF_COLORS.slate500,
  });

  page.strokeRect(302, ry, 257, 102, PDF_COLORS.slate300, 0.85, PDF_COLORS.white);
  page.text('Total Invoice (Incl. GST)', 314, ry + 24, {
    font: 'F1',
    size: 9,
    color: PDF_COLORS.slate500,
  });
  page.text(formatPdfMoney(invoice.totalAmount), 547, ry + 24, {
    font: 'F2',
    size: 10.5,
    color: PDF_COLORS.slate900,
    align: 'right',
  });
  page.text('Amount Paid', 314, ry + 44, {
    font: 'F1',
    size: 9,
    color: PDF_COLORS.slate500,
  });
  page.text(formatPdfMoney(invoice.amountPaid), 547, ry + 44, {
    font: 'F2',
    size: 10.5,
    color: PDF_COLORS.emerald,
    align: 'right',
  });

  page.fillRect(302, ry + 62, 257, 40, PDF_COLORS.indigoDark);
  page.text('TOTAL SAAS TAX INVOICE', 314, ry + 86, {
    font: 'F2',
    size: 8.5,
    color: { r: 0.78, g: 0.82, b: 0.99 },
  });
  page.text(formatPdfMoney(invoice.totalAmount), 547, ry + 87, {
    font: 'F2',
    size: 13.5,
    color: PDF_COLORS.white,
    align: 'right',
  });

  page.drawFooter(
    sealCode,
    'Roomorah SaaS Tax Invoice | Computer-generated GST invoice requires no physical signature',
  );

  return buildMultiPagePdfDocument([page]);
}
