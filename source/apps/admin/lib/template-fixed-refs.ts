// One-step "Ảnh cố định" of a template (T-917, contracts/01 `fixedReferences` + 05 files API).
// Like the cover (T-915): upload the image into the template folder AND patch ONLY the
// `fixedReferences` key of the stored template.json (the api validates + backs it up as for any
// save), so no extra "Lưu" is needed for the image itself. Label/role stay ordinary draft edits.
import type { FixedReference } from '@ugc/core';
import type { AdminApi } from './api-types';
import { coverFileName, validateCoverFile } from './template-preview';

/** Accept attribute for the file input (same images as the cover). */
export const FIXED_REF_ACCEPT = 'image/jpeg,image/png,image/webp';

/** `ref-<key>.<ext>` — never collides with `<slotKey>.<ext>` sample images, cover or preview. */
export function fixedReferenceFileName(key: string, file: { name: string; type: string }): string | null {
  const cover = coverFileName(file); // `cover.jpg|png|webp` → reuse its extension rule
  if (!cover) return null;
  return `ref-${key}.${cover.slice(cover.lastIndexOf('.') + 1)}`;
}

/** Vietnamese message when the image cannot be used, else null. */
export function validateFixedImageFile(file: { name: string; type: string; size: number }): string | null {
  return validateCoverFile(file);
}

function parseTemplateObject(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('template.json is not an object');
  }
  return parsed as Record<string, unknown>;
}

/** The `fixedReferences` of a template.json text (entries kept verbatim). */
function readList(text: string): FixedReference[] {
  const value = parseTemplateObject(text).fixedReferences;
  return Array.isArray(value) ? (value as FixedReference[]) : [];
}

/**
 * `template.json` text with `fixedReferences` replaced by `list` (key omitted when empty). The key
 * sits right after `inputSchema`, the same place `toTemplateJson` writes it, so a saved snapshot
 * stays comparable with the draft.
 */
export function setFixedReferencesInJson(text: string, list: readonly FixedReference[]): string {
  const entries = Object.entries(parseTemplateObject(text)).filter(([k]) => k !== 'fixedReferences');
  if (list.length > 0) {
    const at = entries.findIndex(([k]) => k === 'inputSchema');
    const value = list.map((r) => ({ key: r.key, file: r.file, label: r.label, role: r.role }));
    entries.splice(at === -1 ? entries.length : at + 1, 0, ['fixedReferences', value]);
  }
  return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
}

/** A change to the list, applied identically to the stored file, the draft and the saved snapshot. */
export type FixedReferenceChange =
  | { kind: 'add'; ref: FixedReference }
  | { kind: 'file'; key: string; file: string }
  | { kind: 'remove'; key: string };

export function applyFixedReferenceChange(
  list: readonly FixedReference[],
  change: FixedReferenceChange,
): FixedReference[] {
  switch (change.kind) {
    case 'add':
      return [...list.filter((r) => r.key !== change.ref.key), change.ref];
    case 'file':
      return list.map((r) => (r.key === change.key ? { ...r, file: change.file } : r));
    case 'remove':
      return list.filter((r) => r.key !== change.key);
  }
}

/** Same change applied to a template.json text (used for the editor's saved snapshot). */
export function applyChangeToJson(text: string, change: FixedReferenceChange): string {
  return setFixedReferencesInJson(text, applyFixedReferenceChange(readList(text), change));
}

/** Upload the image, then register the new fixed reference in the stored template.json. */
export async function addFixedReference(
  admin: AdminApi,
  slug: string,
  entry: Pick<FixedReference, 'key' | 'label' | 'role'>,
  image: File,
): Promise<FixedReference> {
  const file = fixedReferenceFileName(entry.key, image);
  if (!file) throw new Error('unsupported image');
  const ref: FixedReference = { key: entry.key, file, label: entry.label, role: entry.role };
  const jsonPath = `${slug}/template.json`;
  // Read first: an unreadable template fails before anything is uploaded.
  const current = await admin.readFile(jsonPath);
  const next = applyChangeToJson(current.content, { kind: 'add', ref });
  await admin.uploadFile(`${slug}/${file}`, image, file);
  try {
    await admin.writeFile(jsonPath, next);
  } catch (err) {
    // 422 (e.g. over the model's image limit): do not leave the unreferenced upload behind.
    await admin.deleteFile(`${slug}/${file}`).catch(() => undefined);
    throw err;
  }
  return ref;
}

/** Replace the picture of an existing fixed reference (extension may change). Returns the stored file name. */
export async function replaceFixedReferenceImage(
  admin: AdminApi,
  slug: string,
  ref: Pick<FixedReference, 'key' | 'file'>,
  image: File,
): Promise<string> {
  const file = fixedReferenceFileName(ref.key, image);
  if (!file) throw new Error('unsupported image');
  const jsonPath = `${slug}/template.json`;
  const current = await admin.readFile(jsonPath);
  const next = applyChangeToJson(current.content, { kind: 'file', key: ref.key, file });
  await admin.uploadFile(`${slug}/${file}`, image, file);
  if (file !== ref.file) {
    await admin.writeFile(jsonPath, next);
    // Different extension: the old file is now unreferenced (backup is kept by the api).
    await admin.deleteFile(`${slug}/${ref.file}`).catch(() => undefined);
  }
  return file;
}

/** Drop the reference from the stored template.json, then delete its image (best effort). */
export async function removeFixedReference(
  admin: AdminApi,
  slug: string,
  ref: Pick<FixedReference, 'key' | 'file'>,
): Promise<void> {
  const jsonPath = `${slug}/template.json`;
  const current = await admin.readFile(jsonPath);
  await admin.writeFile(jsonPath, applyChangeToJson(current.content, { kind: 'remove', key: ref.key }));
  await admin.deleteFile(`${slug}/${ref.file}`).catch(() => undefined);
}
