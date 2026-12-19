import zlib from 'node:zlib';

export interface BiExportTableInput {
  reportTitle: string;
  organizationName: string;
  propertyScopeLabel: string;
  fromDate: string;
  toDate: string;
  currency: string;
  summaryRows: ReadonlyArray<{ label: string; value: string }>;
  columns: ReadonlyArray<{ header: string; numeric?: boolean }>;
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>;
}

function csvCell(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: ReadonlyArray<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function buildBiCsv(input: BiExportTableInput): string {
  const generatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  const metaRows = [
    [csvCell(`Roomorah - ${input.reportTitle}`), csvCell(input.organizationName)].join(','),
    [csvCell('Property Scope'), csvCell(input.propertyScopeLabel)].join(','),
    [csvCell('Period'), csvCell(`${input.fromDate} to ${input.toDate}`)].join(','),
    [csvCell('Currency'), csvCell(input.currency), csvCell('Generated'), csvCell(generatedAt)].join(
      ',',
    ),
    '',
    ...input.summaryRows.map((s) => [csvCell(s.label), csvCell(s.value)].join(',')),
    '',
    input.columns.map((c) => csvCell(c.header)).join(','),
  ];
  const dataRows = input.rows.map((row) => row.map((cell) => csvCell(cell)).join(','));
  return [...metaRows, ...dataRows].join('\r\n');
}

export function buildBiXlsx(input: BiExportTableInput): Buffer {
  const generatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  const sheetRows: Array<
    ReadonlyArray<{ value: string | number; numeric?: boolean; style?: number }>
  > = [
    [{ value: `ROOMORAH BI REPORT: ${input.reportTitle}`, style: 1 }],
    [
      { value: `Organization: ${input.organizationName}`, style: 1 },
      { value: `Scope: ${input.propertyScopeLabel}` },
      { value: `Period: ${input.fromDate} to ${input.toDate}` },
      { value: `Currency: ${input.currency}` },
      { value: `Generated: ${generatedAt}` },
    ],
    [],
    ...input.summaryRows.map((s) => [{ value: s.label, style: 1 }, { value: s.value }]),
    [],
    input.columns.map((c) => ({ value: c.header, style: 1 })),
    ...input.rows.map((row) =>
      row.map((val, colIdx) => {
        const colDef = input.columns[colIdx];
        const cleanVal = val ?? '';
        const strVal = String(cleanVal);
        const safeStr = /^[=+\-@\t\r]/.test(strVal) ? `'${strVal}` : strVal;
        if (colDef?.numeric && typeof cleanVal === 'number' && Number.isFinite(cleanVal)) {
          return { value: cleanVal, numeric: true };
        }
        return { value: safeStr };
      }),
    ),
  ];

  const rowXml = sheetRows
    .map((cells, rIdx) => {
      const rNum = rIdx + 1;
      const cellXml = cells
        .map((cell, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rNum}`;
          const styleAttr = cell.style ? ` s="${cell.style}"` : '';
          if (cell.numeric && typeof cell.value === 'number') {
            return `<c r="${ref}"${styleAttr}><v>${cell.value}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${xmlEscape(String(cell.value))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellXml}</row>`;
    })
    .join('');

  const worksheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowXml}</sheetData>` +
    '</worksheet>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
    '</styleSheet>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="Roomorah Report" sheetId="1" r:id="rId1"/></sheets>' +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  return buildZipArchive([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRelsXml, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(worksheetXml, 'utf8') },
  ]);
}

export function buildBiPdf(input: BiExportTableInput): Buffer {
  const generatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  const lines: string[] = [
    `ROOMORAH BUSINESS INTELLIGENCE - ${input.reportTitle.toUpperCase()}`,
    `Organization : ${input.organizationName}`,
    `Property Scope: ${input.propertyScopeLabel} | Period: ${input.fromDate} to ${input.toDate}`,
    `Currency: ${input.currency} | Generated: ${generatedAt}`,
    '==================================================================================================',
  ];

  for (const s of input.summaryRows) {
    lines.push(`${s.label.padEnd(36).slice(0, 36)} : ${s.value}`);
  }

  if (input.columns.length > 0 && input.rows.length > 0) {
    lines.push(
      '--------------------------------------------------------------------------------------------------',
    );
    const colWidth = Math.max(10, Math.floor(94 / Math.min(input.columns.length, 6)));
    const visibleCols = input.columns.slice(0, 6);
    lines.push(visibleCols.map((c) => c.header.padEnd(colWidth).slice(0, colWidth)).join(' '));
    lines.push(
      '--------------------------------------------------------------------------------------------------',
    );
    for (const r of input.rows.slice(0, 120)) {
      lines.push(
        visibleCols
          .map((_, idx) =>
            String(r[idx] ?? '')
              .padEnd(colWidth)
              .slice(0, colWidth),
          )
          .join(' '),
      );
    }
  }

  // Paginate cleanly up to 48 lines per page
  const pageSize = 48;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += pageSize) {
    pages.push(lines.slice(i, i + pageSize));
  }
  if (pages.length === 0) pages.push(['Roomorah Report']);

  const objects: string[] = [];
  const pageObjNums: number[] = [];
  // Obj 1 = Catalog, Obj 2 = Pages, Obj 3 = Font
  objects.push('');
  objects.push('');
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  let nextObjNum = 4;
  for (const pageLines of pages) {
    const streamOps = ['BT', '/F1 8 Tf', '30 760 Td', '13.5 TL'];
    pageLines.forEach((line, idx) => {
      const esc = escapePdfText(line);
      streamOps.push(idx === 0 ? `(${esc}) Tj` : `T* (${esc}) Tj`);
    });
    streamOps.push('ET');
    const contentStream = streamOps.join('\n');

    const pageObj = nextObjNum++;
    const contentObj = nextObjNum++;
    pageObjNums.push(pageObj);

    objects[pageObj - 1] =
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`;
    objects[contentObj - 1] =
      `${contentObj} 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'ascii')} >>\nstream\n${contentStream}\nendstream\nendobj\n`;
  }

  objects[0] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;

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
