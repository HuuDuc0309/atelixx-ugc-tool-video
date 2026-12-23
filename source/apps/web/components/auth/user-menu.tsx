// Small signed-in chip + "Đăng xuất" (T-933). Lives at the bottom of the rail. No email, no technical info.
'use client';

import { useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { cn } from '@/lib/cn';

export function UserMenu({ className }: { className?: string }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // pointerdown covers mouse, pen and touch.
    const onDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const initial = (user.name.trim()[0] ?? '?').toUpperCase();

  return (
    <div ref={rootRef} className={cn('relative flex items-center justify-center', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Tài khoản ${user.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex size-11 items-center justify-center overflow-hidden rounded-full border border-border bg-surface-2 text-body font-bold text-text transition hover:border-primary/50 active:scale-95 aria-expanded:border-primary"
      >
        {user.picture ? (
          <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
        ) : (
          initial
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute bottom-full right-0 z-50 mb-3 w-[min(14rem,calc(100vw-2rem))] animate-pop-in rounded-card border border-border bg-surface p-2 shadow-pop md:bottom-0 md:left-full md:right-auto md:mb-0 md:ml-3"
        >
          <p className="truncate px-3 py-2 text-small font-medium text-muted">{user.name}</p>
          <button
            type="button"
            role="menuitem"
            onClick={() => void logout()}
            className="flex min-h-11 w-full items-center gap-2 rounded-field px-3 text-body text-text transition hover:bg-surface-2 active:bg-border/60"
          >
            <LogOut className="size-5" strokeWidth={1.75} aria-hidden />
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}
