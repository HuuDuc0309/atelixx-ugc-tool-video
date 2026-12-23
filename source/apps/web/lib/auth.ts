// Sign-in client (T-933, contracts/04 "Đăng nhập"). The session lives in an httpOnly cookie set by the api,
// so JS never sees a token: it only asks `/api/auth/me` who is signed in and navigates to the api to log in.
import { AuthApiPaths, AuthMeResSchema, safeReturnTo, type AuthMeRes } from '@ugc/core';
import { API_URL } from './env';

/** Fired by the api client when any request answers 401 (session expired / logged out elsewhere). */
export const UNAUTHORIZED_EVENT = 'ugc:unauthorized';

export type MeResult = { status: 'ok'; me: AuthMeRes } | { status: 'anonymous' } | { status: 'error' };

/** `GET /api/auth/me?app=web`: 200 → signed in, 401 → anonymous, anything else → error (try again). */
export async function fetchMe(baseUrl: string = API_URL, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<MeResult> {
  try {
    const res = await fetchImpl(`${baseUrl}${AuthApiPaths.me}?app=web`, {
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 401) return { status: 'anonymous' };
    if (!res.ok) return { status: 'error' };
    const parsed = AuthMeResSchema.safeParse(await res.json().catch(() => undefined));
    return parsed.success ? { status: 'ok', me: parsed.data } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

/** `POST /api/auth/logout?app=web`: always resolves; the cookie is cleared by the api. */
export async function postLogout(baseUrl: string = API_URL, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<void> {
  try {
    await fetchImpl(`${baseUrl}${AuthApiPaths.logout}?app=web`, { method: 'POST', credentials: 'include' });
  } catch {
    // Offline: the next /me decides.
  }
}

/** Where the "Đăng nhập bằng Google" button goes: the api starts the OAuth flow and returns to `returnTo`. */
export function googleLoginUrl(returnTo: string, baseUrl: string = API_URL): string {
  const qs = new URLSearchParams({ app: 'web', returnTo: safeReturnTo(returnTo) });
  return `${baseUrl}${AuthApiPaths.google}?${qs.toString()}`;
}
