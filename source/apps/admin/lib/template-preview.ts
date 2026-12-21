// One-step "preview video" config for a template (T-914, contracts/01 `preview` + 05 files API).
// Upload = PUT <slug>/preview.<ext> then patch ONLY the `preview` key of the stored template.json
// (the api validates and backs it up as for any save). Remove = drop the key, then delete the file.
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

/**
 * `template.json` text with only `preview` set/removed. Key order matches `toTemplateJson`
 * (preview right after `cover`, else after `description`) so a saved snapshot stays comparable.
 */
export function setPreviewInJson(text: string, preview: string | undefined): string {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('template.json is not an object');
  }
  const entries = Object.entries(parsed as Record<string, unknown>).filter(([key]) => key !== 'preview');
  if (preview) {
    const keys = entries.map(([key]) => key);
    const anchor = keys.includes('cover') ? keys.indexOf('cover') : keys.indexOf('description');
    entries.splice(anchor + 1, 0, ['preview', preview]);
  }
  return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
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
