// AuthProvider for the admin app (T-933): who is signed in. `forbidden` = a session exists but the person is
// (no longer) in the api's ADMIN_EMAILS.
'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AuthMeRes } from '@ugc/core';
import { UNAUTHORIZED_EVENT, fetchMe, postLogout } from '@/lib/auth';
import { USE_MOCK } from '@/lib/env';

export type AuthStatus = 'loading' | 'authenticated' | 'forbidden' | 'anonymous' | 'error';

export type AuthState = {
  status: AuthStatus;
  user: AuthMeRes['user'] | null;
  refresh(): Promise<void>;
  logout(): Promise<void>;
};

const MOCK_USER: AuthMeRes['user'] = { id: 'mock', email: 'admin@example.com', name: 'Admin demo', picture: null, role: 'admin' };

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(USE_MOCK ? 'authenticated' : 'loading');
  const [user, setUser] = useState<AuthMeRes['user'] | null>(USE_MOCK ? MOCK_USER : null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (USE_MOCK) return;
    const result = await fetchMe();
    if (!alive.current) return;
    if (result.status === 'ok') {
      setUser(result.me.user);
      setStatus(result.me.user.role === 'admin' ? 'authenticated' : 'forbidden');
    } else if (result.status === 'anonymous') {
      setUser(null);
      setStatus('anonymous');
    } else {
      setStatus((current) => (current === 'authenticated' ? current : 'error'));
    }
  }, []);

  const logout = useCallback(async () => {
    await postLogout();
    if (!alive.current) return;
    setUser(null);
    setStatus('anonymous');
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const onUnauthorized = () => {
      setUser(null);
      setStatus('anonymous');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      alive.current = false;
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [refresh]);

  const value = useMemo<AuthState>(() => ({ status, user, refresh, logout }), [status, user, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
