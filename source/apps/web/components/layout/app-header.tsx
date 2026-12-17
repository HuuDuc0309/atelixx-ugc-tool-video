// App header: tool name (left), Admin link + friendly credit (right). Minimal (contracts/13).
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Ticket } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCredit } from '@/lib/format';
import { cn } from '@/lib/cn';

export function AppHeader() {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith('/admin');
  const [credit, setCredit] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getCredit()
      .then((res) => {
        if (active) setCredit(res.balance);
      })
      .catch(() => {
        if (active) setCredit(null); // hide the chip quietly when credit is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-app items-center justify-between px-4">
        <Link href="/" className="text-body font-extrabold tracking-tight text-text">
          Video&nbsp;<span className="text-primary">Grow</span>
        </Link>

        <div className="flex items-center gap-2">
          {credit !== null && (
            <span className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-small text-muted">
              <Ticket className="size-4 text-primary" aria-hidden />
              {formatCredit(credit)}
            </span>
          )}
          <Link
            href="/admin"
            aria-current={isAdmin ? 'page' : undefined}
            className={cn(
              'flex min-h-9 items-center rounded-full px-3 text-small font-medium transition',
              isAdmin ? 'bg-primary-soft text-primary' : 'text-muted hover:text-text',
            )}
          >
            Quản trị
          </Link>
        </div>
      </div>
    </header>
  );
}
