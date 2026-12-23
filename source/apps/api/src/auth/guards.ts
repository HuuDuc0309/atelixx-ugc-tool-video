// Route guards (T-933). `requireUser` protects the customer routes, `requireAdmin` the admin routes.
// They run as `onRequest` hooks (before the body is parsed), set `req.auth`, and are no-ops that act as a
// local admin only when AUTH_REQUIRED=false (the settings say so; the config schema forbids that in production).
import { AppError, type AuthApp } from '@ugc/core';
import type { onRequestHookHandler } from 'fastify';
import type { AuthService } from './service.js';
import { LOCAL_PRINCIPAL, type AuthPrincipal } from './types.js';

export const LOGIN_REQUIRED_MESSAGE = 'Vui lòng đăng nhập để tiếp tục.';

export type AuthGuards = {
  requireUser: onRequestHookHandler;
  requireAdmin: onRequestHookHandler;
};

/** `auth` is optional only so partial test contexts (AUTH_REQUIRED=false) can omit it. */
export function createAuthGuards(auth: AuthService | undefined, authRequired: boolean): AuthGuards {
  async function principalFor(app: AuthApp, cookie: string | undefined): Promise<AuthPrincipal> {
    if (!authRequired) return LOCAL_PRINCIPAL;
    const principal = auth ? await auth.authenticate(app, cookie) : null;
    if (!principal) throw new AppError('UNAUTHORIZED', LOGIN_REQUIRED_MESSAGE);
    return principal;
  }

  return {
    async requireUser(req) {
      req.auth = await principalFor('web', req.headers.cookie);
    },
    async requireAdmin(req) {
      const principal = await principalFor('admin', req.headers.cookie);
      // The cookie only proves WHO; whether that person is (still) an admin is decided now, from ADMIN_EMAILS.
      if (principal.role !== 'admin') throw new AppError('FORBIDDEN', 'Bạn không có quyền vào trang quản trị.');
      req.auth = principal;
    },
  };
}
