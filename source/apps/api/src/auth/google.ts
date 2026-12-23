// Google OAuth 2.0 / OpenID Connect client (T-933): authorization-code flow with PKCE (S256) + nonce.
// The id_token is verified with `jose` against Google's published JWKS (signature RS256, `iss`, `aud` =
// our client id, `exp`/`iat`, then `nonce` and `email_verified` here). Everything that touches the network
// is injectable so tests never call Google.
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { safeEqual } from './crypto.js';

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const GOOGLE_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const TOKEN_TIMEOUT_MS = 10_000;
const CLOCK_TOLERANCE_SEC = 30;

export type GoogleClaims = {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
};

/** Why a Google step failed; only this short code is logged (never tokens, codes or response bodies). */
export type GoogleFailure = 'token_exchange' | 'token_response' | 'id_token' | 'nonce' | 'email_not_verified';

export class GoogleAuthError extends Error {
  readonly reason: GoogleFailure;
  constructor(reason: GoogleFailure, detail?: string) {
    super(detail ? `${reason}: ${detail}` : reason);
    this.name = 'GoogleAuthError';
    this.reason = reason;
  }
}

export interface GoogleOAuth {
  authUrl(params: { state: string; nonce: string; codeChallenge: string }): string;
  /** Swap the authorization code (+ PKCE verifier) for Google's `id_token`. */
  exchangeCode(code: string, codeVerifier: string): Promise<string>;
  /** Verify signature + standard claims + nonce + email_verified. Throws GoogleAuthError. */
  verifyIdToken(idToken: string, expectedNonce: string): Promise<GoogleClaims>;
}

export type GoogleOAuthOptions = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  fetchImpl?: typeof fetch;
  /** Key resolver for the id_token signature. Default: Google's remote JWKS (cached by jose). */
  getKey?: JWTVerifyGetKey;
  now?: () => Date;
};

export function createGoogleOAuth(options: GoogleOAuthOptions): GoogleOAuth {
  const doFetch: typeof fetch = options.fetchImpl ?? ((...args) => fetch(...args));
  const getKey = options.getKey ?? createRemoteJWKSet(new URL(GOOGLE_JWKS_URI));

  return {
    authUrl({ state, nonce, codeChallenge }) {
      const url = new URL(GOOGLE_AUTH_ENDPOINT);
      url.search = new URLSearchParams({
        client_id: options.clientId,
        redirect_uri: options.callbackUrl,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).toString();
      return url.toString();
    },

    async exchangeCode(code, codeVerifier) {
      let res: Response;
      try {
        res = await doFetch(GOOGLE_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({
            code,
            client_id: options.clientId,
            client_secret: options.clientSecret,
            redirect_uri: options.callbackUrl,
            grant_type: 'authorization_code',
            code_verifier: codeVerifier,
          }).toString(),
          signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
        });
      } catch (err) {
        throw new GoogleAuthError('token_exchange', err instanceof Error ? err.name : 'network');
      }
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        body = undefined;
      }
      if (!res.ok) {
        const error = (body as { error?: unknown } | undefined)?.error;
        throw new GoogleAuthError('token_exchange', `${res.status} ${typeof error === 'string' ? error : ''}`.trim());
      }
      const idToken = (body as { id_token?: unknown } | undefined)?.id_token;
      if (typeof idToken !== 'string' || idToken === '') throw new GoogleAuthError('token_response', 'no id_token');
      return idToken;
    },

    async verifyIdToken(idToken, expectedNonce) {
      let payload: Record<string, unknown>;
      try {
        ({ payload } = await jwtVerify(idToken, getKey, {
          algorithms: ['RS256'],
          issuer: GOOGLE_ISSUERS,
          audience: options.clientId,
          clockTolerance: CLOCK_TOLERANCE_SEC,
          requiredClaims: ['exp', 'iat', 'sub'],
          ...(options.now ? { currentDate: options.now() } : {}),
        }));
      } catch (err) {
        throw new GoogleAuthError('id_token', err instanceof Error ? err.name : 'verify');
      }
      if (typeof payload.nonce !== 'string' || !safeEqual(payload.nonce, expectedNonce)) throw new GoogleAuthError('nonce');
      // Google sends a boolean; accept the string form some libraries produce, nothing else.
      if (payload.email_verified !== true && payload.email_verified !== 'true') throw new GoogleAuthError('email_not_verified');
      const { sub, email } = payload;
      if (typeof sub !== 'string' || sub === '' || typeof email !== 'string' || !email.includes('@')) {
        throw new GoogleAuthError('id_token', 'missing sub/email');
      }
      const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : email.split('@')[0]!;
      const picture =
        typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : null;
      return { sub, email, name: name.slice(0, 200), picture };
    },
  };
}
