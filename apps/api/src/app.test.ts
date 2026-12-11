import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { EnvValidationError, parseEnv } from './config/env.js';
import type { DatabaseProbe } from './lib/prisma.js';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  API_HOST: '127.0.0.1',
  API_PORT: '4000',
  API_VERSION: '0.1.0',
  LOG_LEVEL: 'silent',
  CORS_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://roomorah:test@127.0.0.1:5432/roomorah',
});

function createHealthyProbe(): DatabaseProbe {
  return {
    ping: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
  };
}

function createFailingProbe(): DatabaseProbe {
  return {
    ping: vi
      .fn()
      .mockRejectedValue(
        new Error('Connection refused to secret-host-5432 with password=supersecret'),
      ),
    disconnect: vi.fn().mockResolvedValue(undefined),
  };
}

describe('Roomorah Fastify API', () => {
  it('starts successfully and serves health endpoint', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': 'req-health-1' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-request-id']).toBe('req-health-1');
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
    expect(body.data.service).toBe('roomorah-api');
    expect(body.meta.requestId).toBe('req-health-1');
    await app.close();
  });

  it('readiness endpoint succeeds when PostgreSQL probe passes', async () => {
    const probe = createHealthyProbe();
    const app = await buildApp({ env: testEnv, dbProbe: probe, logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/v1/ready' });

    expect(res.statusCode).toBe(200);
    expect(probe.ping).toHaveBeenCalledTimes(1);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ready');
    expect(body.data.checks.database.status).toBe('up');
    await app.close();
  });

  it('readiness endpoint fails safely with 503 when PostgreSQL is unavailable and does not leak secrets', async () => {
    const probe = createFailingProbe();
    const app = await buildApp({ env: testEnv, dbProbe: probe, logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/v1/ready' });

    expect(res.statusCode).toBe(503);
    const text = res.body;
    expect(text).not.toContain('supersecret');
    expect(text).not.toContain('secret-host-5432');
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
    await app.close();
  });

  it('version endpoint returns the expected API version payload', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/v1/version' });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.name).toBe('roomorah-api');
    expect(body.data.version).toBe('0.1.0');
    expect(body.data.apiPrefix).toBe('/api/v1');
    await app.close();
  });

  it('rejects invalid environment configuration to prevent startup', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        API_PORT: '99999',
        DATABASE_URL: 'mysql://invalid',
      }),
    ).toThrow(EnvValidationError);
  });

  it('handles invalid API request payloads safely with 400 validation errors', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/contact',
      payload: {
        fullName: 'A',
        email: 'bad-email',
        message: 'short',
      },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(body.error.details)).toBe(true);
    await app.close();
  });

  it('accepts valid contact inquiry payloads and returns a receipt reference ID', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/contact',
      payload: {
        fullName: 'Suresh Babu',
        email: 'suresh@example.in',
        phone: '9840012345',
        propertyCount: '2-5',
        city: 'Chennai',
        message: 'Looking for Phase 2 early access for two PG properties.',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('received');
    expect(body.data.referenceId).toMatch(/^RMH-/);
    await app.close();
  });

  it('returns consistent 404 JSON for unknown routes', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' });

    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
    await app.close();
  });

  it('central error handler hides internal error details on 500 errors', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    app.get('/api/v1/test-crash', async () => {
      throw new Error('SENSITIVE_DB_PASSWORD_LEAK_ATTEMPT');
    });

    const res = await app.inject({ method: 'GET', url: '/api/v1/test-crash' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('SENSITIVE_DB_PASSWORD_LEAK_ATTEMPT');
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    await app.close();
  });

  it('serves OpenAPI specification JSON and closes gracefully', async () => {
    const app = await buildApp({ env: testEnv, dbProbe: createHealthyProbe(), logger: false });
    const docsRes = await app.inject({ method: 'GET', url: '/api/v1/docs/json' });
    expect(docsRes.statusCode).toBe(200);
    const spec = docsRes.json();
    expect(spec.info.title).toBe('Roomorah API');

    await expect(app.close()).resolves.not.toThrow();
  });
});
