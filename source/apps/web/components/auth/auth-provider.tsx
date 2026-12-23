// AuthProvider (T-933): who is signed in + their credit, for the whole customer app. One place to restyle
// the states; screens only call `useAuth()`.
'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AuthMeRes } from '@ugc/core';
import { UNAUTHORIZED_EVENT, fetchMe, postLogout } from '@/lib/auth';
import { USE_MOCK } from '@/lib/env';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'error';

export type AuthState = {
  status: AuthStatus;
  user: AuthMeRes['user'] | null;
  /** Remaining credit of this person's own wallet; null = unknown (the screens hide it). */
  credit: number | null;
  /** Re-read `/api/auth/me` (e.g. after a video was made, to update the credit). */
  refresh(): Promise<void>;
  logout(): Promise<void>;
};

const MOCK_ME: AuthMeRes = {
  user: { id: 'mock', email: 'demo@example.com', name: 'Khách demo', picture: null, role: 'user' },
  credit: { accountId: 'mock', balance: 5000 },
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(USE_MOCK ? 'authenticated' : 'loading');
  const [me, setMe] = useState<AuthMeRes | null>(USE_MOCK ? MOCK_ME : null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (USE_MOCK) return;
    const result = await fetchMe();
    if (!alive.current) return;
    if (result.status === 'ok') {
      setMe(result.me);
      setStatus('authenticated');
    } else if (result.status === 'anonymous') {
      setMe(null);
      setStatus('anonymous');
    } else {
      // Keep a signed-in screen as is on a hiccup; only the first load shows the error state.
      setStatus((current) => (current === 'authenticated' ? current : 'error'));
    }
  }, []);

  const logout = useCallback(async () => {
    await postLogout();
    if (!alive.current) return;
    setMe(null);
    setStatus('anonymous');
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    // Any api call that answers 401 means the session is gone.
    const onUnauthorized = () => {
      setMe(null);
      setStatus('anonymous');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      alive.current = false;
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({ status, user: me?.user ?? null, credit: me?.credit?.balance ?? null, refresh, logout }),
    [status, me, refresh, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
