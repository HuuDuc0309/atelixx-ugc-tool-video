// Shared auth types (T-933).
import { DEFAULT_CREDIT_ACCOUNT_ID, type UserRole } from '@ugc/core';

/** Who is calling a customer/admin route. Built by the guards, read by handlers through `req.auth`. */
export type AuthPrincipal = {
  /** `users._id`; null only when AUTH_REQUIRED=false (no login: everything is the legacy owner). */
  userId: string | null;
  email: string;
  name: string;
  picture: string | null;
  /** Re-computed from ADMIN_EMAILS on every request, never read from the session. */
  role: UserRole;
  /** The wallet this person pays from. */
  creditAccountId: string;
};

/** Principal used when AUTH_REQUIRED=false (internal tests only). */
export const LOCAL_PRINCIPAL: AuthPrincipal = {
  userId: null,
  email: 'local@localhost',
  name: 'Local',
  picture: null,
  role: 'admin',
  creditAccountId: DEFAULT_CREDIT_ACCOUNT_ID,
};

/** What the customer project service needs to scope data: `null` = unrestricted (no login / admin internals). */
export type ProjectOwner = { userId: string; creditAccountId: string } | null;

export function ownerOf(principal: AuthPrincipal | undefined): ProjectOwner {
  if (!principal || principal.userId === null) return null;
  return { userId: principal.userId, creditAccountId: principal.creditAccountId };
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the `requireUser` / `requireAdmin` guards (T-933). */
    auth?: AuthPrincipal;
  }
}
