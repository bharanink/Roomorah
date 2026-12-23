import { type Prisma, PrismaClient } from '@prisma/client';

export interface DatabaseProbe {
  ping(): Promise<void>;
  checkMigrations?(): Promise<{ appliedCount: number; latestVersion: string | null }>;
  disconnect(): Promise<void>;
}

export type DbClient = PrismaClient | Prisma.TransactionClient;

export interface DbReliabilityConfig {
  statementTimeoutMs: number;
  slowQueryThresholdMs: number;
  onSlowTransaction?: (info: { scope: 'system' | 'tenant'; durationMs: number }) => void;
}

const reliabilityConfig: DbReliabilityConfig = {
  statementTimeoutMs: 15_000,
  slowQueryThresholdMs: 1_000,
};

export function configureDbReliability(config: Partial<DbReliabilityConfig>): void {
  if (typeof config.statementTimeoutMs === 'number' && config.statementTimeoutMs >= 500) {
    reliabilityConfig.statementTimeoutMs = Math.floor(config.statementTimeoutMs);
  }
  if (typeof config.slowQueryThresholdMs === 'number' && config.slowQueryThresholdMs >= 50) {
    reliabilityConfig.slowQueryThresholdMs = Math.floor(config.slowQueryThresholdMs);
  }
  if (config.onSlowTransaction !== undefined) {
    reliabilityConfig.onSlowTransaction = config.onSlowTransaction;
  }
}

export function normalizePrismaDatabaseUrl(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    const isLocalPglite =
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      parsed.port === '5433';
    const isSupabasePooler = parsed.hostname.includes('pooler.supabase.com');

    if ((isLocalPglite || isSupabasePooler) && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    if (isLocalPglite && !parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '1');
    }
    return parsed.toString();
  } catch {
    return databaseUrl;
  }
}

export function createPrismaClient(databaseUrl: string): PrismaClient {
  const effectiveUrl = normalizePrismaDatabaseUrl(databaseUrl);
  return new PrismaClient({
    datasources: {
      db: {
        url: effectiveUrl,
      },
    },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

export function createPrismaDatabaseProbe(prisma: PrismaClient): DatabaseProbe {
  return {
    async ping() {
      await prisma.$queryRaw`SELECT 1`;
    },
    async checkMigrations() {
      const rows = await prisma.$queryRaw<
        Array<{ applied_count: number; latest_version: string | null }>
      >`SELECT COUNT(*)::int AS applied_count, MAX(version) AS latest_version FROM public.schema_migrations`;
      return {
        appliedCount: rows[0]?.applied_count ?? 0,
        latestVersion: rows[0]?.latest_version ?? null,
      };
    },
    async disconnect() {
      await prisma.$disconnect();
    },
  };
}

function validateSafeRoleIdentifier(roleName?: string): string | null {
  if (!roleName) return null;
  if (!/^[a-z_][a-z0-9_]*$/.test(roleName)) {
    throw new Error(`Unsafe database role identifier: ${roleName}`);
  }
  return roleName;
}

/**
 * Runs an authentication or cross-organization system transaction using
 * transaction-local GUCs (`set_config(..., ..., true)`), ensuring connection
 * pool safety because state resets automatically on COMMIT/ROLLBACK.
 */
export async function withSystemAuthContext<T>(
  prisma: PrismaClient,
  dbAppRole: string | undefined,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  userId?: string,
): Promise<T> {
  const safeRole = validateSafeRoleIdentifier(dbAppRole);
  const startedAt = performance.now();
  try {
    return await prisma.$transaction(async (tx) => {
      if (safeRole) {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${safeRole}`);
      }
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(reliabilityConfig.statementTimeoutMs)}, true), set_config('app.auth_context', 'system_auth', true), set_config('app.current_user_id', ${userId ?? ''}, true), set_config('app.current_organization_id', '', true)`;
      return fn(tx);
    });
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs >= reliabilityConfig.slowQueryThresholdMs) {
      reliabilityConfig.onSlowTransaction?.({ scope: 'system', durationMs });
    }
  }
}

/**
 * Runs a strictly tenant-scoped transaction with transaction-local
 * `app.current_user_id` and `app.current_organization_id` (and optional `SET LOCAL ROLE`).
 * Missing tenant context evaluates to NULL under PostgreSQL RLS and denies access.
 */
export async function withTenantContext<T>(
  prisma: PrismaClient,
  dbAppRole: string | undefined,
  context: { userId: string; organizationId: string },
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const safeRole = validateSafeRoleIdentifier(dbAppRole);
  const startedAt = performance.now();
  try {
    return await prisma.$transaction(async (tx) => {
      if (safeRole) {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${safeRole}`);
      }
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(reliabilityConfig.statementTimeoutMs)}, true), set_config('app.auth_context', '', true), set_config('app.current_user_id', ${context.userId}, true), set_config('app.current_organization_id', ${context.organizationId}, true)`;
      return fn(tx);
    });
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs >= reliabilityConfig.slowQueryThresholdMs) {
      reliabilityConfig.onSlowTransaction?.({ scope: 'tenant', durationMs });
    }
  }
}
