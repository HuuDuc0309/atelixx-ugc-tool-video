// Input model of the admin debug form (T-913): same rules as the customer form
// (`validateSubmission` from @ugc/core) plus the admin-only "sample image" fallback — a required
// slot with no upload uses `<slotKey>.(jpg|png|webp)` from the template folder (api does the same).
import {
  MAX_NOTE_CHARS,
  validateSubmission,
  type SubmissionIssue,
  type Template,
} from '@ugc/core';

/** One image picked in the form (always a real file here — the debug screen never reloads server images). */
export type PickedImage = { id: string; slot: string; file: File; url: string };

export type DebugInput = {
  inputValues: Record<string, string>;
  note: string;
  /** Stub video (fake provider, no credit). Default on: a real run costs money. */
  stub: boolean;
  images: PickedImage[];
};

export function emptyDebugInput(): DebugInput {
  return { inputValues: {}, note: '', stub: true, images: [] };
}

/** Keep only keys the template declares; clamp text to `maxLength` / the note limit. */
export function sanitizeDebugInput(input: DebugInput, template: Pick<Template, 'inputSchema'>): DebugInput {
  const inputValues: Record<string, string> = {};
  for (const field of template.inputSchema.textFields) {
    inputValues[field.key] = (input.inputValues[field.key] ?? '').slice(0, field.maxLength);
  }
  return { ...input, inputValues, note: input.note.slice(0, MAX_NOTE_CHARS) };
}

/** Same extension rule as the api (`apps/api` templateSampleImage): `<slotKey>.` + jpg/png/webp. */
export function sampleImagePath(files: readonly { path: string }[], slotKey: string): string | null {
  const file = files.find((f) => f.path.startsWith(`${slotKey}.`) && /\.(jpg|png|webp)$/i.test(f.path));
  return file?.path ?? null;
}

/** Slot keys that fall back to a sample image when nothing is uploaded (required slots only). */
export function sampleSlotKeys(
  template: Pick<Template, 'inputSchema'>,
  files: readonly { path: string }[],
): Set<string> {
  const keys = new Set<string>();
  for (const slot of template.inputSchema.imageSlots) {
    if (slot.min > 0 && sampleImagePath(files, slot.key) !== null) keys.add(slot.key);
  }
  return keys;
}

/**
 * Issues blocking the submit. Images already count toward their slot; a required slot with no
 * upload but with a sample image counts as satisfied (one pseudo image).
 */
export function debugIssues(
  template: Pick<Template, 'inputSchema'>,
  input: DebugInput,
  sampleSlots: ReadonlySet<string>,
): SubmissionIssue[] {
  const images = input.images.map((image) => ({
    slot: image.slot,
    mime: image.file.type,
    size: image.file.size,
  }));
  for (const slot of template.inputSchema.imageSlots) {
    if (sampleSlots.has(slot.key) && !input.images.some((image) => image.slot === slot.key)) {
      images.push({ slot: slot.key, mime: 'image/jpeg', size: 0 });
    }
  }
  return validateSubmission(template.inputSchema, {
    inputValues: input.inputValues,
    note: input.note,
    images,
  });
}

/** First validation message for a slot (or null). */
export function slotIssue(issues: readonly SubmissionIssue[], slotKey: string): string | null {
  return issues.find((issue) => issue.field === `images.${slotKey}`)?.message ?? null;
}
