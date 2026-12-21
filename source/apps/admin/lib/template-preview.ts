// One-step "preview video" + "cover" config for a template (T-914/T-915, contracts/01 `preview`/`cover`
// + 05 files API). Upload = PUT <slug>/preview.<ext> (or cover.<ext>) then patch ONLY that key of the
// stored template.json (the api validates and backs it up as for any save). Remove = drop the key,
// then delete the file.
import { ALLOWED_PREVIEW_MIME, MAX_PREVIEW_BYTES } from '@ugc/core';
import type { AdminApi } from './api-types';

const MAX_PREVIEW_MB = Math.round(MAX_PREVIEW_BYTES / (1024 * 1024));

/** Accept attribute for the file input. */
export const PREVIEW_ACCEPT = ALLOWED_PREVIEW_MIME.join(',');

/** `preview.mp4` / `preview.webm` from the picked file (extension first, then mime). */
export function previewFileName(file: { name: string; type: string }): string | null {
  const ext = /\.(mp4|webm)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (ext) return `preview.${ext}`;
  if (file.type === 'video/mp4') return 'preview.mp4';
  if (file.type === 'video/webm') return 'preview.webm';
  return null;
}

/** Vietnamese message when the file cannot be used, else null. */
export function validatePreviewFile(file: { name: string; type: string; size: number }): string | null {
  if (!previewFileName(file)) return 'Chỉ nhận video MP4 hoặc WEBM.';
  if (file.type && !(ALLOWED_PREVIEW_MIME as readonly string[]).includes(file.type)) {
    return 'Chỉ nhận video MP4 hoặc WEBM.';
  }
  if (file.size > MAX_PREVIEW_BYTES) return `Video quá lớn, tối đa ${MAX_PREVIEW_MB} MB.`;
  if (file.size === 0) return 'File video trống.';
  return null;
}

/** Parse template.json text into its top-level object (throws when it is not an object). */
function parseTemplateObject(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('template.json is not an object');
  }
  return parsed as Record<string, unknown>;
}

/**
 * `template.json` text with only `key` (`cover` | `preview`) set/removed. Key order matches
 * `toTemplateJson` (cover, then preview, right after `description`) so a saved snapshot stays comparable.
 */
function setMediaKeyInJson(text: string, key: 'cover' | 'preview', value: string | undefined): string {
  const entries = Object.entries(parseTemplateObject(text)).filter(([k]) => k !== key);
  if (value) {
    const keys = entries.map(([k]) => k);
    const after =
      key === 'preview' && keys.includes('cover') ? keys.indexOf('cover') : keys.indexOf('description');
    entries.splice(after + 1, 0, [key, value]);
  }
  return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
}

export function setPreviewInJson(text: string, preview: string | undefined): string {
  return setMediaKeyInJson(text, 'preview', preview);
}

export function setCoverInJson(text: string, cover: string | undefined): string {
  return setMediaKeyInJson(text, 'cover', cover);
}

/** True when template.json already has a `cover` key (auto-cover must not overwrite it). */
export function jsonHasCover(text: string): boolean {
  return 'cover' in parseTemplateObject(text);
}

/** Upload the video and apply it to `template.json` in one go. Returns the stored file name. */
export async function applyTemplatePreview(
  admin: AdminApi,
  slug: string,
  file: File,
  previous?: string,
): Promise<string> {
  const name = previewFileName(file);
  if (!name) throw new Error('unsupported preview file');
  const jsonPath = `${slug}/template.json`;
  // Read first: an unreadable template fails before anything is uploaded.
  const current = await admin.readFile(jsonPath);
  const next = setPreviewInJson(current.content, name);
  await admin.uploadFile(`${slug}/${name}`, file, name);
  await admin.writeFile(jsonPath, next);
  if (previous && previous !== name) {
    // Different extension: the old file is now unreferenced (backup is kept by the api).
    await admin.deleteFile(`${slug}/${previous}`).catch(() => undefined);
  }
  return name;
}

/** Drop `preview` from `template.json`, then delete the file (best effort). */
export async function removeTemplatePreview(admin: AdminApi, slug: string, name: string): Promise<void> {
  const jsonPath = `${slug}/template.json`;
  const current = await admin.readFile(jsonPath);
  await admin.writeFile(jsonPath, setPreviewInJson(current.content, undefined));
  await admin.deleteFile(`${slug}/${name}`).catch(() => undefined);
}

// ---- cover (T-915) ----

export const MAX_COVER_BYTES = 10 * 1024 * 1024;
export const COVER_ACCEPT = 'image/jpeg,image/png,image/webp';

/** `cover.jpg` / `cover.png` / `cover.webp` from the picked image (extension first, then mime). */
export function coverFileName(file: { name: string; type: string }): string | null {
  const ext = /\.(jpe?g|png|webp)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (ext) return `cover.${ext === 'jpeg' ? 'jpg' : ext}`;
  if (file.type === 'image/jpeg') return 'cover.jpg';
  if (file.type === 'image/png') return 'cover.png';
  if (file.type === 'image/webp') return 'cover.webp';
  return null;
}

/** Vietnamese message when the image cannot be used as cover, else null. */
export function validateCoverFile(file: { name: string; type: string; size: number }): string | null {
  if (!coverFileName(file)) return 'Chỉ nhận ảnh JPG, PNG hoặc WEBP.';
  if (file.type && !COVER_ACCEPT.split(',').includes(file.type)) return 'Chỉ nhận ảnh JPG, PNG hoặc WEBP.';
  if (file.size > MAX_COVER_BYTES) return 'Ảnh quá lớn, tối đa 10 MB.';
  if (file.size === 0) return 'File ảnh trống.';
  return null;
}

/** Upload the image and apply it as `cover` in template.json in one go. Returns the stored name. */
export async function applyTemplateCover(
  admin: AdminApi,
  slug: string,
  image: Blob,
  name: string,
  previous?: string,
): Promise<string> {
  const jsonPath = `${slug}/template.json`;
  // Read first: an unreadable template fails before anything is uploaded.
  const current = await admin.readFile(jsonPath);
  const next = setCoverInJson(current.content, name);
  await admin.uploadFile(`${slug}/${name}`, image, name);
  await admin.writeFile(jsonPath, next);
  if (previous && previous !== name && /^cover\.(jpe?g|png|webp)$/i.test(previous)) {
    // Different extension: the old cover file is now unreferenced (backup is kept by the api).
    await admin.deleteFile(`${slug}/${previous}`).catch(() => undefined);
  }
  return name;
}

/**
 * Right after a preview video is stored: when template.json has NO `cover` key, take one frame of
 * the video as `cover.jpg`. An existing cover is never overwritten. Returns the new cover name or null.
 */
export async function autoCoverFromVideo(
  admin: AdminApi,
  slug: string,
  video: Blob,
  capture: (video: Blob) => Promise<Blob>,
): Promise<string | null> {
  const current = await admin.readFile(`${slug}/template.json`);
  if (jsonHasCover(current.content)) return null;
  const frame = await capture(video);
  return applyTemplateCover(admin, slug, frame, 'cover.jpg');
}
