import { TemplateSchema } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { debugIssues, emptyDebugInput, sampleImagePath, sampleSlotKeys, sanitizeDebugInput, slotIssue } from './debug-input';

const template = TemplateSchema.parse({
  slug: 'counter-promo',
  name: 'x',
  inputSchema: {
    textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 5 }],
    imageSlots: [
      { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 },
      { key: 'store', label: 'Ảnh cửa hàng', min: 0, max: 1 },
    ],
  },
  video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
});

const file = (name: string, type = 'image/png') => new File(['x'], name, { type });

describe('debug form input', () => {
  it('finds the sample image of a required slot only (same rule as the api)', () => {
    const files = [{ path: 'template.json' }, { path: 'product.jpg' }, { path: 'store.png' }, { path: 'cover.png' }];
    expect(sampleImagePath(files, 'product')).toBe('product.jpg');
    expect(sampleImagePath(files, 'missing')).toBeNull();
    // `store` has a sample but is optional → the api would not add it, so no fallback.
    expect([...sampleSlotKeys(template, files)]).toEqual(['product']);
  });

  it('blocks a required slot that has neither an upload nor a sample, naming the slot', () => {
    const input = { ...emptyDebugInput(), inputValues: { storeName: 'ok' } };
    const issues = debugIssues(template, input, new Set());
    expect(slotIssue(issues, 'product')).toContain('Ảnh sản phẩm');
  });

  it('accepts the sample image fallback and an upload alike', () => {
    const base = { ...emptyDebugInput(), inputValues: { storeName: 'ok' } };
    expect(debugIssues(template, base, new Set(['product']))).toEqual([]);
    const uploaded = { ...base, images: [{ id: 'a', slot: 'product', file: file('a.png'), url: 'blob:x' }] };
    expect(debugIssues(template, uploaded, new Set())).toEqual([]);
  });

  it('flags a missing required text field and a non-image upload', () => {
    const input = {
      ...emptyDebugInput(),
      images: [{ id: 'a', slot: 'product', file: file('a.pdf', 'application/pdf'), url: 'blob:x' }],
    };
    const issues = debugIssues(template, input, new Set());
    expect(issues.some((i) => i.field === 'inputValues.storeName')).toBe(true);
    expect(slotIssue(issues, 'product')).toContain('JPG');
  });

  it('sanitizes to the declared keys and max lengths', () => {
    const dirty = { ...emptyDebugInput(), inputValues: { storeName: 'toolongvalue', junk: 'x' } };
    expect(sanitizeDebugInput(dirty, template).inputValues).toEqual({ storeName: 'toolo' });
  });
});
