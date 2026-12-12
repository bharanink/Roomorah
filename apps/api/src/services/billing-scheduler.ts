import type { FastifyBaseLogger } from 'fastify';
import type { BillingService } from './billing.service.js';

export interface BillingSchedulerController {
  start: () => void;
  stop: () => void;
  runOnce: () => Promise<{
    organizationsProcessed: number;
    invoicesCreated: number;
    lateFeesApplied: number;
  }>;
}

/**
 * Lightweight background billing scheduler executing periodic monthly invoice generation
 * and overdue late-fee evaluation without requiring external paid Redis/worker queues.
 */
export function createBillingScheduler(
  billingService: BillingService,
  logger?: FastifyBaseLogger,
  intervalMs = 60 * 60 * 1000,
): BillingSchedulerController {
  let timer: NodeJS.Timeout | null = null;
  let running = false;

  const runOnce = async () => {
    if (running) {
      return { organizationsProcessed: 0, invoicesCreated: 0, lateFeesApplied: 0 };
    }
    running = true;
    try {
      const result = await billingService.runScheduledBillingTick();
      if (logger && (result.invoicesCreated > 0 || result.lateFeesApplied > 0)) {
        logger.info(result, 'Roomorah scheduled billing tick completed');
      }
      return result;
    } catch (err) {
      logger?.error({ err }, 'Roomorah scheduled billing tick failed');
      throw err;
    } finally {
      running = false;
    }
  };

  return {
    start: () => {
      if (timer) return;
      timer = setInterval(() => {
        void runOnce().catch(() => {
          // Errors are logged in runOnce so interval loop stays alive cleanly
        });
      }, intervalMs);
      timer.unref?.();
    },
    stop: () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    runOnce,
  };
}
