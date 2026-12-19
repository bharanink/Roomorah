import { createApiClient } from '@roomorah/api-client';
import { webEnv } from '../config/env';

let inMemoryCsrfToken: string | null = null;
const wakeListeners = new Set<(waking: boolean) => void>();
let slowInFlightCount = 0;

export const API_COLD_START_TIMEOUT_MS = 45_000;
export const API_WAKE_NOTICE_DELAY_MS = 2_500;

export function setInMemoryCsrfToken(token: string | null | undefined): void {
  inMemoryCsrfToken = token ?? null;
}

export function subscribeBackendWakeState(listener: (waking: boolean) => void): () => void {
  wakeListeners.add(listener);
  listener(slowInFlightCount > 0);
  return () => {
    wakeListeners.delete(listener);
  };
}

function notifyWakeListeners(): void {
  const active = slowInFlightCount > 0;
  for (const listener of wakeListeners) {
    listener(active);
  }
}

const trackedFetch: typeof fetch = async (input, init) => {
  let markedSlow = false;
  const timer = setTimeout(() => {
    markedSlow = true;
    slowInFlightCount += 1;
    notifyWakeListeners();
  }, API_WAKE_NOTICE_DELAY_MS);

  try {
    return await globalThis.fetch(input, init);
  } finally {
    clearTimeout(timer);
    if (markedSlow) {
      slowInFlightCount = Math.max(0, slowInFlightCount - 1);
      notifyWakeListeners();
    }
  }
};

export const apiClient = createApiClient({
  baseUrl: webEnv.apiBaseUrl,
  timeoutMs: API_COLD_START_TIMEOUT_MS,
  fetchImpl: trackedFetch,
  credentials: 'include',
  clientType: 'web',
  getCsrfToken: () => inMemoryCsrfToken,
});
