import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BackendWakeBanner } from './components/layout/BackendWakeBanner';
import { LocaleProvider } from './contexts/LocaleContext';
import { webEnv } from './config/env';
import { API_COLD_START_TIMEOUT_MS, API_WAKE_NOTICE_DELAY_MS, apiClient } from './lib/api';

describe('Phase 13 Deployment Readiness: Cloudflare Pages, Cold-Start UX & Secret Isolation', () => {
  it('configures extended timeout and displays BackendWakeBanner during slow cold starts', async () => {
    expect(API_COLD_START_TIMEOUT_MS).toBeGreaterThanOrEqual(45_000);
    vi.useFakeTimers();

    const pendingFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(
              new Response(
                JSON.stringify({
                  success: true,
                  data: {
                    status: 'ok',
                    service: 'roomorah-api',
                    environment: 'production',
                    uptimeSeconds: 1,
                  },
                  meta: {
                    requestId: 'wake-1',
                    timestamp: new Date().toISOString(),
                    version: '0.1.0',
                  },
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
              ),
            );
          }, API_WAKE_NOTICE_DELAY_MS + 500);
        }),
    );

    render(
      <MemoryRouter>
        <LocaleProvider>
          <BackendWakeBanner />
        </LocaleProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('backend-wake-banner')).toBeNull();

    let inflight!: Promise<unknown>;
    act(() => {
      inflight = apiClient.getHealth();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(API_WAKE_NOTICE_DELAY_MS + 50);
    });

    expect(screen.getByTestId('backend-wake-banner')).toBeTruthy();
    expect(screen.getByText('Waking up Roomorah backend server...')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
      await inflight;
    });

    expect(screen.queryByTestId('backend-wake-banner')).toBeNull();

    pendingFetch.mockRestore();
    vi.useRealTimers();
  });

  it('includes Cloudflare Pages SPA _redirects & security _headers and exposes zero backend secrets in webEnv', () => {
    const redirectsPath = path.resolve(process.cwd(), 'public/_redirects');
    const headersPath = path.resolve(process.cwd(), 'public/_headers');

    expect(existsSync(redirectsPath)).toBe(true);
    expect(existsSync(headersPath)).toBe(true);
    expect(readFileSync(redirectsPath, 'utf8')).toContain('/* /index.html 200');
    expect(readFileSync(headersPath, 'utf8')).toContain('X-Frame-Options: DENY');

    const envKeys = Object.keys(webEnv);
    expect(envKeys).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(envKeys).not.toContain('DATABASE_URL');
    expect(envKeys).not.toContain('JWT_ACCESS_SECRET');
  });
});
