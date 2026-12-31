import {
  REF_IMAGES_HARD_CEILING,
  TemplateSchema,
  effectiveMaxRefImages,
  validateTemplateAgainstModels,
} from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME, listVideoModels } from './index.js';

describe('@ugc/providers scaffold', () => {
  it('exports package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/providers');
  });
});

describe('reference image limit per model (T-944)', () => {
  const template = (provider: string, model: string) =>
    TemplateSchema.parse({
      slug: 'many-refs',
      name: 'Nhiều ảnh',
      inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 1, max: 14 }] },
      video: { provider, model, params: { durationSec: 8 } },
    });

  it('every catalog limit is usable: the schema ceiling is never below a model limit', () => {
    for (const info of listVideoModels().filter((m) => m.available)) {
      expect(info.maxRefImages).toBeLessThanOrEqual(REF_IMAGES_HARD_CEILING);
      expect(effectiveMaxRefImages(info)).toBe(info.maxRefImages);
    }
  });

  it('accepts a 14-image template on Happy Wan and rejects it on MAGI-2 with the model limit', () => {
    const happyWan = template('higgsfield', 'alibaba/happy-wan/reference-to-video');
    expect(validateTemplateAgainstModels(happyWan, listVideoModels())).toEqual([]);
    const magi = template('tein', 'magi-2');
    expect(validateTemplateAgainstModels(magi, listVideoModels())).toEqual([
      'reference images exceed the limit of 10 for tein/magi-2 (fixedReferences 0 + imageSlots max 14)',
    ]);
  });
});
