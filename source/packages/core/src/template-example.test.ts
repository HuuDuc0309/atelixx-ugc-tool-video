// T-936: example images of image slots (contracts/01).
import { describe, expect, it } from 'vitest';
import { AdminApiPaths, ApiPaths } from './constants.js';
import { SlotExampleResSchema } from './dto.js';
import {
  PublicTemplateDtoSchema,
  TemplateSchema,
  toPublicTemplateDto,
  type TemplateJsonInput,
} from './template.js';

function template(example?: string, slotKey = 'product'): TemplateJsonInput {
  return {
    slug: 'demo',
    name: 'Demo',
    inputSchema: {
      imageSlots: [{ key: slotKey, label: 'Ảnh', min: 1, max: 1, ...(example ? { example } : {}) }],
    },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
  };
}

describe('ImageSlot.example', () => {
  it('is optional: a template without it parses and its DTO has exampleUrl null', () => {
    const parsed = TemplateSchema.parse(template());
    expect(parsed.inputSchema.imageSlots[0]).not.toHaveProperty('example');
    const dto = toPublicTemplateDto(parsed);
    expect(dto.inputSchema.imageSlots[0]!.exampleUrl).toBeNull();
    expect(PublicTemplateDtoSchema.parse(dto)).toEqual(dto);
  });

  it('accepts only a flat example-* image name', () => {
    for (const ok of ['example-product.jpg', 'example-product-2.png', 'example-a_b.WEBP']) {
      expect(TemplateSchema.safeParse(template(ok)).success, ok).toBe(true);
    }
    const bad = [
      'product.jpg',
      'cover.jpg',
      'ref-size.jpg',
      'example-.jpg',
      'example-a.gif',
      'example-a.mp4',
      'example-../x.jpg',
      '../example-a.jpg',
      'example-a/b.jpg',
      'example-a\\b.jpg',
      'example-a.b.jpg',
    ];
    for (const file of bad) expect(TemplateSchema.safeParse(template(file)).success, file).toBe(false);
  });

  it('cannot also be a fixed reference (those are sent to the video model)', () => {
    const result = TemplateSchema.safeParse({
      ...template('example-product.jpg'),
      fixedReferences: [{ key: 'size', file: 'Example-Product.jpg', label: 'x', role: 'y' }],
    });
    expect(result.success).toBe(false);
  });

  it('is replaced by a URL in the customer DTO, versioned and only when the file exists', () => {
    const parsed = TemplateSchema.parse(template('example-product.jpg'));
    const [slot] = toPublicTemplateDto(parsed, { product: 'v1' }).inputSchema.imageSlots;
    expect(slot).not.toHaveProperty('example');
    expect(slot!.exampleUrl).toBe('/api/templates/demo/slots/product/example?v=v1');
    expect(toPublicTemplateDto(parsed, {}).inputSchema.imageSlots[0]!.exampleUrl).toBeNull();
    expect(toPublicTemplateDto(parsed).inputSchema.imageSlots[0]!.exampleUrl).toBe(
      '/api/templates/demo/slots/product/example',
    );
    // A slot named like an Object.prototype member must not pick up an inherited value.
    const odd = TemplateSchema.parse(template('example-x.jpg', 'constructor'));
    expect(toPublicTemplateDto(odd, {}).inputSchema.imageSlots[0]!.exampleUrl).toBeNull();
  });

  it('paths and admin response schema', () => {
    expect(ApiPaths.templateSlotExample('demo', 'product')).toBe('/api/templates/demo/slots/product/example');
    expect(AdminApiPaths.templateSlotExample('demo', 'product')).toBe(
      '/api/admin/templates/demo/slots/product/example',
    );
    expect(SlotExampleResSchema.parse({ slug: 'demo', slotKey: 'product', example: null }).example).toBeNull();
  });
});
