import type { PrismaClient } from '@prisma/client';
import type {
  ActiveWorkspaceContext,
  AuthSessionData,
  AuthUserProfile,
  LoginRequest,
  OrganizationSummary,
  PermissionKey,
  RegisterRequest,
  SupportedLocale,
  ThemeMode,
  UpdateUserPreferencesInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import type { EmailAdapter } from '../lib/email.js';
import { conflict, forbidden, tooManyRequests, unauthorized } from '../lib/errors.js';
import { type DbClient, withSystemAuthContext } from '../lib/prisma.js';
import {
  createOrganizationSlug,
  escapeHtml,
  generateOpaqueToken,
  getDummyPasswordHash,
  hashPassword,
  normalizeEmail,
  sha256Hex,
  signAccessToken,
  verifyPassword,
} from '../lib/security.js';
import { writeAuditLog } from './audit.service.js';
import { ensureFreeSubscriptionInTx } from './subscription.service.js';

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
  includeTokensInBody?: boolean;
}

export interface AuthSessionResult {
  sessionData: AuthSessionData;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

export async function buildAuthSessionData(
  db: DbClient,
  userId: string,
  preferredOrgId: string | null,
): Promise<AuthSessionData> {
  const user = await db.user.findUnique({
    where: { id: userId },
  });
  if (!user || user.status !== 'active') {
    throw unauthorized('Account is unavailable');
  }

  const memberships = await db.organizationMembership.findMany({
    where: {
      userId: user.id,
      status: 'active',
      organization: {
        status: 'active',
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
    orderBy: { createdAt: 'asc' },
  });

  const organizations: OrganizationSummary[] = memberships.map((m) => ({
    id: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    businessType: m.organization.businessType as OrganizationSummary['businessType'],
    ownerId: m.organization.ownerId,
    status: m.organization.status as OrganizationSummary['status'],
    createdAt: m.organization.createdAt.toISOString(),
    roleName: m.role.name,
    roleDisplayName: m.role.displayName,
    membershipId: m.id,
  }));

  const activeMembership =
    (preferredOrgId ? memberships.find((m) => m.organizationId === preferredOrgId) : undefined) ??
    memberships[0];

  let activeWorkspace: ActiveWorkspaceContext | null = null;
  if (activeMembership) {
    const orgSummary = organizations.find((o) => o.id === activeMembership.organizationId)!;
    const permissions = activeMembership.role.rolePermissions.map(
      (rp) => rp.permission.permissionKey as PermissionKey,
    );
    activeWorkspace = {
      organization: orgSummary,
      role: {
        id: activeMembership.role.id,
        name: activeMembership.role.name,
        displayName: activeMembership.role.displayName,
        isSystemRole: activeMembership.role.isSystemRole,
      },
      permissions,
    };
  }

  const profile: AuthUserProfile = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    status: user.status as AuthUserProfile['status'],
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    preferredLanguage: user.preferredLanguage as SupportedLocale,
    preferredTheme: user.preferredTheme as ThemeMode,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };

  return {
    user: profile,
    organizations,
    activeWorkspace,
  };
}

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly emailAdapter: EmailAdapter,
  ) {}

  private refreshExpiryDate(): Date {
    return new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  }

  private async sendVerificationEmail(
    to: string,
    fullName: string,
    rawToken: string,
  ): Promise<void> {
    const verifyUrl = `${this.env.APP_PUBLIC_URL}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const safeName = escapeHtml(fullName);
    await this.emailAdapter.send({
      to,
      kind: 'verify_email',
      subject: 'Verify your Roomorah email address',
      text: `Hello ${fullName},\n\nVerify your Roomorah email address using this link:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
      html: `<p>Hello ${safeName},</p><p>Verify your Roomorah email address using this link:</p><p><a href="${verifyUrl}">Verify Email</a></p><p>This link expires in 24 hours.</p>`,
    });
  }

  private async sendPasswordResetEmail(
    to: string,
    fullName: string,
    rawToken: string,
  ): Promise<void> {
    const resetUrl = `${this.env.APP_PUBLIC_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const safeName = escapeHtml(fullName);
    await this.emailAdapter.send({
      to,
      kind: 'password_reset',
      subject: 'Reset your Roomorah password',
      text: `Hello ${fullName},\n\nReset your Roomorah password using this link:\n${resetUrl}\n\nThis link expires in 1 hour and can only be used once.`,
      html: `<p>Hello ${safeName},</p><p>Reset your Roomorah password using this link:</p><p><a href="${resetUrl}">Reset Password</a></p><p>This link expires in 1 hour and can only be used once.</p>`,
    });
  }

  async register(input: RegisterRequest, meta: RequestMetadata): Promise<AuthSessionResult> {
    const normalized = normalizeEmail(input.email);
    const passwordHash = await hashPassword(input.password);
    const rawRefreshToken = generateOpaqueToken(32);
    const rawVerifyToken = generateOpaqueToken(32);
    const csrfToken = generateOpaqueToken(24);

    const txResult = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const existing = await tx.user.findUnique({
        where: { normalizedEmail: normalized },
        select: { id: true },
      });
      if (existing) {
        throw conflict('EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
      }

      const ownerRole = await tx.role.findFirst({
        where: { isSystemRole: true, name: 'BUSINESS_OWNER' },
      });
      if (!ownerRole) {
        throw new Error('System role BUSINESS_OWNER is missing from database');
      }

      const firstName = input.fullName.trim().split(/\s+/)[0] || 'My';
      const defaultOrgName = input.organizationName?.trim() || `${firstName}'s PG`;

      const user = await tx.user.create({
        data: {
          fullName: input.fullName.trim(),
          email: input.email.trim(),
          normalizedEmail: normalized,
          phoneNumber: input.phoneNumber?.trim() || null,
          passwordHash,
          status: 'active',
          lastLoginAt: new Date(),
        },
      });

      const organization = await tx.organization.create({
        data: {
          name: defaultOrgName,
          slug: createOrganizationSlug(defaultOrgName),
          businessType: 'pg',
          ownerId: user.id,
          status: 'active',
        },
      });

      await tx.organizationMembership.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          roleId: ownerRole.id,
          status: 'active',
        },
      });

      await ensureFreeSubscriptionInTx(tx, organization.id, user.id);

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256Hex(rawVerifyToken),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      const refreshSession = await tx.refreshSession.create({
        data: {
          userId: user.id,
          activeOrganizationId: organization.id,
          tokenHash: sha256Hex(rawRefreshToken),
          userAgent: meta.userAgent ?? null,
          ipAddress: meta.ipAddress ?? null,
          expiresAt: this.refreshExpiryDate(),
          lastUsedAt: new Date(),
        },
      });

      await writeAuditLog(tx, {
        actorUserId: user.id,
        organizationId: organization.id,
        action: 'AUTH_USER_REGISTERED',
        targetType: 'user',
        targetId: user.id,
        metadata: { organizationId: organization.id, role: 'BUSINESS_OWNER' },
        ipAddress: meta.ipAddress,
      });

      await tx.ownerReferral.updateMany({
        where: { referredEmail: normalized, status: 'invited' },
        data: {
          referredUserId: user.id,
          referredOrganizationId: organization.id,
          status: 'registered',
        },
      });

      const sessionData = await buildAuthSessionData(tx, user.id, organization.id);
      return {
        user,
        refreshSessionId: refreshSession.id,
        activeOrgId: organization.id,
        sessionData,
      };
    });

    if (this.env.EMAIL_PROVIDER !== 'none' && this.env.NODE_ENV !== 'production') {
      await this.sendVerificationEmail(txResult.user.email, txResult.user.fullName, rawVerifyToken);
    } else if (this.env.EMAIL_PROVIDER === 'smtp' && this.env.SMTP_HOST) {
      await this.sendVerificationEmail(txResult.user.email, txResult.user.fullName, rawVerifyToken);
    }

    const accessToken = signAccessToken(
      {
        sub: txResult.user.id,
        sid: txResult.refreshSessionId,
        orgId: txResult.activeOrgId,
      },
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      sessionData: {
        ...txResult.sessionData,
        csrfToken,
        ...(meta.includeTokensInBody
          ? {
              tokens: {
                accessToken,
                refreshToken: rawRefreshToken,
                expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
              },
            }
          : {}),
      },
      accessToken,
      refreshToken: rawRefreshToken,
      csrfToken,
    };
  }

  async login(input: LoginRequest, meta: RequestMetadata): Promise<AuthSessionResult> {
    const normalized = normalizeEmail(input.email);
    const rawRefreshToken = generateOpaqueToken(32);
    const csrfToken = generateOpaqueToken(24);

    // Pre-fetch password hash cleanly for Argon2 verification outside long locks
    const candidate = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      return tx.user.findUnique({
        where: { normalizedEmail: normalized },
      });
    });

    if (!candidate) {
      await verifyPassword(await getDummyPasswordHash(), input.password);
      throw unauthorized('Invalid email or password');
    }

    const baseWindowMs = Math.max(
      Date.now() - 15 * 60 * 1000,
      candidate.lastLoginAt ? candidate.lastLoginAt.getTime() : 0,
    );
    const recentFailures = await withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const lastReset = await tx.auditLog.findFirst({
          where: { actorUserId: candidate.id, action: 'AUTH_PASSWORD_RESET_COMPLETED' },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        });
        const effectiveStart = new Date(
          Math.max(baseWindowMs, lastReset ? lastReset.createdAt.getTime() : 0),
        );
        return tx.auditLog.count({
          where: {
            actorUserId: candidate.id,
            action: 'AUTH_LOGIN_FAILED',
            createdAt: { gt: effectiveStart },
          },
        });
      },
      candidate.id,
    );
    if (recentFailures >= 8) {
      await withSystemAuthContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        async (tx) => {
          await writeAuditLog(tx, {
            actorUserId: candidate.id,
            action: 'AUTH_LOGIN_LOCKED',
            targetType: 'user',
            targetId: candidate.id,
            ipAddress: meta.ipAddress,
          });
        },
        candidate.id,
      );
      throw tooManyRequests(
        'Too many failed login attempts. Please wait 15 minutes or reset your password.',
      );
    }

    const validPassword = await verifyPassword(candidate.passwordHash, input.password);
    if (!validPassword) {
      await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
        await writeAuditLog(tx, {
          actorUserId: candidate.id,
          action: 'AUTH_LOGIN_FAILED',
          targetType: 'user',
          targetId: candidate.id,
          ipAddress: meta.ipAddress,
        });
      });
      throw unauthorized('Invalid email or password');
    }

    if (candidate.status !== 'active') {
      throw forbidden('Your account is currently disabled. Please contact support.');
    }

    const txResult = await withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        await tx.user.update({
          where: { id: candidate.id },
          data: { lastLoginAt: new Date() },
        });

        const sessionData = await buildAuthSessionData(tx, candidate.id, null);
        const activeOrgId = sessionData.activeWorkspace?.organization.id ?? null;

        const refreshSession = await tx.refreshSession.create({
          data: {
            userId: candidate.id,
            activeOrganizationId: activeOrgId,
            tokenHash: sha256Hex(rawRefreshToken),
            userAgent: meta.userAgent ?? null,
            ipAddress: meta.ipAddress ?? null,
            expiresAt: this.refreshExpiryDate(),
            lastUsedAt: new Date(),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: candidate.id,
          organizationId: activeOrgId,
          action: 'AUTH_LOGIN_SUCCESS',
          targetType: 'refresh_session',
          targetId: refreshSession.id,
          ipAddress: meta.ipAddress,
        });

        return {
          refreshSessionId: refreshSession.id,
          activeOrgId,
          sessionData,
        };
      },
      candidate.id,
    );

    const accessToken = signAccessToken(
      {
        sub: candidate.id,
        sid: txResult.refreshSessionId,
        orgId: txResult.activeOrgId,
      },
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      sessionData: {
        ...txResult.sessionData,
        csrfToken,
        ...(meta.includeTokensInBody
          ? {
              tokens: {
                accessToken,
                refreshToken: rawRefreshToken,
                expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
              },
            }
          : {}),
      },
      accessToken,
      refreshToken: rawRefreshToken,
      csrfToken,
    };
  }

  async refresh(rawRefreshToken: string, meta: RequestMetadata): Promise<AuthSessionResult> {
    const tokenHash = sha256Hex(rawRefreshToken);
    const nextRawRefreshToken = generateOpaqueToken(32);
    const csrfToken = generateOpaqueToken(24);

    const txResult = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const existing = await tx.refreshSession.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!existing) {
        return { outcome: 'invalid' as const };
      }

      // Refresh-token reuse detection: commit revocation of ALL active sessions for the user
      if (existing.revokedAt !== null) {
        await tx.refreshSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await writeAuditLog(tx, {
          actorUserId: existing.userId,
          action: 'AUTH_REFRESH_REUSE_DETECTED',
          targetType: 'refresh_session',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
        });
        return { outcome: 'reused' as const };
      }

      if (existing.expiresAt <= new Date() || existing.user.status !== 'active') {
        await tx.refreshSession.update({
          where: { id: existing.id },
          data: { revokedAt: new Date() },
        });
        return { outcome: 'expired' as const };
      }

      const now = new Date();
      await tx.refreshSession.update({
        where: { id: existing.id },
        data: { revokedAt: now, lastUsedAt: now },
      });

      const sessionData = await buildAuthSessionData(
        tx,
        existing.userId,
        existing.activeOrganizationId,
      );
      const activeOrgId = sessionData.activeWorkspace?.organization.id ?? null;

      const rotated = await tx.refreshSession.create({
        data: {
          userId: existing.userId,
          activeOrganizationId: activeOrgId,
          tokenHash: sha256Hex(nextRawRefreshToken),
          userAgent: meta.userAgent ?? existing.userAgent,
          ipAddress: meta.ipAddress ?? existing.ipAddress,
          expiresAt: this.refreshExpiryDate(),
          lastUsedAt: now,
        },
      });

      return {
        outcome: 'ok' as const,
        userId: existing.userId,
        refreshSessionId: rotated.id,
        activeOrgId,
        sessionData,
      };
    });

    if (txResult.outcome === 'invalid') {
      throw unauthorized('Invalid or expired session');
    }
    if (txResult.outcome === 'reused') {
      throw unauthorized('Session was revoked; please sign in again');
    }
    if (txResult.outcome === 'expired') {
      throw unauthorized('Session has expired');
    }

    const accessToken = signAccessToken(
      {
        sub: txResult.userId,
        sid: txResult.refreshSessionId,
        orgId: txResult.activeOrgId,
      },
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      sessionData: {
        ...txResult.sessionData,
        csrfToken,
        ...(meta.includeTokensInBody
          ? {
              tokens: {
                accessToken,
                refreshToken: nextRawRefreshToken,
                expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
              },
            }
          : {}),
      },
      accessToken,
      refreshToken: nextRawRefreshToken,
      csrfToken,
    };
  }

  async logout(
    sessionId: string | null,
    rawRefreshToken: string | undefined,
    meta: RequestMetadata,
  ): Promise<void> {
    await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      if (sessionId) {
        const session = await tx.refreshSession.findUnique({ where: { id: sessionId } });
        if (session && !session.revokedAt) {
          await tx.refreshSession.update({
            where: { id: sessionId },
            data: { revokedAt: new Date() },
          });
          await writeAuditLog(tx, {
            actorUserId: session.userId,
            organizationId: session.activeOrganizationId,
            action: 'AUTH_LOGOUT',
            targetType: 'refresh_session',
            targetId: session.id,
            ipAddress: meta.ipAddress,
          });
        }
      } else if (rawRefreshToken) {
        const hash = sha256Hex(rawRefreshToken);
        const session = await tx.refreshSession.findUnique({ where: { tokenHash: hash } });
        if (session && !session.revokedAt) {
          await tx.refreshSession.update({
            where: { id: session.id },
            data: { revokedAt: new Date() },
          });
          await writeAuditLog(tx, {
            actorUserId: session.userId,
            organizationId: session.activeOrganizationId,
            action: 'AUTH_LOGOUT',
            targetType: 'refresh_session',
            targetId: session.id,
            ipAddress: meta.ipAddress,
          });
        }
      }
    });
  }

  async logoutAll(userId: string, meta: RequestMetadata): Promise<number> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const result = await tx.refreshSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await writeAuditLog(tx, {
          actorUserId: userId,
          action: 'AUTH_LOGOUT_ALL',
          targetType: 'user',
          targetId: userId,
          metadata: { revokedCount: result.count },
          ipAddress: meta.ipAddress,
        });
        return result.count;
      },
      userId,
    );
  }

  async getMe(userId: string, activeOrganizationId: string | null): Promise<AuthSessionData> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => buildAuthSessionData(tx, userId, activeOrganizationId),
      userId,
    );
  }

  async forgotPassword(email: string, meta: RequestMetadata): Promise<void> {
    const normalized = normalizeEmail(email);
    const rawToken = generateOpaqueToken(32);

    const userRecord = await withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const user = await tx.user.findUnique({ where: { normalizedEmail: normalized } });
        if (!user || user.status !== 'active') {
          return null;
        }

        // Invalidate any prior unused reset tokens for this user
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });

        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash: sha256Hex(rawToken),
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: user.id,
          action: 'AUTH_PASSWORD_RESET_REQUESTED',
          targetType: 'user',
          targetId: user.id,
          ipAddress: meta.ipAddress,
        });

        return user;
      },
    );

    if (userRecord) {
      await this.sendPasswordResetEmail(userRecord.email, userRecord.fullName, rawToken);
    }
  }

  async resetPassword(token: string, newPassword: string, meta: RequestMetadata): Promise<void> {
    const tokenHash = sha256Hex(token);
    const newPasswordHash = await hashPassword(newPassword);

    await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const record = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
        throw unauthorized('Invalid or expired password reset token');
      }

      if (record.user.status !== 'active') {
        throw forbidden('Account is disabled');
      }

      const now = new Date();
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: newPasswordHash },
      });

      // Revoke ALL active sessions upon password reset
      await tx.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await writeAuditLog(tx, {
        actorUserId: record.userId,
        action: 'AUTH_PASSWORD_RESET_COMPLETED',
        targetType: 'user',
        targetId: record.userId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async verifyEmail(token: string, meta: RequestMetadata): Promise<void> {
    const tokenHash = sha256Hex(token);

    await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const record = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
      });

      if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
        throw unauthorized('Invalid or expired verification token');
      }

      const now = new Date();
      await tx.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      });

      await writeAuditLog(tx, {
        actorUserId: record.userId,
        action: 'AUTH_EMAIL_VERIFIED',
        targetType: 'user',
        targetId: record.userId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async resendVerification(
    options: { userId?: string; email?: string },
    meta: RequestMetadata,
  ): Promise<void> {
    const rawToken = generateOpaqueToken(32);

    const targetUser = await withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const user = options.userId
          ? await tx.user.findUnique({ where: { id: options.userId } })
          : options.email
            ? await tx.user.findUnique({
                where: { normalizedEmail: normalizeEmail(options.email) },
              })
            : null;

        if (!user || user.status !== 'active' || user.emailVerifiedAt !== null) {
          return null;
        }

        await tx.emailVerificationToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });

        await tx.emailVerificationToken.create({
          data: {
            userId: user.id,
            tokenHash: sha256Hex(rawToken),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: user.id,
          action: 'AUTH_VERIFICATION_RESENT',
          targetType: 'user',
          targetId: user.id,
          ipAddress: meta.ipAddress,
        });

        return user;
      },
    );

    if (targetUser) {
      await this.sendVerificationEmail(targetUser.email, targetUser.fullName, rawToken);
    }
  }

  async updateUserPreferences(
    userId: string,
    activeOrganizationId: string | null,
    input: UpdateUserPreferencesInput,
    meta: RequestMetadata,
  ): Promise<AuthSessionData> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(input.preferredLanguage !== undefined
              ? { preferredLanguage: input.preferredLanguage }
              : {}),
            ...(input.preferredTheme !== undefined ? { preferredTheme: input.preferredTheme } : {}),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: activeOrganizationId,
          action: 'AUTH_PREFERENCES_UPDATED',
          targetType: 'user',
          targetId: userId,
          ipAddress: meta.ipAddress,
          metadata: {
            ...(input.preferredLanguage ? { preferredLanguage: input.preferredLanguage } : {}),
            ...(input.preferredTheme ? { preferredTheme: input.preferredTheme } : {}),
          },
        });

        return buildAuthSessionData(tx, userId, activeOrganizationId);
      },
      userId,
    );
  }
}
