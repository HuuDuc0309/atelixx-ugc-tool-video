import { describe, expect, it } from 'vitest';
import {
  AgentConfigSchema,
  ImageSlotSchema,
  PublicTemplateDtoSchema,
  TemplateSchema,
  TextFieldSchema,
  resolveAgentModel,
  toPublicTemplateDto,
  validateTemplateAgainstModels,
  type TemplateJsonInput,
} from './template.js';
import { defineVideoModelInfo } from './provider.js';

const validTemplate = (): TemplateJsonInput => ({
  slug: 'counter-promo',
  name: 'Khuyến mãi tại quầy',
  cover: 'cover.jpg',
  inputSchema: {
    textFields: [
      { key: 'storeName', label: 'Tên cửa hàng', required: true },
      { key: 'deal', label: 'Ưu đãi' },
    ],
    imageSlots: [
      { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 },
      { key: 'character', label: 'Ảnh nhân vật', min: 1, max: 2 },
      { key: 'store', label: 'Ảnh cửa hàng', min: 0, max: 1 },
    ],
  },
  video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
});

const geminiModel = defineVideoModelInfo({
  provider: 'gemini',
  model: 'gemini-omni-1.1-flash',
  label: 'Gemini Omni',
  durations: { min: 3, max: 10 },
  aspectRatios: ['9:16', '16:9'],
  maxRefImages: 6,
  minRefImages: 1,
});

describe('TemplateSchema', () => {
  it('parses a valid template and applies defaults', () => {
    const t = TemplateSchema.parse(validTemplate());
    expect(t.description).toBe('');
    expect(t.enabled).toBe(true);
    expect(t.order).toBe(0);
    expect(t.agent).toEqual({ model: null });
    expect(t.instructionsFile).toBe('instructions.md');
    expect(t.skills).toEqual([]);
    expect(t.rules).toEqual([]);
    expect(t.video.params.aspectRatio).toBe('9:16');
    expect(t.inputSchema.textFields[0]).toMatchObject({
      required: true,
      maxLength: 200,
      multiline: false,
    });
    expect(t.inputSchema.textFields[1]?.required).toBe(false);
  });

  it('rejects bad slug', () => {
    expect(TemplateSchema.safeParse({ ...validTemplate(), slug: 'Bad_Slug' }).success).toBe(false);
    expect(TemplateSchema.safeParse({ ...validTemplate(), slug: 'a' }).success).toBe(false);
  });

  it('requires at least one image slot', () => {
    const t = validTemplate();
    t.inputSchema.imageSlots = [];
    expect(TemplateSchema.safeParse(t).success).toBe(false);
  });

  it('rejects duplicate keys across text fields and image slots', () => {
    const t = validTemplate();
    t.inputSchema.imageSlots[0]!.key = 'storeName';
    const r = TemplateSchema.safeParse(t);
    expect(r.success).toBe(false);
    if (!r.success)
      expect(r.error.issues.some((i) => i.message.includes('duplicate key'))).toBe(true);
  });

  it('rejects total imageSlots max > MAX_REF_IMAGES', () => {
    const t = validTemplate();
    t.inputSchema.imageSlots[2]!.max = 2; // 3 + 2 + 2 = 7
    const r = TemplateSchema.safeParse(t);
    expect(r.success).toBe(false);
    if (!r.success)
      expect(r.error.issues.some((i) => i.message.includes('MAX_REF_IMAGES'))).toBe(true);
  });

  it('rejects unknown provider and out-of-range duration', () => {
    const t1 = validTemplate();
    (t1.video as { provider: string }).provider = 'openai';
    expect(TemplateSchema.safeParse(t1).success).toBe(false);
    const t2 = validTemplate();
    t2.video.params.durationSec = 31;
    expect(TemplateSchema.safeParse(t2).success).toBe(false);
  });
});

describe('TextFieldSchema / ImageSlotSchema', () => {
  it('validates key format', () => {
    expect(TextFieldSchema.safeParse({ key: '1abc', label: 'x' }).success).toBe(false);
    expect(TextFieldSchema.safeParse({ key: 'a_b1', label: 'x' }).success).toBe(true);
  });
  it('refines min <= max', () => {
    expect(ImageSlotSchema.safeParse({ key: 'a', label: 'x', min: 3, max: 2 }).success).toBe(false);
    expect(ImageSlotSchema.safeParse({ key: 'a', label: 'x', min: 2, max: 2 }).success).toBe(true);
  });
});

describe('template helpers', () => {
  it('validateTemplateAgainstModels checks model existence and limits', () => {
    const t = TemplateSchema.parse(validTemplate());
    expect(validateTemplateAgainstModels(t, [geminiModel])).toEqual([]);
    expect(validateTemplateAgainstModels(t, [])).toHaveLength(1);
    const long = TemplateSchema.parse({
      ...validTemplate(),
      video: { ...validTemplate().video, params: { durationSec: 20 } },
    });
    expect(validateTemplateAgainstModels(long, [geminiModel])[0]).toMatch(/durationSec/);
  });

  it('video.resolution is optional and checked against the model resolutions', () => {
    expect(TemplateSchema.parse(validTemplate()).video.resolution).toBeUndefined();
    const withRes = (resolution: string) =>
      TemplateSchema.parse({ ...validTemplate(), video: { ...validTemplate().video, resolution } });
    // model without a resolution list accepts anything
    expect(validateTemplateAgainstModels(withRes('720p'), [geminiModel])).toEqual([]);
    const listed = {
      ...geminiModel,
      output: { ...geminiModel.output, resolutions: ['720p'] },
    };
    expect(validateTemplateAgainstModels(withRes('720p'), [listed])).toEqual([]);
    expect(validateTemplateAgainstModels(withRes('1080p'), [listed])[0]).toMatch(/resolution 1080p/);
  });

  it('toPublicTemplateDto strips internal fields', () => {
    const dto = toPublicTemplateDto(TemplateSchema.parse(validTemplate()));
    expect(Object.keys(dto).sort()).toEqual([
      'coverUrl',
      'description',
      'inputSchema',
      'name',
      'previewDurationSec',
      'previewUrl',
      'slug',
    ]);
    expect(dto.coverUrl).toBe('/api/templates/counter-promo/cover');
    const noCover = toPublicTemplateDto(
      TemplateSchema.parse({ ...validTemplate(), cover: undefined }),
    );
    expect(noCover.coverUrl).toBeNull();
    // no preview file → no preview fields (card falls back to the cover)
    expect(dto.previewUrl).toBeNull();
    expect(dto.previewDurationSec).toBeNull();
    const withPreview = toPublicTemplateDto(
      TemplateSchema.parse({ ...validTemplate(), preview: 'preview.mp4' }),
    );
    expect(withPreview.previewUrl).toBe('/api/templates/counter-promo/preview');
    expect(withPreview.previewDurationSec).toBe(validTemplate().video.params.durationSec);
  });

  it('PublicTemplateDtoSchema tolerates an older api without preview fields', () => {
    const { previewUrl: _u, previewDurationSec: _d, ...legacy } = toPublicTemplateDto(
      TemplateSchema.parse(validTemplate()),
    );
    const parsed = PublicTemplateDtoSchema.parse(legacy);
    expect(parsed.previewUrl).toBeNull();
    expect(parsed.previewDurationSec).toBeNull();
  });

  it('AgentConfigSchema applies defaults', () => {
    expect(AgentConfigSchema.parse({ defaultModel: 'cc/claude-sonnet' })).toEqual({
      defaultModel: 'cc/claude-sonnet',
      maxTurns: 20,
      extraSystemPrompt: '',
    });
    expect(AgentConfigSchema.safeParse({ defaultModel: '' }).success).toBe(false);
  });

  it('resolveAgentModel follows template → config → env', () => {
    expect(resolveAgentModel({ agent: { model: 'a' } }, { defaultModel: 'b' }, 'c')).toBe('a');
    expect(resolveAgentModel({ agent: { model: null } }, { defaultModel: 'b' }, 'c')).toBe('b');
    expect(resolveAgentModel({ agent: { model: null } }, null, 'c')).toBe('c');
    expect(resolveAgentModel({ agent: { model: null } }, null)).toBeNull();
  });
});
