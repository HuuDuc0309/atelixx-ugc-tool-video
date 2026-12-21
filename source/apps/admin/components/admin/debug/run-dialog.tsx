'use client';

// Dialog of one template on the debug screen (T-913): sample video on the left, the SAME inputs
// the customer fills on the right (image slots with upload, text fields, note) + the admin-only
// "Stub gen video" toggle and the "Chạy thử" button. Rules = `validateSubmission`; a required
// slot without an upload is fine only when the template folder has a sample image (api fallback).
import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  ALLOWED_IMAGE_MIME,
  MAX_IMAGE_BYTES,
  MAX_NOTE_CHARS,
  type SubmissionIssue,
  type Template,
} from '@ugc/core';
import { adminFileUrl } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { AdminCheckbox } from '@/components/admin/admin-controls';
import { ImageSlot } from './image-slot';
import { debugIssues, sampleImagePath, sanitizeDebugInput, slotIssue, type DebugInput, type PickedImage } from './debug-input';
import { templateCoverUrl, templatePreviewUrl } from './template-picker';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
const MAX_IMAGE_MB = Math.round(MAX_IMAGE_BYTES / (1024 * 1024));

export type RunDialogProps = {
  template: Template;
  input: DebugInput;
  onChange(input: DebugInput): void;
  /** Files of the template folder (sample image detection); null while loading. */
  files: readonly { path: string }[] | null;
  busy: boolean;
  /** Submit error from the api (Vietnamese). */
  error: string | null;
  /** Blob URL for a picked file (owned by the screen, released on unmount). */
  imageUrl(file: File): string;
  onSubmit(input: DebugInput): void;
  onClose(): void;
};

export function RunDialog({ template, input, onChange, files, busy, error, imageUrl, onSubmit, onClose }: RunDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);
  const [pickError, setPickError] = useState<Record<string, string>>({});
  const [issues, setIssues] = useState<SubmissionIssue[] | null>(null);

  const schema = template.inputSchema;
  const sampleSlots = useMemo(() => {
    const keys = new Set<string>();
    for (const slot of schema.imageSlots) {
      if (slot.min > 0 && files && sampleImagePath(files, slot.key) !== null) keys.add(slot.key);
    }
    return keys;
  }, [schema.imageSlots, files]);

  // Esc closes; Tab stays inside the dialog; scroll lock; focus in/out.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!busy) onClose();
        return;
      }
      if (event.key !== 'Tab') return;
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
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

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

  function pickImages(slotKey: string, picked: File[], max: number) {
    const already = input.images.filter((image) => image.slot === slotKey).length;
    const accepted = picked.slice(0, Math.max(0, max - already));
    const bad = accepted.find(
      (file) => !(ALLOWED_IMAGE_MIME as readonly string[]).includes(file.type) || file.size > MAX_IMAGE_BYTES,
    );
    if (bad) {
      setPickError((prev) => ({
        ...prev,
        [slotKey]: (ALLOWED_IMAGE_MIME as readonly string[]).includes(bad.type)
          ? `Ảnh tối đa ${MAX_IMAGE_MB} MB.`
          : 'Chỉ nhận ảnh JPG, PNG hoặc WEBP.',
      }));
      return;
    }
    setPickError((prev) => ({ ...prev, [slotKey]: '' }));
    const added: PickedImage[] = accepted.map((file) => ({
      id: `picked-${++nextId.current}`,
      slot: slotKey,
      file,
      url: imageUrl(file),
    }));
    onChange({ ...input, images: [...input.images, ...added] });
    setIssues(null);
  }

  function submit() {
    if (busy) return;
    const clean = sanitizeDebugInput(input, template);
    const found = debugIssues(template, clean, sampleSlots);
    if (found.length > 0) {
      setIssues(found);
      return;
    }
    setIssues(null);
    onSubmit(clean);
  }

  const fields = [...schema.textFields].sort((a, b) => Number(b.required) - Number(a.required));
  const preview = templatePreviewUrl(template);
  const cover = templateCoverUrl(template);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center md:p-6">
      <div className="absolute inset-0 bg-black/75" aria-hidden onClick={() => !busy && onClose()} />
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
          <div className="relative aspect-[9/16] h-[30dvh] w-auto overflow-hidden rounded-card bg-black md:h-[calc(min(88dvh,760px)-3rem)]">
            {preview ? (
              <video
                src={preview}
                poster={cover ?? undefined}
                muted
                loop
                autoPlay
                playsInline
                controls
                className="size-full object-cover"
              />
            ) : cover ? (
              <img src={cover} alt="" className="size-full object-cover" draggable={false} />
            ) : (
              <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary-soft to-surface-2 text-small text-muted">
                Chưa có video mẫu
              </div>
            )}
          </div>
        </div>

        <form
          className="flex min-h-0 min-w-0 flex-1 flex-col"
          aria-label="Thông tin chạy thử"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 md:pt-6">
            <h2 className="mb-1 pr-12 text-card-title font-bold text-text">{template.name}</h2>
            <p className="mb-5 font-mono text-small text-muted">{template.slug}</p>

            <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6 pb-4">
              <div className="flex flex-col gap-5">
                {schema.imageSlots.map((slot) => {
                  const sample = sampleSlots.has(slot.key) && files ? sampleImagePath(files, slot.key) : null;
                  const message = pickError[slot.key] || (issues ? slotIssue(issues, slot.key) : null);
                  return (
                    <div key={slot.key} role="group" aria-label={slot.label}>
                      <ImageSlot
                        label={slot.label}
                        hint={slot.hint}
                        max={slot.max}
                        required={slot.min > 0}
                        disabled={busy}
                        fallbackUrl={sample ? adminFileUrl(`templates/${template.slug}/${sample}`) : null}
                        images={input.images.filter((image) => image.slot === slot.key)}
                        onPick={(picked) => pickImages(slot.key, picked, slot.max)}
                        onRemove={(imageId) =>
                          onChange({ ...input, images: input.images.filter((image) => image.id !== imageId) })
                        }
                      />
                      {message && (
                        <p role="alert" className="mt-2 text-small text-danger">
                          {message}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {fields.length > 0 && (
                <div className="flex flex-col gap-4">
                  {fields.map((field) => {
                    const id = `debug-field-${field.key}`;
                    const value = input.inputValues[field.key] ?? '';
                    const set = (text: string) =>
                      onChange({ ...input, inputValues: { ...input.inputValues, [field.key]: text } });
                    const message = issues?.find((issue) => issue.field === `inputValues.${field.key}`)?.message;
                    return (
                      <div key={field.key} className="flex flex-col gap-2">
                        <label htmlFor={id} className="text-body font-medium text-text">
                          {field.label}
                          {field.required && <span className="text-primary"> *</span>}
                        </label>
                        {field.type === 'select' ? (
                          <select
                            id={id}
                            className="field"
                            value={value}
                            onChange={(event) => set(event.target.value)}
                          >
                            <option value="">{field.placeholder || 'Chọn…'}</option>
                            {(field.options ?? []).map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        ) : field.multiline ? (
                          <textarea
                            id={id}
                            className="field resize-y"
                            rows={3}
                            value={value}
                            maxLength={field.maxLength}
                            placeholder={field.placeholder}
                            onChange={(event) => set(event.target.value)}
                          />
                        ) : (
                          <input
                            id={id}
                            type="text"
                            className="field"
                            value={value}
                            maxLength={field.maxLength}
                            placeholder={field.placeholder}
                            onChange={(event) => set(event.target.value)}
                          />
                        )}
                        {message && (
                          <p role="alert" className="text-small text-danger">
                            {message}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label htmlFor="debug-note" className="sr-only">
                  Mô tả thêm (không bắt buộc)
                </label>
                <textarea
                  id="debug-note"
                  className="field resize-y"
                  rows={3}
                  value={input.note}
                  maxLength={MAX_NOTE_CHARS}
                  placeholder="Mô tả thêm (không bắt buộc)"
                  onChange={(event) => onChange({ ...input, note: event.target.value })}
                />
                <p className="mt-1 text-right text-small text-muted">
                  {input.note.length}/{MAX_NOTE_CHARS}
                </p>
              </div>
            </fieldset>
          </div>

          <div className="shrink-0 border-t border-border bg-surface px-5 py-4">
            <AdminCheckbox
              label="Stub gen video (video mẫu, không trừ credit)"
              checked={input.stub}
              disabled={busy}
              onChange={(stub) => onChange({ ...input, stub })}
            />
            {!input.stub && (
              <p className="mb-2 text-small text-danger">Tắt stub: sẽ gọi model video thật và trừ credit.</p>
            )}
            {issues && issues.length > 0 && (
              <ul role="alert" className="mb-3 list-disc pl-5 text-small text-danger">
                {issues.map((issue, i) => (
                  <li key={`${issue.field}-${i}`}>{issue.message}</li>
                ))}
              </ul>
            )}
            {error && (
              <p role="alert" className="mb-3 text-small text-danger">
                {error}
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" fullWidth loading={busy}>
              Chạy thử
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
