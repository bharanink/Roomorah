import { randomUUID } from 'node:crypto';
import {
  Prisma,
  type PrismaClient,
  type Tenant,
  type TenantDocument,
  type TenantEmergencyContact,
  type TenantGuardian,
  type TenantNote,
  type TenantStatusHistory,
} from '@prisma/client';
import type {
  CreateTenantInput,
  DashboardActivityItem,
  PaymentMethod,
  PaymentStatus,
  PermissionKey,
  TenantData,
  TenantDetailData,
  TenantDocumentData,
  TenantDocumentType,
  TenantDocumentVerificationStatus,
  TenantEmergencyContactData,
  TenantGender,
  TenantGuardianData,
  TenantHistoryPayload,
  TenantListPayload,
  TenantNoteData,
  TenantStatus,
  TenantStatusHistoryItem,
  TenantStayRecord,
  TenantSummaryData,
  UpdateTenantInput,
  UpdateTenantStatusInput,
  VerifyTenantDocumentInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import {
  extensionForDocumentMime,
  type LogoStorageAdapter,
  validateLogoFile,
  validateTenantDocumentFile,
} from '../lib/storage.js';
import {
  buildTenantsCsv,
  buildTenantsPdf,
  signDocumentDownloadToken,
  verifyDocumentDownloadToken,
} from '../lib/tenant-export.js';
import { mapAllocationToStayRecord } from './allocation.service.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export interface TenantFilterInput {
  propertyId?: string;
  status?: TenantStatus;
  registeredFrom?: string;
  registeredTo?: string;
  search?: string;
  sortBy: 'fullName' | 'registeredAt' | 'tenantCode';
  sortOrder: 'asc' | 'desc';
  page: number;
  limit: number;
}

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): void {
  if (!required.some((p) => permissions.includes(p))) {
    throw forbidden(`Missing required permission (${required.join(' or ')})`);
  }
}

function extensionForImageMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

function rethrowTenantDbError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = String(error.meta?.target ?? error.message);
    if (target.includes('phone') || target.includes('idx_tenants_org_phone_active_unique')) {
      throw conflict(
        'DUPLICATE_TENANT_PHONE',
        'An active or pending tenant with this phone number already exists in this organization',
      );
    }
    if (target.includes('email') || target.includes('idx_tenants_org_email_active_unique')) {
      throw conflict(
        'DUPLICATE_TENANT_EMAIL',
        'An active or pending tenant with this email already exists in this organization',
      );
    }
    if (target.includes('tenant_code')) {
      throw conflict('DUPLICATE_TENANT_CODE', 'Generated tenant ID collided; please retry');
    }
  }
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('idx_tenants_org_phone_active_unique')) {
    throw conflict(
      'DUPLICATE_TENANT_PHONE',
      'An active or pending tenant with this phone number already exists in this organization',
    );
  }
  if (msg.includes('idx_tenants_org_email_active_unique')) {
    throw conflict(
      'DUPLICATE_TENANT_EMAIL',
      'An active or pending tenant with this email already exists in this organization',
    );
  }
  throw error;
}

function mapEmergencyContact(row: TenantEmergencyContact): TenantEmergencyContactData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    tenantId: row.tenantId,
    contactName: row.contactName,
    relationship: row.relationship,
    phoneNumber: row.phoneNumber,
    alternatePhone: row.alternatePhone,
    address: row.address,
    isPrimary: row.isPrimary,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapGuardian(row: TenantGuardian): TenantGuardianData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    tenantId: row.tenantId,
    guardianName: row.guardianName,
    relationship: row.relationship,
    phoneNumber: row.phoneNumber,
    address: row.address,
    isPrimary: row.isPrimary,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapDocument(
  row: TenantDocument & {
    verifiedByUser?: { fullName: string } | null;
    uploadedByUser?: { fullName: string } | null;
  },
): TenantDocumentData {
  const effectiveStatus =
    row.expiryDate && row.verificationStatus === 'verified' && row.expiryDate.getTime() < Date.now()
      ? 'expired'
      : (row.verificationStatus as TenantDocumentVerificationStatus);

  return {
    id: row.id,
    organizationId: row.organizationId,
    tenantId: row.tenantId,
    documentType: row.documentType as TenantDocumentType,
    documentLabel: row.documentLabel,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedAt: row.uploadedAt.toISOString(),
    expiryDate: row.expiryDate ? row.expiryDate.toISOString().slice(0, 10) : null,
    verificationStatus: effectiveStatus,
    verifiedByUserId: row.verifiedByUserId,
    verifiedByName: row.verifiedByUser?.fullName ?? null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    verificationNotes: row.verificationNotes,
    replacedByDocumentId: row.replacedByDocumentId,
    isArchived: row.isArchived,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    uploadedByUserId: row.uploadedByUserId,
    uploadedByName: row.uploadedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapNote(
  row: TenantNote & {
    createdByUser?: { fullName: string } | null;
    updatedByUser?: { fullName: string } | null;
  },
): TenantNoteData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    tenantId: row.tenantId,
    content: row.content,
    createdByUserId: row.createdByUserId,
    createdByName: row.createdByUser?.fullName ?? null,
    updatedByUserId: row.updatedByUserId,
    updatedByName: row.updatedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapStatusHistory(
  row: TenantStatusHistory & { changedByUser?: { fullName: string } | null },
): TenantStatusHistoryItem {
  return {
    id: row.id,
    organizationId: row.organizationId,
    tenantId: row.tenantId,
    previousStatus: (row.previousStatus as TenantStatus | null) ?? null,
    newStatus: row.newStatus as TenantStatus,
    reason: row.reason,
    changedByUserId: row.changedByUserId,
    changedByName: row.changedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapTenant(
  row: Tenant & {
    property?: { propertyName: string } | null;
    _count?: { documents?: number; notes?: number };
  },
  verifiedDocumentsCount = 0,
  currentAllocation: TenantStayRecord | null = null,
): TenantData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    propertyName: row.property?.propertyName ?? null,
    tenantCode: row.tenantCode,
    fullName: row.fullName,
    hasPhoto: Boolean(row.photoPath),
    photoMimeType: row.photoMimeType,
    dateOfBirth: row.dateOfBirth ? row.dateOfBirth.toISOString().slice(0, 10) : null,
    gender: (row.gender as TenantGender | null) ?? null,
    phoneNumber: row.phoneNumber,
    alternatePhone: row.alternatePhone,
    email: row.email,
    currentAddress: row.currentAddress,
    permanentAddress: row.permanentAddress,
    occupation: row.occupation,
    organizationOrCollege: row.organizationOrCollege,
    designationOrCourse: row.designationOrCourse,
    status: row.status as TenantStatus,
    statusReason: row.statusReason,
    customFields: (row.customFields as TenantData['customFields']) ?? {},
    registeredAt: row.registeredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    documentsCount: row._count?.documents,
    verifiedDocumentsCount,
    notesCount: row._count?.notes,
    currentAllocation,
  };
}

/**
 * Computes real-time tenant status & document verification summary for Tenant Dashboard and Phase 4 Owner Dashboard.
 */
export async function computeLiveTenantSummary(
  tx: DbClient,
  organizationId: string,
  propertyId?: string,
): Promise<TenantSummaryData> {
  const where: Prisma.TenantWhereInput = {
    organizationId,
    ...(propertyId ? { propertyId } : {}),
  };

  const [statusGroups, docGroups] = await Promise.all([
    tx.tenant.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
    }),
    tx.tenantDocument.groupBy({
      by: ['verificationStatus'],
      where: {
        organizationId,
        isArchived: false,
        ...(propertyId ? { tenant: { propertyId } } : {}),
      },
      _count: { _all: true },
    }),
  ]);

  let pendingTenants = 0;
  let activeTenants = 0;
  let inactiveTenants = 0;
  let blacklistedTenants = 0;
  let archivedTenants = 0;

  for (const row of statusGroups) {
    if (row.status === 'pending') pendingTenants = row._count._all;
    else if (row.status === 'active') activeTenants = row._count._all;
    else if (row.status === 'inactive') inactiveTenants = row._count._all;
    else if (row.status === 'blacklisted') blacklistedTenants = row._count._all;
    else if (row.status === 'archived') archivedTenants = row._count._all;
  }

  let verifiedDocumentsCount = 0;
  let pendingDocumentsCount = 0;
  for (const row of docGroups) {
    if (row.verificationStatus === 'verified') verifiedDocumentsCount = row._count._all;
    else if (row.verificationStatus === 'pending') pendingDocumentsCount = row._count._all;
  }

  const totalTenants = pendingTenants + activeTenants + inactiveTenants + blacklistedTenants;

  return {
    totalTenants,
    pendingTenants,
    activeTenants,
    inactiveTenants,
    blacklistedTenants,
    archivedTenants,
    verifiedDocumentsCount,
    pendingDocumentsCount,
  };
}

/**
 * Multi-tenant Tenant Registration, Profile, Documents (Private + Signed URLs), Notes, Status Governance & Export Service.
 */
export class TenantService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly storage: LogoStorageAdapter,
  ) {}

  private buildDirectoryWhere(
    organizationId: string,
    filters: Partial<TenantFilterInput>,
  ): Prisma.TenantWhereInput {
    const search = filters.search?.trim();
    const registeredFilter: Prisma.DateTimeFilter = {};
    if (filters.registeredFrom) {
      registeredFilter.gte = new Date(`${filters.registeredFrom}T00:00:00.000Z`);
    }
    if (filters.registeredTo) {
      registeredFilter.lte = new Date(`${filters.registeredTo}T23:59:59.999Z`);
    }

    return {
      organizationId,
      ...(filters.propertyId ? { propertyId: filters.propertyId } : {}),
      status: filters.status ?? { not: 'archived' },
      ...(filters.registeredFrom || filters.registeredTo ? { registeredAt: registeredFilter } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { phoneNumber: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { tenantCode: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }

  async getSummary(
    userId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<TenantSummaryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view']);
        return computeLiveTenantSummary(tx, organizationId, propertyId);
      },
    );
  }

  async listTenants(
    userId: string,
    organizationId: string,
    filters: TenantFilterInput,
  ): Promise<TenantListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view']);

        const where = this.buildDirectoryWhere(organizationId, filters);
        const orderBy: Prisma.TenantOrderByWithRelationInput =
          filters.sortBy === 'fullName'
            ? { fullName: filters.sortOrder }
            : filters.sortBy === 'tenantCode'
              ? { tenantCode: filters.sortOrder }
              : { registeredAt: filters.sortOrder };

        const skip = (filters.page - 1) * filters.limit;
        const [total, rows, summary] = await Promise.all([
          tx.tenant.count({ where }),
          tx.tenant.findMany({
            where,
            include: {
              property: { select: { propertyName: true } },
              _count: { select: { documents: true, notes: true } },
            },
            orderBy,
            skip,
            take: filters.limit,
          }),
          computeLiveTenantSummary(tx, organizationId, filters.propertyId),
        ]);

        const tenantIds = rows.map((r) => r.id);
        const [verifiedCounts, openAllocations] =
          tenantIds.length > 0
            ? await Promise.all([
                tx.tenantDocument.groupBy({
                  by: ['tenantId'],
                  where: {
                    organizationId,
                    tenantId: { in: tenantIds },
                    isArchived: false,
                    verificationStatus: 'verified',
                  },
                  _count: { _all: true },
                }),
                tx.bedAllocation.findMany({
                  where: {
                    organizationId,
                    tenantId: { in: tenantIds },
                    status: { in: ['reserved', 'confirmed', 'checked_in'] },
                  },
                  include: {
                    tenant: {
                      select: { id: true, tenantCode: true, fullName: true, phoneNumber: true },
                    },
                    assignedStaffUser: { select: { id: true, fullName: true } },
                    bed: {
                      select: {
                        id: true,
                        bedCode: true,
                        bedLabel: true,
                        room: {
                          select: {
                            id: true,
                            roomNumber: true,
                            roomType: true,
                            floor: {
                              select: {
                                id: true,
                                floorName: true,
                                building: {
                                  select: {
                                    id: true,
                                    buildingName: true,
                                    property: { select: { id: true, propertyName: true } },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                }),
              ])
            : [[], []];
        const verifiedMap = new Map(verifiedCounts.map((v) => [v.tenantId, v._count._all]));
        const allocMap = new Map(
          openAllocations.map((a) => [a.tenantId, mapAllocationToStayRecord(a)]),
        );

        return {
          items: rows.map((r) =>
            mapTenant(r, verifiedMap.get(r.id) ?? 0, allocMap.get(r.id) ?? null),
          ),
          summary,
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
    );
  }

  async createTenant(
    userId: string,
    organizationId: string,
    input: CreateTenantInput,
    meta: RequestMetadata,
  ): Promise<TenantDetailData> {
    try {
      const createdId = await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['tenants.create', 'tenants.manage']);

          if (input.propertyId) {
            const prop = await tx.property.findFirst({
              where: { id: input.propertyId, organizationId },
              select: { id: true },
            });
            if (!prop) throw notFound('Target property was not found in active organization');
          }

          const year = new Date().getUTCFullYear();
          const existingCount = await tx.tenant.count({ where: { organizationId } });
          const randomTag = randomUUID().slice(0, 4).toUpperCase();
          const tenantCode = `TEN-${year}-${String(existingCount + 1).padStart(4, '0')}-${randomTag}`;
          const normalizedEmail = input.email ? input.email.trim().toLowerCase() : null;

          const created = await tx.tenant.create({
            data: {
              organizationId,
              propertyId: input.propertyId ?? null,
              tenantCode,
              fullName: input.fullName.trim(),
              dateOfBirth: input.dateOfBirth
                ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
                : null,
              gender: input.gender ?? null,
              phoneNumber: input.phoneNumber.trim(),
              alternatePhone: input.alternatePhone ?? null,
              email: input.email ? input.email.trim() : null,
              normalizedEmail,
              currentAddress: input.currentAddress ?? null,
              permanentAddress: input.permanentAddress ?? null,
              occupation: input.occupation ?? null,
              organizationOrCollege: input.organizationOrCollege ?? null,
              designationOrCourse: input.designationOrCourse ?? null,
              status: 'pending',
              customFields: (input.customFields ?? {}) as Prisma.InputJsonValue,
              createdByUserId: userId,
            },
          });

          if (input.emergencyContacts && input.emergencyContacts.length > 0) {
            await tx.tenantEmergencyContact.createMany({
              data: input.emergencyContacts.map((ec, idx) => ({
                organizationId,
                tenantId: created.id,
                contactName: ec.contactName.trim(),
                relationship: ec.relationship.trim(),
                phoneNumber: ec.phoneNumber.trim(),
                alternatePhone: ec.alternatePhone ?? null,
                address: ec.address ?? null,
                isPrimary: ec.isPrimary ?? idx === 0,
              })),
            });
          }

          if (input.guardians && input.guardians.length > 0) {
            await tx.tenantGuardian.createMany({
              data: input.guardians.map((g, idx) => ({
                organizationId,
                tenantId: created.id,
                guardianName: g.guardianName.trim(),
                relationship: g.relationship.trim(),
                phoneNumber: g.phoneNumber.trim(),
                address: g.address ?? null,
                isPrimary: g.isPrimary ?? idx === 0,
              })),
            });
          }

          await tx.tenantStatusHistory.create({
            data: {
              organizationId,
              tenantId: created.id,
              previousStatus: null,
              newStatus: 'pending',
              reason: 'Initial tenant registration (no bed allocated)',
              changedByUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'TENANT_REGISTERED',
            targetType: 'tenant',
            targetId: created.id,
            metadata: {
              tenantCode: created.tenantCode,
              propertyId: created.propertyId,
              status: created.status,
            },
            ipAddress: meta.ipAddress,
          });

          return created.id;
        },
      );

      return await this.getTenantDetails(userId, organizationId, createdId);
    } catch (error) {
      rethrowTenantDbError(error);
    }
  }

  async getTenantDetails(
    userId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view']);

        const canViewDocs =
          ctx.permissions.includes('tenants.documents.view') ||
          ctx.permissions.includes('tenants.manage');
        const canViewNotes =
          ctx.permissions.includes('tenants.notes.manage') ||
          ctx.permissions.includes('tenants.manage') ||
          ctx.permissions.includes('tenants.view');

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          include: {
            property: { select: { propertyName: true } },
            _count: { select: { documents: true, notes: true } },
          },
        });
        if (!tenant) {
          throw notFound('Tenant was not found in active organization');
        }

        const [
          contacts,
          guardians,
          docs,
          notes,
          statusHistory,
          allocRows,
          ledgerRow,
          recentPaymentRows,
        ] = await Promise.all([
          tx.tenantEmergencyContact.findMany({
            where: { organizationId, tenantId },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          }),
          tx.tenantGuardian.findMany({
            where: { organizationId, tenantId },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          }),
          canViewDocs
            ? tx.tenantDocument.findMany({
                where: { organizationId, tenantId },
                include: {
                  verifiedByUser: { select: { fullName: true } },
                  uploadedByUser: { select: { fullName: true } },
                },
                orderBy: [{ isArchived: 'asc' }, { uploadedAt: 'desc' }],
              })
            : [],
          canViewNotes
            ? tx.tenantNote.findMany({
                where: { organizationId, tenantId },
                include: {
                  createdByUser: { select: { fullName: true } },
                  updatedByUser: { select: { fullName: true } },
                },
                orderBy: { createdAt: 'desc' },
              })
            : [],
          tx.tenantStatusHistory.findMany({
            where: { organizationId, tenantId },
            include: { changedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
          }),
          tx.bedAllocation.findMany({
            where: { organizationId, tenantId, status: { not: 'cancelled' } },
            include: {
              tenant: {
                select: { id: true, tenantCode: true, fullName: true, phoneNumber: true },
              },
              assignedStaffUser: { select: { id: true, fullName: true } },
              bed: {
                select: {
                  id: true,
                  bedCode: true,
                  bedLabel: true,
                  room: {
                    select: {
                      id: true,
                      roomNumber: true,
                      roomType: true,
                      floor: {
                        select: {
                          id: true,
                          floorName: true,
                          building: {
                            select: {
                              id: true,
                              buildingName: true,
                              property: { select: { id: true, propertyName: true } },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          }),
          tx.tenantBillingLedger.findUnique({
            where: { organizationId_tenantId: { organizationId, tenantId } },
          }),
          tx.payment.findMany({
            where: { organizationId, tenantId },
            orderBy: { paymentDate: 'desc' },
            take: 10,
            include: {
              property: { select: { propertyName: true } },
              tenant: { select: { tenantCode: true, fullName: true } },
              invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } },
              collectedByUser: { select: { fullName: true } },
              receipts: { orderBy: { createdAt: 'desc' } },
            },
          }),
        ]);

        const verifiedCount = docs.filter(
          (d) => !d.isArchived && d.verificationStatus === 'verified',
        ).length;
        const stayHistory = allocRows.map(mapAllocationToStayRecord);
        const currentAllocation =
          stayHistory.find(
            (s) => s.status === 'checked_in' || s.status === 'confirmed' || s.status === 'reserved',
          ) ?? null;

        return {
          ...mapTenant(tenant, verifiedCount, currentAllocation),
          emergencyContacts: contacts.map(mapEmergencyContact),
          guardians: guardians.map(mapGuardian),
          documents: docs.map(mapDocument),
          notes: notes.map(mapNote),
          statusHistory: statusHistory.map(mapStatusHistory),
          stayHistory,
          billingSummary: ledgerRow
            ? {
                tenantId: ledgerRow.tenantId,
                currency: ledgerRow.currency,
                totalInvoices: ledgerRow.totalInvoices,
                paidInvoices: ledgerRow.paidInvoices,
                unpaidInvoices: ledgerRow.unpaidInvoices,
                partiallyPaidInvoices: ledgerRow.partiallyPaidInvoices,
                overdueInvoices: ledgerRow.overdueInvoices,
                totalBilled: ledgerRow.totalBilled.toFixed(2),
                totalCredits: ledgerRow.totalCredits.toFixed(2),
                totalLateFees: ledgerRow.totalLateFees.toFixed(2),
                totalPaid: ledgerRow.totalPaid.toFixed(2),
                totalRefunded: ledgerRow.totalRefunded.toFixed(2),
                creditBalance: ledgerRow.creditBalance.toFixed(2),
                netCollected: ledgerRow.netCollected.toFixed(2),
                outstandingAmount: ledgerRow.outstandingAmount.toFixed(2),
                lastInvoiceAt: ledgerRow.lastInvoiceAt
                  ? ledgerRow.lastInvoiceAt.toISOString()
                  : null,
              }
            : null,
          recentPayments: recentPaymentRows.map((p) => {
            const activeReceipt =
              p.receipts.find((r) => !r.isCorrection && !r.supersededByReceiptId) ??
              p.receipts[0] ??
              null;
            return {
              id: p.id,
              organizationId: p.organizationId,
              propertyId: p.propertyId,
              propertyName: p.property.propertyName,
              tenantId: p.tenantId,
              tenantCode: p.tenant.tenantCode,
              tenantName: p.tenant.fullName,
              invoiceId: p.invoiceId,
              invoiceNumber: p.invoice.invoiceNumber,
              invoiceTotalAmount: p.invoice.totalAmount.toFixed(2),
              invoiceBalanceDue: p.invoice.balanceDue.toFixed(2),
              paymentCode: p.paymentCode,
              paymentMethod: p.paymentMethod as PaymentMethod,
              customMethodLabel: p.customMethodLabel,
              currency: p.currency,
              amount: p.amount.toFixed(2),
              refundedAmount: p.refundedAmount.toFixed(2),
              creditAppliedAmount: p.creditAppliedAmount.toFixed(2),
              transactionReference: p.transactionReference,
              gatewayProvider: p.gatewayProvider,
              gatewayOrderId: p.gatewayOrderId,
              gatewayPaymentId: p.gatewayPaymentId,
              paymentDate: p.paymentDate.toISOString(),
              status: p.status as PaymentStatus,
              isOffline: p.isOffline,
              hasProof: Boolean(p.proofPath),
              proofMimeType: p.proofMimeType,
              notes: p.notes,
              collectedByName: p.collectedByUser?.fullName ?? null,
              receiptId: activeReceipt?.id ?? null,
              receiptNumber: activeReceipt?.receiptNumber ?? null,
              createdAt: p.createdAt.toISOString(),
              updatedAt: p.updatedAt.toISOString(),
            };
          }),
        };
      },
    );
  }

  async updateTenant(
    userId: string,
    organizationId: string,
    tenantId: string,
    input: UpdateTenantInput,
    meta: RequestMetadata,
  ): Promise<TenantDetailData> {
    try {
      await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['tenants.update', 'tenants.manage']);

          const existing = await tx.tenant.findFirst({
            where: { id: tenantId, organizationId },
          });
          if (!existing) {
            throw notFound('Tenant was not found in active organization');
          }

          if (input.propertyId) {
            const prop = await tx.property.findFirst({
              where: { id: input.propertyId, organizationId },
              select: { id: true },
            });
            if (!prop) throw notFound('Target property was not found in active organization');
          }

          const normalizedEmail =
            input.email !== undefined
              ? input.email
                ? input.email.trim().toLowerCase()
                : null
              : undefined;

          await tx.tenant.update({
            where: { id: existing.id },
            data: {
              ...(input.propertyId !== undefined ? { propertyId: input.propertyId } : {}),
              ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
              ...(input.dateOfBirth !== undefined
                ? {
                    dateOfBirth: input.dateOfBirth
                      ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
                      : null,
                  }
                : {}),
              ...(input.gender !== undefined ? { gender: input.gender } : {}),
              ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber.trim() } : {}),
              ...(input.alternatePhone !== undefined
                ? { alternatePhone: input.alternatePhone }
                : {}),
              ...(input.email !== undefined
                ? { email: input.email ? input.email.trim() : null, normalizedEmail }
                : {}),
              ...(input.currentAddress !== undefined
                ? { currentAddress: input.currentAddress }
                : {}),
              ...(input.permanentAddress !== undefined
                ? { permanentAddress: input.permanentAddress }
                : {}),
              ...(input.occupation !== undefined ? { occupation: input.occupation } : {}),
              ...(input.organizationOrCollege !== undefined
                ? { organizationOrCollege: input.organizationOrCollege }
                : {}),
              ...(input.designationOrCourse !== undefined
                ? { designationOrCourse: input.designationOrCourse }
                : {}),
              ...(input.customFields !== undefined
                ? { customFields: input.customFields as Prisma.InputJsonValue }
                : {}),
            },
          });

          if (input.emergencyContacts !== undefined) {
            await tx.tenantEmergencyContact.deleteMany({
              where: { organizationId, tenantId: existing.id },
            });
            if (input.emergencyContacts.length > 0) {
              await tx.tenantEmergencyContact.createMany({
                data: input.emergencyContacts.map((ec, idx) => ({
                  organizationId,
                  tenantId: existing.id,
                  contactName: ec.contactName.trim(),
                  relationship: ec.relationship.trim(),
                  phoneNumber: ec.phoneNumber.trim(),
                  alternatePhone: ec.alternatePhone ?? null,
                  address: ec.address ?? null,
                  isPrimary: ec.isPrimary ?? idx === 0,
                })),
              });
            }
          }

          if (input.guardians !== undefined) {
            await tx.tenantGuardian.deleteMany({
              where: { organizationId, tenantId: existing.id },
            });
            if (input.guardians.length > 0) {
              await tx.tenantGuardian.createMany({
                data: input.guardians.map((g, idx) => ({
                  organizationId,
                  tenantId: existing.id,
                  guardianName: g.guardianName.trim(),
                  relationship: g.relationship.trim(),
                  phoneNumber: g.phoneNumber.trim(),
                  address: g.address ?? null,
                  isPrimary: g.isPrimary ?? idx === 0,
                })),
              });
            }
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'TENANT_UPDATED',
            targetType: 'tenant',
            targetId: existing.id,
            metadata: { tenantCode: existing.tenantCode },
            ipAddress: meta.ipAddress,
          });
        },
      );

      return await this.getTenantDetails(userId, organizationId, tenantId);
    } catch (error) {
      rethrowTenantDbError(error);
    }
  }

  async updateTenantStatus(
    userId: string,
    organizationId: string,
    tenantId: string,
    input: UpdateTenantStatusInput,
    meta: RequestMetadata,
  ): Promise<TenantData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (input.status === 'archived') {
          assertAnyPermission(ctx.permissions, ['tenants.archive']);
        } else {
          assertAnyPermission(ctx.permissions, ['tenants.status.update']);
        }

        if (input.status === 'blacklisted' && (!input.reason || input.reason.trim().length < 5)) {
          throw badRequest(
            'An authorized reason (at least 5 characters) is required to blacklist a tenant',
          );
        }

        const existing = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          include: { property: { select: { propertyName: true } } },
        });
        if (!existing) {
          throw notFound('Tenant was not found in active organization');
        }

        const updated = await tx.tenant.update({
          where: { id: existing.id },
          data: {
            status: input.status,
            statusReason: input.reason ?? null,
          },
          include: {
            property: { select: { propertyName: true } },
            _count: { select: { documents: true, notes: true } },
          },
        });

        await tx.tenantStatusHistory.create({
          data: {
            organizationId,
            tenantId: existing.id,
            previousStatus: existing.status,
            newStatus: input.status,
            reason: input.reason ?? null,
            changedByUserId: userId,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action:
            input.status === 'blacklisted'
              ? 'TENANT_BLACKLISTED'
              : input.status === 'archived'
                ? 'TENANT_ARCHIVED'
                : 'TENANT_STATUS_UPDATED',
          targetType: 'tenant',
          targetId: existing.id,
          metadata: {
            tenantCode: existing.tenantCode,
            previousStatus: existing.status,
            status: input.status,
          },
          ipAddress: meta.ipAddress,
        });

        return mapTenant(updated, 0);
      },
    );
  }

  // ===========================================================================
  // Tenant Profile Photo
  // ===========================================================================

  async uploadPhoto(
    userId: string,
    organizationId: string,
    tenantId: string,
    fileBuffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
  ): Promise<TenantData> {
    const validated = validateLogoFile(fileBuffer, declaredMimeType);
    const ext = extensionForImageMime(validated.mimeType);
    const objectPath = `organizations/${organizationId}/tenants/${tenantId}/photo/${randomUUID()}.${ext}`;

    let previousPath: string | null = null;

    const updated = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.update', 'tenants.manage']);

        const existing = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
        });
        if (!existing) throw notFound('Tenant was not found in active organization');
        previousPath = existing.photoPath;

        await this.storage.putObject(objectPath, fileBuffer, validated.mimeType);

        try {
          const saved = await tx.tenant.update({
            where: { id: existing.id },
            data: { photoPath: objectPath, photoMimeType: validated.mimeType },
            include: { property: { select: { propertyName: true } } },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'TENANT_PHOTO_UPDATED',
            targetType: 'tenant',
            targetId: saved.id,
            metadata: { tenantCode: saved.tenantCode },
            ipAddress: meta.ipAddress,
          });

          return mapTenant(saved, 0);
        } catch (err) {
          await this.storage.deleteObject(objectPath).catch(() => undefined);
          throw err;
        }
      },
    );

    if (previousPath && previousPath !== objectPath) {
      await this.storage.deleteObject(previousPath).catch(() => undefined);
    }
    return updated;
  }

  async getPhotoBytes(
    userId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<{ data: Buffer; mimeType: string }> {
    const tenant = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view']);
        return tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { photoPath: true },
        });
      },
    );

    if (!tenant?.photoPath) throw notFound('Tenant profile photo not found');
    const obj = await this.storage.getObject(tenant.photoPath);
    if (!obj) throw notFound('Tenant profile photo file could not be loaded');
    return obj;
  }

  async deletePhoto(
    userId: string,
    organizationId: string,
    tenantId: string,
    meta: RequestMetadata,
  ): Promise<TenantData> {
    let oldPath: string | null = null;
    const saved = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.update', 'tenants.manage']);
        const existing = await tx.tenant.findFirst({ where: { id: tenantId, organizationId } });
        if (!existing) throw notFound('Tenant was not found in active organization');
        oldPath = existing.photoPath;

        const row = await tx.tenant.update({
          where: { id: existing.id },
          data: { photoPath: null, photoMimeType: null },
          include: { property: { select: { propertyName: true } } },
        });
        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'TENANT_PHOTO_REMOVED',
          targetType: 'tenant',
          targetId: row.id,
          metadata: { tenantCode: row.tenantCode },
          ipAddress: meta.ipAddress,
        });
        return mapTenant(row, 0);
      },
    );

    if (oldPath) {
      await this.storage.deleteObject(oldPath).catch(() => undefined);
    }
    return saved;
  }

  // ===========================================================================
  // Private Documents, Verification & Signed URLs
  // ===========================================================================

  async listDocuments(
    userId: string,
    organizationId: string,
    tenantId: string,
    includeArchived = false,
  ): Promise<TenantDocumentData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.documents.view', 'tenants.manage']);

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { id: true },
        });
        if (!tenant) throw notFound('Tenant was not found in active organization');

        const docs = await tx.tenantDocument.findMany({
          where: {
            organizationId,
            tenantId,
            ...(includeArchived ? {} : { isArchived: false }),
          },
          include: {
            verifiedByUser: { select: { fullName: true } },
            uploadedByUser: { select: { fullName: true } },
          },
          orderBy: { uploadedAt: 'desc' },
        });
        return docs.map(mapDocument);
      },
    );
  }

  async uploadDocument(
    userId: string,
    organizationId: string,
    tenantId: string,
    metaInput: {
      documentType: TenantDocumentType;
      documentLabel: string;
      expiryDate: string | null;
    },
    fileBuffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
    replaceDocumentId?: string,
  ): Promise<TenantDocumentData> {
    const validated = validateTenantDocumentFile(fileBuffer, declaredMimeType);
    const docId = randomUUID();
    const ext = extensionForDocumentMime(validated.mimeType);
    const objectPath = `organizations/${organizationId}/tenants/${tenantId}/documents/${docId}.${ext}`;

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.documents.manage', 'tenants.manage']);

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { id: true, tenantCode: true },
        });
        if (!tenant) throw notFound('Tenant was not found in active organization');

        let oldDoc: TenantDocument | null = null;
        if (replaceDocumentId) {
          oldDoc = await tx.tenantDocument.findFirst({
            where: { id: replaceDocumentId, organizationId, tenantId },
          });
          if (!oldDoc) throw notFound('Original document to replace was not found');
        }

        await this.storage.putObject(objectPath, fileBuffer, validated.mimeType);

        try {
          const created = await tx.tenantDocument.create({
            data: {
              id: docId,
              organizationId,
              tenantId,
              documentType: metaInput.documentType,
              documentLabel: metaInput.documentLabel.trim(),
              filePath: objectPath,
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              expiryDate: metaInput.expiryDate
                ? new Date(`${metaInput.expiryDate}T00:00:00.000Z`)
                : null,
              verificationStatus: 'pending',
              uploadedByUserId: userId,
            },
            include: {
              verifiedByUser: { select: { fullName: true } },
              uploadedByUser: { select: { fullName: true } },
            },
          });

          if (oldDoc) {
            await tx.tenantDocument.update({
              where: { id: oldDoc.id },
              data: {
                isArchived: true,
                archivedAt: new Date(),
                replacedByDocumentId: created.id,
              },
            });
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: replaceDocumentId ? 'TENANT_DOCUMENT_REPLACED' : 'TENANT_DOCUMENT_UPLOADED',
            targetType: 'tenant_document',
            targetId: created.id,
            metadata: {
              tenantCode: tenant.tenantCode,
              documentType: created.documentType,
              mimeType: created.mimeType,
            },
            ipAddress: meta.ipAddress,
          });

          return mapDocument(created);
        } catch (err) {
          await this.storage.deleteObject(objectPath).catch(() => undefined);
          throw err;
        }
      },
    );
  }

  async verifyDocument(
    userId: string,
    organizationId: string,
    tenantId: string,
    documentId: string,
    input: VerifyTenantDocumentInput,
    meta: RequestMetadata,
  ): Promise<TenantDocumentData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.documents.manage', 'tenants.manage']);

        const doc = await tx.tenantDocument.findFirst({
          where: { id: documentId, organizationId, tenantId },
        });
        if (!doc) throw notFound('Tenant document was not found');

        const updated = await tx.tenantDocument.update({
          where: { id: doc.id },
          data: {
            verificationStatus: input.verificationStatus,
            verificationNotes: input.verificationNotes ?? null,
            verifiedByUserId: userId,
            verifiedAt: new Date(),
          },
          include: {
            verifiedByUser: { select: { fullName: true } },
            uploadedByUser: { select: { fullName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'TENANT_DOCUMENT_VERIFIED',
          targetType: 'tenant_document',
          targetId: updated.id,
          metadata: {
            documentType: updated.documentType,
            verificationStatus: updated.verificationStatus,
          },
          ipAddress: meta.ipAddress,
        });

        return mapDocument(updated);
      },
    );
  }

  async archiveDocument(
    userId: string,
    organizationId: string,
    tenantId: string,
    documentId: string,
    meta: RequestMetadata,
  ): Promise<TenantDocumentData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.documents.manage', 'tenants.manage']);

        const doc = await tx.tenantDocument.findFirst({
          where: { id: documentId, organizationId, tenantId },
        });
        if (!doc) throw notFound('Tenant document was not found');

        const updated = await tx.tenantDocument.update({
          where: { id: doc.id },
          data: { isArchived: true, archivedAt: new Date() },
          include: {
            verifiedByUser: { select: { fullName: true } },
            uploadedByUser: { select: { fullName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'TENANT_DOCUMENT_ARCHIVED',
          targetType: 'tenant_document',
          targetId: updated.id,
          metadata: { documentType: updated.documentType },
          ipAddress: meta.ipAddress,
        });

        return mapDocument(updated);
      },
    );
  }

  async createSignedDocumentUrl(
    userId: string,
    organizationId: string,
    tenantId: string,
    documentId: string,
    baseUrl: string,
  ): Promise<{ signedUrl: string; expiresAt: string }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.documents.view', 'tenants.manage']);

        const doc = await tx.tenantDocument.findFirst({
          where: { id: documentId, organizationId, tenantId },
          select: { id: true },
        });
        if (!doc) throw notFound('Tenant document was not found');

        const { token, expiresAt } = signDocumentDownloadToken({
          userId,
          organizationId,
          tenantId,
          documentId,
          secret: this.env.JWT_ACCESS_SECRET,
          ttlSeconds: 300,
        });

        return {
          signedUrl: `${baseUrl.replace(/\/+$/, '')}/api/v1/tenants/${tenantId}/documents/${documentId}/download?token=${encodeURIComponent(token)}`,
          expiresAt,
        };
      },
    );
  }

  async downloadDocument(params: {
    tenantId: string;
    documentId: string;
    signedToken?: string;
    auth?: { userId: string; organizationId: string };
  }): Promise<{ data: Buffer; mimeType: string; filename: string }> {
    let targetOrgId: string;
    let targetUserId: string;
    let requirePermissionCheck = false;

    if (params.signedToken) {
      const verified = verifyDocumentDownloadToken(
        params.signedToken,
        params.tenantId,
        params.documentId,
        this.env.JWT_ACCESS_SECRET,
      );
      targetOrgId = verified.organizationId;
      targetUserId = verified.userId;
    } else if (params.auth) {
      targetOrgId = params.auth.organizationId;
      targetUserId = params.auth.userId;
      requirePermissionCheck = true;
    } else {
      throw forbidden('Authentication or a valid signed document URL token is required');
    }

    const doc = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      {
        userId: targetUserId,
        organizationId: targetOrgId,
      },
      async (tx) => {
        if (requirePermissionCheck) {
          const ctx = await loadActiveMembershipContext(tx, targetUserId, targetOrgId);
          assertAnyPermission(ctx.permissions, ['tenants.documents.view', 'tenants.manage']);
        }
        return tx.tenantDocument.findFirst({
          where: {
            id: params.documentId,
            organizationId: targetOrgId,
            tenantId: params.tenantId,
          },
        });
      },
    );

    if (!doc) throw notFound('Tenant document was not found');
    const obj = await this.storage.getObject(doc.filePath);
    if (!obj) throw notFound('Tenant document file could not be loaded');

    const safeLabel =
      doc.documentLabel.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60) || 'document';
    const ext = extensionForDocumentMime(
      doc.mimeType as Parameters<typeof extensionForDocumentMime>[0],
    );
    return {
      data: obj.data,
      mimeType: doc.mimeType,
      filename: `${safeLabel}.${ext}`,
    };
  }

  // ===========================================================================
  // Private Staff Notes
  // ===========================================================================

  async listNotes(
    userId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantNoteData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view', 'tenants.notes.manage']);

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { id: true },
        });
        if (!tenant) throw notFound('Tenant was not found in active organization');

        const notes = await tx.tenantNote.findMany({
          where: { organizationId, tenantId },
          include: {
            createdByUser: { select: { fullName: true } },
            updatedByUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        });
        return notes.map(mapNote);
      },
    );
  }

  async createNote(
    userId: string,
    organizationId: string,
    tenantId: string,
    content: string,
    meta: RequestMetadata,
  ): Promise<TenantNoteData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.notes.manage', 'tenants.manage']);

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { id: true, tenantCode: true },
        });
        if (!tenant) throw notFound('Tenant was not found in active organization');

        const note = await tx.tenantNote.create({
          data: {
            organizationId,
            tenantId,
            content: content.trim(),
            createdByUserId: userId,
            updatedByUserId: userId,
          },
          include: {
            createdByUser: { select: { fullName: true } },
            updatedByUser: { select: { fullName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'TENANT_NOTE_ADDED',
          targetType: 'tenant_note',
          targetId: note.id,
          metadata: { tenantCode: tenant.tenantCode },
          ipAddress: meta.ipAddress,
        });

        return mapNote(note);
      },
    );
  }

  async updateNote(
    userId: string,
    organizationId: string,
    tenantId: string,
    noteId: string,
    content: string,
  ): Promise<TenantNoteData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.notes.manage', 'tenants.manage']);

        const existing = await tx.tenantNote.findFirst({
          where: { id: noteId, organizationId, tenantId },
        });
        if (!existing) throw notFound('Tenant note was not found');

        const updated = await tx.tenantNote.update({
          where: { id: existing.id },
          data: { content: content.trim(), updatedByUserId: userId },
          include: {
            createdByUser: { select: { fullName: true } },
            updatedByUser: { select: { fullName: true } },
          },
        });
        return mapNote(updated);
      },
    );
  }

  async deleteNote(
    userId: string,
    organizationId: string,
    tenantId: string,
    noteId: string,
    meta: RequestMetadata,
  ): Promise<{ deleted: boolean }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.notes.manage', 'tenants.manage']);

        const existing = await tx.tenantNote.findFirst({
          where: { id: noteId, organizationId, tenantId },
        });
        if (!existing) throw notFound('Tenant note was not found');

        await tx.tenantNote.delete({ where: { id: existing.id } });
        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'TENANT_NOTE_DELETED',
          targetType: 'tenant_note',
          targetId: existing.id,
          metadata: { tenantId },
          ipAddress: meta.ipAddress,
        });
        return { deleted: true };
      },
    );
  }

  // ===========================================================================
  // Tenant History & CSV / PDF Export
  // ===========================================================================

  async getTenantHistory(
    userId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantHistoryPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view']);

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { id: true, registeredAt: true },
        });
        if (!tenant) throw notFound('Tenant was not found in active organization');

        const canViewDocs =
          ctx.permissions.includes('tenants.documents.view') ||
          ctx.permissions.includes('tenants.manage');

        const [statusRows, docRows, allocRows, auditRows] = await Promise.all([
          tx.tenantStatusHistory.findMany({
            where: { organizationId, tenantId },
            include: { changedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
          }),
          canViewDocs
            ? tx.tenantDocument.findMany({
                where: { organizationId, tenantId },
                include: {
                  verifiedByUser: { select: { fullName: true } },
                  uploadedByUser: { select: { fullName: true } },
                },
                orderBy: { uploadedAt: 'desc' },
              })
            : [],
          tx.bedAllocation.findMany({
            where: { organizationId, tenantId, status: { not: 'cancelled' } },
            include: {
              tenant: { select: { id: true, tenantCode: true, fullName: true, phoneNumber: true } },
              assignedStaffUser: { select: { id: true, fullName: true } },
              bed: {
                select: {
                  id: true,
                  bedCode: true,
                  bedLabel: true,
                  room: {
                    select: {
                      id: true,
                      roomNumber: true,
                      roomType: true,
                      floor: {
                        select: {
                          id: true,
                          floorName: true,
                          building: {
                            select: {
                              id: true,
                              buildingName: true,
                              property: { select: { id: true, propertyName: true } },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          }),
          tx.auditLog.findMany({
            where: { organizationId, targetType: 'tenant', targetId: tenantId },
            include: { actor: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30,
          }),
        ]);

        const activityTimeline: DashboardActivityItem[] = auditRows.map((row) => ({
          id: row.id,
          action: row.action,
          targetType: row.targetType,
          targetId: row.targetId,
          actorName: row.actor?.fullName ?? 'System',
          propertyName: null,
          metadata: (row.metadata as Record<string, string | number | boolean | null>) ?? {},
          createdAt: row.createdAt.toISOString(),
        }));

        return {
          registeredAt: tenant.registeredAt.toISOString(),
          statusHistory: statusRows.map(mapStatusHistory),
          documentHistory: docRows.map(mapDocument),
          stayHistory: allocRows.map(mapAllocationToStayRecord),
          activityTimeline,
        };
      },
    );
  }

  async exportTenants(
    userId: string,
    organizationId: string,
    filters: Omit<TenantFilterInput, 'sortBy' | 'sortOrder' | 'page' | 'limit'> & {
      format: 'csv' | 'pdf';
    },
    meta: RequestMetadata,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.export']);

        const where = this.buildDirectoryWhere(organizationId, filters);
        const rows = await tx.tenant.findMany({
          where,
          include: { property: { select: { propertyName: true } } },
          orderBy: { registeredAt: 'desc' },
          take: 2000,
        });

        const mapped = rows.map((r) => mapTenant(r, 0));

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'TENANTS_EXPORTED',
          targetType: 'tenant',
          targetId: null,
          metadata: { format: filters.format, exportedCount: mapped.length },
          ipAddress: meta.ipAddress,
        });

        if (filters.format === 'pdf') {
          return {
            buffer: buildTenantsPdf(ctx.activeWorkspace.organization.name, mapped),
            contentType: 'application/pdf',
            filename: 'roomorah-tenants-directory.pdf',
          };
        }

        return {
          buffer: buildTenantsCsv(mapped),
          contentType: 'text/csv; charset=utf-8',
          filename: 'roomorah-tenants-directory.csv',
        };
      },
    );
  }
}
