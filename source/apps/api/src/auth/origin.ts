// CSRF defence for state-changing requests (T-933). Chosen approach: SameSite=Lax session cookies PLUS an
// Origin allow-list on every unsafe request to `/api/*` (no per-request token: nothing for the SPA to
// store, and the cookie never travels on cross-site POSTs anyway). Browsers always send `Origin` on a
// cross-origin POST/PUT/PATCH/DELETE, so a forged form on another site is refused with 403.
//   - `Origin` present  → must be in the allow-list (`Origin: null` is refused too);
//   - else `Referer`     → its origin must be in the allow-list;
//   - else               → refused when `Sec-Fetch-Site: cross-site`, otherwise allowed (curl/server-to-server
//                          callers carry no browser cookies, so there is nothing to forge).
import { AppError } from '@ugc/core';
import type { onRequestHookHandler } from 'fastify';
import { originOf } from './settings.js';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createOriginGuard(allowedOrigins: readonly string[]): onRequestHookHandler {
  const allowed = new Set(allowedOrigins);
  return async (req) => {
    if (!UNSAFE.has(req.method)) return;
    // `/internal/*` is service-token only and never called by a browser; `/health` is GET.
    if (!req.url.startsWith('/api/')) return;
    const origin = req.headers.origin;
    const reject = (): never => {
      throw new AppError('FORBIDDEN', 'Yêu cầu không hợp lệ.');
    };
    if (typeof origin === 'string') {
      if (!allowed.has(origin.replace(/\/+$/, ''))) reject();
      return;
    }
    const referer = req.headers.referer;
    if (typeof referer === 'string') {
      const refOrigin = originOf(referer);
      if (!refOrigin || !allowed.has(refOrigin)) reject();
      return;
    }
    if (req.headers['sec-fetch-site'] === 'cross-site') reject();
  };
}
