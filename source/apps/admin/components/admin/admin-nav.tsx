'use client';

// Top nav for the admin app (contracts/13 §6: denser than the customer screens, same tokens).
// Agent / Generations / Credit pages belong to T-044 — the links are ready here.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const ITEMS = [
  { href: '/templates', label: 'Mẫu video' },
  { href: '/files', label: 'File agent' },
  { href: '/agent', label: 'Agent' },
  { href: '/debug', label: 'Chạy thử' },
  { href: '/generations', label: 'Lượt tạo video' },
  { href: '/credit', label: 'Credit' },
] as const;

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Quản trị" className="flex flex-wrap gap-1 overflow-x-auto">
      {ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center rounded-full px-4 text-body font-medium transition',
              active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
