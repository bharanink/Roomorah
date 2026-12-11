import { createApiClient } from '@roomorah/api-client';
import { webEnv } from '../config/env';

let inMemoryCsrfToken: string | null = null;

export function setInMemoryCsrfToken(token: string | null | undefined): void {
  inMemoryCsrfToken = token ?? null;
}

export const apiClient = createApiClient({
  baseUrl: webEnv.apiBaseUrl,
  timeoutMs: 10_000,
  credentials: 'include',
  clientType: 'web',
  getCsrfToken: () => inMemoryCsrfToken,
});
