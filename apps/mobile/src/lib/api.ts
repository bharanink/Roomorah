import { createApiClient } from '@roomorah/api-client';
import Constants from 'expo-constants';

const configuredUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ||
  'http://localhost:4000';

export const mobileEnv = {
  apiBaseUrl: configuredUrl,
  appEnv: process.env.EXPO_PUBLIC_APP_ENV || 'development',
} as const;

let inMemoryAccessToken: string | null = null;

export function setMobileAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getMobileAccessToken(): string | null {
  return inMemoryAccessToken;
}

export const mobileApiClient = createApiClient({
  baseUrl: mobileEnv.apiBaseUrl,
  timeoutMs: 8000,
  clientType: 'mobile',
  getAccessToken: () => inMemoryAccessToken,
});
