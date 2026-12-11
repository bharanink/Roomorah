export const webEnv = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000',
  siteUrl: (import.meta.env.VITE_SITE_URL || 'https://roomorah.in').replace(/\/+$/, ''),
  appName: import.meta.env.VITE_APP_NAME || 'Roomorah',
} as const;
