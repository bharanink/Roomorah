import type { PrismaClient } from '@prisma/client';
import type {
  ActiveWorkspaceContext,
  AuthSessionData,
  CreateOrganizationRequest,
  OrganizationSummary,
  UpdateOrganizationRequest,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { forbidden, notFound } from '../lib/errors.js';
import { withSystemAuthContext, withTenantContext } from '../lib/prisma.js';
import { createOrganizationSlug, signAccessToken } from '../lib/security.js';
import { writeAuditLog } from './audit.service.js';
import { buildAuthSessionData, type RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';
import { ensureFreeSubscriptionInTx } from './subscription.service.js';

export class OrganizationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  async createOrganization(
    userId: string,
    sessionId: string,
    input: CreateOrganizationRequest,
    meta: RequestMetadata,
  ): Promise<{
    organization: OrganizationSummary;
    activeWorkspace: ActiveWorkspaceContext;
    accessToken: string;
  }> {
    const result = await withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const ownerRole = await tx.role.findFirst({
          where: { isSystemRole: true, name: 'BUSINESS_OWNER' },
        });
        if (!ownerRole) {
          throw new Error('System role BUSINESS_OWNER is missing');
        }

        const organization = await tx.organization.create({
          data: {
            name: input.name.trim(),
            slug: createOrganizationSlug(input.name),
            businessType: input.businessType ?? 'pg',
            ownerId: userId,
            status: 'active',
          },
        });

        await tx.organizationMembership.create({
          data: {
            organizationId: organization.id,
            userId,
            roleId: ownerRole.id,
            status: 'active',
          },
        });

        await ensureFreeSubscriptionInTx(tx, organization.id, userId);

        if (sessionId) {
          await tx.refreshSession.updateMany({
            where: { id: sessionId, userId, revokedAt: null },
            data: { activeOrganizationId: organization.id },
          });
        }

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: organization.id,
          action: 'ORGANIZATION_CREATED',
          targetType: 'organization',
          targetId: organization.id,
          metadata: { name: organization.name, businessType: organization.businessType },
          ipAddress: meta.ipAddress,
        });

        const sessionData = await buildAuthSessionData(tx, userId, organization.id);
        return {
          organization: sessionData.activeWorkspace!.organization,
          activeWorkspace: sessionData.activeWorkspace!,
        };
      },
      userId,
    );

    const accessToken = signAccessToken(
      { sub: userId, sid: sessionId, orgId: result.organization.id },
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      ...result,
      accessToken,
    };
  }

  async listOrganizations(userId: string): Promise<readonly OrganizationSummary[]> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const sessionData = await buildAuthSessionData(tx, userId, null);
        return sessionData.organizations;
      },
      userId,
    );
  }

  async getOrganization(userId: string, organizationId: string): Promise<OrganizationSummary> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('organization.view')) {
          throw forbidden('Missing permission: organization.view');
        }
        return ctx.activeWorkspace.organization;
      },
    );
  }

  async updateOrganization(
    userId: string,
    organizationId: string,
    input: UpdateOrganizationRequest,
    meta: RequestMetadata,
  ): Promise<OrganizationSummary> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('organization.update')) {
          throw forbidden('Missing permission: organization.update');
        }

        const updated = await tx.organization.update({
          where: { id: organizationId },
          data: {
            ...(input.name !== undefined ? { name: input.name.trim() } : {}),
            ...(input.businessType !== undefined ? { businessType: input.businessType } : {}),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ORGANIZATION_UPDATED',
          targetType: 'organization',
          targetId: organizationId,
          metadata: {
            name: updated.name,
            businessType: updated.businessType,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          ...ctx.activeWorkspace.organization,
          name: updated.name,
          businessType: updated.businessType as OrganizationSummary['businessType'],
        };
      },
    );
  }

  async switchOrganization(
    userId: string,
    sessionId: string,
    targetOrganizationId: string,
    meta: RequestMetadata,
  ): Promise<{ sessionData: AuthSessionData; accessToken: string }> {
    const sessionData = await withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const membership = await tx.organizationMembership.findUnique({
          where: {
            organizationId_userId: {
              organizationId: targetOrganizationId,
              userId,
            },
          },
          include: {
            organization: true,
          },
        });

        if (!membership || membership.status !== 'active') {
          throw forbidden('You do not have an active membership in the requested organization');
        }
        if (membership.organization.status !== 'active') {
          throw notFound('Target organization is not active');
        }

        if (sessionId) {
          await tx.refreshSession.updateMany({
            where: { id: sessionId, userId, revokedAt: null },
            data: { activeOrganizationId: targetOrganizationId },
          });
        }

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: targetOrganizationId,
          action: 'ORGANIZATION_SWITCHED',
          targetType: 'organization',
          targetId: targetOrganizationId,
          ipAddress: meta.ipAddress,
        });

        return buildAuthSessionData(tx, userId, targetOrganizationId);
      },
      userId,
    );

    const accessToken = signAccessToken(
      { sub: userId, sid: sessionId, orgId: targetOrganizationId },
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      sessionData: {
        ...sessionData,
        ...(meta.includeTokensInBody
          ? {
              tokens: {
                accessToken,
                refreshToken: '',
                expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
              },
            }
          : {}),
      },
      accessToken,
    };
  }
}
