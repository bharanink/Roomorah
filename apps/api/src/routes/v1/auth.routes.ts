import {
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  updateUserPreferencesSchema,
  verifyEmailSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import { badRequest, unauthorized } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import {
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  setAuthCookies,
  verifyCsrfIfCookieAuth,
} from '../../plugins/auth.js';
import type { AuthService, RequestMetadata } from '../../services/auth.service.js';

interface AuthRoutesOptions {
  env: AppEnv;
  authService: AuthService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

function extractRequestMeta(request: FastifyRequest): RequestMetadata {
  const clientType = request.headers['x-client-type'];
  const userAgent = request.headers['user-agent'];
  return {
    ipAddress: request.ip,
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : undefined,
    includeTokensInBody: clientType === 'mobile',
  };
}

export async function registerAuthRoutes(
  fastify: FastifyInstance,
  options: AuthRoutesOptions,
): Promise<void> {
  const { env, authService, authenticate } = options;

  const authRateLimit =
    env.NODE_ENV === 'test'
      ? {}
      : {
          config: {
            rateLimit: {
              max: 20,
              timeWindow: '1 minute',
            },
          },
        };

  fastify.post(
    '/auth/register',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Register user and create initial PG organization',
      },
    },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Registration validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      const result = await authService.register(parsed.data, extractRequestMeta(request));
      if (!extractRequestMeta(request).includeTokensInBody) {
        setAuthCookies(reply, env, result);
      }
      return reply
        .status(201)
        .send(buildSuccessResponse(result.sessionData, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/auth/login',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Authenticate with email and password',
      },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Login validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      const result = await authService.login(parsed.data, extractRequestMeta(request));
      if (!extractRequestMeta(request).includeTokensInBody) {
        setAuthCookies(reply, env, result);
      }
      return reply
        .status(200)
        .send(buildSuccessResponse(result.sessionData, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/auth/refresh',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Rotate refresh session and issue a new access token',
      },
    },
    async (request, reply) => {
      const bodyParsed = refreshTokenSchema.safeParse(request.body ?? {});
      if (!bodyParsed.success) {
        throw badRequest('Invalid refresh payload');
      }

      const cookieToken = request.cookies?.[REFRESH_COOKIE_NAME];
      const rawToken = bodyParsed.data.refreshToken ?? cookieToken;
      if (!rawToken) {
        throw unauthorized('Refresh token is missing');
      }
      if (!bodyParsed.data.refreshToken && cookieToken) {
        verifyCsrfIfCookieAuth(request);
      }

      const result = await authService.refresh(rawToken, extractRequestMeta(request));
      if (!extractRequestMeta(request).includeTokensInBody) {
        setAuthCookies(reply, env, result);
      }
      return reply
        .status(200)
        .send(buildSuccessResponse(result.sessionData, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/auth/logout',
    {
      schema: {
        tags: ['Authentication'],
        summary: 'Revoke current session and clear auth cookies',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const bodyParsed = refreshTokenSchema.safeParse(request.body ?? {});
      const cookieToken = request.cookies?.[REFRESH_COOKIE_NAME];

      let sessionId: string | null = null;
      try {
        await authenticate(request, reply);
        sessionId = request.auth?.sessionId ?? null;
      } catch {
        sessionId = null;
      }

      await authService.logout(
        sessionId,
        bodyParsed.success ? (bodyParsed.data.refreshToken ?? cookieToken) : cookieToken,
        extractRequestMeta(request),
      );
      clearAuthCookies(reply, env);
      return reply
        .status(200)
        .send(buildSuccessResponse({ loggedOut: true }, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/auth/logout-all',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Authentication'],
        summary: 'Revoke all active sessions for the authenticated user',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const revokedSessions = await authService.logoutAll(
        request.auth!.userId,
        extractRequestMeta(request),
      );
      clearAuthCookies(reply, env);
      return reply
        .status(200)
        .send(buildSuccessResponse({ revokedSessions }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/auth/me',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Authentication'],
        summary: 'Fetch authenticated user profile, organizations, and active RBAC permissions',
      },
    },
    async (request, reply) => {
      const sessionData = await authService.getMe(
        request.auth!.userId,
        request.auth!.activeOrganizationId,
      );
      const csrfToken = request.cookies?.rmh_csrf;
      return reply.status(200).send(
        buildSuccessResponse(
          {
            ...sessionData,
            ...(csrfToken ? { csrfToken } : {}),
          },
          request.id,
          env.API_VERSION,
        ),
      );
    },
  );

  fastify.patch(
    '/auth/me',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Authentication'],
        summary: 'Update authenticated user language or theme preferences',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const parsed = updateUserPreferencesSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid preference settings',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      const sessionData = await authService.updateUserPreferences(
        request.auth!.userId,
        request.auth!.activeOrganizationId,
        parsed.data,
        extractRequestMeta(request),
      );
      const csrfToken = request.cookies?.rmh_csrf;
      return reply.status(200).send(
        buildSuccessResponse(
          {
            ...sessionData,
            ...(csrfToken ? { csrfToken } : {}),
          },
          request.id,
          env.API_VERSION,
        ),
      );
    },
  );

  fastify.post(
    '/auth/forgot-password',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Request a single-use password reset token via email',
      },
    },
    async (request, reply) => {
      const parsed = forgotPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid email address',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'email',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      await authService.forgotPassword(parsed.data.email, extractRequestMeta(request));
      return reply.status(200).send(
        buildSuccessResponse(
          {
            accepted: true,
            message: 'If an account matches that email, a password reset link has been sent.',
          },
          request.id,
          env.API_VERSION,
        ),
      );
    },
  );

  fastify.post(
    '/auth/reset-password',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Consume password reset token, update password, and revoke active sessions',
      },
    },
    async (request, reply) => {
      const parsed = resetPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Password reset validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      await authService.resetPassword(
        parsed.data.token,
        parsed.data.newPassword,
        extractRequestMeta(request),
      );
      clearAuthCookies(reply, env);
      return reply
        .status(200)
        .send(buildSuccessResponse({ passwordReset: true }, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/auth/verify-email',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Verify account email address using single-use token',
      },
    },
    async (request, reply) => {
      const parsed = verifyEmailSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid verification token',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'token',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      await authService.verifyEmail(parsed.data.token, extractRequestMeta(request));
      return reply
        .status(200)
        .send(buildSuccessResponse({ verified: true }, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/auth/resend-verification',
    {
      ...authRateLimit,
      schema: {
        tags: ['Authentication'],
        summary: 'Resend email verification token',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      let userId: string | undefined;
      try {
        await authenticate(request, reply);
        userId = request.auth?.userId;
      } catch {
        userId = undefined;
      }

      const body = (request.body ?? {}) as { email?: string };
      const parsedEmail = body.email ? forgotPasswordSchema.safeParse({ email: body.email }) : null;
      if (!userId && (!parsedEmail || !parsedEmail.success)) {
        throw badRequest('Provide an authenticated session or valid email address');
      }

      await authService.resendVerification(
        {
          userId,
          email: parsedEmail?.success ? parsedEmail.data.email : undefined,
        },
        extractRequestMeta(request),
      );

      return reply.status(200).send(
        buildSuccessResponse(
          {
            sent: true,
            message: 'If your account is unverified, a verification email has been sent.',
          },
          request.id,
          env.API_VERSION,
        ),
      );
    },
  );
}
