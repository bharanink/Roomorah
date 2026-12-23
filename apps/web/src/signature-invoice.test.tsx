import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SignatureDocumentShell } from './components/billing/SignatureDocumentShell';

describe('SignatureDocumentShell', () => {
  it('renders Roomorah executive document chrome, verification seal, hero metric, and dual party cards', () => {
    render(
      <SignatureDocumentShell
        docKind="INV"
        docPill="RENT INVOICE"
        docNumber="INV-2026-0099"
        sealDate="2026-12-01"
        brandTitle="Skyline Residency"
        brandSubtitle="12th Main, OMR Chennai"
        statusLabel="Paid"
        statusVariant="success"
        heroMetricLabel="Balance Due"
        heroMetricValue="₹0.00"
        heroMetricSub="Total: ₹9,500.00"
        leftCard={{
          eyebrow: 'Issued By / Property',
          accent: 'brand',
          title: 'Skyline Residency',
          rows: [{ label: 'Cycle', value: '2026-12' }],
        }}
        rightCard={{
          eyebrow: 'Billed To / Resident',
          accent: 'teal',
          title: 'Karthik Rajan',
          rows: [{ label: 'Due Date', value: '05 Dec 2026' }],
        }}
        footerNote="Immutable Roomorah statement"
      >
        <div>Line items body</div>
      </SignatureDocumentShell>,
    );

    expect(screen.getByText('RENT INVOICE')).toBeInTheDocument();
    expect(screen.getByText('INV-2026-0099')).toBeInTheDocument();
    expect(screen.getByText(/DOCUMENT SEAL: RMR-INV-/)).toBeInTheDocument();
    expect(screen.getByText('Issued By / Property')).toBeInTheDocument();
    expect(screen.getByText('Billed To / Resident')).toBeInTheDocument();
    expect(screen.getByText('Karthik Rajan')).toBeInTheDocument();
    expect(screen.getByText('Immutable Roomorah statement')).toBeInTheDocument();
  });
});
