// Google sign-in (T-933, contracts/04 + 05 "Đăng nhập"): DTOs, constants and the pure helpers shared by
// api, web and admin. Pure: no I/O, no env.
import { z } from 'zod';

/** The two front-ends. Each has its own session cookie and its own landing URL. */
export const AuthApp = ['web', 'admin'] as const;
export type AuthApp = (typeof AuthApp)[number];
export const AuthAppSchema = z.enum(AuthApp);

export const UserRole = ['user', 'admin'] as const;
export type UserRole = (typeof UserRole)[number];
export const UserRoleSchema = z.enum(UserRole);

export const AuthApiPaths = {
  google: '/api/auth/google',
  googleCallback: '/api/auth/google/callback',
  me: '/api/auth/me',
  logout: '/api/auth/logout',
} as const;

/** Session cookie names (httpOnly, set by the api). `__Host-` prefix is added when COOKIE_SECURE is on. */
export const SESSION_COOKIE_NAME: Readonly<Record<AuthApp, string>> = {
  web: 'ugc_sid',
  admin: 'ugc_admin_sid',
};
/** Short-lived cookie carrying the signed OAuth state/nonce/PKCE verifier between redirect and callback. */
export const OAUTH_COOKIE_NAME = 'ugc_oauth';
export const OAUTH_COOKIE_TTL_SEC = 600;

export const DEFAULT_SESSION_TTL_DAYS = 14;
/** Credit given to a brand-new account (~3 videos at CREDIT_PER_USD=1000). */
export const DEFAULT_NEW_USER_CREDIT = 5000;
/** Credit account id of a user: `user:<users._id>`. */
export function userCreditAccountId(userId: string): string {
  return `user:${userId}`;
}

/** Codes the api puts in `<frontend>/login?error=<code>`; the front-ends map them to Vietnamese text. */
export const AuthLoginError = [
  'denied', // the person cancelled on Google's screen
  'failed', // anything else that went wrong (state/code/token/verification), details only in the api log
  'forbidden', // admin app: Google account is not in ADMIN_EMAILS
  'unavailable', // Google sign-in is not configured on this server
  'busy', // rate limited
] as const;
export type AuthLoginError = (typeof AuthLoginError)[number];

/** Customer-facing text for each `?error=` code (never more detail than this). */
export const AUTH_LOGIN_ERROR_MESSAGES: Readonly<Record<AuthLoginError, string>> = {
  denied: 'Bạn chưa đăng nhập. Hãy thử lại.',
  failed: 'Không đăng nhập được, vui lòng thử lại.',
  forbidden: 'Tài khoản này không có quyền vào trang quản trị.',
  unavailable: 'Chưa đăng nhập được lúc này, vui lòng thử lại sau.',
  busy: 'Bạn thử lại sau ít phút nhé.',
};

/** Text for a `?error=` value from the URL; unknown/garbage values fall back to the generic message. */
export function authLoginErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  return (AuthLoginError as readonly string[]).includes(code)
    ? AUTH_LOGIN_ERROR_MESSAGES[code as AuthLoginError]
    : AUTH_LOGIN_ERROR_MESSAGES.failed;
}

// --- DTOs -------------------------------------------------------------------------------

export const AuthUserDtoSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
  role: UserRoleSchema,
});
export type AuthUserDto = z.infer<typeof AuthUserDtoSchema>;

// GET /api/auth/me?app=web|admin  → 200 or 401
export const AuthMeResSchema = z.object({
  user: AuthUserDtoSchema,
  /** The signed-in person's own wallet; null when it cannot be read (the screens just hide it). */
  credit: z.object({ accountId: z.string(), balance: z.number() }).nullable(),
});
export type AuthMeRes = z.infer<typeof AuthMeResSchema>;

// GET /api/auth/google?app=web|admin&returnTo=/path
export const AuthGoogleQuerySchema = z.object({
  app: AuthAppSchema.default('web'),
  returnTo: z.string().max(1024).optional(),
});
export type AuthGoogleQuery = z.infer<typeof AuthGoogleQuerySchema>;

// POST /api/auth/logout?app=web|admin
export const AuthLogoutResSchema = z.object({ ok: z.literal(true) });
export type AuthLogoutRes = z.infer<typeof AuthLogoutResSchema>;

// --- helpers ----------------------------------------------------------------------------

const MAX_RETURN_TO = 512;

/**
 * Only an in-site path survives (open-redirect guard): starts with a single `/`, no scheme, no `//`, no
 * backslash, no control characters/whitespace, no `..` segment. Anything else → `/`.
 */
export function safeReturnTo(raw: string | null | undefined): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_RETURN_TO) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/';
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u0020\u007f]/.test(raw)) return '/';
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return '/';
  }
  // Encoded tricks: `/%2F/evil.com`, `/%5Cevil.com`, `/%2e%2e/`.
  // eslint-disable-next-line no-control-regex
  if (decoded.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(decoded)) return '/';
  if (decoded.split(/[/?#]/).some((segment) => segment === '..')) return '/';
  return raw;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** `ADMIN_EMAILS` (comma/semicolon/space separated) → unique lower-cased addresses. */
export function parseAdminEmails(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const list = raw
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter((item) => item !== '');
  return [...new Set(list)];
}

/** Case-insensitive exact match against the allow-list (no wildcards, no domain matching). */
export function isAdminEmail(email: string, adminEmails: readonly string[]): boolean {
  const wanted = normalizeEmail(email);
  return wanted !== '' && adminEmails.some((item) => normalizeEmail(item) === wanted);
}
