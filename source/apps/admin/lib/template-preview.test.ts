import { describe, expect, it, vi } from 'vitest';
import type { AdminApi } from './api-types';
import {
  applyTemplatePreview,
  removeTemplatePreview,
  setPreviewInJson,
  validatePreviewFile,
} from './template-preview';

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
