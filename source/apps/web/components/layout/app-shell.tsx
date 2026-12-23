// AppShell (T-933): decides what the visitor sees. /login is bare; every other page needs a signed-in
// customer (anonymous → /login?returnTo=<where they were>); the rail + page frame only render once signed in.
'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { AppRail } from '@/components/layout/app-rail';
import { useAuth } from '@/components/auth/auth-provider';
import { Button } from '@/components/ui/button';

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">{children}</div>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const { status, refresh } = useAuth();
  const onLogin = pathname === '/login' || pathname.startsWith('/login/');

  useEffect(() => {
    if (status === 'anonymous' && !onLogin) {
      const back = typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}`;
      router.replace(`/login?returnTo=${encodeURIComponent(back)}`);
    }
    // Already signed in and sitting on /login (back button, bookmark): go home.
    if (status === 'authenticated' && onLogin) router.replace('/');
  }, [status, onLogin, router]);

  if (onLogin && status !== 'authenticated') return <>{children}</>;

  if (status === 'error') {
    return (
      <Centered>
        <p className="max-w-[32ch] text-pretty text-body text-muted">Không kết nối được. Vui lòng thử lại.</p>
        <Button variant="primary" onClick={() => void refresh()}>
          Thử lại
        </Button>
      </Centered>
    );
  }

  if (status !== 'authenticated') {
    return (
      <Centered>
        <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft">
          <Loader2 className="size-7 animate-spin text-primary" aria-label="Đang tải" />
        </span>
      </Centered>
    );
  }

  return (
    <>
      <AppRail />
      <main className="min-h-dvh pb-[calc(var(--bar-h)+var(--safe-bottom)+1.5rem)] pl-0 md:pb-10 md:pl-20">
        <div className="mx-auto w-full max-w-app px-4 pt-[calc(var(--safe-top)+1.25rem)] sm:px-6 md:px-8 md:pt-8">{children}</div>
      </main>
    </>
  );
}
