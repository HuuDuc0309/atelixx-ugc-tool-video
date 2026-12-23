// Resolve the sign-in settings from the parsed api config (T-933). Nothing here reads process.env.
import { parseAdminEmails, type AuthApp } from '@ugc/core';
import type { Logger } from '@ugc/shared';
import { randomToken } from './crypto.js';
import type { ApiConfig } from '../config.js';

export type AuthSettings = {
  /** false = AUTH_REQUIRED=false: no login, guards let everything through. */
  required: boolean;
  sessionSecret: string;
  sessionTtlMs: number;
  newUserCredit: number;
  adminEmails: string[];
  cookieSecure: boolean;
  /** Base URL (no trailing slash) each front-end is reachable at; login redirects land here. */
  frontendUrl: Record<AuthApp, string>;
};

export const DEFAULT_ADMIN_FRONTEND_URL = 'http://localhost:3001';
const DAY_MS = 86_400_000;

type SettingsConfig = Pick<
  ApiConfig,
  | 'NODE_ENV'
  | 'WEB_ORIGIN'
  | 'ADMIN_ORIGIN'
  | 'FRONTEND_URL'
  | 'ADMIN_FRONTEND_URL'
  | 'SESSION_SECRET'
  | 'SESSION_TTL_DAYS'
  | 'NEW_USER_CREDIT'
  | 'ADMIN_EMAILS'
  | 'COOKIE_SECURE'
  | 'AUTH_REQUIRED'
>;

const trimSlash = (url: string): string => url.trim().replace(/\/+$/, '');

/**
 * `AUTH_REQUIRED` defaults to true when the key is absent (partial configs in tests). `SESSION_SECRET`:
 * required in production (the config schema already refuses to boot without it); in development a random
 * one is generated for this process, with a warning — sessions then do not survive a restart.
 */
export function resolveAuthSettings(config: Partial<SettingsConfig>, logger: Pick<Logger, 'warn'>): AuthSettings {
  let sessionSecret = config.SESSION_SECRET;
  if (!sessionSecret) {
    sessionSecret = randomToken(48);
    logger.warn(
      {},
      'SESSION_SECRET is not set: using a random secret for this run only; every login is lost on restart. Set SESSION_SECRET (>= 32 chars) in env/api.env.',
    );
  }
  const cookieSecure = config.COOKIE_SECURE ?? false;
  if (config.NODE_ENV === 'production' && !cookieSecure) {
    logger.warn({}, 'COOKIE_SECURE is false in production: session cookies are sent without the Secure flag. Set COOKIE_SECURE=true behind HTTPS.');
  }
  const required = config.AUTH_REQUIRED !== false;
  if (!required) {
    logger.warn({}, 'AUTH_REQUIRED=false: login is DISABLED, every request is treated as an admin. For internal testing only.');
  }
  return {
    required,
    sessionSecret,
    sessionTtlMs: (config.SESSION_TTL_DAYS ?? 14) * DAY_MS,
    newUserCredit: config.NEW_USER_CREDIT ?? 5000,
    adminEmails: config.ADMIN_EMAILS ?? parseAdminEmails(undefined),
    cookieSecure,
    frontendUrl: {
      web: trimSlash(config.FRONTEND_URL ?? config.WEB_ORIGIN ?? 'http://localhost:3000'),
      admin: trimSlash(config.ADMIN_FRONTEND_URL ?? config.ADMIN_ORIGIN ?? DEFAULT_ADMIN_FRONTEND_URL),
    },
  };
}

/** `scheme://host[:port]` of a configured URL (CORS / Origin allow-list entries). */
export function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
