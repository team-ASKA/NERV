/** Every refusal the API gives, in one shape: { error: { code, message, retryable, ... } }. */

import type { ApiErrorCode } from '../shared/api.js';

const STATUS: Record<ApiErrorCode, number> = {
  validation: 400,
  unauthorized: 401,
  mfa_required: 401,
  mfa_setup_required: 403,
  forbidden: 403,
  no_access: 403,
  consent_required: 403,
  device_required: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  quota: 429,
  rate_limited: 429,
  internal: 500,
  upstream: 502,
  unavailable: 503,
};

export interface ErrorOptions {
  retryable?: boolean;
  retryAfter?: number;
  /** Which field is wrong, for the form to point at. */
  field?: string;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(readonly code: ApiErrorCode, message: string, readonly options: ErrorOptions = {}) {
    super(message);
    this.status = STATUS[code];
  }
  body() {
    const { retryable, retryAfter, field } = this.options;
    return {
      error: {
        code: this.code,
        message: this.message,
        retryable: retryable ?? ['rate_limited', 'upstream', 'unavailable', 'internal'].includes(this.code),
        ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}),
        ...(field ? { field } : {}),
      },
    };
  }
}

export const invalid = (message: string, field?: string) => new ApiError('validation', message, { field });
export const notFound = (what = 'That') => new ApiError('not_found', `${what} was not found.`);
export const forbidden = (message = 'You do not have access to that.') => new ApiError('forbidden', message);
export const conflict = (message: string) => new ApiError('conflict', message);
export const tooMany = (seconds: number, message = 'Too many requests. Wait a moment and try again.') =>
  new ApiError('rate_limited', message, { retryAfter: Math.max(1, Math.ceil(seconds)) });
