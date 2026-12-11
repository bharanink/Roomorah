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
    };
  }

  async getReadinessStatus(): Promise<{ ready: boolean; data: ReadinessStatusData }> {
    const startedAt = performance.now();
    try {
      await this.dbProbe.ping();
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      return {
        ready: true,
        data: {
          status: 'ready',
          checks: {
            database: {
              status: 'up',
              latencyMs,
            },
          },
        },
      };
    } catch {
      return {
        ready: false,
        data: {
          status: 'not_ready',
          checks: {
            database: {
              status: 'down',
              message: 'PostgreSQL connectivity check failed',
            },
          },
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
