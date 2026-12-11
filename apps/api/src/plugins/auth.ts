import { timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { withSystemAuthContext } from '../lib/prisma.js';
import { verifyAccessToken } from '../lib/security.js';

export const ACCESS_COOKIE_NAME = 'rmh_access';
export const REFRESH_COOKIE_NAME = 'rmh_refresh';
export const CSRF_COOKIE_NAME = 'rmh_csrf';

export interface AuthenticatedRequestContext {
  userId: string;
  sessionId: string;
  activeOrganizationId: string | null;
  authTransport: 'bearer' | 'cookie';
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthenticatedRequestContext;
  }
}

export function setAuthCookies(
  reply: FastifyReply,
  env: AppEnv,
  tokens: { accessToken: string; refreshToken: string; csrfToken: string },
): void {
  const refreshMaxAge = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60;

  reply.setCookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    path: '/',
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    maxAge: env.ACCESS_TOKEN_TTL_SECONDS,
  });

  reply.setCookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    path: '/api/v1/auth',
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    maxAge: refreshMaxAge,
  });

  reply.setCookie(CSRF_COOKIE_NAME, tokens.csrfToken, {
    path: '/',
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    maxAge: refreshMaxAge,
  });
}

export function setAccessAndCsrfCookies(
  reply: FastifyReply,
  env: AppEnv,
  accessToken: string,
  csrfToken?: string,
): void {
  reply.setCookie(ACCESS_COOKIE_NAME, accessToken, {
    path: '/',
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    maxAge: env.ACCESS_TOKEN_TTL_SECONDS,
  });

  if (csrfToken) {
    reply.setCookie(CSRF_COOKIE_NAME, csrfToken, {
      path: '/',
      httpOnly: false,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
    });
  }
}

export function clearAuthCookies(reply: FastifyReply, env: AppEnv): void {
  reply.clearCookie(ACCESS_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
  });
  reply.clearCookie(REFRESH_COOKIE_NAME, {
    path: '/api/v1/auth',
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
  });
  reply.clearCookie(CSRF_COOKIE_NAME, {
    path: '/',
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
  });
}

export function verifyCsrfIfCookieAuth(request: FastifyRequest): void {
  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return;
  }

  const hasAuthCookie = Boolean(
    request.cookies?.[ACCESS_COOKIE_NAME] || request.cookies?.[REFRESH_COOKIE_NAME],
  );
  if (!hasAuthCookie) {
    return;
  }

  const cookieToken = request.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = request.headers['x-csrf-token'];
  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    !cookieToken ||
    !headerToken
  ) {
    throw forbidden('CSRF validation failed');
  }

  const cookieBuf = Buffer.from(cookieToken, 'utf8');
  const headerBuf = Buffer.from(headerToken, 'utf8');
  if (cookieBuf.length !== headerBuf.length || !timingSafeEqual(cookieBuf, headerBuf)) {
    throw forbidden('CSRF validation failed');
  }
}

export function createAuthMiddleware(prisma: PrismaClient, env: AppEnv) {
  return async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    let rawToken: string | undefined;
    let authTransport: 'bearer' | 'cookie' = 'cookie';

    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      rawToken = authHeader.slice('Bearer '.length).trim();
      authTransport = 'bearer';
    } else if (request.cookies?.[ACCESS_COOKIE_NAME]) {
      rawToken = request.cookies[ACCESS_COOKIE_NAME];
      authTransport = 'cookie';
    }

    if (!rawToken) {
      throw unauthorized('Authentication token is missing');
    }

    const claims = verifyAccessToken(rawToken, env.JWT_ACCESS_SECRET);
    if (!claims) {
      throw unauthorized('Invalid or expired access token');
    }

    // Verify active non-revoked session and active user status in database
    const session = await withSystemAuthContext(
      prisma,
      env.DB_APP_ROLE,
      async (tx) =>
        tx.refreshSession.findUnique({
          where: { id: claims.sid },
          include: { user: { select: { id: true, status: true } } },
        }),
      claims.sub,
    );

    if (
      !session ||
      session.userId !== claims.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'active'
    ) {
      throw unauthorized('Session is no longer valid');
    }

    request.auth = {
      userId: claims.sub,
      sessionId: claims.sid,
      activeOrganizationId: session.activeOrganizationId ?? claims.orgId ?? null,
      authTransport,
    };
  };
}
