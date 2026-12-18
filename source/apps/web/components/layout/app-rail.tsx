// App rail (contracts/13 §2): vertical navigation on the left (desktop) that turns into a bottom
// bar on mobile. Items: Mẫu · Video của tôi, plus the remaining credit. No admin link (separate
// service, T-909). Credit failures hide the chip quietly.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Clapperboard, LayoutGrid, Ticket, type LucideIcon } from 'lucide-react';
import { api } from '@/lib/api';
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
  const [credit, setCredit] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getCredit()
      .then((res) => {
        if (active) setCredit(res.balance);
      })
      .catch(() => {
        if (active) setCredit(null);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <nav
      aria-label="Menu chính"
      className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-stretch justify-around border-t border-border bg-bg/95 backdrop-blur md:inset-y-0 md:left-0 md:right-auto md:h-auto md:w-20 md:flex-col md:justify-start md:gap-2 md:border-r md:border-t-0 md:px-2 md:py-4"
    >
      <Link
        href="/"
        aria-label="Video Grow"
        className="hidden items-center justify-center pb-3 text-small font-extrabold tracking-tight text-text md:flex"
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
              'flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-field px-1 text-center text-[12px] font-medium leading-tight transition md:flex-none md:py-3',
              active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-surface hover:text-text',
            )}
          >
            <Icon className="size-6" strokeWidth={1.75} aria-hidden />
            {label}
          </Link>
        );
      })}

      {credit !== null && (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-0.5 text-center text-[12px] leading-tight text-muted md:mt-auto md:flex-none md:pb-2"
          aria-label={`Còn ${Math.max(0, Math.floor(credit))} lượt`}
        >
          <Ticket className="size-5 text-primary" strokeWidth={1.75} aria-hidden />
          <span className="text-body font-bold text-text">{Math.max(0, Math.floor(credit))}</span>
          lượt
        </div>
      )}
    </nav>
  );
}
