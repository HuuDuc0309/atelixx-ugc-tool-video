// Toast: short success/error notice, auto-dismisses. Provider + hook (contracts/13 §5).
'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'success' | 'error' | 'info';

export type ToastData = { id: number; tone: ToastTone; text: string };

export type ToastApi = {
  show(text: string, tone?: ToastTone): void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

const AUTO_DISMISS_MS = 3500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const nextId = useRef(1);

  const show = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = nextId.current++;
    setToasts((prev) => [...prev.slice(-2), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, AUTO_DISMISS_MS);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bar-h)+var(--safe-bottom)+0.75rem)] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-card border bg-surface p-3.5 text-body shadow-pop animate-toast-in',
              toast.tone === 'success' && 'border-success/30 bg-surface text-text',
              toast.tone === 'error' && 'border-danger/40 bg-surface text-text',
              toast.tone === 'info' && 'border-border bg-surface text-text',
            )}
          >
            {toast.tone === 'success' && (
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            )}
            {toast.tone === 'error' && (
              <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
            )}
            {toast.tone === 'info' && <Info className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />}
            <p className="min-w-0 flex-1">{toast.text}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Đã hiểu"
              className="relative flex size-6 shrink-0 items-center justify-center rounded-full text-muted transition hover:text-text before:absolute before:-inset-2.5 before:content-['']"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
