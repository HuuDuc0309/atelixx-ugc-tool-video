import { describe, expect, it, vi } from 'vitest';
import type { AdminApi } from './api-types';
import {
  applyTemplateCover,
  applyTemplatePreview,
  autoCoverFromVideo,
  coverFileName,
  jsonHasCover,
  removeTemplatePreview,
  setCoverInJson,
  setPreviewInJson,
  validateCoverFile,
  validatePreviewFile,
} from './template-preview';
import { defaultFrameTime } from './video-frame';

const base = { slug: 'a-b', name: 'A', description: 'd', cover: 'cover.jpg', enabled: true };

describe('template-preview helpers', () => {
  it('sets and removes only the preview key, placing it after cover', () => {
    const withPreview = setPreviewInJson(JSON.stringify(base), 'preview.mp4');
    expect(Object.keys(JSON.parse(withPreview))).toEqual(['slug', 'name', 'description', 'cover', 'preview', 'enabled']);
    expect(withPreview.endsWith('\n')).toBe(true);
    expect(JSON.parse(setPreviewInJson(withPreview, undefined))).toEqual(base);
  });

  it('validates type and size in Vietnamese', () => {
    expect(validatePreviewFile({ name: 'a.mp4', type: 'video/mp4', size: 10 })).toBeNull();
    expect(validatePreviewFile({ name: 'a.webm', type: 'video/webm', size: 10 })).toBeNull();
    expect(validatePreviewFile({ name: 'a.mov', type: 'video/quicktime', size: 10 })).toMatch(/MP4 hoặc WEBM/);
    expect(validatePreviewFile({ name: 'a.mp4', type: 'video/mp4', size: 51 * 1024 * 1024 })).toMatch(/50 MB/);
  });

  it('apply uploads then patches template.json; remove drops the key then the file', async () => {
    const calls: string[] = [];
    const admin = {
      readFile: vi.fn(async (path: string) => ({ path, content: JSON.stringify(base), updatedAt: '' })),
      uploadFile: vi.fn(async (path: string) => {
        calls.push(`upload ${path}`);
        return { path, updatedAt: '', backupPath: null };
      }),
      writeFile: vi.fn(async (path: string, content: string) => {
        calls.push(`write ${path} ${JSON.parse(content).preview ?? '-'}`);
        return { path, updatedAt: '', backupPath: null };
      }),
      deleteFile: vi.fn(async (path: string) => {
        calls.push(`delete ${path}`);
        return { path, backupPath: null };
      }),
    } as unknown as AdminApi;

    const file = new File([new Uint8Array(4)], 'x.webm', { type: 'video/webm' });
    await expect(applyTemplatePreview(admin, 'a-b', file, 'preview.mp4')).resolves.toBe('preview.webm');
    expect(calls).toEqual([
      'upload a-b/preview.webm',
      'write a-b/template.json preview.webm',
      'delete a-b/preview.mp4',
    ]);

    calls.length = 0;
    await removeTemplatePreview(admin, 'a-b', 'preview.webm');
    expect(calls).toEqual(['write a-b/template.json -', 'delete a-b/preview.webm']);
  });
});

describe('template cover helpers (T-915)', () => {
  const noCover = { slug: 'a-b', name: 'A', description: 'd', preview: 'preview.mp4', enabled: true };

  function fakeAdmin(json: object) {
    const calls: string[] = [];
    const admin = {
      readFile: vi.fn(async (path: string) => ({ path, content: JSON.stringify(json), updatedAt: '' })),
      uploadFile: vi.fn(async (path: string) => {
        calls.push(`upload ${path}`);
        return { path, updatedAt: '', backupPath: null };
      }),
      writeFile: vi.fn(async (path: string, content: string) => {
        calls.push(`write ${path} ${JSON.parse(content).cover ?? '-'}`);
        return { path, updatedAt: '', backupPath: null };
      }),
      deleteFile: vi.fn(async (path: string) => {
        calls.push(`delete ${path}`);
        return { path, backupPath: null };
      }),
    } as unknown as AdminApi;
    return { admin, calls };
  }

  it('puts cover right after description (before preview) and detects it', () => {
    const text = setCoverInJson(JSON.stringify(noCover), 'cover.jpg');
    expect(Object.keys(JSON.parse(text))).toEqual(['slug', 'name', 'description', 'cover', 'preview', 'enabled']);
    expect(jsonHasCover(text)).toBe(true);
    expect(jsonHasCover(JSON.stringify(noCover))).toBe(false);
  });

  it('validates cover images and names the file by extension', () => {
    expect(coverFileName({ name: 'a.JPEG', type: '' })).toBe('cover.jpg');
    expect(validateCoverFile({ name: 'a.png', type: 'image/png', size: 10 })).toBeNull();
    expect(validateCoverFile({ name: 'a.gif', type: 'image/gif', size: 10 })).toMatch(/JPG, PNG/);
    expect(validateCoverFile({ name: 'a.jpg', type: 'image/jpeg', size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
  });

  it('applyTemplateCover uploads then patches only cover; drops an old cover with another extension', async () => {
    const { admin, calls } = fakeAdmin(noCover);
    await applyTemplateCover(admin, 'a-b', new Blob([new Uint8Array(4)]), 'cover.jpg', 'cover.png');
    expect(calls).toEqual(['upload a-b/cover.jpg', 'write a-b/template.json cover.jpg', 'delete a-b/cover.png']);
  });

  it('auto cover takes a frame only when template.json has no cover key', async () => {
    const capture = vi.fn(async () => new Blob([new Uint8Array(4)]));
    const missing = fakeAdmin(noCover);
    await expect(autoCoverFromVideo(missing.admin, 'a-b', new Blob(), capture)).resolves.toBe('cover.jpg');
    expect(missing.calls).toEqual(['upload a-b/cover.jpg', 'write a-b/template.json cover.jpg']);

    capture.mockClear();
    const has = fakeAdmin({ ...noCover, cover: 'mine.png' });
    await expect(autoCoverFromVideo(has.admin, 'a-b', new Blob(), capture)).resolves.toBeNull();
    expect(capture).not.toHaveBeenCalled();
    expect(has.calls).toEqual([]);
  });

  it('default frame is ~1s, or the middle of a short video', () => {
    expect(defaultFrameTime(10)).toBe(1);
    expect(defaultFrameTime(1.5)).toBe(0.75);
    expect(defaultFrameTime(Number.NaN)).toBe(0);
  });
});
