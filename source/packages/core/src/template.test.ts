import { describe, expect, it } from 'vitest';
import {
  ShotConfigSchema,
  AgentConfigSchema,
  FixedReferenceSchema,
  ImageSlotSchema,
  PublicTemplateDtoSchema,
  TemplateSchema,
  TextFieldSchema,
  fixedReferenceId,
  fixedReferenceMime,
  parseFixedReferenceId,
  resolveAgentModel,
  toPublicTemplateDto,
  validateTemplateAgainstModels,
  type TemplateJsonInput,
} from './template.js';
import { defineVideoModelInfo, effectiveMaxRefImages, effectivePromptMaxChars } from './provider.js';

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

  it('allows a template without image slots (fixed references only, T-917)', () => {
    const t = validTemplate();
    t.inputSchema.imageSlots = [];
    t.fixedReferences = [{ key: 'sizeRef', file: 'ref-size.jpg', label: 'Cỡ hộp', role: 'size reference' }];
    expect(TemplateSchema.safeParse(t).success).toBe(true);
  });

  it('rejects duplicate keys across text fields and image slots', () => {
    const t = validTemplate();
    t.inputSchema.imageSlots[0]!.key = 'storeName';
    const r = TemplateSchema.safeParse(t);
    expect(r.success).toBe(false);
    if (!r.success)
      expect(r.error.issues.some((i) => i.message.includes('duplicate key'))).toBe(true);
  });

  it('rejects total imageSlots max + fixedReferences > REF_IMAGES_HARD_CEILING', () => {
    const t = validTemplate();
    t.inputSchema.imageSlots[2]!.max = 46; // 3 + 2 + 46 = 51
    const r = TemplateSchema.safeParse(t);
    expect(r.success).toBe(false);
    if (!r.success)
      expect(r.error.issues.some((i) => i.message.includes('REF_IMAGES_HARD_CEILING'))).toBe(true);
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

describe('fixedReferences (T-917)', () => {
  const fixed = (key: string, file = `ref-${key}.jpg`) => ({
    key,
    file,
    label: `Ảnh ${key}`,
    role: `role of ${key}`,
  });

  it('defaults to [] so older templates parse unchanged', () => {
    expect(TemplateSchema.parse(validTemplate()).fixedReferences).toEqual([]);
  });

  it('counts toward REF_IMAGES_HARD_CEILING together with imageSlots', () => {
    const t = validTemplate(); // slots max 3 + 2 + 1 = 6
    t.inputSchema.imageSlots[2]!.max = 41; // 46
    t.fixedReferences = [fixed('a'), fixed('b'), fixed('c'), fixed('d')]; // 50
    expect(TemplateSchema.safeParse(t).success).toBe(true);
    t.fixedReferences.push(fixed('e')); // 51
    const r = TemplateSchema.safeParse(t);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.message.includes('REF_IMAGES_HARD_CEILING'))).toBe(true);
  });

  it('keys are unique across textFields, imageSlots and fixedReferences', () => {
    const t = validTemplate();
    t.fixedReferences = [fixed('product')];
    const r = TemplateSchema.safeParse(t);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.message.includes('duplicate key'))).toBe(true);
    const t2 = validTemplate();
    t2.fixedReferences = [fixed('a'), fixed('a', 'other.png')];
    expect(TemplateSchema.safeParse(t2).success).toBe(false);
  });

  it('file must be a plain jpg/png/webp name', () => {
    for (const file of ['../x.jpg', 'a/b.jpg', 'x.gif', 'x', '.jpg', 'x.mp4']) {
      expect(FixedReferenceSchema.safeParse({ ...fixed('a'), file }).success).toBe(false);
    }
    for (const file of ['ref-a.jpg', 'Ref_1.PNG', 'a.b.webp']) {
      expect(FixedReferenceSchema.safeParse({ ...fixed('a'), file }).success).toBe(true);
    }
  });

  it('id helpers round-trip and mime follows the extension', () => {
    expect(fixedReferenceId('sizeRef')).toBe('fixed:sizeRef');
    expect(parseFixedReferenceId('fixed:sizeRef')).toBe('sizeRef');
    expect(parseFixedReferenceId('3b241101-e2bb-4255-8caf-4136c566a962')).toBeNull();
    expect(parseFixedReferenceId('fixed:../x')).toBeNull();
    expect(parseFixedReferenceId('fixed:')).toBeNull();
    expect(fixedReferenceMime('a.JPG')).toBe('image/jpeg');
    expect(fixedReferenceMime('a.png')).toBe('image/png');
    expect(fixedReferenceMime('a.webp')).toBe('image/webp');
    expect(fixedReferenceMime('a.gif')).toBeNull();
  });

  it('is not part of the customer DTO', () => {
    const t = TemplateSchema.parse({ ...validTemplate(), fixedReferences: [fixed('a')] });
    const dto = toPublicTemplateDto(t);
    expect(JSON.stringify(dto)).not.toContain('ref-a.jpg');
    expect(dto).not.toHaveProperty('fixedReferences');
  });

  it('validateTemplateAgainstModels checks fixed + customer images against the model', () => {
    const t = TemplateSchema.parse({ ...validTemplate(), fixedReferences: [fixed('a')] }); // 6 + 1 = 7
    const problems = validateTemplateAgainstModels(t, [geminiModel]); // gemini max 6
    expect(problems.some((p) => p.includes('reference images exceed the limit of 6'))).toBe(true);
    const big = defineVideoModelInfo({ ...geminiModel, maxRefImages: 10 });
    expect(validateTemplateAgainstModels(t, [big])).toEqual([]);
    // fixed-only template satisfies minRefImages 1; an empty one does not
    const only = TemplateSchema.parse({
      ...validTemplate(),
      inputSchema: { textFields: [], imageSlots: [] },
      fixedReferences: [fixed('a')],
    });
    expect(validateTemplateAgainstModels(only, [geminiModel])).toEqual([]);
    const none = TemplateSchema.parse({
      ...validTemplate(),
      inputSchema: { textFields: [], imageSlots: [] },
    });
    expect(validateTemplateAgainstModels(none, [geminiModel]).some((p) => p.includes('below the minimum'))).toBe(true);
  });
});

describe('select fields (T-917)', () => {
  const selectField = (over: Record<string, unknown> = {}) => ({
    key: 'style',
    label: 'Phong cách',
    type: 'select',
    options: [
      { value: 'warm', label: 'Ấm áp' },
      { value: 'fun', label: 'Vui nhộn' },
    ],
    ...over,
  });
  const withField = (field: unknown) => {
    const t = validTemplate();
    (t.inputSchema.textFields as unknown[]).push(field);
    return TemplateSchema.safeParse(t);
  };

  it('text is the default type and options are optional for it (backward compatible)', () => {
    const t = TemplateSchema.parse(validTemplate());
    expect(t.inputSchema.textFields.every((f) => f.type === 'text' && f.options === undefined)).toBe(true);
  });

  it('accepts a select with 2-12 unique options', () => {
    expect(withField(selectField()).success).toBe(true);
    const twelve = Array.from({ length: 12 }, (_, i) => ({ value: `v${i}`, label: `L${i}` }));
    expect(withField(selectField({ options: twelve })).success).toBe(true);
  });

  it('rejects a select with < 2 or > 12 options, missing options, duplicates, over-long value', () => {
    expect(withField(selectField({ options: [{ value: 'a', label: 'A' }] })).success).toBe(false);
    expect(withField(selectField({ options: undefined })).success).toBe(false);
    const thirteen = Array.from({ length: 13 }, (_, i) => ({ value: `v${i}`, label: `L${i}` }));
    expect(withField(selectField({ options: thirteen })).success).toBe(false);
    const dup = [
      { value: 'a', label: 'A' },
      { value: 'a', label: 'B' },
    ];
    expect(withField(selectField({ options: dup })).success).toBe(false);
    const tooLong = [
      { value: 'x'.repeat(11), label: 'A' },
      { value: 'b', label: 'B' },
    ];
    expect(withField(selectField({ options: tooLong, maxLength: 10 })).success).toBe(false);
    expect(withField(selectField({ type: 'dropdown' })).success).toBe(false);
  });
});

describe('model limits helpers (T-917)', () => {
  it('effectivePromptMaxChars: documented limit, 20 000 when undocumented, never above 25 000', () => {
    expect(effectivePromptMaxChars(defineVideoModelInfo({ ...geminiModel }))).toBe(20_000);
    const magi = defineVideoModelInfo({
      ...geminiModel,
      prompt: { required: true, minChars: 1, maxChars: 15_000 },
    });
    expect(effectivePromptMaxChars(magi)).toBe(15_000);
    const huge = defineVideoModelInfo({
      ...geminiModel,
      prompt: { required: true, minChars: 1, maxChars: 100_000 },
    });
    expect(effectivePromptMaxChars(huge)).toBe(25_000);
  });

  it('effectiveMaxRefImages: the model limit (T-944), bounded by the documented count and the ceiling', () => {
    expect(effectiveMaxRefImages(geminiModel)).toBe(6);
    expect(effectiveMaxRefImages(defineVideoModelInfo({ ...geminiModel, maxRefImages: 50 }))).toBe(50);
    expect(effectiveMaxRefImages(defineVideoModelInfo({ ...geminiModel, maxRefImages: 500 }))).toBe(50);
    const images = { ...geminiModel.inputs.images, maxCount: 4 };
    expect(effectiveMaxRefImages({ ...geminiModel, inputs: { ...geminiModel.inputs, images } })).toBe(4);
  });
});

describe('template.shotConfig (T-951)', () => {
  const ok = { minShots: 6, maxShots: 9, minClaimShots: 1, maxClaimShots: 3 };
  it('accepts a valid budget and rejects out-of-range or crossed values', () => {
    expect(ShotConfigSchema.parse(ok)).toEqual(ok);
    for (const bad of [
      { minShots: 3 },
      { maxShots: 16 },
      { minShots: 10 },
      { minClaimShots: 0 },
      { maxClaimShots: 6 },
      { minClaimShots: 4 },
      { maxShots: 4, minShots: 4, maxClaimShots: 5 },
      { minShots: 6.5 },
      { maxClaimShots: undefined },
    ]) {
      expect(ShotConfigSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
    }
  });
});
