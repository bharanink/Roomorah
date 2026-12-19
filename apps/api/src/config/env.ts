import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().trim().min(1).default('0.0.0.0'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_VERSION: z.string().trim().min(1).default('0.1.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173,http://localhost:8081'),
    DATABASE_URL: z
      .string()
      .trim()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
        'DATABASE_URL must be a valid PostgreSQL connection string',
      ),
    DIRECT_URL: z
      .string()
      .trim()
      .optional()
      .refine(
        (value) => !value || value.startsWith('postgresql://') || value.startsWith('postgres://'),
        'DIRECT_URL must be a valid PostgreSQL connection string',
      ),
    SUPABASE_URL: z.string().trim().url().optional(),
    DB_APP_ROLE: z
      .string()
      .trim()
      .regex(/^[a-z_][a-z0-9_]*$/)
      .optional(),
    JWT_ACCESS_SECRET: z.string().trim().optional(),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    ENABLE_SWAGGER: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(5000).default(180),
    EMAIL_PROVIDER: z.enum(['local', 'smtp', 'none']).default('local'),
    EMAIL_FROM: z.string().trim().min(3).default('Roomorah <no-reply@roomorah.in>'),
    SMTP_HOST: z.string().trim().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.string().trim().optional(),
    APP_PUBLIC_URL: z.string().trim().url().default('http://localhost:5173'),
    STORAGE_PROVIDER: z.enum(['local', 'supabase', 'memory']).default('local'),
    SUPABASE_STORAGE_BUCKET: z.string().trim().min(1).default('roomorah-business-logos'),
    SUPABASE_SERVICE_ROLE_KEY: z.string().trim().optional(),
    RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
    RAZORPAY_KEY_ID: z.string().trim().optional(),
    RAZORPAY_KEY_SECRET: z.string().trim().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional(),
    WHATSAPP_PROVIDER: z.enum(['none', 'local', 'webhook']).default('none'),
    WHATSAPP_API_URL: z.string().trim().optional(),
    WHATSAPP_API_TOKEN: z.string().trim().optional(),
    DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(15000),
    READINESS_TIMEOUT_MS: z.coerce.number().int().min(500).max(15000).default(3000),
    SLOW_REQUEST_THRESHOLD_MS: z.coerce.number().int().min(100).max(30000).default(1500),
    SLOW_QUERY_THRESHOLD_MS: z.coerce.number().int().min(50).max(30000).default(1000),
  })
  .superRefine((data, ctx) => {
    if (
      data.NODE_ENV === 'production' &&
      (!data.JWT_ACCESS_SECRET || data.JWT_ACCESS_SECRET.length < 32)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'JWT_ACCESS_SECRET (at least 32 chars) is required in production',
      });
    }
    const effectiveCookieSecure = data.COOKIE_SECURE ?? data.NODE_ENV === 'production';
    if (data.COOKIE_SAME_SITE === 'none' && !effectiveCookieSecure) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SAME_SITE'],
        message: 'COOKIE_SAME_SITE=none requires COOKIE_SECURE=true over HTTPS',
      });
    }
    if (
      data.NODE_ENV === 'production' &&
      data.CORS_ORIGIN.split(',')
        .map((o) => o.trim())
        .includes('*')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGIN'],
        message: 'Wildcard CORS_ORIGIN (*) is prohibited in production',
      });
    }
  });

export type AppEnv = Omit<
  z.infer<typeof envSchema>,
  'JWT_ACCESS_SECRET' | 'COOKIE_SECURE' | 'TRUST_PROXY' | 'ENABLE_SWAGGER'
> & {
  JWT_ACCESS_SECRET: string;
  COOKIE_SECURE: boolean;
  TRUST_PROXY: boolean;
  ENABLE_SWAGGER: boolean;
};

export class EnvValidationError extends Error {
  readonly issues: Array<{ path: string; message: string }>;

  constructor(issues: Array<{ path: string; message: string }>) {
    const summary = issues.map((item) => `${item.path}: ${item.message}`).join('; ');
    super(`Invalid environment configuration: ${summary}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

const DEV_ONLY_FALLBACK_SECRET = 'roomorah-dev-only-jwt-secret-change-in-production-0001';

export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  // Render injects PORT while local/Docker configs may specify API_PORT.
  const normalizedEnv: Record<string, string | undefined> = {
    ...rawEnv,
    API_PORT: rawEnv.API_PORT || rawEnv.PORT || undefined,
  };
  const result = envSchema.safeParse(normalizedEnv);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.') || 'env',
      message: issue.message,
    }));
    throw new EnvValidationError(issues);
  }

  return {
    ...result.data,
    JWT_ACCESS_SECRET:
      result.data.JWT_ACCESS_SECRET && result.data.JWT_ACCESS_SECRET.length >= 16
        ? result.data.JWT_ACCESS_SECRET
        : DEV_ONLY_FALLBACK_SECRET,
    COOKIE_SECURE: result.data.COOKIE_SECURE ?? result.data.NODE_ENV === 'production',
    TRUST_PROXY: result.data.TRUST_PROXY ?? result.data.NODE_ENV === 'production',
    ENABLE_SWAGGER: result.data.ENABLE_SWAGGER ?? result.data.NODE_ENV !== 'production',
  };
}
