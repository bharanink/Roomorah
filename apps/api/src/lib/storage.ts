import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AppEnv } from '../config/env.js';
import { badRequest, serviceUnavailable } from './errors.js';

export type AllowedLogoMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type AllowedDocumentMime = AllowedLogoMime | 'application/pdf';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

export interface LogoStorageAdapter {
  putObject(objectPath: string, data: Buffer, mimeType: AllowedDocumentMime): Promise<void>;
  getObject(objectPath: string): Promise<{ data: Buffer; mimeType: string } | null>;
  deleteObject(objectPath: string): Promise<void>;
}

const MIME_TO_EXT: Record<AllowedDocumentMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export function detectImageMimeFromMagicBytes(buffer: Buffer): AllowedLogoMime | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function detectDocumentMimeFromMagicBytes(buffer: Buffer): AllowedDocumentMime | null {
  const imageMime = detectImageMimeFromMagicBytes(buffer);
  if (imageMime) return imageMime;

  // PDF: %PDF- (25 50 44 46 2D)
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export function validateTenantDocumentFile(
  buffer: Buffer,
  declaredMimeType?: string,
): { mimeType: AllowedDocumentMime; sizeBytes: number } {
  if (buffer.length === 0) {
    throw badRequest('Document file cannot be empty');
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw badRequest('Tenant document must be 5 MB or smaller');
  }

  const detected = detectDocumentMimeFromMagicBytes(buffer);
  if (!detected) {
    throw badRequest('Invalid document format. Only PDF, PNG, JPEG, and WebP files are supported.');
  }

  if (
    declaredMimeType &&
    declaredMimeType !== 'application/octet-stream' &&
    declaredMimeType !== detected
  ) {
    const isJpegAlias = detected === 'image/jpeg' && declaredMimeType === 'image/jpg';
    if (!isJpegAlias) {
      throw badRequest('Uploaded document content does not match declared MIME type');
    }
  }

  return { mimeType: detected, sizeBytes: buffer.length };
}

export function extensionForDocumentMime(mimeType: AllowedDocumentMime): string {
  return MIME_TO_EXT[mimeType];
}

export function sanitizeDownloadFilename(
  raw: string | null | undefined,
  fallback = 'document',
): string {
  const base = path.posix.basename((raw ?? '').replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\r\n\0"';<>]/g, '')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120);
  return cleaned || fallback;
}

export function resolveSafeRequestOrigin(
  request: { protocol: string; headers: { host?: unknown } },
  fallbackPort: number,
): string {
  const protocol = request.protocol === 'https' ? 'https' : 'http';
  const rawHost = typeof request.headers.host === 'string' ? request.headers.host.trim() : '';
  const safeHost = /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)
    ? rawHost
    : `127.0.0.1:${fallbackPort}`;
  return `${protocol}://${safeHost}`;
}

export function validateLogoFile(
  buffer: Buffer,
  declaredMimeType?: string,
): { mimeType: AllowedLogoMime; sizeBytes: number } {
  if (buffer.length === 0) {
    throw badRequest('Logo file cannot be empty');
  }
  if (buffer.length > MAX_LOGO_BYTES) {
    throw badRequest('Logo image must be 2 MB or smaller');
  }

  const detected = detectImageMimeFromMagicBytes(buffer);
  if (!detected) {
    throw badRequest('Invalid logo file format. Only PNG, JPEG, and WebP images are supported.');
  }

  if (
    declaredMimeType &&
    declaredMimeType !== 'application/octet-stream' &&
    declaredMimeType !== detected
  ) {
    // Allow image/jpg alias for image/jpeg
    const isJpegAlias = detected === 'image/jpeg' && declaredMimeType === 'image/jpg';
    if (!isJpegAlias) {
      throw badRequest('Uploaded file content does not match declared image MIME type');
    }
  }

  return { mimeType: detected, sizeBytes: buffer.length };
}

export function buildOrganizationLogoPath(
  organizationId: string,
  mimeType: AllowedLogoMime,
): string {
  if (!/^[0-9a-f-]{36}$/i.test(organizationId)) {
    throw badRequest('Invalid organization identifier for storage path');
  }
  const ext = MIME_TO_EXT[mimeType];
  return `organizations/${organizationId}/logo/${randomUUID()}.${ext}`;
}

export function assertOrganizationLogoPath(organizationId: string, objectPath: string): void {
  const expectedPrefix = `organizations/${organizationId}/logo/`;
  if (!objectPath.startsWith(expectedPrefix) || objectPath.includes('..')) {
    throw badRequest('Cross-tenant or invalid storage path access denied');
  }
}

export function buildPaymentProofPath(
  organizationId: string,
  paymentId: string,
  mimeType: AllowedDocumentMime,
): string {
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || !/^[0-9a-f-]{36}$/i.test(paymentId)) {
    throw badRequest('Invalid organization or payment identifier for storage path');
  }
  const ext = MIME_TO_EXT[mimeType];
  return `organizations/${organizationId}/payment-proofs/${paymentId}/${randomUUID()}.${ext}`;
}

export function buildComplaintAttachmentObjectPath(
  organizationId: string,
  complaintId: string,
  attachmentId: string,
  extension: string,
): string {
  if (
    !/^[0-9a-f-]{36}$/i.test(organizationId) ||
    !/^[0-9a-f-]{36}$/i.test(complaintId) ||
    !/^[0-9a-f-]{36}$/i.test(attachmentId)
  ) {
    throw badRequest('Invalid complaint identifier for storage path');
  }
  const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  return `organizations/${organizationId}/complaints/${complaintId}/${attachmentId}.${safeExt}`;
}

export function buildListingPhotoObjectPath(
  organizationId: string,
  listingId: string,
  photoId: string,
  mimeType: AllowedLogoMime,
): string {
  if (
    !/^[0-9a-f-]{36}$/i.test(organizationId) ||
    !/^[0-9a-f-]{36}$/i.test(listingId) ||
    !/^[0-9a-f-]{36}$/i.test(photoId)
  ) {
    throw badRequest('Invalid marketplace listing identifier for storage path');
  }
  const ext = MIME_TO_EXT[mimeType];
  return `organizations/${organizationId}/marketplace/${listingId}/${photoId}.${ext}`;
}

export function assertPaymentProofPath(organizationId: string, objectPath: string): void {
  const expectedPrefix = `organizations/${organizationId}/payment-proofs/`;
  if (!objectPath.startsWith(expectedPrefix) || objectPath.includes('..')) {
    throw badRequest('Cross-tenant or invalid payment proof path access denied');
  }
}

export function buildExpenseAttachmentPath(
  organizationId: string,
  expenseId: string,
  mimeType: AllowedDocumentMime,
): string {
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || !/^[0-9a-f-]{36}$/i.test(expenseId)) {
    throw badRequest('Invalid organization or expense identifier for storage path');
  }
  const ext = MIME_TO_EXT[mimeType];
  return `organizations/${organizationId}/expenses/${expenseId}/${randomUUID()}.${ext}`;
}

export function assertExpenseAttachmentPath(organizationId: string, objectPath: string): void {
  const expectedPrefix = `organizations/${organizationId}/expenses/`;
  if (!objectPath.startsWith(expectedPrefix) || objectPath.includes('..')) {
    throw badRequest('Cross-tenant or invalid expense attachment path access denied');
  }
}

export function signAttachmentDownloadToken(
  payload: { orgId: string; expenseId: string; attachmentId: string; exp: number },
  secret: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAttachmentDownloadToken(
  token: string,
  secret: string,
): { orgId: string; expenseId: string; attachmentId: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expectedSig = createHmac('sha256', secret).update(parts[0]).digest('base64url');
  const a = Buffer.from(parts[1], 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      orgId?: string;
      expenseId?: string;
      attachmentId?: string;
      exp?: number;
    };
    if (
      !parsed.orgId ||
      !parsed.expenseId ||
      !parsed.attachmentId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      orgId: parsed.orgId,
      expenseId: parsed.expenseId,
      attachmentId: parsed.attachmentId,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function buildStaffPhotoPath(
  organizationId: string,
  staffId: string,
  mimeType: AllowedDocumentMime,
): string {
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || !/^[0-9a-f-]{36}$/i.test(staffId)) {
    throw badRequest('Invalid organization or staff identifier for storage path');
  }
  const ext = MIME_TO_EXT[mimeType];
  return `organizations/${organizationId}/staff/${staffId}/photo-${randomUUID()}.${ext}`;
}

export function assertStaffPhotoPath(organizationId: string, objectPath: string): void {
  const expectedPrefix = `organizations/${organizationId}/staff/`;
  if (!objectPath.startsWith(expectedPrefix) || objectPath.includes('..')) {
    throw badRequest('Cross-tenant or invalid staff photo path access denied');
  }
}

export function buildStaffDocumentPath(
  organizationId: string,
  staffId: string,
  mimeType: AllowedDocumentMime,
): string {
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || !/^[0-9a-f-]{36}$/i.test(staffId)) {
    throw badRequest('Invalid organization or staff identifier for storage path');
  }
  const ext = MIME_TO_EXT[mimeType];
  return `organizations/${organizationId}/staff/${staffId}/docs/${randomUUID()}.${ext}`;
}

export function assertStaffDocumentPath(organizationId: string, objectPath: string): void {
  const expectedPrefix = `organizations/${organizationId}/staff/`;
  if (!objectPath.startsWith(expectedPrefix) || objectPath.includes('..')) {
    throw badRequest('Cross-tenant or invalid staff document path access denied');
  }
}

export function signStaffDocumentToken(
  payload: { orgId: string; staffId: string; documentId: string; exp: number },
  secret: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyStaffDocumentToken(
  token: string,
  secret: string,
): { orgId: string; staffId: string; documentId: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expectedSig = createHmac('sha256', secret).update(parts[0]).digest('base64url');
  const a = Buffer.from(parts[1], 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      orgId?: string;
      staffId?: string;
      documentId?: string;
      exp?: number;
    };
    if (
      !parsed.orgId ||
      !parsed.staffId ||
      !parsed.documentId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      orgId: parsed.orgId,
      staffId: parsed.staffId,
      documentId: parsed.documentId,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export class InMemoryLogoStorageAdapter implements LogoStorageAdapter {
  private readonly store = new Map<string, { data: Buffer; mimeType: string }>();

  async putObject(objectPath: string, data: Buffer, mimeType: AllowedDocumentMime): Promise<void> {
    this.store.set(objectPath, { data: Buffer.from(data), mimeType });
  }

  async getObject(objectPath: string): Promise<{ data: Buffer; mimeType: string } | null> {
    return this.store.get(objectPath) ?? null;
  }

  async deleteObject(objectPath: string): Promise<void> {
    this.store.delete(objectPath);
  }

  size(): number {
    return this.store.size;
  }
}

export class LocalLogoStorageAdapter implements LogoStorageAdapter {
  private readonly baseDir: string;

  constructor(baseDir = path.resolve(process.cwd(), '../../.storage/business-logos')) {
    this.baseDir = baseDir;
  }

  private resolveSafePath(objectPath: string): string {
    const normalized = path.normalize(objectPath).replace(/^([/\\])+/, '');
    const full = path.resolve(this.baseDir, normalized);
    if (!full.startsWith(this.baseDir)) {
      throw badRequest('Unsafe storage path');
    }
    return full;
  }

  async putObject(objectPath: string, data: Buffer): Promise<void> {
    const target = this.resolveSafePath(objectPath);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
  }

  async getObject(objectPath: string): Promise<{ data: Buffer; mimeType: string } | null> {
    const target = this.resolveSafePath(objectPath);
    try {
      const data = await readFile(target);
      const mimeType = detectDocumentMimeFromMagicBytes(data) ?? 'application/octet-stream';
      return { data, mimeType };
    } catch {
      return null;
    }
  }

  async deleteObject(objectPath: string): Promise<void> {
    const target = this.resolveSafePath(objectPath);
    await unlink(target).catch(() => {});
  }
}

export class SupabaseLogoStorageAdapter implements LogoStorageAdapter {
  private readonly baseUrl: string;
  private readonly bucket: string;
  private readonly serviceKey: string;

  constructor(env: AppEnv) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw serviceUnavailable('Supabase Storage credentials are not configured');
    }
    this.baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
    this.bucket = env.SUPABASE_STORAGE_BUCKET;
    this.serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  }

  private objectUrl(objectPath: string): string {
    return `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${objectPath}`;
  }

  async putObject(objectPath: string, data: Buffer, mimeType: AllowedDocumentMime): Promise<void> {
    const res = await fetch(this.objectUrl(objectPath), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        apikey: this.serviceKey,
        'Content-Type': mimeType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(data),
    });
    if (!res.ok) {
      throw serviceUnavailable('Failed to upload logo to Supabase Storage');
    }
  }

  async getObject(objectPath: string): Promise<{ data: Buffer; mimeType: string } | null> {
    const res = await fetch(this.objectUrl(objectPath), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        apikey: this.serviceKey,
      },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw serviceUnavailable('Failed to retrieve logo from Supabase Storage');
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const mimeType = res.headers.get('content-type') || 'application/octet-stream';
    return { data: buf, mimeType };
  }

  async deleteObject(objectPath: string): Promise<void> {
    await fetch(this.objectUrl(objectPath), {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        apikey: this.serviceKey,
      },
    }).catch(() => {});
  }
}

export function createLogoStorageAdapter(env: AppEnv): LogoStorageAdapter {
  if (env.STORAGE_PROVIDER === 'memory' || env.NODE_ENV === 'test') {
    return new InMemoryLogoStorageAdapter();
  }
  if (env.STORAGE_PROVIDER === 'supabase') {
    return new SupabaseLogoStorageAdapter(env);
  }
  if (env.NODE_ENV === 'production') {
    return new SupabaseLogoStorageAdapter(env);
  }
  return new LocalLogoStorageAdapter();
}
