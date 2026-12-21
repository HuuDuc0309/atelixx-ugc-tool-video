'use client';

// Small "copy to clipboard" button used all over the debug console.
import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';

export type CopyButtonProps = {
  /** Text to copy (or a getter, for big logs built on click). */
  text: string | (() => string);
  label?: string;
  className?: string;
};

export function CopyButton({ text, label, className }: CopyButtonProps) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    const value = typeof text === 'function' ? text() : text;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard API blocked (http / permissions): fall back to a hidden textarea.
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        // nothing else to try
      }
      area.remove();
    }
    setDone(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={label ?? 'Sao chép'}
      title={label ?? 'Sao chép'}
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-small text-muted transition hover:bg-surface-2 hover:text-text',
        className,
      )}
    >
      {done ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {label && <span>{done ? 'Đã chép' : label}</span>}
    </button>
  );
}
