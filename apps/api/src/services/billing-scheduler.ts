import type { FastifyBaseLogger } from 'fastify';
import type { BillingService } from './billing.service.js';
import type { ExpenseService } from './expense.service.js';

export interface BillingSchedulerController {
  start: () => void;
  stop: () => void;
  runOnce: () => Promise<{
    organizationsProcessed: number;
    invoicesCreated: number;
    lateFeesApplied: number;
    recurringExpensesCreated?: number;
  }>;
}

/**
 * Lightweight background scheduler executing periodic monthly invoice generation,
 * overdue late-fee evaluation, recurring expense creation, and accounting reminders
 * without requiring external paid Redis/worker queues.
 */
export function createBillingScheduler(
  billingService: BillingService,
  logger?: FastifyBaseLogger,
  intervalMs = 60 * 60 * 1000,
  expenseService?: ExpenseService,
): BillingSchedulerController {
  let timer: NodeJS.Timeout | null = null;
  let running = false;

  const runOnce = async () => {
    if (running) {
      return {
        organizationsProcessed: 0,
        invoicesCreated: 0,
        lateFeesApplied: 0,
        recurringExpensesCreated: 0,
      };
    }
    running = true;
    try {
      const result = await billingService.runScheduledBillingTick();
      let recurringExpensesCreated = 0;
      if (expenseService) {
        const expResult = await expenseService.runScheduledAccountingTick();
        recurringExpensesCreated = expResult.recurringCreated;
      }
      if (
        logger &&
        (result.invoicesCreated > 0 || result.lateFeesApplied > 0 || recurringExpensesCreated > 0)
      ) {
        logger.info(
          { ...result, recurringExpensesCreated },
          'Roomorah scheduled billing & accounting tick completed',
        );
      }
      return { ...result, recurringExpensesCreated };
    } catch (err) {
      logger?.error({ err }, 'Roomorah scheduled billing & accounting tick failed');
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
