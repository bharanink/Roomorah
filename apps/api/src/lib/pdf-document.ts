/**
 * Branded Roomorah %PDF-1.4 Vector Document Builder.
 *
 * Produces executive-grade multi-font (`Helvetica`, `Helvetica-Bold`, `Courier`)
 * PDF invoices and official payment receipts with geometric emblems, status seals,
 * two-column architectural cards, striped tables, and verification serial strips
 * using zero external dependencies while preserving uncompressed ASCII strings.
 */

export interface PdfColor {
  r: number;
  g: number;
  b: number;
}

export const PDF_COLORS = {
  indigoDark: { r: 0.118, g: 0.106, b: 0.294 }, // #1E1B4B
  indigo: { r: 0.31, g: 0.275, b: 0.898 }, // #4F46E5
  indigoSoft: { r: 0.933, g: 0.949, b: 1.0 }, // #EEF2FF
  teal: { r: 0.051, g: 0.58, b: 0.533 }, // #0D9488
  tealSoft: { r: 0.941, g: 0.992, b: 0.98 }, // #F0FDFA
  emerald: { r: 0.02, g: 0.588, b: 0.412 }, // #059669
  emeraldSoft: { r: 0.925, g: 0.992, b: 0.961 }, // #ECFDF5
  amber: { r: 0.851, g: 0.467, b: 0.024 }, // #D97706
  amberSoft: { r: 1.0, g: 0.984, b: 0.922 }, // #FFFBEB
  rose: { r: 0.882, g: 0.114, b: 0.282 }, // #E11D48
  roseSoft: { r: 1.0, g: 0.945, b: 0.949 }, // #FFF1F2
  slate900: { r: 0.059, g: 0.09, b: 0.165 }, // #0F172A
  slate700: { r: 0.2, g: 0.255, b: 0.333 }, // #334155
  slate500: { r: 0.392, g: 0.455, b: 0.545 }, // #64748B
  slate300: { r: 0.796, g: 0.835, b: 0.882 }, // #CBD5E1
  slate100: { r: 0.945, g: 0.961, b: 0.976 }, // #F1F5F9
  slate50: { r: 0.973, g: 0.98, b: 0.988 }, // #F8FAFC
  white: { r: 1, g: 1, b: 1 },
} as const;

export type PdfFontKey = 'F1' | 'F2' | 'F3';

function sanitizePdfText(value: string): string {
  // Type1 Helvetica / Courier use WinAnsi / ASCII; replace unsupported symbols cleanly
  return value
    .replace(/₹/g, 'INR ')
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(value: string): string {
  return sanitizePdfText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function rgbFill(c: PdfColor): string {
  return `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg`;
}

function rgbStroke(c: PdfColor): string {
  return `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} RG`;
}

export function truncateText(value: string, maxChars: number): string {
  const clean = sanitizePdfText(value).trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`;
}

export function formatPdfMoney(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 'INR 0.00';
  return `INR ${num.toFixed(2)}`;
}

export function statusColorSet(status: string): { text: PdfColor; bg: PdfColor; border: PdfColor } {
  const normalized = status.toUpperCase();
  if (normalized === 'PAID' || normalized === 'ACTIVE' || normalized === 'SUCCEEDED') {
    return { text: PDF_COLORS.emerald, bg: PDF_COLORS.emeraldSoft, border: PDF_COLORS.emerald };
  }
  if (
    normalized === 'OVERDUE' ||
    normalized === 'VOID' ||
    normalized === 'CANCELLED' ||
    normalized === 'FAILED' ||
    normalized === 'REVERSED'
  ) {
    return { text: PDF_COLORS.rose, bg: PDF_COLORS.roseSoft, border: PDF_COLORS.rose };
  }
  if (normalized === 'PARTIALLY_PAID' || normalized === 'PARTIAL' || normalized === 'DRAFT') {
    return { text: PDF_COLORS.amber, bg: PDF_COLORS.amberSoft, border: PDF_COLORS.amber };
  }
  return { text: PDF_COLORS.indigo, bg: PDF_COLORS.indigoSoft, border: PDF_COLORS.indigo };
}

/**
 * Computes a deterministic short verification fingerprint for the document footer/seal.
 */
export function buildDocumentSealCode(
  kind: string,
  identifier: string,
  issuedDate: string,
): string {
  const input = `${kind}:${identifier}:${issuedDate}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `RMR-${kind.slice(0, 3).toUpperCase()}-${hex}`;
}

export class PdfPageCanvas {
  readonly width = 595;
  readonly height = 842;
  private readonly ops: string[] = [];

  /** Convert top-down Y (0 at top of page) to PDF bottom-up Y coordinate. */
  private py(topY: number): number {
    return this.height - topY;
  }

  fillRect(x: number, topY: number, w: number, h: number, color: PdfColor): void {
    const bottomY = this.py(topY + h);
    this.ops.push(
      `q ${rgbFill(color)} ${x.toFixed(2)} ${bottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`,
    );
  }

  strokeRect(
    x: number,
    topY: number,
    w: number,
    h: number,
    borderColor: PdfColor,
    lineWidth = 0.75,
    fillColor?: PdfColor,
  ): void {
    const bottomY = this.py(topY + h);
    if (fillColor) {
      this.ops.push(
        `q ${rgbFill(fillColor)} ${rgbStroke(borderColor)} ${lineWidth.toFixed(2)} w ${x.toFixed(2)} ${bottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B Q`,
      );
    } else {
      this.ops.push(
        `q ${rgbStroke(borderColor)} ${lineWidth.toFixed(2)} w ${x.toFixed(2)} ${bottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`,
      );
    }
  }

  drawLine(
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    color: PdfColor,
    lineWidth = 0.75,
    dashed = false,
  ): void {
    const dash = dashed ? '[3 3] 0 d ' : '';
    this.ops.push(
      `q ${rgbStroke(color)} ${lineWidth.toFixed(2)} w ${dash}${x1.toFixed(2)} ${this.py(topY1).toFixed(2)} m ${x2.toFixed(2)} ${this.py(topY2).toFixed(2)} l S Q`,
    );
  }

  text(
    value: string,
    x: number,
    topY: number,
    options?: {
      font?: PdfFontKey;
      size?: number;
      color?: PdfColor;
      align?: 'left' | 'right' | 'center';
      charSpacing?: number;
    },
  ): void {
    const font = options?.font ?? 'F1';
    const size = options?.size ?? 10;
    const color = options?.color ?? PDF_COLORS.slate900;
    const align = options?.align ?? 'left';
    const clean = sanitizePdfText(value);
    const avgCharWidth = font === 'F3' ? size * 0.6 : font === 'F2' ? size * 0.56 : size * 0.52;
    const estimatedWidth = clean.length * avgCharWidth;
    let drawX = x;
    if (align === 'right') drawX = x - estimatedWidth;
    else if (align === 'center') drawX = x - estimatedWidth / 2;

    const spacingOp = options?.charSpacing ? `${options.charSpacing.toFixed(2)} Tc ` : '';
    this.ops.push(
      `BT /${font} ${size.toFixed(2)} Tf ${spacingOp}${rgbFill(color)} ${drawX.toFixed(2)} ${this.py(topY).toFixed(2)} Td (${escapePdfString(clean)}) Tj ET`,
    );
  }

  drawBanner(params: {
    brandTitle: string;
    brandSubtitle: string;
    docPill: string;
    docNumber: string;
    sealCode: string;
    statusLabel: string;
    statusRaw: string;
    accentColor?: PdfColor;
  }): void {
    const accent = params.accentColor ?? PDF_COLORS.indigo;
    // Deep Midnight Indigo Hero Header
    this.fillRect(0, 0, this.width, 118, PDF_COLORS.indigoDark);
    // Accent Ribbon along top edge + subtle diagonal stripe block on right
    this.fillRect(0, 0, this.width, 6, accent);
    this.fillRect(425, 6, 170, 112, { r: 0.16, g: 0.15, b: 0.37 });

    // Roomorah Geometric Emblem Box
    this.fillRect(36, 28, 34, 34, accent);
    this.fillRect(43, 35, 20, 20, PDF_COLORS.white);
    this.fillRect(48, 40, 10, 10, accent);

    // Brand Title & Subtitle
    this.text(params.brandTitle, 82, 42, {
      font: 'F2',
      size: 16,
      color: PDF_COLORS.white,
    });
    this.text(truncateText(params.brandSubtitle, 48), 82, 58, {
      font: 'F1',
      size: 8.5,
      color: { r: 0.78, g: 0.82, b: 0.99 },
    });

    // Verification Seal strip inside header bottom
    this.text(`VERIFIED SEAL: ${params.sealCode}`, 36, 95, {
      font: 'F3',
      size: 8,
      color: { r: 0.65, g: 0.95, b: 0.85 },
    });

    // Right Document Pill + Number + Status Stamp
    this.strokeRect(436, 22, 123, 20, accent, 0.8, accent);
    this.text(truncateText(params.docPill, 20), 497.5, 35.5, {
      font: 'F2',
      size: 8,
      color: PDF_COLORS.white,
      align: 'center',
    });

    this.text(truncateText(params.docNumber, 22), 559, 64, {
      font: 'F3',
      size: 11,
      color: PDF_COLORS.white,
      align: 'right',
    });

    const sc = statusColorSet(params.statusRaw);
    this.strokeRect(455, 76, 104, 22, sc.border, 1, sc.bg);
    this.text(truncateText(params.statusLabel.toUpperCase(), 16), 507, 90.5, {
      font: 'F2',
      size: 8,
      color: sc.text,
      align: 'center',
    });
  }

  drawInfoCard(params: {
    x: number;
    topY: number;
    w: number;
    h: number;
    eyebrow: string;
    title: string;
    lines: string[];
    accentColor?: PdfColor;
  }): void {
    this.strokeRect(
      params.x,
      params.topY,
      params.w,
      params.h,
      PDF_COLORS.slate300,
      0.75,
      PDF_COLORS.slate50,
    );
    // Top color bar inside card
    this.fillRect(params.x, params.topY, params.w, 3, params.accentColor ?? PDF_COLORS.indigo);
    this.text(params.eyebrow.toUpperCase(), params.x + 12, params.topY + 18, {
      font: 'F2',
      size: 7.5,
      color: params.accentColor ?? PDF_COLORS.indigo,
    });
    this.text(truncateText(params.title, 38), params.x + 12, params.topY + 33, {
      font: 'F2',
      size: 10.5,
      color: PDF_COLORS.slate900,
    });
    let lineY = params.topY + 48;
    for (const line of params.lines.slice(0, 4)) {
      this.text(truncateText(line, 44), params.x + 12, lineY, {
        font: 'F1',
        size: 8.5,
        color: PDF_COLORS.slate700,
      });
      lineY += 13;
    }
  }

  drawFooter(sealCode: string, note: string): void {
    this.drawLine(36, 782, 559, 782, PDF_COLORS.slate300, 0.75);
    this.text(truncateText(note, 76), 36, 798, {
      font: 'F1',
      size: 8,
      color: PDF_COLORS.slate500,
    });
    this.text(`DOCUMENT SEAL ${sealCode}`, 559, 798, {
      font: 'F3',
      size: 8,
      color: PDF_COLORS.indigo,
      align: 'right',
    });
    this.text(
      'Powered by Roomorah PG Management SaaS | Digitally Verified Ledger Document',
      36,
      813,
      {
        font: 'F1',
        size: 7.5,
        color: PDF_COLORS.slate500,
      },
    );
  }

  buildStream(): string {
    return this.ops.join('\n');
  }
}

/**
 * Serializes one or more rendered `PdfPageCanvas` pages into a valid `%PDF-1.4` Buffer
 * embedding Standard Type1 fonts (`/F1 Helvetica`, `/F2 Helvetica-Bold`, `/F3 Courier`).
 */
export function buildMultiPagePdfDocument(pages: PdfPageCanvas[]): Buffer {
  const safePages = pages.length > 0 ? pages : [new PdfPageCanvas()];
  const objects: string[] = [];

  // Object IDs:
  // 1 = Catalog
  // 2 = Pages
  // 3 = Helvetica (/F1)
  // 4 = Helvetica-Bold (/F2)
  // 5 = Courier (/F3)
  // Then for each page i: PageObj = 6 + i*2, ContentObj = 7 + i*2
  const pageRefs: string[] = [];
  for (let i = 0; i < safePages.length; i += 1) {
    pageRefs.push(`${6 + i * 2} 0 R`);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${safePages.length} >>\nendobj`,
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj');

  for (let i = 0; i < safePages.length; i += 1) {
    const pageObjId = 6 + i * 2;
    const contentObjId = 7 + i * 2;
    const page = safePages[i]!;
    const stream = page.buildStream();
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj`,
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${obj}\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
