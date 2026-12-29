/** The shape of every error the server sends. */

export type ApiErrorCode =
  | 'validation'
  | 'unauthorized'
  /** The password was right; the code from the authenticator app is still needed. */
  | 'mfa_required'
  /** An administrator who has not set up an authenticator app yet. */
  | 'mfa_setup_required'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'payload_too_large'
  | 'rate_limited'
  | 'unavailable'
  | 'upstream'
  | 'internal'
  /** Not a member, suspended, or outside the course dates. */
  | 'no_access'
  | 'consent_required'
  | 'device_required'
  /** The day's or the course's sessions are used up. */
  | 'quota';

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  /** The form field that is wrong, when there is one. */
  field?: string;
}
