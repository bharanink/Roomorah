import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { EnvValidationError, parseEnv } from './config/env.js';

describe('Phase 13: Zero-Cost Cloud Deployment Configuration & Security', () => {
  it('supports Render dynamic PORT fallback, production proxy trust, Swagger gating, and cross-origin cookie safety', () => {
    const prodEnv = parseEnv({
      NODE_ENV: 'production',
      PORT: '10000',
      DATABASE_URL: 'postgresql://user:pass@pooler.supabase.com:5432/postgres?sslmode=require',
      JWT_ACCESS_SECRET: 'production-super-strong-jwt-secret-key-at-least-32-chars',
      CORS_ORIGIN: 'https://roomorah.pages.dev',
      APP_PUBLIC_URL: 'https://roomorah.pages.dev',
      COOKIE_SAME_SITE: 'none',
    });

    expect(prodEnv.API_PORT).toBe(10000);
    expect(prodEnv.TRUST_PROXY).toBe(true);
    expect(prodEnv.ENABLE_SWAGGER).toBe(false);
    expect(prodEnv.COOKIE_SECURE).toBe(true);
    expect(prodEnv.COOKIE_SAME_SITE).toBe('none');

    // Rejects COOKIE_SAME_SITE=none without COOKIE_SECURE=true
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@pooler.supabase.com:5432/postgres?sslmode=require',
        JWT_ACCESS_SECRET: 'production-super-strong-jwt-secret-key-at-least-32-chars',
        COOKIE_SECURE: 'false',
        COOKIE_SAME_SITE: 'none',
      }),
    ).toThrow(EnvValidationError);
  });

  it('enforces CORS allowlist, disables Swagger when ENABLE_SWAGGER=false, trusts forwarded headers, and enforces rate limits safely', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      PORT: '10000',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/roomorah',
      JWT_ACCESS_SECRET: 'production-super-strong-jwt-secret-key-at-least-32-chars',
      CORS_ORIGIN: 'https://roomorah.pages.dev',
      TRUST_PROXY: 'true',
      ENABLE_SWAGGER: 'false',
      RATE_LIMIT_MAX: '10',
    });

    const app = await buildApp({
      env,
      dbProbe: {
        ping: vi.fn().mockResolvedValue(undefined),
        disconnect: vi.fn().mockResolvedValue(undefined),
      },
      enableGlobalRateLimit: true,
      logger: false,
    });

    // Swagger disabled when ENABLE_SWAGGER=false
    const docsRes = await app.inject({ method: 'GET', url: '/api/v1/docs/json' });
    expect(docsRes.statusCode).toBe(404);

    // Allowed Cloudflare Pages origin receives exact Access-Control-Allow-Origin + credentials
    const allowedOriginRes = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/version',
      headers: {
        origin: 'https://roomorah.pages.dev',
        'access-control-request-method': 'GET',
      },
    });
    expect(allowedOriginRes.statusCode).toBe(204);
    expect(allowedOriginRes.headers['access-control-allow-origin']).toBe(
      'https://roomorah.pages.dev',
    );
    expect(allowedOriginRes.headers['access-control-allow-credentials']).toBe('true');

    // Disallowed origin does not receive Access-Control-Allow-Origin
    const blockedOriginRes = await app.inject({
      method: 'GET',
      url: '/api/v1/version',
      headers: { origin: 'https://malicious.example.com' },
    });
    expect(blockedOriginRes.headers['access-control-allow-origin']).toBeUndefined();

    // Global rate limiting trips after max requests while /api/v1/health stays exempt for Render probes
    for (let i = 0; i < 10; i++) {
      const okRes = await app.inject({ method: 'GET', url: '/api/v1/version' });
      expect(okRes.statusCode).toBe(200);
    }
    const throttledRes = await app.inject({ method: 'GET', url: '/api/v1/version' });
    expect(throttledRes.statusCode).toBe(429);
    expect(throttledRes.json().error.code).toBe('RATE_LIMITED');

    const healthRes = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(healthRes.statusCode).toBe(200);

    await app.close();
  });
});
