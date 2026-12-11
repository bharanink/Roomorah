import type { PrismaClient } from '@prisma/client';
import type {
  ActiveWorkspaceContext,
  OrganizationMemberItem,
  OrganizationSummary,
  PermissionKey,
  PermissionSummary,
  RoleSummary,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';

export interface ActiveMembershipContext {
  activeWorkspace: ActiveWorkspaceContext;
  permissions: readonly PermissionKey[];
  roleName: string;
}

export async function loadActiveMembershipContext(
  db: DbClient,
  userId: string,
  organizationId: string,
): Promise<ActiveMembershipContext> {
  const membership = await db.organizationMembership.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId,
      },
    },
    include: {
      organization: true,
      role: {
        include: {
          rolePermissions: {
            include: {
              permission: true,
            },
          },
        },
      },
    },
  });

  if (!membership || membership.status !== 'active') {
    throw forbidden('Active organization membership is required');
  }
  if (membership.organization.status !== 'active') {
    throw forbidden('Organization is currently suspended or archived');
  }

  const permissions = membership.role.rolePermissions.map(
    (rp) => rp.permission.permissionKey as PermissionKey,
  );

  const orgSummary: OrganizationSummary = {
    id: membership.organization.id,
    name: membership.organization.name,
    slug: membership.organization.slug,
    businessType: membership.organization.businessType as OrganizationSummary['businessType'],
    ownerId: membership.organization.ownerId,
    status: membership.organization.status as OrganizationSummary['status'],
    createdAt: membership.organization.createdAt.toISOString(),
    roleName: membership.role.name,
    roleDisplayName: membership.role.displayName,
    membershipId: membership.id,
  };

  return {
    activeWorkspace: {
      organization: orgSummary,
      role: {
        id: membership.role.id,
        name: membership.role.name,
        displayName: membership.role.displayName,
        isSystemRole: membership.role.isSystemRole,
      },
      permissions,
    },
    permissions,
    roleName: membership.role.name,
  };
}

export class RbacService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  async listMembers(
    userId: string,
    organizationId: string,
  ): Promise<readonly OrganizationMemberItem[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('users.view')) {
          throw forbidden('Missing permission: users.view');
        }

        const rows = await tx.organizationMembership.findMany({
          where: { organizationId },
          include: {
            user: true,
            role: true,
          },
          orderBy: { createdAt: 'asc' },
        });

        return rows.map((row) => ({
          membershipId: row.id,
          userId: row.user.id,
          fullName: row.user.fullName,
          email: row.user.email,
          phoneNumber: row.user.phoneNumber,
          membershipStatus: row.status as OrganizationMemberItem['membershipStatus'],
          userStatus: row.user.status as OrganizationMemberItem['userStatus'],
          role: {
            id: row.role.id,
            name: row.role.name,
            displayName: row.role.displayName,
            isSystemRole: row.role.isSystemRole,
          },
          createdAt: row.createdAt.toISOString(),
        }));
      },
    );
  }

  async getMyMembership(userId: string, organizationId: string): Promise<ActiveWorkspaceContext> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        return ctx.activeWorkspace;
      },
    );
  }

  async listRoles(userId: string, organizationId: string): Promise<readonly RoleSummary[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (
          !ctx.permissions.includes('users.view') &&
          !ctx.permissions.includes('organization.view')
        ) {
          throw forbidden('Missing permission to view roles');
        }

        const roles = await tx.role.findMany({
          where: {
            OR: [{ isSystemRole: true }, { organizationId }],
          },
          include: {
            rolePermissions: {
              include: { permission: true },
            },
          },
          orderBy: { name: 'asc' },
        });

        return roles
          .filter((role) => role.name !== 'SUPER_ADMIN')
          .map((role) => ({
            id: role.id,
            organizationId: role.organizationId,
            name: role.name,
            displayName: role.displayName,
            description: role.description,
            isSystemRole: role.isSystemRole,
            permissions: role.rolePermissions.map(
              (rp) => rp.permission.permissionKey as PermissionKey,
            ),
          }));
      },
    );
  }

  async listPermissions(
    userId: string,
    organizationId: string,
  ): Promise<readonly PermissionSummary[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (
          !ctx.permissions.includes('users.view') &&
          !ctx.permissions.includes('organization.view')
        ) {
          throw forbidden('Missing permission to view permissions');
        }

        const permissions = await tx.permission.findMany({
          orderBy: [{ module: 'asc' }, { permissionKey: 'asc' }],
        });

        return permissions.map((p) => ({
          id: p.id,
          permissionKey: p.permissionKey as PermissionKey,
          module: p.module,
          description: p.description,
        }));
      },
    );
  }

  async updateMemberRole(
    actorUserId: string,
    organizationId: string,
    membershipId: string,
    targetRoleId: string,
    meta: RequestMetadata,
  ): Promise<OrganizationMemberItem> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const actorCtx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        if (!actorCtx.permissions.includes('users.manage')) {
          throw forbidden('Missing permission: users.manage');
        }

        const targetMembership = await tx.organizationMembership.findFirst({
          where: { id: membershipId, organizationId },
          include: { user: true, role: true, organization: true },
        });
        if (!targetMembership) {
          throw notFound('Membership not found in this organization');
        }

        const targetRole = await tx.role.findFirst({
          where: {
            id: targetRoleId,
            OR: [{ isSystemRole: true }, { organizationId }],
          },
        });
        if (!targetRole) {
          throw notFound('Requested role is not available in this organization');
        }

        // Strict privilege escalation protections
        if (targetRole.name === 'SUPER_ADMIN') {
          throw forbidden('SUPER_ADMIN role cannot be assigned through organization endpoints');
        }

        if (
          (targetRole.name === 'BUSINESS_OWNER' ||
            targetMembership.role.name === 'BUSINESS_OWNER') &&
          actorCtx.roleName !== 'BUSINESS_OWNER'
        ) {
          throw forbidden('Only a Business Owner can assign or modify Business Owner roles');
        }

        if (
          targetMembership.userId === targetMembership.organization.ownerId &&
          targetRole.name !== 'BUSINESS_OWNER'
        ) {
          throw forbidden('Cannot demote the primary organization owner');
        }

        const updated = await tx.organizationMembership.update({
          where: { id: targetMembership.id },
          data: { roleId: targetRole.id },
          include: { user: true, role: true },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'MEMBER_ROLE_UPDATED',
          targetType: 'organization_membership',
          targetId: updated.id,
          metadata: {
            targetUserId: updated.userId,
            previousRole: targetMembership.role.name,
            newRole: updated.role.name,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          membershipId: updated.id,
          userId: updated.user.id,
          fullName: updated.user.fullName,
          email: updated.user.email,
          phoneNumber: updated.user.phoneNumber,
          membershipStatus: updated.status as OrganizationMemberItem['membershipStatus'],
          userStatus: updated.user.status as OrganizationMemberItem['userStatus'],
          role: {
            id: updated.role.id,
            name: updated.role.name,
            displayName: updated.role.displayName,
            isSystemRole: updated.role.isSystemRole,
          },
          createdAt: updated.createdAt.toISOString(),
        };
      },
    );
  }
}
