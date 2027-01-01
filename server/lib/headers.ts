/** Security headers on every response. */

import type { Config } from '../config.js';

/**
 * The one script with a policy of its own: the thread that reads expressions
 * off a face (src/mood/expression.worker.ts). It can reach nothing but our own
 * files: not the library maker's server, and not our sockets.
 */
const READER = /[\\/]expression\.worker-[\w-]+\.js(?:\.(?:br|gz))?$/;
const READER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";
/** The policy of a file of the site that needs another one than the pages. */
export const ownPolicy = (path: string): string | null => (READER.test(path) ? READER_POLICY : null);

export function securityHeaders(cfg: Config): Record<string, string> {
  const ws = cfg.origins.map((o) => o.replace(/^http/, 'ws')).join(' ');
  // Everything the page uses is a file of ours. Nothing inline, nothing from elsewhere.
  const csp = [
    "default-src 'none'",
    // The interviewers' faces (src/avatar) are sorted from back to front by a small WebAssembly program. That word
    // allows WebAssembly and nothing else: no script written inline, and none made out of text. The drawing library
    // keeps that program and the parts of a face in memory of the page itself, which is what blob: stands for.
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    // Safari does not count the site's own WebSocket as 'self'.
    `connect-src 'self' blob: ${ws}`,
    "manifest-src 'self'",
    "frame-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return {
    'content-security-policy': csp,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    // Join links carry a code. Never pass the address on.
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    ...(cfg.publicUrl.startsWith('https://') ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}
