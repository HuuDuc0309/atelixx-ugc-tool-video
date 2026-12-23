// App rail (contracts/13 §2): vertical navigation on the left (desktop) that turns into a bottom
// bar on mobile. Items: Mẫu · Video của tôi, plus the remaining credit. No admin link (separate
// service, T-909). Credit failures hide the chip quietly.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Clapperboard, LayoutGrid, Ticket, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { UserMenu } from '@/components/auth/user-menu';
import { cn } from '@/lib/cn';

const ITEMS: { href: string; label: string; icon: LucideIcon; match(path: string): boolean }[] = [
  { href: '/', label: 'Mẫu', icon: LayoutGrid, match: (path) => path === '/' },
  {
    href: '/videos',
    label: 'Video của tôi',
    icon: Clapperboard,
    match: (path) => path.startsWith('/videos') || path.startsWith('/project'),
  },
];

export function AppRail() {
  const pathname = usePathname() ?? '/';
  // T-933: the credit is the signed-in person's own wallet (from /api/auth/me).
  const { credit, refresh } = useAuth();
  // Re-read the wallet when the person moves between screens (a finished video spent some credit).
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    void refresh();
  }, [pathname, refresh]);

  const credits = credit === null ? null : Math.max(0, Math.floor(credit));

  return (
    <nav
      aria-label="Menu chính"
      // Phones: bottom bar (64px + home-indicator inset). md+: 80px rail on the left.
      className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(var(--bar-h)+var(--safe-bottom))] items-stretch justify-around gap-1 border-t border-border bg-bg/90 px-2 pb-[var(--safe-bottom)] backdrop-blur-lg md:inset-y-0 md:left-0 md:right-auto md:h-auto md:w-20 md:flex-col md:justify-start md:gap-2 md:border-r md:border-t-0 md:px-2 md:pb-4 md:pt-4"
    >
      <Link
        href="/"
        aria-label="Video Grow"
        className="hidden items-center justify-center rounded-field pb-3 text-small font-extrabold tracking-tight text-text md:flex"
      >
        Video<span className="text-primary">Grow</span>
      </Link>

      {ITEMS.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-field px-1 text-center text-[12px] font-medium leading-tight transition active:scale-[0.97] md:flex-none md:py-3',
              active ? 'bg-primary-soft text-primary-ink' : 'text-muted hover:bg-surface hover:text-text',
            )}
          >
            <Icon className="size-6 shrink-0" strokeWidth={active ? 2 : 1.75} aria-hidden />
            <span className="text-balance">{label}</span>
          </Link>
        );
      })}

      {credits !== null && (
        <div
          className="flex shrink-0 flex-col items-center justify-center px-2 text-center text-[12px] leading-tight text-muted md:mt-auto md:flex-none md:px-0 md:pb-2"
          aria-label={`Còn ${credits} lượt`}
        >
          {/* Phone: icon and number side by side; rail: stacked. */}
          <div className="flex items-center gap-1 md:flex-col md:gap-0.5">
            <Ticket className="size-4 text-primary md:size-5" strokeWidth={1.75} aria-hidden />
            <span className="text-body font-bold tabular-nums text-text">{credits}</span>
          </div>
          lượt
        </div>
      )}

      <UserMenu className="w-14 shrink-0 md:w-auto md:flex-none md:pb-1" />
    </nav>
  );
}
