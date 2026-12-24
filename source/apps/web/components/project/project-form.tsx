'use client';

// Input form of the template modal, generated from `template.inputSchema` (contracts/13 §2):
// imageSlots · textFields (required first) · optional note, plus one sticky primary
// "Tạo video" button that stays disabled while required input is missing.
import { useRef, useState, type ChangeEvent } from 'react';
import { ChevronDown, CircleAlert } from 'lucide-react';
import {
  ALLOWED_IMAGE_MIME,
  MAX_IMAGE_BYTES,
  MAX_NOTE_CHARS,
  validateSubmission,
  type PublicTemplateDto,
  type SubmissionIssue,
} from '@ugc/core';
import { Button } from '@/components/ui/button';
import { ImageSlot } from '@/components/ui/image-slot';
import { mediaUrl } from '@/lib/api';
import type { PickedImage, ProjectInput } from './project-input';

const MAX_IMAGE_MB = Math.round(MAX_IMAGE_BYTES / (1024 * 1024));

/**
 * Same rules the api applies on submit (contracts/04) — issues[].message is Vietnamese and is
 * shown under the button. Images already stored server-side count toward the slot but are not
 * re-validated (they were accepted on upload).
 */
export function submissionIssues(
  template: Pick<PublicTemplateDto, 'inputSchema'>,
  input: ProjectInput,
): SubmissionIssue[] {
  return validateSubmission(template.inputSchema, {
    inputValues: input.inputValues,
    note: input.note,
    images: input.images.map((image) => ({
      slot: image.slot,
      mime: image.file ? image.file.type : ALLOWED_IMAGE_MIME[0],
      size: image.file ? image.file.size : 0,
    })),
  });
}

/** First validation message for a slot (or null). */
export function slotIssue(issues: SubmissionIssue[], slotKey: string): string | null {
  return issues.find((issue) => issue.field === `images.${slotKey}`)?.message ?? null;
}

export type ProjectFormProps = {
  template: Pick<PublicTemplateDto, 'inputSchema'>;
  input: ProjectInput;
  onChange(input: ProjectInput): void;
  onSubmit(): void;
  busy: boolean;
  /** Submit error (Vietnamese). */
  error: string | null;
  /** Blob/data URL for a picked file (owner: the page, released via `onRemove`). */
  imageUrl(file: File): string;
};

export function ProjectForm({ template, input, onChange, onSubmit, busy, error, imageUrl }: ProjectFormProps) {
  const schema = template.inputSchema;
  const issues = submissionIssues(template, input);
  const [pickError, setPickError] = useState<Record<string, string>>({});
  const nextId = useRef(0);

  // Required fields first (contracts/13 §2 step 2).
  const fields = [...schema.textFields].sort((a, b) => Number(b.required) - Number(a.required));
  const hasFields = fields.length > 0;
  const canSubmit = !busy && issues.length === 0;

  function pickImages(slotKey: string, files: File[], max: number) {
    const already = input.images.filter((image) => image.slot === slotKey).length;
    const accepted = files.slice(0, Math.max(0, max - already));
    const bad = accepted.find(
      (file) =>
        !(ALLOWED_IMAGE_MIME as readonly string[]).includes(file.type) || file.size > MAX_IMAGE_BYTES,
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
    const picked: PickedImage[] = accepted.map((file) => ({
      id: `picked-${++nextId.current}`,
      slot: slotKey,
      file,
      url: imageUrl(file),
    }));
    onChange({ ...input, images: [...input.images, ...picked] });
  }

  return (
    <form
      className="flex flex-1 flex-col"
      aria-label="Thông tin làm video"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      <fieldset disabled={busy} className="flex min-w-0 flex-1 flex-col gap-6">
        <div className="flex flex-col gap-5">
          {schema.imageSlots.map((slot) => (
            <div key={slot.key} role="group" aria-label={slot.label}>
              <ImageSlot
                label={slot.label}
                hint={slot.hint}
                exampleUrl={mediaUrl(slot.exampleUrl)}
                max={slot.max}
                required={slot.min > 0}
                disabled={busy}
                images={input.images.filter((image) => image.slot === slot.key)}
                onPick={(files) => pickImages(slot.key, files, slot.max)}
                onRemove={(imageId) =>
                  onChange({ ...input, images: input.images.filter((image) => image.id !== imageId) })
                }
              />
              {(pickError[slot.key] || slotIssue(issues, slot.key)) && (
                <p role="alert" className="mt-2 text-small text-danger">
                  {pickError[slot.key] || slotIssue(issues, slot.key)}
                </p>
              )}
            </div>
          ))}
        </div>

        {hasFields && (
          <div className="flex flex-col gap-4">
            {fields.map((field) => {
              const id = `field-${field.key}`;
              const value = input.inputValues[field.key] ?? '';
              const onChangeText = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                onChange({
                  ...input,
                  inputValues: { ...input.inputValues, [field.key]: event.target.value },
                });
              return (
                <div key={field.key} className="flex flex-col gap-2">
                  <label htmlFor={id} className="text-body font-medium text-text">
                    {field.label}
                    {field.required && (
                      <span className="text-primary" aria-hidden>
                        {' *'}
                      </span>
                    )}
                  </label>
                  {field.type === 'select' ? (
                    <div className="relative">
                      <select
                        id={id}
                        name={field.key}
                        className="field appearance-none pr-11"
                        value={value}
                        required={field.required}
                        onChange={(event) =>
                          onChange({
                            ...input,
                            inputValues: { ...input.inputValues, [field.key]: event.target.value },
                          })
                        }
                      >
                        <option value="">{field.placeholder || 'Chọn…'}</option>
                        {(field.options ?? []).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-3.5 top-1/2 size-5 -translate-y-1/2 text-muted"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                    </div>
                  ) : field.multiline ? (
                    <textarea
                      id={id}
                      name={field.key}
                      className="field resize-y"
                      rows={3}
                      value={value}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      required={field.required}
                      onChange={onChangeText}
                    />
                  ) : (
                    <input
                      id={id}
                      name={field.key}
                      type="text"
                      className="field"
                      value={value}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      required={field.required}
                      onChange={onChangeText}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div>
          <label htmlFor="project-note" className="sr-only">
            Mô tả thêm (không bắt buộc)
          </label>
          <textarea
            id="project-note"
            className="field resize-y"
            rows={3}
            value={input.note}
            maxLength={MAX_NOTE_CHARS}
            placeholder="Mô tả thêm (không bắt buộc)"
            aria-describedby="project-note-count"
            onChange={(event) => onChange({ ...input, note: event.target.value })}
          />
          <p id="project-note-count" className="mt-1 text-right text-small text-muted">
            {input.note.length}/{MAX_NOTE_CHARS}
          </p>
        </div>
      </fieldset>

      {/* Sticky action bar: always visible, clears the phone's home indicator. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-6 border-t border-border bg-surface/95 px-5 pb-[max(1.25rem,var(--safe-bottom))] pt-3 backdrop-blur">
        {error && (
          <p role="alert" className="mb-2 flex items-start gap-2 text-body text-danger">
            <CircleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0">{error}</span>
          </p>
        )}
        {!canSubmit && issues.length > 0 && (
          <p id="project-missing" className="mb-2 text-pretty text-small text-muted">
            Còn thiếu: {issues.map((issue) => issue.message.replace(/\.$/, '')).join(' · ')}
          </p>
        )}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={busy}
          disabled={!canSubmit}
          aria-describedby={!canSubmit && issues.length > 0 ? 'project-missing' : undefined}
        >
          Tạo video
        </Button>
      </div>
    </form>
  );
}
