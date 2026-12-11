import { type Prisma, PrismaClient } from '@prisma/client';

export interface DatabaseProbe {
  ping(): Promise<void>;
  disconnect(): Promise<void>;
}

export type DbClient = PrismaClient | Prisma.TransactionClient;

export function createPrismaClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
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
  return prisma.$transaction(async (tx) => {
    if (safeRole) {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${safeRole}`);
    }
    await tx.$executeRaw`SELECT set_config('app.auth_context', 'system_auth', true), set_config('app.current_user_id', ${userId ?? ''}, true), set_config('app.current_organization_id', '', true)`;
    return fn(tx);
  });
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
  return prisma.$transaction(async (tx) => {
    if (safeRole) {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${safeRole}`);
    }
    await tx.$executeRaw`SELECT set_config('app.auth_context', '', true), set_config('app.current_user_id', ${context.userId}, true), set_config('app.current_organization_id', ${context.organizationId}, true)`;
    return fn(tx);
  });
}
