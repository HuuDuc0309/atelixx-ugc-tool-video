// Sign-in orchestration (T-933): OAuth state/PKCE → Google → verified profile → user + wallet → session cookie.
//
// Design:
// - Login CSRF / state: `GET /api/auth/google` puts {state, nonce, PKCE verifier, app, returnTo} in a SIGNED,
//   httpOnly, SameSite=Lax, 10-minute cookie bound to THIS browser; the callback must present the same
//   `state` in the query. A callback URL planted by an attacker therefore fails (no/other cookie).
// - Sessions: opaque 256-bit random token in an httpOnly cookie; the database keeps only HMAC(token), so a
//   leaked `sessions` collection cannot be replayed. Fixed lifetime (SESSION_TTL_DAYS), real logout deletes it.
// - Roles: admin = e-mail in ADMIN_EMAILS, decided before an admin session is created AND re-checked on
//   every request (`authenticate`), so removing an address takes effect immediately.
// - Errors: the browser only ever sees `?error=<code>`; the reason goes to the log (never tokens/codes/cookies).
import {
  OAUTH_COOKIE_NAME,
  OAUTH_COOKIE_TTL_SEC,
  SESSION_COOKIE_NAME,
  isAdminEmail,
  safeReturnTo,
  type AuthApp,
  type AuthLoginError,
  type AuthMeRes,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import type { Logger } from '@ugc/shared';
import { clearCookie, parseCookies, serializeCookie } from './cookies.js';
import { hmac, pkceChallenge, randomToken, safeEqual, signPayload, verifyPayload } from './crypto.js';
import { GoogleAuthError, type GoogleOAuth } from './google.js';
import type { AuthSettings } from './settings.js';
import type { AuthPrincipal } from './types.js';

export type AuthRepos = Pick<Repositories, 'users' | 'sessions' | 'credit'>;

export type AuthRedirect = { location: string; setCookies: string[] };

type OAuthCookie = {
  /** state */ s: string;
  /** nonce */ n: string;
  /** PKCE verifier */ v: string;
  /** app */ a: AuthApp;
  /** returnTo (already sanitized) */ r: string;
  /** issued-at, epoch seconds */ t: number;
};

export type AuthService = {
  readonly settings: AuthSettings;
  /** false when GOOGLE_* is not configured: login answers `?error=unavailable`. */
  readonly googleConfigured: boolean;
  sessionCookieName(app: AuthApp): string;
  beginLogin(input: { app: AuthApp; returnTo?: string | undefined }): AuthRedirect;
  /** `query` = the callback's raw query object; `cookieHeader` = the browser's `Cookie` header. */
  completeLogin(input: { query: Record<string, unknown>; cookieHeader: string | undefined }): Promise<AuthRedirect>;
  /** The principal behind the session cookie of `app`, or null (no/invalid/expired session). */
  authenticate(app: AuthApp, cookieHeader: string | undefined): Promise<AuthPrincipal | null>;
  /** Delete the session of `app` (if any) and return the Set-Cookie that clears it. */
  logout(app: AuthApp, cookieHeader: string | undefined): Promise<string[]>;
  /** `GET /api/auth/me` body. */
  describe(principal: AuthPrincipal): Promise<AuthMeRes>;
  /** The app a callback belongs to, read from its (verified) OAuth cookie; used to pick the error landing. */
  appOfCallback(cookieHeader: string | undefined): AuthApp;
  /** Landing URL of an error (`<frontend>/login?error=<code>`), e.g. for rate-limited requests. */
  errorRedirect(app: AuthApp, code: AuthLoginError): AuthRedirect;
};

export type AuthServiceDeps = {
  repos: AuthRepos;
  settings: AuthSettings;
  /** null = Google credentials not configured. */
  google: GoogleOAuth | null;
  logger: Pick<Logger, 'info' | 'warn' | 'error' | 'debug'>;
  now?: () => Date;
};

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const { repos, settings, google, logger } = deps;
  const now = deps.now ?? ((): Date => new Date());

  const sessionCookieName = (app: AuthApp): string =>
    `${settings.cookieSecure ? '__Host-' : ''}${SESSION_COOKIE_NAME[app]}`;
  const sessionId = (token: string): string => hmac(settings.sessionSecret, `session:${token}`);
  const oauthCookieOptions = { secure: settings.cookieSecure, path: '/api/auth' } as const;
  const clearOAuthCookie = (): string => clearCookie(OAUTH_COOKIE_NAME, oauthCookieOptions);

  function errorRedirect(app: AuthApp, code: AuthLoginError): AuthRedirect {
    return { location: `${settings.frontendUrl[app]}/login?error=${code}`, setCookies: [clearOAuthCookie()] };
  }

  function fail(app: AuthApp, code: AuthLoginError, reason: string, extra: Record<string, unknown> = {}): AuthRedirect {
    // Only a short reason is logged: no code, state, token, cookie or secret.
    logger.warn({ app, reason, ...extra }, 'google sign-in failed');
    return errorRedirect(app, code);
  }

  function readOAuthCookie(cookieHeader: string | undefined): OAuthCookie | null {
    const raw = parseCookies(cookieHeader)[OAUTH_COOKIE_NAME];
    const parsed = verifyPayload<OAuthCookie>(settings.sessionSecret, raw);
    if (!parsed) return null;
    const ok =
      typeof parsed.s === 'string' &&
      typeof parsed.n === 'string' &&
      typeof parsed.v === 'string' &&
      (parsed.a === 'web' || parsed.a === 'admin') &&
      typeof parsed.r === 'string' &&
      typeof parsed.t === 'number';
    if (!ok) return null;
    const ageSec = now().getTime() / 1000 - parsed.t;
    if (ageSec < -5 || ageSec > OAUTH_COOKIE_TTL_SEC) return null;
    return parsed;
  }

  function toPrincipal(user: { _id: string; email: string; name: string; picture: string | null; creditAccountId: string }): AuthPrincipal {
    return {
      userId: user._id,
      email: user.email,
      name: user.name,
      picture: user.picture,
      role: isAdminEmail(user.email, settings.adminEmails) ? 'admin' : 'user',
      creditAccountId: user.creditAccountId,
    };
  }

  return {
    settings,
    googleConfigured: google !== null,
    sessionCookieName,
    errorRedirect,

    beginLogin({ app, returnTo }) {
      if (!google) return fail(app, 'unavailable', 'google not configured');
      const state = randomToken();
      const nonce = randomToken();
      const verifier = randomToken(48);
      const payload: OAuthCookie = {
        s: state,
        n: nonce,
        v: verifier,
        a: app,
        r: safeReturnTo(returnTo),
        t: Math.floor(now().getTime() / 1000),
      };
      return {
        location: google.authUrl({ state, nonce, codeChallenge: pkceChallenge(verifier) }),
        setCookies: [
          serializeCookie(OAUTH_COOKIE_NAME, signPayload(settings.sessionSecret, payload), {
            ...oauthCookieOptions,
            maxAgeSec: OAUTH_COOKIE_TTL_SEC,
          }),
        ],
      };
    },

    appOfCallback(cookieHeader) {
      return readOAuthCookie(cookieHeader)?.a ?? 'web';
    },

    async completeLogin({ query, cookieHeader }) {
      const saved = readOAuthCookie(cookieHeader);
      const app: AuthApp = saved?.a ?? 'web';
      if (!google) return fail(app, 'unavailable', 'google not configured');
      if (!saved) return fail(app, 'failed', 'missing, forged or expired oauth cookie');

      const state = typeof query.state === 'string' ? query.state : '';
      if (state === '' || !safeEqual(state, saved.s)) return fail(app, 'failed', 'state mismatch');
      if (typeof query.error === 'string') {
        // The person pressed "cancel" on Google's screen (error=access_denied) — or Google refused.
        return query.error === 'access_denied'
          ? errorRedirect(app, 'denied')
          : fail(app, 'failed', 'google returned an error', { googleError: query.error.slice(0, 64) });
      }
      const code = typeof query.code === 'string' ? query.code : '';
      if (code === '' || code.length > 2048) return fail(app, 'failed', 'missing code');

      let profile: { sub: string; email: string; name: string; picture: string | null };
      try {
        const idToken = await google.exchangeCode(code, saved.v);
        profile = await google.verifyIdToken(idToken, saved.n);
      } catch (err) {
        return fail(app, 'failed', err instanceof GoogleAuthError ? err.message : 'unexpected error while verifying with Google');
      }

      // Admin app: the allow-list is checked BEFORE anything is created (no user, wallet or session).
      if (app === 'admin' && !isAdminEmail(profile.email, settings.adminEmails)) {
        logger.warn({ app }, 'admin sign-in refused: account is not in ADMIN_EMAILS');
        return errorRedirect('admin', 'forbidden');
      }

      try {
        const { user, created } = await repos.users.upsertFromGoogle({
          profile: { googleSub: profile.sub, email: profile.email, name: profile.name, picture: profile.picture },
          newUserCredit: settings.newUserCredit,
          now: now(),
        });
        const token = randomToken();
        await repos.sessions.create({ id: sessionId(token), userId: user._id, app, ttlMs: settings.sessionTtlMs, now: now() });
        logger.info({ app, userId: user._id, created }, 'sign-in ok');
        return {
          location: `${settings.frontendUrl[app]}${safeReturnTo(saved.r)}`,
          setCookies: [
            clearOAuthCookie(),
            serializeCookie(sessionCookieName(app), token, {
              secure: settings.cookieSecure,
              maxAgeSec: Math.floor(settings.sessionTtlMs / 1000),
            }),
          ],
        };
      } catch (err) {
        logger.error({ app, err }, 'sign-in failed while saving the account');
        return errorRedirect(app, 'failed');
      }
    },

    async authenticate(app, cookieHeader) {
      const token = parseCookies(cookieHeader)[sessionCookieName(app)];
      if (!token || token.length < 20 || token.length > 200) return null;
      const session = await repos.sessions.findValid(sessionId(token), app, now());
      if (!session) return null;
      const user = await repos.users.getById(session.userId);
      if (!user) return null;
      return toPrincipal(user);
    },

    async logout(app, cookieHeader) {
      const token = parseCookies(cookieHeader)[sessionCookieName(app)];
      if (token && token.length <= 200) await repos.sessions.delete(sessionId(token));
      return [clearCookie(sessionCookieName(app), { secure: settings.cookieSecure })];
    },

    async describe(principal) {
      let credit: AuthMeRes['credit'];
      try {
        credit = {
          accountId: principal.creditAccountId,
          balance: await repos.credit.getBalance(principal.creditAccountId),
        };
      } catch {
        credit = null;
      }
      return {
        user: {
          id: principal.userId ?? 'local',
          email: principal.email,
          name: principal.name,
          picture: principal.picture,
          role: principal.role,
        },
        credit,
      };
    },
  };
}
