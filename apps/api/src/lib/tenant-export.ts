import { createHmac, timingSafeEqual } from 'node:crypto';
import type { TenantData } from '@roomorah/shared-types';
import { unauthorized } from './errors.js';

function sanitizeCsvFormula(raw: string): string {
  if (/^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

function escapeCsvCell(value: string | null | undefined): string {
  const safe = sanitizeCsvFormula(value ?? '');
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates an RFC-4180 UTF-8 CSV export with Excel formula-injection protection.
 */
export function buildTenantsCsv(tenants: readonly TenantData[]): Buffer {
  const header = [
    'Tenant ID',
    'Full Name',
    'Phone Number',
    'Email',
    'Property',
    'Status',
    'Occupation',
    'Organization / College',
    'Registered Date',
  ].join(',');

  const lines = tenants.map((t) =>
    [
      escapeCsvCell(t.tenantCode),
      escapeCsvCell(t.fullName),
      escapeCsvCell(t.phoneNumber),
      escapeCsvCell(t.email ?? ''),
      escapeCsvCell(t.propertyName ?? ''),
      escapeCsvCell(t.status),
      escapeCsvCell(t.occupation ?? ''),
      escapeCsvCell(t.organizationOrCollege ?? ''),
      escapeCsvCell(t.registeredAt.slice(0, 10)),
    ].join(','),
  );

  const csvContent = `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
  return Buffer.from(csvContent, 'utf-8');
}

function escapePdfText(raw: string): string {
  return raw.replace(/[^\x20-\x7e]/g, ' ').replace(/([()\\])/g, '\\$1');
}

/**
 * Generates a standards-compliant %PDF-1.4 tabular report for the filtered tenant directory.
 */
export function buildTenantsPdf(orgName: string, tenants: readonly TenantData[]): Buffer {
  const pageLimit = 38;
  const displayRows = tenants.slice(0, pageLimit);

  const lines: string[] = [
    `Roomorah Tenant Directory - ${orgName}`,
    `Generated: ${new Date().toISOString().slice(0, 10)} | Total Exported: ${tenants.length}`,
    '----------------------------------------------------------------------------------------',
    'Tenant ID      | Full Name              | Phone         | Status      | Registered',
    '----------------------------------------------------------------------------------------',
  ];

  for (const t of displayRows) {
    const code = t.tenantCode.padEnd(14).slice(0, 14);
    const name = t.fullName.padEnd(22).slice(0, 22);
    const phone = t.phoneNumber.padEnd(13).slice(0, 13);
    const status = t.status.padEnd(11).slice(0, 11);
    const reg = t.registeredAt.slice(0, 10);
    lines.push(`${code} | ${name} | ${phone} | ${status} | ${reg}`);
  }

  if (tenants.length > pageLimit) {
    lines.push(`... and ${tenants.length - pageLimit} additional records (use CSV for full dump).`);
  }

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

export interface SignedDocumentPayload {
  userId: string;
  organizationId: string;
  tenantId: string;
  documentId: string;
  exp: number;
}

/**
 * Signs a short-lived HMAC-SHA256 token granting read access only to one specific private document.
 */
export function signDocumentDownloadToken(
  input: Omit<SignedDocumentPayload, 'exp'> & { secret: string; ttlSeconds?: number },
): { token: string; expiresAt: string } {
  const ttl = input.ttlSeconds ?? 300;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const payload: SignedDocumentPayload = {
    userId: input.userId,
    organizationId: input.organizationId,
    tenantId: input.tenantId,
    documentId: input.documentId,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = createHmac('sha256', input.secret).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${signature}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

/**
 * Validates signature, expiration, tenant ID, and document ID for a private signed download token.
 */
export function verifyDocumentDownloadToken(
  token: string,
  expectedTenantId: string,
  expectedDocumentId: string,
  secret: string,
): SignedDocumentPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw unauthorized('Invalid signed document token format');
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    throw unauthorized('Malformed signed document token');
  }

  const expectedSig = createHmac('sha256', secret).update(encoded).digest();
  let providedBuf: Buffer;
  try {
    providedBuf = Buffer.from(providedSig, 'base64url');
  } catch {
    throw unauthorized('Malformed signed document signature');
  }

  if (providedBuf.length !== expectedSig.length || !timingSafeEqual(providedBuf, expectedSig)) {
    throw unauthorized('Invalid signed document signature');
  }

  let parsed: SignedDocumentPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8'),
    ) as SignedDocumentPayload;
  } catch {
    throw unauthorized('Invalid signed document payload');
  }

  if (
    !parsed.exp ||
    parsed.exp < Math.floor(Date.now() / 1000) ||
    parsed.tenantId !== expectedTenantId ||
    parsed.documentId !== expectedDocumentId
  ) {
    throw unauthorized('Signed document URL has expired or does not match requested resource');
  }

  return parsed;
}
