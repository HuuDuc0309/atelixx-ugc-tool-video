// ExampleImage (T-936): the template's "what to upload" picture next to an upload slot. A small
// thumbnail labelled "Ví dụ" (no tick, no remove button, set apart by a divider, so it never reads as
// an already uploaded photo); tapping it opens a full-screen view that sits above the template modal.
'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ZoomIn } from 'lucide-react';

function Lightbox({ url, label, onClose }: { url: string; label: string; onClose(): void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    closeRef.current?.focus();
    // Capture on window: runs before the template modal's `document` listener, which must not react
    // to Esc / arrows / Tab while this layer is on top of it.
    function onKeyDown(event: KeyboardEvent) {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
      } else if (event.key === 'Tab') {
        event.preventDefault(); // the close button is the only control
        closeRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Portal: the modal clips (`overflow-hidden`) and transforms its content, and the form's
  // `<fieldset disabled>` must not reach the close button.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ảnh ví dụ: ${label}`}
      className="fixed inset-0 z-[55] flex animate-fade-in flex-col items-center justify-center gap-3 bg-bg/95 px-4 pb-[max(1rem,var(--safe-bottom))] pt-[calc(var(--safe-top)+4.25rem)]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Đóng ảnh ví dụ"
        className="absolute right-3 top-[calc(var(--safe-top)+0.75rem)] flex size-11 items-center justify-center rounded-full border border-border bg-surface-2 text-text transition hover:bg-border active:scale-95"
      >
        <X className="size-6" aria-hidden />
      </button>
      <img
        src={url}
        alt={`Ảnh ví dụ: ${label}`}
        className="max-h-[calc(100dvh-9rem-var(--safe-top)-var(--safe-bottom))] min-h-0 max-w-full rounded-field object-contain"
      />
      <p className="max-w-full shrink-0 truncate text-body text-muted">Ví dụ: {label}</p>
    </div>,
    document.body,
  );
}

export function ExampleImage({ url, label }: { url: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);

  // A picture that does not load is simply not offered.
  if (failedUrl === url) return null;

  return (
    <div className="shrink-0 border-l border-border pl-3">
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Xem ảnh ví dụ: ${label}`}
        className="flex flex-col items-center gap-1 rounded-field text-muted transition hover:text-text active:scale-[0.97]"
      >
        <span className="relative block size-16 overflow-hidden rounded-field border border-border bg-surface-2">
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="size-full object-cover"
            onError={() => setFailedUrl(url)}
          />
          <span
            aria-hidden
            className="absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full bg-bg/80 text-text"
          >
            <ZoomIn className="size-3" />
          </span>
        </span>
        <span className="text-small">Ví dụ</span>
      </button>
      {open && (
        <Lightbox
          url={url}
          label={label}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
        />
      )}
    </div>
  );
}
