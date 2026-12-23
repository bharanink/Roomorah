import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { PrismaClient } from '@prisma/client';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { AppEnv } from './config/env.js';
import { type EmailAdapter, createEmailAdapter } from './lib/email.js';
import { AppError, mapPrismaError } from './lib/errors.js';
import {
  configureDbReliability,
  createPrismaClient,
  createPrismaDatabaseProbe,
  type DatabaseProbe,
} from './lib/prisma.js';
import { buildErrorResponse, buildSuccessResponse } from './lib/response.js';
import { createRazorpayAdapter, type RazorpayAdapter } from './lib/razorpay.js';
import { createWhatsappAdapter, type WhatsappAdapter } from './lib/whatsapp.js';
import { createLogoStorageAdapter, type LogoStorageAdapter } from './lib/storage.js';
import { createAuthMiddleware } from './plugins/auth.js';
import { registerAccountingRoutes } from './routes/v1/accounting.routes.js';
import { registerAllocationRoutes } from './routes/v1/allocations.routes.js';
import { registerAuthRoutes } from './routes/v1/auth.routes.js';
import { registerBillingRoutes } from './routes/v1/billing.routes.js';
import { registerBusinessRoutes } from './routes/v1/business.routes.js';
import { registerComplaintRoutes } from './routes/v1/complaints.routes.js';
import { registerDashboardRoutes } from './routes/v1/dashboard.routes.js';
import { registerMarketplaceRoutes } from './routes/v1/marketplace.routes.js';
import { registerOrganizationRoutes } from './routes/v1/organization.routes.js';
import { registerPaymentRoutes } from './routes/v1/payment.routes.js';
import { registerReportsRoutes } from './routes/v1/reports.routes.js';
import { registerRoomRoutes } from './routes/v1/rooms.routes.js';
import { registerStaffRoutes } from './routes/v1/staff.routes.js';
import { registerSubscriptionRoutes } from './routes/v1/subscriptions.routes.js';
import { registerSystemRoutes } from './routes/v1/system.routes.js';
import { registerTenantRoutes } from './routes/v1/tenants.routes.js';
import { AllocationService } from './services/allocation.service.js';
import { AuthService } from './services/auth.service.js';
import { createBillingScheduler } from './services/billing-scheduler.js';
import { BillingService } from './services/billing.service.js';
import { BusinessProfileService } from './services/business-profile.service.js';
import { ComplaintService } from './services/complaint.service.js';
import { DashboardService } from './services/dashboard.service.js';
import { ExpenseService } from './services/expense.service.js';
import { MarketplaceService } from './services/marketplace.service.js';
import { OnboardingService } from './services/onboarding.service.js';
import { OrganizationService } from './services/organization.service.js';
import { PaymentService } from './services/payment.service.js';
import { PreferencesService } from './services/preferences.service.js';
import { PropertyService } from './services/property.service.js';
import { RbacService } from './services/rbac.service.js';
import { ReportsService } from './services/reports.service.js';
import { RoomInventoryService } from './services/room-inventory.service.js';
import { StaffService } from './services/staff.service.js';
import { SubscriptionService } from './services/subscription.service.js';
import { TenantService } from './services/tenant.service.js';
import { SystemService } from './services/system.service.js';

export interface BuildAppOptions {
  env: AppEnv;
  prisma?: PrismaClient;
  dbProbe?: DatabaseProbe;
  emailAdapter?: EmailAdapter;
  logoStorage?: LogoStorageAdapter;
  razorpayAdapter?: RazorpayAdapter;
  whatsappAdapter?: WhatsappAdapter;
  logger?: boolean;
  enableGlobalRateLimit?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { env } = options;

  const ownsPrisma = !options.prisma;
  const prisma = options.prisma ?? createPrismaClient(env.DATABASE_URL);
  const dbProbe = options.dbProbe ?? createPrismaDatabaseProbe(prisma);
  const emailAdapter = options.emailAdapter ?? createEmailAdapter(env);
  const logoStorage = options.logoStorage ?? createLogoStorageAdapter(env);
  const razorpayAdapter = options.razorpayAdapter ?? createRazorpayAdapter(env);
  const whatsappAdapter = options.whatsappAdapter ?? createWhatsappAdapter(env);

  const app = Fastify({
    trustProxy: env.TRUST_PROXY,
    logger:
      options.logger === false
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["x-csrf-token"]',
              'req.headers["x-razorpay-signature"]',
              'req.body.password',
              'req.body.confirmPassword',
              'req.body.newPassword',
              'req.body.refreshToken',
              'req.body.token',
              'req.query.token',
            ],
          },
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      if (typeof incoming === 'string' && incoming.trim().length > 0 && incoming.length <= 128) {
        return incoming.trim();
      }
      return randomUUID();
    },
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-request-id', request.id);
    return payload;
  });

  app.addHook('onResponse', async (request, reply) => {
    const durationMs = Math.round(reply.elapsedTime);
    const route = request.routeOptions?.url || request.url.split('?')[0] || request.url;
    const logFields = {
      requestId: request.id,
      method: request.method,
      route,
      statusCode: reply.statusCode,
      durationMs,
      organizationId: request.auth?.activeOrganizationId ?? null,
      userId: request.auth?.userId ?? null,
    };

    if (durationMs >= (env.SLOW_REQUEST_THRESHOLD_MS ?? 1500)) {
      request.log.warn(logFields, 'Slow API request detected');
    } else if (!route.startsWith('/api/v1/health') && !route.startsWith('/health')) {
      request.log.info(logFields, 'Request completed');
    }
  });

  configureDbReliability({
    statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
    slowQueryThresholdMs: env.SLOW_QUERY_THRESHOLD_MS,
    onSlowTransaction: ({ scope, durationMs }) => {
      app.log.warn({ scope, durationMs }, 'Slow PostgreSQL transaction exceeded threshold');
    },
  });

  await app.register(cookie);
  await app.register(multipart, {
    limits: {
      fileSize: 6 * 1024 * 1024,
      files: 1,
    },
  });
  const globalRateLimitEnabled = options.enableGlobalRateLimit ?? env.NODE_ENV !== 'test';
  await app.register(rateLimit, {
    global: globalRateLimitEnabled,
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    allowList: (request) =>
      request.url === '/health' ||
      request.url === '/ready' ||
      request.url.startsWith('/api/v1/health') ||
      request.url.startsWith('/api/v1/ready'),
  });

  await app.register(helmet, {
    contentSecurityPolicy: env.ENABLE_SWAGGER
      ? false
      : {
          directives: {
            defaultSrc: ["'none'"],
            frameAncestors: ["'none'"],
          },
        },
    hsts: env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  });

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error('Origin not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'X-CSRF-Token',
      'X-Client-Type',
    ],
  });

  if (env.ENABLE_SWAGGER) {
    await app.register(swagger, {
      openapi: {
        openapi: '3.0.3',
        info: {
          title: 'Roomorah API',
          description:
            'REST API for Roomorah — Authentication, Multi-Tenancy, RBAC, Properties, Dashboard, Room/Bed Inventory, Tenants, Billing, Payments, Expenses, Staff & Business Intelligence.',
          version: env.API_VERSION,
        },
        servers: [
          {
            url: `http://localhost:${env.API_PORT}`,
            description: 'Local development server',
          },
        ],
        tags: [
          { name: 'System', description: 'Health, readiness, and API version endpoints' },
          { name: 'Public', description: 'Public website intake endpoints' },
          {
            name: 'Authentication',
            description: 'Roomorah authentication, sessions, and recovery',
          },
          {
            name: 'Organizations',
            description: 'Multi-tenant organization management & switching',
          },
          { name: 'RBAC', description: 'Organization membership, roles, and permissions' },
          {
            name: 'Business Profile',
            description: 'Organization PG business profile and private logo upload',
          },
          {
            name: 'Properties',
            description: 'Multi-property PG registration and status management',
          },
          {
            name: 'Property Settings',
            description: 'Per-property operational policies and amenities',
          },
          {
            name: 'Organization Preferences',
            description: 'INR financial defaults and billing settings',
          },
          { name: 'Onboarding', description: 'Multi-step organization onboarding progress' },
          { name: 'Dashboard', description: 'Owner dashboard KPIs, analytics, activity & alerts' },
          { name: 'Buildings', description: 'PG property building structure management' },
          { name: 'Floors', description: 'Building floor configuration management' },
          { name: 'Rooms', description: 'Room inventory, capacity, amenities & photos' },
          { name: 'Beds', description: 'Individual bed inventory and occupancy status management' },
          { name: 'Occupancy', description: 'Real-time calculated room and bed availability' },
          { name: 'Pricing', description: 'Room-type pricing defaults and pricing audit history' },
          {
            name: 'Tenants',
            description: 'Tenant registration, directory, status governance, notes & exports',
          },
          {
            name: 'Tenant Documents',
            description: 'Private identity/verification documents and signed download URLs',
          },
          {
            name: 'Allocations',
            description:
              'Bed allocations, check-ins, check-outs, transfers, and allocation history',
          },
          {
            name: 'Reservations',
            description: 'Future bed reservations, automatic expiry, and allocation conversion',
          },
          {
            name: 'Availability',
            description: 'Real-time bed availability overview and daily/weekly/monthly calendar',
          },
          {
            name: 'Rent & Billing',
            description:
              'Hierarchical rent configuration, billing cycles, invoices, discounts, late fees, and ledgers',
          },
          {
            name: 'Utilities',
            description:
              'Meter-based electricity & water utility readings and tenant charge splits',
          },
          {
            name: 'Payments',
            description:
              'Offline/online payment collection, Razorpay gateway checkout, partial payments & reversals',
          },
          {
            name: 'Receipts',
            description: 'Immutable payment receipts and %PDF-1.4 downloads',
          },
          {
            name: 'Refunds',
            description: 'Full and partial payment refunds via gateway or offline channels',
          },
          {
            name: 'Reconciliation',
            description: 'Gateway, UPI, bank and manual transaction matching and unmatched queues',
          },
          {
            name: 'Reminders',
            description:
              'Configurable payment reminders across in-app, email and WhatsApp channels',
          },
          {
            name: 'Webhooks',
            description: 'Signed external payment gateway webhook endpoints',
          },
          {
            name: 'Expenses',
            description: 'Expense CRUD, categories, approvals, attachments and recurring schedules',
          },
          {
            name: 'Vendors',
            description: 'Vendor directory, RBAC-protected payment details, and statements',
          },
          {
            name: 'Maintenance',
            description: 'Room and bed maintenance requests and linked asset/repair expenses',
          },
          {
            name: 'Salaries',
            description: 'Restricted staff salary expense recording and property allocation',
          },
          {
            name: 'Accounting',
            description: 'Non-rent income, cash flow statements, and accrual vs cash P&L reports',
          },
          {
            name: 'Staff',
            description:
              'Staff directory, designations, attendance, shifts, leave, salary structures, payroll and documents',
          },
          {
            name: 'Reports',
            description:
              'Business intelligence, revenue/payment/occupancy/expense/financial/tenant/staff analytics & multi-format exports',
          },
          {
            name: 'Complaints',
            description:
              'PG tenant & operational complaints, status workflow, priority tracking, comments, reopening & attachments',
          },
          {
            name: 'Marketplace',
            description:
              'Public PG discovery search, SEO pages, owner publishing, enquiries, verified reviews, referrals & admin console',
          },
          {
            name: 'Subscriptions',
            description:
              'SaaS subscription plans, usage tracking, Razorpay checkout, GST invoices, coupons & Super Admin revenue console',
          },
        ],
      },
    });

    await app.register(swaggerUi, {
      routePrefix: '/api/v1/docs',
      uiConfig: {
        docExpansion: 'list',
        deepLinking: false,
      },
    });
  }

  const systemService = new SystemService(env, dbProbe);
  const authService = new AuthService(prisma, env, emailAdapter);
  const organizationService = new OrganizationService(prisma, env);
  const rbacService = new RbacService(prisma, env);
  const businessProfileService = new BusinessProfileService(prisma, env, logoStorage);
  const propertyService = new PropertyService(prisma, env);
  const preferencesService = new PreferencesService(prisma, env);
  const onboardingService = new OnboardingService(prisma, env);
  const dashboardService = new DashboardService(prisma, env);
  const roomInventoryService = new RoomInventoryService(prisma, env, logoStorage);
  const tenantService = new TenantService(prisma, env, logoStorage);
  const allocationService = new AllocationService(prisma, env);
  const billingService = new BillingService(prisma, env);
  const paymentService = new PaymentService(
    prisma,
    env,
    razorpayAdapter,
    logoStorage,
    emailAdapter,
    whatsappAdapter,
  );
  const expenseService = new ExpenseService(prisma, env, logoStorage);
  const staffService = new StaffService(prisma, env, logoStorage);
  const reportsService = new ReportsService(prisma, env);
  const complaintService = new ComplaintService(prisma, env, logoStorage);
  const marketplaceService = new MarketplaceService(prisma, env, logoStorage);
  const subscriptionService = new SubscriptionService(prisma, env, razorpayAdapter, emailAdapter);
  const billingScheduler = createBillingScheduler(
    billingService,
    app.log,
    60 * 60 * 1000,
    expenseService,
    subscriptionService,
  );
  const authenticate = createAuthMiddleware(prisma, env);

  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send(
      buildErrorResponse(
        {
          code: 'NOT_FOUND',
          message: `Route ${request.method} ${request.url} was not found`,
        },
        request.id,
        env.API_VERSION,
      ),
    );
  });

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(
        buildErrorResponse(
          {
            code: error.code,
            message: error.message,
            details: error.details,
          },
          request.id,
          env.API_VERSION,
        ),
      );
    }

    const mappedPrisma = mapPrismaError(error);
    if (mappedPrisma) {
      request.log.warn(
        {
          err: error,
          requestId: request.id,
          code: mappedPrisma.code,
          statusCode: mappedPrisma.statusCode,
        },
        'Database error mapped cleanly by centralized handler',
      );
      return reply.status(mappedPrisma.statusCode).send(
        buildErrorResponse(
          {
            code: mappedPrisma.code,
            message: mappedPrisma.message,
            details: mappedPrisma.details,
          },
          request.id,
          env.API_VERSION,
        ),
      );
    }

    request.log.error(
      {
        err: error,
        requestId: request.id,
        method: request.method,
        route: request.routeOptions?.url ?? request.url.split('?')[0],
      },
      'Unhandled request error',
    );

    if ('validation' in error && error.validation) {
      return reply.status(400).send(
        buildErrorResponse(
          {
            code: 'BAD_REQUEST',
            message: 'Invalid request payload or parameters',
          },
          request.id,
          env.API_VERSION,
        ),
      );
    }

    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.status(error.statusCode).send(
        buildErrorResponse(
          {
            code: error.statusCode === 429 ? 'RATE_LIMITED' : 'REQUEST_ERROR',
            message:
              error.statusCode === 429
                ? 'Too many requests. Please wait a moment and try again.'
                : 'The request could not be processed',
          },
          request.id,
          env.API_VERSION,
        ),
      );
    }

    return reply.status(500).send(
      buildErrorResponse(
        {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
        },
        request.id,
        env.API_VERSION,
      ),
    );
  });

  app.get('/health', async (request, reply) => {
    const data = systemService.getHealthStatus();
    return reply.status(200).send(buildSuccessResponse(data, request.id, env.API_VERSION));
  });

  app.get('/ready', async (request, reply) => {
    const readiness = await systemService.getReadinessStatus();
    if (!readiness.ready) {
      return reply.status(503).send(
        buildErrorResponse(
          {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Service is not ready: database connectivity check failed',
          },
          request.id,
          env.API_VERSION,
        ),
      );
    }
    return reply
      .status(200)
      .send(buildSuccessResponse(readiness.data, request.id, env.API_VERSION));
  });

  await app.register(
    async (v1) => {
      await registerSystemRoutes(v1, { env, systemService });
      await registerAuthRoutes(v1, { env, authService, authenticate });
      await registerOrganizationRoutes(v1, {
        env,
        organizationService,
        rbacService,
        authenticate,
      });
      await registerBusinessRoutes(v1, {
        env,
        businessProfileService,
        propertyService,
        preferencesService,
        onboardingService,
        authenticate,
      });
      await registerDashboardRoutes(v1, {
        env,
        dashboardService,
        authenticate,
      });
      await registerRoomRoutes(v1, {
        env,
        roomInventoryService,
        authenticate,
      });
      await registerTenantRoutes(v1, {
        env,
        tenantService,
        authenticate,
      });
      await registerAllocationRoutes(v1, {
        env,
        allocationService,
        authenticate,
      });
      await registerBillingRoutes(v1, {
        env,
        billingService,
        authenticate,
      });
      await registerPaymentRoutes(v1, {
        env,
        paymentService,
        authenticate,
      });
      await registerAccountingRoutes(v1, {
        env,
        expenseService,
        authenticate,
      });
      await registerStaffRoutes(v1, {
        env,
        staffService,
        authenticate,
      });
      await registerReportsRoutes(v1, {
        env,
        reportsService,
        authenticate,
      });
      await registerComplaintRoutes(v1, {
        env,
        complaintService,
        authenticate,
      });
      await registerMarketplaceRoutes(v1, {
        env,
        marketplaceService,
        authenticate,
      });
      await registerSubscriptionRoutes(v1, {
        env,
        subscriptionService,
        authenticate,
      });
    },
    { prefix: '/api/v1' },
  );

  if (env.NODE_ENV !== 'test') {
    billingScheduler.start();
  }

  app.addHook('onClose', async () => {
    billingScheduler.stop();
    if (ownsPrisma) {
      await dbProbe.disconnect();
    }
  });

  return app;
}
