import { randomUUID } from 'node:crypto';
import type {
  ContactInquiryInput,
  ContactInquiryReceipt,
  HealthStatusData,
  ReadinessStatusData,
  VersionInfoData,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import type { DatabaseProbe } from '../lib/prisma.js';

export class SystemService {
  constructor(
    private readonly env: AppEnv,
    private readonly dbProbe: DatabaseProbe,
  ) {}

  getHealthStatus(): HealthStatusData {
    return {
      status: 'ok',
      service: 'roomorah-api',
      environment: this.env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    };
  }

  async getReadinessStatus(): Promise<{ ready: boolean; data: ReadinessStatusData }> {
    const startedAt = performance.now();
    const timeoutMs = this.env.READINESS_TIMEOUT_MS ?? 3000;
    const runtime = {
      service: 'roomorah-api',
      environment: this.env.NODE_ENV,
      version: this.env.API_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    };

    try {
      await Promise.race([
        this.dbProbe.ping(),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`Database readiness probe timed out after ${timeoutMs}ms`));
          }, timeoutMs);
          timer.unref?.();
        }),
      ]);

      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      let migrationsCheck:
        (ReadinessStatusData['checks']['migrations'] & { status: 'up' | 'down' }) | undefined;

      if (this.dbProbe.checkMigrations) {
        try {
          const mig = await this.dbProbe.checkMigrations();
          migrationsCheck = {
            status: mig.appliedCount > 0 ? 'up' : 'down',
            appliedCount: mig.appliedCount,
            latestVersion: mig.latestVersion,
          };
        } catch {
          migrationsCheck = {
            status: 'down',
            message: 'Migration history table unavailable',
          };
        }
      }

      return {
        ready: true,
        data: {
          status: 'ready',
          checks: {
            database: {
              status: 'up',
              latencyMs,
            },
            ...(migrationsCheck ? { migrations: migrationsCheck } : {}),
          },
          runtime,
        },
      };
    } catch (error) {
      return {
        ready: false,
        data: {
          status: 'not_ready',
          checks: {
            database: {
              status: 'down',
              message:
                error instanceof Error && error.message.includes('timed out')
                  ? 'PostgreSQL connectivity check timed out'
                  : 'PostgreSQL connectivity check failed',
            },
          },
          runtime,
        },
      };
    }
  }

  getVersionInfo(): VersionInfoData {
    return {
      name: 'roomorah-api',
      version: this.env.API_VERSION,
      apiPrefix: '/api/v1',
      nodeVersion: process.version,
      environment: this.env.NODE_ENV,
    };
  }

  createContactReceipt(_input: ContactInquiryInput): ContactInquiryReceipt {
    const referenceId = `RMH-${randomUUID().slice(0, 8).toUpperCase()}`;
    return {
      referenceId,
      receivedAt: new Date().toISOString(),
      status: 'received',
    };
  }
}
