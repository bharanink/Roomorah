import type { FastifyBaseLogger } from 'fastify';
import type { BillingService } from './billing.service.js';
import type { ExpenseService } from './expense.service.js';
import type { SubscriptionService } from './subscription.service.js';

export interface BillingSchedulerController {
  start: () => void;
  stop: () => void;
  runOnce: () => Promise<{
    organizationsProcessed: number;
    invoicesCreated: number;
    lateFeesApplied: number;
    recurringExpensesCreated?: number;
    subscriptionsEvaluated?: number;
  }>;
}

/**
 * Lightweight background scheduler executing periodic monthly invoice generation,
 * overdue late-fee evaluation, recurring expense creation, SaaS subscription
 * expiration/grace reminders, and accounting reminders without paid worker queues.
 */
export function createBillingScheduler(
  billingService: BillingService,
  logger?: FastifyBaseLogger,
  intervalMs = 60 * 60 * 1000,
  expenseService?: ExpenseService,
  subscriptionService?: SubscriptionService,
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
        subscriptionsEvaluated: 0,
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
      let subscriptionsEvaluated = 0;
      if (subscriptionService) {
        const subResult = await subscriptionService.runScheduledSubscriptionTick();
        subscriptionsEvaluated = subResult.evaluated;
      }
      if (
        logger &&
        (result.invoicesCreated > 0 ||
          result.lateFeesApplied > 0 ||
          recurringExpensesCreated > 0 ||
          subscriptionsEvaluated > 0)
      ) {
        logger.info(
          { ...result, recurringExpensesCreated, subscriptionsEvaluated },
          'Roomorah scheduled billing, accounting & SaaS subscription tick completed',
        );
      }
      return { ...result, recurringExpensesCreated, subscriptionsEvaluated };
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
