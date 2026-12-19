import { Prisma } from '@prisma/client';
import type { ApiErrorDetail } from '@roomorah/shared-types';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, details?: ApiErrorDetail[]): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function unauthorized(message = 'Authentication is required'): AppError {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = 'You do not have permission to perform this action'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Requested resource was not found'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

export function tooManyRequests(
  message = 'Too many requests. Please wait and try again.',
): AppError {
  return new AppError(429, 'TOO_MANY_REQUESTS', message);
}

export function serviceUnavailable(message: string): AppError {
  return new AppError(503, 'SERVICE_UNAVAILABLE', message);
}

export function mapPrismaError(error: unknown): AppError | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002':
        return conflict(
          'UNIQUE_CONSTRAINT_VIOLATION',
          'A record with this identifier already exists',
        );
      case 'P2003':
        return badRequest('Referenced relationship record does not exist or cannot be modified');
      case 'P2025':
        return notFound('Requested record was not found');
      case 'P2034':
        return conflict(
          'TRANSACTION_CONFLICT',
          'Concurrent modification conflict detected; please retry the operation',
        );
      case 'P1001':
      case 'P1002':
      case 'P1008':
      case 'P1017':
      case 'P2024':
        return serviceUnavailable('Database service is temporarily busy or unreachable');
      default:
        return null;
    }
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    return serviceUnavailable('Database connection could not be established');
  }

  return null;
}
