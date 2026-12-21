import { describe, expect, it, vi } from 'vitest';
import type { FixedReference } from '@ugc/core';
import type { AdminApi } from './api-types';
import {
  addFixedReference,
  applyChangeToJson,
  fixedReferenceFileName,
  removeFixedReference,
  replaceFixedReferenceImage,
  setFixedReferencesInJson,
} from './template-fixed-refs';

const ref = (key: string, file = `ref-${key}.jpg`): FixedReference => ({ key, file, label: `Ảnh ${key}`, role: `role ${key}` });
const base = { slug: 'a-b', name: 'A', inputSchema: { textFields: [], imageSlots: [] }, video: { provider: 'gemini' }, skills: [] };
const image = (name: string, type: string) => new File([new Uint8Array([1, 2, 3])], name, { type });

function fakeAdmin(content: string, opts: { writeError?: Error } = {}) {
  const calls: string[] = [];
  const admin = {
    readFile: vi.fn(async (path: string) => ({ path, content, updatedAt: '' })),
    uploadFile: vi.fn(async (path: string) => {
      calls.push(`upload ${path}`);
      return { path, updatedAt: '', backupPath: '' };
    }),
    writeFile: vi.fn(async (path: string, text: string) => {
      if (opts.writeError) throw opts.writeError;
      calls.push(`write ${(JSON.parse(text).fixedReferences ?? []).map((r: FixedReference) => r.file).join(',') || '-'}`);
      return { path, updatedAt: '', backupPath: '' };
    }),
    deleteFile: vi.fn(async (path: string) => {
      calls.push(`delete ${path}`);
      return { path, backupPath: '' };
    }),
  } as unknown as AdminApi;
  return { admin, calls };
}

describe('template.json patching', () => {
  it('puts fixedReferences right after inputSchema and drops the key when empty', () => {
    const text = JSON.stringify(base);
    const withRefs = setFixedReferencesInJson(text, [ref('a')]);
    expect(Object.keys(JSON.parse(withRefs))).toEqual(['slug', 'name', 'inputSchema', 'fixedReferences', 'video', 'skills']);
    expect(withRefs.endsWith('\n')).toBe(true);
    expect(JSON.parse(setFixedReferencesInJson(withRefs, []))).toEqual(base);
  });

  it('applies add / file / remove changes to the list in the file', () => {
    let text = JSON.stringify(base);
    text = applyChangeToJson(text, { kind: 'add', ref: ref('a') });
    text = applyChangeToJson(text, { kind: 'add', ref: ref('b') });
    text = applyChangeToJson(text, { kind: 'file', key: 'a', file: 'ref-a.png' });
    expect(JSON.parse(text).fixedReferences.map((r: FixedReference) => r.file)).toEqual(['ref-a.png', 'ref-b.jpg']);
    text = applyChangeToJson(text, { kind: 'remove', key: 'a' });
    expect(JSON.parse(text).fixedReferences.map((r: FixedReference) => r.key)).toEqual(['b']);
  });

  it('names the image ref-<key>.<ext> from the picked file', () => {
    expect(fixedReferenceFileName('sizeRef', { name: 'x.PNG', type: 'image/png' })).toBe('ref-sizeRef.png');
    expect(fixedReferenceFileName('k', { name: 'photo', type: 'image/webp' })).toBe('ref-k.webp');
    expect(fixedReferenceFileName('k', { name: 'a.gif', type: 'image/gif' })).toBeNull();
  });
});

describe('one-step add / replace / remove', () => {
  it('add uploads the image, then registers it in template.json', async () => {
    const { admin, calls } = fakeAdmin(JSON.stringify(base));
    const added = await addFixedReference(admin, 'a-b', { key: 'size', label: 'Cỡ', role: 'size reference' }, image('x.jpg', 'image/jpeg'));
    expect(added).toEqual({ key: 'size', file: 'ref-size.jpg', label: 'Cỡ', role: 'size reference' });
    expect(calls).toEqual(['upload a-b/ref-size.jpg', 'write ref-size.jpg']);
  });

  it('add removes the upload again when the api refuses the template (e.g. too many images)', async () => {
    const { admin, calls } = fakeAdmin(JSON.stringify(base), { writeError: new Error('422') });
    await expect(
      addFixedReference(admin, 'a-b', { key: 'size', label: 'Cỡ', role: 'r' }, image('x.jpg', 'image/jpeg')),
    ).rejects.toThrow('422');
    expect(calls).toEqual(['upload a-b/ref-size.jpg', 'delete a-b/ref-size.jpg']);
  });

  it('replace keeps template.json when the extension is unchanged, else renames and deletes the old file', async () => {
    const json = setFixedReferencesInJson(JSON.stringify(base), [ref('a')]);
    const same = fakeAdmin(json);
    expect(await replaceFixedReferenceImage(same.admin, 'a-b', ref('a'), image('n.jpg', 'image/jpeg'))).toBe('ref-a.jpg');
    expect(same.calls).toEqual(['upload a-b/ref-a.jpg']);
    const other = fakeAdmin(json);
    expect(await replaceFixedReferenceImage(other.admin, 'a-b', ref('a'), image('n.png', 'image/png'))).toBe('ref-a.png');
    expect(other.calls).toEqual(['upload a-b/ref-a.png', 'write ref-a.png', 'delete a-b/ref-a.jpg']);
  });

  it('remove drops the entry from template.json first, then deletes the file', async () => {
    const json = setFixedReferencesInJson(JSON.stringify(base), [ref('a'), ref('b')]);
    const { admin, calls } = fakeAdmin(json);
    await removeFixedReference(admin, 'a-b', ref('a'));
    expect(calls).toEqual(['write ref-b.jpg', 'delete a-b/ref-a.jpg']);
  });
});
