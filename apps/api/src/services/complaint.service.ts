import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  ComplaintAttachmentData,
  ComplaintCategory,
  ComplaintCommentData,
  ComplaintData,
  ComplaintDetailData,
  ComplaintListPayload,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintStatusHistoryData,
  ComplaintSummaryData,
  CreateComplaintCommentInput,
  CreateComplaintInput,
  ReopenComplaintInput,
  UpdateComplaintInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import {
  buildComplaintAttachmentObjectPath,
  extensionForDocumentMime,
  sanitizeDownloadFilename,
  validateLogoFile,
  type LogoStorageAdapter,
} from '../lib/storage.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export interface ComplaintListFilters {
  status?: ComplaintStatus;
  category?: ComplaintCategory;
  priority?: ComplaintPriority;
  propertyId?: string;
  tenantId?: string;
  fromDate?: string | null;
  toDate?: string | null;
  search?: string;
  page: number;
  limit: number;
}

const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);

function mapComplaintSummary(
  rows: readonly { status: string; priority: string }[],
): ComplaintSummaryData {
  let submittedCount = 0;
  let acknowledgedCount = 0;
  let inProgressCount = 0;
  let resolvedCount = 0;
  let reopenedCount = 0;
  let urgentOpenCount = 0;

  for (const r of rows) {
    switch (r.status) {
      case 'submitted':
        submittedCount += 1;
        break;
      case 'acknowledged':
        acknowledgedCount += 1;
        break;
      case 'in_progress':
        inProgressCount += 1;
        break;
      case 'resolved':
        resolvedCount += 1;
        break;
      case 'reopened':
        reopenedCount += 1;
        break;
    }
    if (r.status !== 'resolved' && r.priority === 'urgent') {
      urgentOpenCount += 1;
    }
  }

  return {
    totalComplaints: rows.length,
    submittedCount,
    acknowledgedCount,
    inProgressCount,
    resolvedCount,
    reopenedCount,
    openComplaintsCount: rows.length - resolvedCount,
    urgentOpenCount,
  };
}

export class ComplaintService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly storage: LogoStorageAdapter,
  ) {}

  async getComplaintSummaryInTx(
    tx: DbClient,
    organizationId: string,
    propertyId?: string,
  ): Promise<ComplaintSummaryData> {
    const rows = await tx.complaint.findMany({
      where: {
        organizationId,
        ...(propertyId ? { propertyId } : {}),
      },
      select: { status: true, priority: true },
    });
    return mapComplaintSummary(rows);
  }

  private async resolveLinkedTenant(
    tx: DbClient,
    organizationId: string,
    userId: string,
  ): Promise<{ id: string; propertyId: string | null } | null> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { normalizedEmail: true },
    });
    if (!user) return null;

    const tenant = await tx.tenant.findFirst({
      where: {
        organizationId,
        normalizedEmail: user.normalizedEmail,
        status: { in: ['pending', 'active'] },
      },
      orderBy: { registeredAt: 'desc' },
      select: { id: true, propertyId: true },
    });
    return tenant;
  }

  private mapComplaintItem(row: {
    id: string;
    organizationId: string;
    propertyId: string | null;
    roomId: string | null;
    bedId: string | null;
    tenantId: string | null;
    reportedByUserId: string;
    complaintCode: string;
    category: string;
    title: string;
    description: string;
    priority: string;
    status: string;
    ownerResponse: string | null;
    resolvedAt: Date | null;
    resolvedByUserId: string | null;
    reopenedCount: number;
    createdAt: Date;
    updatedAt: Date;
    property?: { propertyName: string } | null;
    tenant?: { fullName: string } | null;
    reportedByUser?: { fullName: string } | null;
    _count?: { comments: number; attachments: number };
  }): ComplaintData {
    return {
      id: row.id,
      organizationId: row.organizationId,
      propertyId: row.propertyId,
      propertyName: row.property?.propertyName ?? null,
      roomId: row.roomId,
      bedId: row.bedId,
      tenantId: row.tenantId,
      tenantName: row.tenant?.fullName ?? null,
      reportedByUserId: row.reportedByUserId,
      reportedByName: row.reportedByUser?.fullName ?? 'Member',
      complaintCode: row.complaintCode,
      category: row.category as ComplaintCategory,
      title: row.title,
      description: row.description,
      priority: row.priority as ComplaintPriority,
      status: row.status as ComplaintStatus,
      ownerResponse: row.ownerResponse,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      resolvedByUserId: row.resolvedByUserId,
      reopenedCount: row.reopenedCount,
      commentsCount: row._count?.comments ?? 0,
      attachmentsCount: row._count?.attachments ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async fetchDetailInTx(
    tx: DbClient,
    organizationId: string,
    complaintId: string,
  ): Promise<ComplaintDetailData> {
    const row = await tx.complaint.findFirst({
      where: { id: complaintId, organizationId },
      include: {
        property: { select: { propertyName: true } },
        tenant: { select: { fullName: true } },
        reportedByUser: { select: { fullName: true } },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: { authorUser: { select: { fullName: true } } },
        },
        attachments: { orderBy: { createdAt: 'desc' } },
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          include: { changedByUser: { select: { fullName: true } } },
        },
      },
    });
    if (!row) {
      throw notFound('Complaint was not found');
    }

    const base = this.mapComplaintItem({
      ...row,
      _count: { comments: row.comments.length, attachments: row.attachments.length },
    });

    const comments: ComplaintCommentData[] = row.comments.map((c) => ({
      id: c.id,
      complaintId: c.complaintId,
      authorUserId: c.authorUserId,
      authorName: c.authorUser.fullName,
      authorRole: c.authorRole as 'tenant' | 'owner_staff',
      commentText: c.commentText,
      createdAt: c.createdAt.toISOString(),
    }));

    const attachments: ComplaintAttachmentData[] = row.attachments.map((a) => ({
      id: a.id,
      complaintId: a.complaintId,
      fileName: a.fileName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      createdAt: a.createdAt.toISOString(),
    }));

    const statusHistory: ComplaintStatusHistoryData[] = row.statusHistory.map((h) => ({
      id: h.id,
      complaintId: h.complaintId,
      previousStatus: h.previousStatus as ComplaintStatus | null,
      newStatus: h.newStatus as ComplaintStatus,
      changedByUserId: h.changedByUserId,
      changedByName: h.changedByUser.fullName,
      note: h.note,
      createdAt: h.createdAt.toISOString(),
    }));

    return {
      ...base,
      comments,
      attachments,
      statusHistory,
    };
  }

  private assertComplaintVisibleToUser(
    roleName: string,
    permissions: readonly string[],
    userId: string,
    linkedTenantId: string | null,
    complaint: { reportedByUserId: string; tenantId: string | null },
  ): void {
    if (!permissions.includes('complaints.view') && !permissions.includes('complaints.manage')) {
      throw forbidden('Missing permission: complaints.view');
    }
    if (roleName === 'TENANT') {
      const ownsByReporter = complaint.reportedByUserId === userId;
      const ownsByTenant = Boolean(linkedTenantId && complaint.tenantId === linkedTenantId);
      if (!ownsByReporter && !ownsByTenant) {
        throw forbidden('Tenants can only view their own complaints');
      }
    }
  }

  async listComplaints(
    userId: string,
    organizationId: string,
    filters: ComplaintListFilters,
  ): Promise<ComplaintListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (
          !ctx.permissions.includes('complaints.view') &&
          !ctx.permissions.includes('complaints.manage')
        ) {
          throw forbidden('Missing permission: complaints.view');
        }

        const isTenantRole = ctx.roleName === 'TENANT';
        const linkedTenant = isTenantRole
          ? await this.resolveLinkedTenant(tx, organizationId, userId)
          : null;

        const baseScopeWhere: Prisma.ComplaintWhereInput = {
          organizationId,
          ...(isTenantRole
            ? {
                OR: [
                  { reportedByUserId: userId },
                  ...(linkedTenant ? [{ tenantId: linkedTenant.id }] : []),
                ],
              }
            : {}),
        };

        const createdFilter: Prisma.DateTimeFilter = {};
        if (filters.fromDate) createdFilter.gte = new Date(filters.fromDate);
        if (filters.toDate) {
          const end = new Date(filters.toDate);
          end.setUTCHours(23, 59, 59, 999);
          createdFilter.lte = end;
        }

        const searchTerm = filters.search?.trim();
        const where: Prisma.ComplaintWhereInput = {
          ...baseScopeWhere,
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.category ? { category: filters.category } : {}),
          ...(filters.priority ? { priority: filters.priority } : {}),
          ...(!isTenantRole && filters.propertyId ? { propertyId: filters.propertyId } : {}),
          ...(!isTenantRole && filters.tenantId ? { tenantId: filters.tenantId } : {}),
          ...(filters.fromDate || filters.toDate ? { createdAt: createdFilter } : {}),
          ...(searchTerm
            ? {
                OR: [
                  { title: { contains: searchTerm, mode: 'insensitive' } },
                  { complaintCode: { contains: searchTerm, mode: 'insensitive' } },
                  { description: { contains: searchTerm, mode: 'insensitive' } },
                ],
              }
            : {}),
        };

        const skip = (filters.page - 1) * filters.limit;

        const [summaryRows, total, rows] = await Promise.all([
          tx.complaint.findMany({
            where: baseScopeWhere,
            select: { status: true, priority: true },
          }),
          tx.complaint.count({ where }),
          tx.complaint.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: filters.limit,
            include: {
              property: { select: { propertyName: true } },
              tenant: { select: { fullName: true } },
              reportedByUser: { select: { fullName: true } },
              _count: { select: { comments: true, attachments: true } },
            },
          }),
        ]);

        return {
          summary: mapComplaintSummary(summaryRows),
          items: rows.map((row) => this.mapComplaintItem(row)),
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
    );
  }

  async createComplaint(
    userId: string,
    organizationId: string,
    input: CreateComplaintInput,
    meta: RequestMetadata,
  ): Promise<ComplaintDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (
          !ctx.permissions.includes('complaints.create') &&
          !ctx.permissions.includes('complaints.manage')
        ) {
          throw forbidden('Missing permission: complaints.create');
        }

        const isTenantRole = ctx.roleName === 'TENANT';
        const linkedTenant = isTenantRole
          ? await this.resolveLinkedTenant(tx, organizationId, userId)
          : null;

        let resolvedPropertyId = input.propertyId ?? linkedTenant?.propertyId ?? null;
        const resolvedTenantId = isTenantRole
          ? (linkedTenant?.id ?? null)
          : (input.tenantId ?? null);

        if (resolvedPropertyId) {
          const prop = await tx.property.findFirst({
            where: { id: resolvedPropertyId, organizationId },
            select: { id: true },
          });
          if (!prop) {
            throw notFound('Referenced property was not found in active organization');
          }
        }

        if (resolvedTenantId && !isTenantRole) {
          const tenant = await tx.tenant.findFirst({
            where: { id: resolvedTenantId, organizationId },
            select: { id: true, propertyId: true },
          });
          if (!tenant) {
            throw notFound('Referenced tenant was not found in active organization');
          }
          resolvedPropertyId = resolvedPropertyId ?? tenant.propertyId ?? null;
        }

        const count = await tx.complaint.count({ where: { organizationId } });
        const complaintCode = `CMP-${String(count + 1).padStart(4, '0')}`;
        const safePriority = VALID_PRIORITIES.has(input.priority ?? 'medium')
          ? (input.priority ?? 'medium')
          : 'medium';

        const created = await tx.complaint.create({
          data: {
            organizationId,
            propertyId: resolvedPropertyId,
            roomId: input.roomId ?? null,
            bedId: input.bedId ?? null,
            tenantId: resolvedTenantId,
            reportedByUserId: userId,
            complaintCode,
            category: input.category,
            title: input.title.trim(),
            description: input.description.trim(),
            priority: isTenantRole ? 'medium' : safePriority,
            status: 'submitted',
          },
        });

        await tx.complaintStatusHistory.create({
          data: {
            organizationId,
            complaintId: created.id,
            previousStatus: null,
            newStatus: 'submitted',
            changedByUserId: userId,
            note: 'Complaint submitted',
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'COMPLAINT_CREATED',
          targetType: 'complaint',
          targetId: created.id,
          ipAddress: meta.ipAddress,
          metadata: {
            complaintCode,
            category: created.category,
            ...(resolvedPropertyId ? { propertyId: resolvedPropertyId } : {}),
          },
        });

        return this.fetchDetailInTx(tx, organizationId, created.id);
      },
    );
  }

  async getComplaint(
    userId: string,
    organizationId: string,
    complaintId: string,
  ): Promise<ComplaintDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const linkedTenant =
          ctx.roleName === 'TENANT'
            ? await this.resolveLinkedTenant(tx, organizationId, userId)
            : null;
        const row = await tx.complaint.findFirst({
          where: { id: complaintId, organizationId },
          select: { reportedByUserId: true, tenantId: true },
        });
        if (!row) {
          throw notFound('Complaint was not found');
        }
        this.assertComplaintVisibleToUser(
          ctx.roleName,
          ctx.permissions,
          userId,
          linkedTenant?.id ?? null,
          row,
        );
        return this.fetchDetailInTx(tx, organizationId, complaintId);
      },
    );
  }

  async updateComplaint(
    userId: string,
    organizationId: string,
    complaintId: string,
    input: UpdateComplaintInput,
    meta: RequestMetadata,
  ): Promise<ComplaintDetailData> {
    const result = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (ctx.roleName === 'TENANT' || !ctx.permissions.includes('complaints.manage')) {
          throw forbidden('Only authorized PG owners or staff can update complaint status');
        }

        const existing = await tx.complaint.findFirst({
          where: { id: complaintId, organizationId },
        });
        if (!existing) {
          throw notFound('Complaint was not found');
        }

        const nextStatus = input.status ?? (existing.status as ComplaintStatus);
        const nextPriority = input.priority ?? (existing.priority as ComplaintPriority);
        const isResolving = nextStatus === 'resolved' && existing.status !== 'resolved';

        await tx.complaint.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            priority: nextPriority,
            ...(input.ownerResponse !== undefined ? { ownerResponse: input.ownerResponse } : {}),
            ...(isResolving
              ? { resolvedAt: new Date(), resolvedByUserId: userId }
              : nextStatus !== 'resolved' && existing.status === 'resolved'
                ? { resolvedAt: null, resolvedByUserId: null }
                : {}),
          },
        });

        if (nextStatus !== existing.status) {
          await tx.complaintStatusHistory.create({
            data: {
              organizationId,
              complaintId: existing.id,
              previousStatus: existing.status,
              newStatus: nextStatus,
              changedByUserId: userId,
              note: input.note ?? input.ownerResponse ?? `Status changed to ${nextStatus}`,
            },
          });
        }

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'COMPLAINT_UPDATED',
          targetType: 'complaint',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
          metadata: {
            previousStatus: existing.status,
            newStatus: nextStatus,
            priority: nextPriority,
          },
        });

        const detail = await this.fetchDetailInTx(tx, organizationId, existing.id);
        return {
          detail,
          statusChanged: nextStatus !== existing.status,
          nextStatus,
        };
      },
    );

    if (result.statusChanged && result.detail.reportedByUserId !== userId) {
      await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId: result.detail.reportedByUserId, organizationId },
        async (tx) => {
          await tx.notification.create({
            data: {
              organizationId,
              userId: result.detail.reportedByUserId,
              propertyId: result.detail.propertyId,
              category: 'complaint',
              severity: result.nextStatus === 'resolved' ? 'success' : 'info',
              title: `Complaint ${result.detail.complaintCode}: ${result.nextStatus.replace('_', ' ')}`,
              message: input.ownerResponse?.trim() || result.detail.title,
              actionPath: `/app/complaints/${result.detail.id}`,
              metadata: { complaintId: result.detail.id, status: result.nextStatus },
            },
          });
        },
      );
    }

    return result.detail;
  }

  async reopenComplaint(
    userId: string,
    organizationId: string,
    complaintId: string,
    input: ReopenComplaintInput,
    meta: RequestMetadata,
  ): Promise<ComplaintDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const linkedTenant =
          ctx.roleName === 'TENANT'
            ? await this.resolveLinkedTenant(tx, organizationId, userId)
            : null;
        const existing = await tx.complaint.findFirst({
          where: { id: complaintId, organizationId },
        });
        if (!existing) {
          throw notFound('Complaint was not found');
        }
        this.assertComplaintVisibleToUser(
          ctx.roleName,
          ctx.permissions,
          userId,
          linkedTenant?.id ?? null,
          existing,
        );

        if (existing.status !== 'resolved') {
          throw conflict(
            'INVALID_COMPLAINT_TRANSITION',
            'Only resolved complaints can be reopened',
          );
        }

        const reason = input.reason.trim();
        await tx.complaint.update({
          where: { id: existing.id },
          data: {
            status: 'reopened',
            resolvedAt: null,
            resolvedByUserId: null,
            reopenedCount: { increment: 1 },
          },
        });

        await tx.complaintStatusHistory.create({
          data: {
            organizationId,
            complaintId: existing.id,
            previousStatus: 'resolved',
            newStatus: 'reopened',
            changedByUserId: userId,
            note: reason,
          },
        });

        await tx.complaintComment.create({
          data: {
            organizationId,
            complaintId: existing.id,
            authorUserId: userId,
            authorRole: ctx.roleName === 'TENANT' ? 'tenant' : 'owner_staff',
            commentText: `[Reopened] ${reason}`,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'COMPLAINT_REOPENED',
          targetType: 'complaint',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
          metadata: { complaintCode: existing.complaintCode },
        });

        return this.fetchDetailInTx(tx, organizationId, existing.id);
      },
    );
  }

  async addComment(
    userId: string,
    organizationId: string,
    complaintId: string,
    input: CreateComplaintCommentInput,
    meta: RequestMetadata,
  ): Promise<ComplaintCommentData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const linkedTenant =
          ctx.roleName === 'TENANT'
            ? await this.resolveLinkedTenant(tx, organizationId, userId)
            : null;
        const existing = await tx.complaint.findFirst({
          where: { id: complaintId, organizationId },
        });
        if (!existing) {
          throw notFound('Complaint was not found');
        }
        this.assertComplaintVisibleToUser(
          ctx.roleName,
          ctx.permissions,
          userId,
          linkedTenant?.id ?? null,
          existing,
        );

        const created = await tx.complaintComment.create({
          data: {
            organizationId,
            complaintId: existing.id,
            authorUserId: userId,
            authorRole: ctx.roleName === 'TENANT' ? 'tenant' : 'owner_staff',
            commentText: input.commentText.trim(),
          },
          include: { authorUser: { select: { fullName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'COMPLAINT_COMMENT_ADDED',
          targetType: 'complaint',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          complaintId: created.complaintId,
          authorUserId: created.authorUserId,
          authorName: created.authorUser.fullName,
          authorRole: created.authorRole as 'tenant' | 'owner_staff',
          commentText: created.commentText,
          createdAt: created.createdAt.toISOString(),
        };
      },
    );
  }

  async uploadAttachment(
    userId: string,
    organizationId: string,
    complaintId: string,
    file: { fileName: string; mimeType: string; buffer: Buffer },
    meta: RequestMetadata,
  ): Promise<ComplaintAttachmentData> {
    if (!file.fileName?.trim()) {
      throw badRequest('Attachment filename is required');
    }
    const validated = validateLogoFile(file.buffer, file.mimeType);
    const attachmentId = randomUUID();
    const ext = extensionForDocumentMime(validated.mimeType);
    const storagePath = buildComplaintAttachmentObjectPath(
      organizationId,
      complaintId,
      attachmentId,
      ext,
    );

    const record = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const linkedTenant =
          ctx.roleName === 'TENANT'
            ? await this.resolveLinkedTenant(tx, organizationId, userId)
            : null;
        const existing = await tx.complaint.findFirst({
          where: { id: complaintId, organizationId },
        });
        if (!existing) {
          throw notFound('Complaint was not found');
        }
        this.assertComplaintVisibleToUser(
          ctx.roleName,
          ctx.permissions,
          userId,
          linkedTenant?.id ?? null,
          existing,
        );

        await this.storage.putObject(storagePath, file.buffer, validated.mimeType);

        const created = await tx.complaintAttachment.create({
          data: {
            id: attachmentId,
            organizationId,
            complaintId: existing.id,
            uploadedByUserId: userId,
            fileName: sanitizeDownloadFilename(file.fileName),
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            storagePath,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'COMPLAINT_ATTACHMENT_UPLOADED',
          targetType: 'complaint',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
        });

        return created;
      },
    );

    return {
      id: record.id,
      complaintId: record.complaintId,
      fileName: record.fileName,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      createdAt: record.createdAt.toISOString(),
    };
  }

  async getAttachmentContent(
    userId: string,
    organizationId: string,
    complaintId: string,
    attachmentId: string,
  ): Promise<{ fileName: string; mimeType: string; data: Buffer }> {
    const attachment = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const linkedTenant =
          ctx.roleName === 'TENANT'
            ? await this.resolveLinkedTenant(tx, organizationId, userId)
            : null;
        const complaint = await tx.complaint.findFirst({
          where: { id: complaintId, organizationId },
          select: { reportedByUserId: true, tenantId: true },
        });
        if (!complaint) {
          throw notFound('Complaint was not found');
        }
        this.assertComplaintVisibleToUser(
          ctx.roleName,
          ctx.permissions,
          userId,
          linkedTenant?.id ?? null,
          complaint,
        );

        const doc = await tx.complaintAttachment.findFirst({
          where: { id: attachmentId, complaintId, organizationId },
        });
        if (!doc) {
          throw notFound('Complaint attachment was not found');
        }
        return doc;
      },
    );

    const obj = await this.storage.getObject(attachment.storagePath);
    if (!obj) {
      throw notFound('Complaint attachment binary was not found in storage');
    }
    return {
      fileName: sanitizeDownloadFilename(attachment.fileName),
      mimeType: attachment.mimeType || obj.mimeType,
      data: obj.data,
    };
  }
}
