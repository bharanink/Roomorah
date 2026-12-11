import { contactInquirySchema } from '@roomorah/validation';
import type { FastifyInstance } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import { buildErrorResponse, buildSuccessResponse } from '../../lib/response.js';
import type { SystemService } from '../../services/system.service.js';

interface SystemRoutesOptions {
  env: AppEnv;
  systemService: SystemService;
}

export async function registerSystemRoutes(
  fastify: FastifyInstance,
  options: SystemRoutesOptions,
): Promise<void> {
  const { env, systemService } = options;

  fastify.get(
    '/health',
    {
      schema: {
        tags: ['System'],
        summary: 'Liveness check',
        description: 'Returns HTTP 200 when the Roomorah Fastify HTTP server is running.',
      },
    },
    async (request, reply) => {
      const data = systemService.getHealthStatus();
      return reply.status(200).send(buildSuccessResponse(data, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/ready',
    {
      schema: {
        tags: ['System'],
        summary: 'Readiness check',
        description: 'Verifies live PostgreSQL database connectivity before reporting ready.',
      },
    },
    async (request, reply) => {
      const readiness = await systemService.getReadinessStatus();
      if (!readiness.ready) {
        request.log.warn('Readiness probe failed: database unavailable');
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
    },
  );

  fastify.get(
    '/version',
    {
      schema: {
        tags: ['System'],
        summary: 'API version metadata',
        description: 'Returns active Roomorah API version and runtime environment details.',
      },
    },
    async (request, reply) => {
      const data = systemService.getVersionInfo();
      return reply.status(200).send(buildSuccessResponse(data, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/contact',
    {
      schema: {
        tags: ['Public'],
        summary: 'Submit public contact inquiry',
        description:
          'Validates public PG operator inquiry submissions with shared Zod rules and returns a reference ID.',
      },
    },
    async (request, reply) => {
      const parsed = contactInquirySchema.safeParse(request.body);
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message,
          code: issue.code,
        }));
        return reply.status(400).send(
          buildErrorResponse(
            {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed',
              details,
            },
            request.id,
            env.API_VERSION,
          ),
        );
      }

      const receipt = systemService.createContactReceipt(parsed.data);
      request.log.info(
        {
          referenceId: receipt.referenceId,
          propertyCount: parsed.data.propertyCount ?? 'unspecified',
          hasCity: Boolean(parsed.data.city),
        },
        'Public contact inquiry validated and logged',
      );

      return reply.status(201).send(buildSuccessResponse(receipt, request.id, env.API_VERSION));
    },
  );
}
