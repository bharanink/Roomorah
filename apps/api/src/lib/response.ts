import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiMeta,
  ApiSuccessResponse,
} from '@roomorah/shared-types';

export function buildApiMeta(requestId: string, version: string): ApiMeta {
  return {
    requestId,
    timestamp: new Date().toISOString(),
    version,
  };
}

export function buildSuccessResponse<T>(
  data: T,
  requestId: string,
  version: string,
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    meta: buildApiMeta(requestId, version),
  };
}

export function buildErrorResponse(
  options: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  },
  requestId: string,
  version: string,
): ApiErrorResponse {
  return {
    success: false,
    error: {
      code: options.code,
      message: options.message,
      ...(options.details ? { details: options.details } : {}),
    },
    meta: buildApiMeta(requestId, version),
  };
}
