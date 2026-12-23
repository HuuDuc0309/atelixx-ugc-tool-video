// AdminShell (T-933): /login is bare; every other page needs an admin session. Anonymous → /login; a session
// whose address is not (or no longer) an admin → a "không có quyền" page with a logout button.
'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { AdminNav } from '@/components/admin/admin-nav';
import { useAuth } from '@/components/auth/auth-provider';
import { UserChip } from '@/components/auth/user-chip';
import { Button } from '@/components/ui/button';

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">{children}</div>;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const { status, refresh, logout } = useAuth();
  const onLogin = pathname === '/login' || pathname.startsWith('/login/');

  useEffect(() => {
    if (status === 'anonymous' && !onLogin) {
      const back = typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}`;
      router.replace(`/login?returnTo=${encodeURIComponent(back)}`);
    }
    if (status === 'authenticated' && onLogin) router.replace('/');
  }, [status, onLogin, router]);

  if (onLogin && status !== 'authenticated' && status !== 'forbidden') return <>{children}</>;

  if (status === 'forbidden') {
    return (
      <Centered>
        <p className="text-card-title font-bold text-text">Tài khoản này không có quyền vào trang quản trị.</p>
        <Button variant="primary" onClick={() => void logout()}>
          Đăng xuất
        </Button>
      </Centered>
    );
  }

  if (status === 'error') {
    return (
      <Centered>
        <p className="text-body text-muted">Không kết nối được. Vui lòng thử lại.</p>
        <Button variant="primary" onClick={() => void refresh()}>
          Thử lại
        </Button>
      </Centered>
    );
  }

  if (status !== 'authenticated') {
    return (
      <Centered>
        <Loader2 className="size-8 animate-spin text-primary" aria-label="Đang tải" />
      </Centered>
    );
  }

  return (
    <main className="mx-auto w-full max-w-app space-y-6 px-4 pb-16 pt-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-small font-semibold uppercase tracking-wide text-muted">Quản trị</p>
        <AdminNav />
        <UserChip />
      </header>
      {children}
    </main>
  );
}
