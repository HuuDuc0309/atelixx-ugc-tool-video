// Admin sign-in client (T-933, contracts/05 "Đăng nhập"). Same idea as the customer app: the session is an
// httpOnly cookie (`ugc_admin_sid`, separate from the customer one) set by the api; only addresses listed in the
// api's ADMIN_EMAILS can get one. JS only asks `/api/auth/me?app=admin`.
import { AuthApiPaths, AuthMeResSchema, safeReturnTo, type AuthMeRes } from '@ugc/core';
import { API_URL } from './env';

/** Fired by the api client when any request answers 401 (session expired / logged out elsewhere). */
export const UNAUTHORIZED_EVENT = 'ugc:unauthorized';

export type MeResult = { status: 'ok'; me: AuthMeRes } | { status: 'anonymous' } | { status: 'error' };

export async function fetchMe(baseUrl: string = API_URL, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<MeResult> {
  try {
    const res = await fetchImpl(`${baseUrl}${AuthApiPaths.me}?app=admin`, {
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

export async function postLogout(baseUrl: string = API_URL, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<void> {
  try {
    await fetchImpl(`${baseUrl}${AuthApiPaths.logout}?app=admin`, { method: 'POST', credentials: 'include' });
  } catch {
    // Offline: the next /me decides.
  }
}

export function googleLoginUrl(returnTo: string, baseUrl: string = API_URL): string {
  const qs = new URLSearchParams({ app: 'admin', returnTo: safeReturnTo(returnTo) });
  return `${baseUrl}${AuthApiPaths.google}?${qs.toString()}`;
}
