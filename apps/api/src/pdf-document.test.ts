import { describe, expect, it } from 'vitest';
import type {
  InvoiceDetailData,
  PaymentReceiptData,
  SubscriptionInvoiceData,
} from '@roomorah/shared-types';
import { buildInvoicePdf } from './lib/billing-pdf.js';
import { buildPaymentReceiptPdf } from './lib/receipt-pdf.js';
import { buildSubscriptionInvoicePdf } from './lib/subscription-pdf.js';

describe('Branded Vector %PDF-1.4 Invoice & Receipt Engine', () => {
  it('renders a branded multi-font RENT INVOICE PDF with vector cards, seal, and multi-page overflow support', () => {
    const items = Array.from({ length: 22 }, (_, i) => ({
      id: `item-${i + 1}`,
      invoiceId: 'inv-1',
      itemType: 'rent' as const,
      chargeId: null,
      description: `Suite Service Charge #${i + 1}`,
      quantity: '1',
      unitPrice: '500.00',
      amount: '500.00',
      referenceId: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    }));

    const sampleInvoice: InvoiceDetailData = {
      id: 'inv-1',
      organizationId: 'org-1',
      propertyId: 'prop-1',
      allocationId: 'alloc-1',
      tenantId: 'ten-1',
      billingCycleId: null,
      invoiceNumber: 'INV-2026-0099',
      billingPeriodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      invoiceDate: '2026-12-01',
      dueDate: '2026-12-05',
      status: 'issued',
      currency: 'INR',
      organizationNameSnapshot: 'Roomorah Skyline PG',
      propertyNameSnapshot: 'Skyline Residency',
      propertyAddressSnapshot: '12th Main, OMR Thoraipakkam, Chennai',
      tenantNameSnapshot: 'Karthik Rajan',
      tenantCodeSnapshot: 'TEN-2026-0011',
      roomNumberSnapshot: '302',
      bedLabelSnapshot: 'Bed B',
      baseMonthlyRent: '9500.00',
      proratedRent: '8200.00',
      prorationDetails: {
        isProrated: true,
        eligibleDays: 26,
        totalDaysInPeriod: 31,
        method: 'actual_days',
        segments: [],
      },
      additionalChargesTotal: '2800.00',
      discountTotal: '500.00',
      lateFeeTotal: '0.00',
      adjustmentsTotal: '0.00',
      taxLabel: 'GST',
      taxRatePercent: '0.00',
      taxAmount: '0.00',
      previousOutstandingReference: '1200.00',
      totalAmount: '11000.00',
      amountPaid: '4000.00',
      balanceDue: '7000.00',
      notes: null,
      issuedAt: '2026-12-01T00:00:00.000Z',
      cancelledAt: null,
      cancellationReason: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      items,
      adjustments: [],
      lateFees: [],
    };

    const pdf = buildInvoicePdf(sampleInvoice).toString('utf8');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('/BaseFont /Helvetica');
    expect(pdf).toContain('/BaseFont /Helvetica-Bold');
    expect(pdf).toContain('/BaseFont /Courier');
    expect(pdf).toContain('RENT INVOICE');
    expect(pdf).toContain('INV-2026-0099');
    expect(pdf).toContain('VERIFIED SEAL: RMR-INV-');
    expect(pdf).toContain('PRORATED BILLING NOTICE');
    expect(pdf).toContain('INR 7000.00');
    expect(pdf).toContain('/Count 2');
  });

  it('renders a branded OFFICIAL RECEIPT PDF with 3-box balance reconciliation', () => {
    const sampleReceipt: PaymentReceiptData = {
      id: 'rcp-1',
      organizationId: 'org-1',
      paymentId: 'pay-1',
      invoiceId: 'inv-1',
      tenantId: 'ten-1',
      receiptNumber: 'RCP-2026-0412',
      organizationNameSnapshot: 'Roomorah Skyline PG',
      propertyDetailsSnapshot: 'Skyline Residency · Chennai',
      tenantNameSnapshot: 'Karthik Rajan',
      tenantCodeSnapshot: 'TEN-2026-0011',
      invoiceNumberSnapshot: 'INV-2026-0099',
      paymentDate: '2026-12-03T10:15:00.000Z',
      paymentMethod: 'upi',
      transactionReference: 'UPI99281726',
      paymentStatusSnapshot: 'successful',
      receivedByName: 'Priya Manager',
      previousOutstanding: '7000.00',
      amountReceived: '3500.00',
      remainingBalance: '3500.00',
      isCorrection: false,
      supersededByReceiptId: null,
      createdAt: '2026-12-03T10:15:00.000Z',
    };

    const pdf = buildPaymentReceiptPdf(sampleReceipt).toString('utf8');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('OFFICIAL RECEIPT');
    expect(pdf).toContain('RCP-2026-0412');
    expect(pdf).toContain('VERIFIED SEAL: RMR-RCP-');
    expect(pdf).toContain('INR 3500.00');
    expect(pdf).toContain('IMMUTABLE AUDIT GUARANTEE');
  });

  it('renders a branded SaaS GST TAX INVOICE PDF with SAC 998314 and CGST/SGST breakdown', () => {
    const sampleSubInvoice: SubscriptionInvoiceData = {
      id: 'sub-inv-1',
      organizationId: 'org-1',
      subscriptionId: 'sub-1',
      invoiceNumber: 'RMR-SUB-2026-0077',
      currency: 'INR',
      customerNameSnapshot: 'Tata Hospitality PG Group',
      customerEmailSnapshot: 'billing@tatapg.example.com',
      customerGstinSnapshot: '33AAACT2727Q1ZW',
      planNameSnapshot: 'Professional Plan',
      billingCycle: 'monthly',
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2026-12-31T23:59:59.000Z',
      subtotalAmount: '999.00',
      discountAmount: '100.00',
      taxableAmount: '899.00',
      cgstRatePercent: '9.00',
      sgstRatePercent: '9.00',
      cgstAmount: '80.91',
      sgstAmount: '80.91',
      igstAmount: '0.00',
      taxAmount: '161.82',
      totalAmount: '1060.82',
      amountPaid: '1060.82',
      status: 'paid',
      gatewayReference: 'pay_rzp_live_8811',
      notes: null,
      issuedAt: '2026-12-01T00:00:00.000Z',
      dueAt: '2026-12-05T00:00:00.000Z',
      paidAt: '2026-12-01T00:05:00.000Z',
      createdAt: '2026-12-01T00:00:00.000Z',
    };

    const pdf = buildSubscriptionInvoicePdf(sampleSubInvoice).toString('utf8');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('GST TAX INVOICE');
    expect(pdf).toContain('RMR-SUB-2026-0077');
    expect(pdf).toContain('VERIFIED SEAL: RMR-SUB-');
    expect(pdf).toContain('SAC 998314');
    expect(pdf).toContain('INR 1060.82');
    expect(pdf).toContain('INR 80.91');
  });
});
