// Template modal (contracts/13 §2): sample video on the left, what the customer must enter on
// the right (all configured by Admin in the template). "Tạo video" creates the project, uploads
// the images + submits, then goes to /project/[id]. The project is created lazily on submit and
// reused on retry, so opening / browsing templates never creates drafts.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { PublicTemplateDto } from '@ugc/core';
import { ProjectForm } from '@/components/project/project-form';
import { emptyProjectInput, sanitizeInput, type ProjectInput } from '@/components/project/project-input';
import { PreviewPlayer } from '@/components/ui/preview-player';
import { api, mediaUrl } from '@/lib/api';
import { errorMessage, isApiError } from '@/lib/api-error';
import { usePickedImageUrls } from '@/lib/use-picked-image-urls';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Form + submit flow of one template. Remounted (key = slug) when the customer switches template. */
function ModalBody({
  template,
  onBusyChange,
}: {
  template: PublicTemplateDto;
  onBusyChange(busy: boolean): void;
}) {
  const router = useRouter();
  const imageUrl = usePickedImageUrls();
  const [input, setInput] = useState<ProjectInput>(emptyProjectInput);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A project created by a failed attempt is reused by the retry (no duplicate drafts).
  const projectId = useRef<string | null>(null);
  // Synchronous lock: a double click must not create two projects.
  const locked = useRef(false);

  const setBusyState = useCallback(
    (value: boolean) => {
      setBusy(value);
      onBusyChange(value);
    },
    [onBusyChange],
  );

  async function submit() {
    if (locked.current) return;
    locked.current = true;
    setBusyState(true);
    setError(null);
    const clean = sanitizeInput(input, template);
    try {
      if (!projectId.current) {
        projectId.current = (await api.createProject(template.slug)).project.id;
      }
      const id = projectId.current;
      try {
        await api.submitProject(id, {
          inputValues: clean.inputValues,
          note: clean.note,
          images: clean.images.flatMap((image) =>
            image.file ? [{ slot: image.slot, file: image.file }] : [],
          ),
        });
      } catch (err) {
        // 409: this project was already submitted (double submit / other tab) → just show it.
        if (isApiError(err) && err.code === 'PROJECT_LOCKED') {
          router.push(`/project/${encodeURIComponent(id)}`);
          return;
        }
        throw err;
      }
      // Stay busy until the project screen replaces this page.
      router.push(`/project/${encodeURIComponent(id)}`);
    } catch (err) {
      locked.current = false;
      setBusyState(false);
      setError(errorMessage(err));
    }
  }

  return (
    <ProjectForm
      template={template}
      input={input}
      onChange={setInput}
      onSubmit={() => void submit()}
      busy={busy}
      error={error}
      imageUrl={imageUrl}
    />
  );
}

export type TemplateModalProps = {
  templates: PublicTemplateDto[];
  /** Slug of the template shown. */
  slug: string;
  onClose(): void;
  /** Switch to another template (previous / next). */
  onNavigate(slug: string): void;
};

export function TemplateModal({ templates, slug, onClose, onNavigate }: TemplateModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const index = templates.findIndex((t) => t.slug === slug);
  const template = templates[index];

  const step = useCallback(
    (delta: number) => {
      if (templates.length < 2 || index < 0) return;
      onNavigate(templates[(index + delta + templates.length) % templates.length]!.slug);
    },
    [index, onNavigate, templates],
  );

  // Esc closes, ← → switch template (not while typing), Tab stays inside the dialog.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!busy) onClose();
        return;
      }
      if (event.key === 'Tab') {
        const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === dialogRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (busy || isTyping(event.target)) return;
      if (event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'ArrowRight') step(1);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose, step]);

  // Lock page scroll, move focus into the dialog and give it back on close.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  if (!template) return null;
  const showArrows = templates.length > 1;
  const arrow =
    'hidden size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text transition hover:bg-border disabled:opacity-50 md:flex';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center gap-3 md:p-6">
      <div
        className="absolute inset-0 bg-black/75"
        aria-hidden
        onClick={() => {
          if (!busy) onClose();
        }}
      />

      {showArrows && (
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={busy}
          aria-label="Mẫu trước"
          className={`${arrow} relative`}
        >
          <ChevronLeft className="size-6" aria-hidden />
        </button>
      )}

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={template.name}
        tabIndex={-1}
        className="relative flex h-dvh w-full max-w-[960px] flex-col overflow-hidden border-border bg-surface outline-none md:h-[min(88dvh,760px)] md:flex-row md:rounded-card md:border"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Đóng"
          className="absolute right-3 top-3 z-20 flex size-11 items-center justify-center rounded-full bg-bg/70 text-text backdrop-blur transition hover:bg-bg disabled:opacity-50"
        >
          <X className="size-6" aria-hidden />
        </button>

        <div className="flex shrink-0 items-center justify-center p-4 md:p-6">
          <PreviewPlayer
            src={mediaUrl(template.previewUrl)}
            poster={mediaUrl(template.coverUrl)}
            className="h-[30dvh] w-auto md:h-[calc(min(88dvh,760px)-3rem)]"
          />
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-5 pt-4 md:pt-6">
          <h2 className="mb-5 shrink-0 pr-12 text-card-title font-bold text-text">{template.name}</h2>
          <ModalBody key={template.slug} template={template} onBusyChange={setBusy} />
        </div>
      </div>

      {showArrows && (
        <button
          type="button"
          onClick={() => step(1)}
          disabled={busy}
          aria-label="Mẫu sau"
          className={`${arrow} relative`}
        >
          <ChevronRight className="size-6" aria-hidden />
        </button>
      )}
    </div>
  );
}
