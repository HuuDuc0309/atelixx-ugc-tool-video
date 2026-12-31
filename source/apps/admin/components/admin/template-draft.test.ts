// Pure draft model: validation mirrors contracts/01-template.md, so the editor can block a save
// without the api. No DOM involved.
import { describe, expect, it } from 'vitest';
import { defineVideoModelInfo, type AdminVideoModelDto, type Template } from '@ugc/core';
import {
  draftFromAdminDto,
  durationOptions,
  emptyTemplateDraft,
  issueMap,
  issuesFromServerErrors,
  normalizeTemplateDraft,
  refImageLimitHint,
  toTemplateJson,
  validateTemplateDraft,
} from './template-draft';
import { mockAdminTemplates, mockVideoModels } from '@/lib/mock/data';

const models: AdminVideoModelDto[] = mockVideoModels;

function draft(): Template {
  return normalizeTemplateDraft(
    {
      slug: 'counter-promo',
      name: 'Video tại quầy',
      description: 'Giới thiệu sản phẩm ngay quầy.',
      enabled: true,
      order: 1,
      inputSchema: {
        textFields: [
          { key: 'storeName', label: 'Tên cửa hàng', type: 'text', required: true, maxLength: 60, multiline: false },
        ],
        imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 }],
      },
      video: { provider: 'gemini', model: 'veo-omni', params: { durationSec: 8, aspectRatio: '9:16' } },
      agent: { model: null },
      instructionsFile: 'instructions.md',
      skills: ['video-prompt-writing'],
      rules: ['abbott-content.md'],
    },
    'counter-promo',
  );
}

describe('template-draft — serialization', () => {
  it('writes a stable template.json without empty optional fields', () => {
    const json = toTemplateJson(draft());
    expect(json.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(json);
    expect(parsed.slug).toBe('counter-promo');
    expect(parsed.inputSchema.textFields[0]).toEqual({
      key: 'storeName',
      label: 'Tên cửa hàng',
      required: true,
      maxLength: 60,
      multiline: false,
    });
    expect(parsed.inputSchema.imageSlots[0]).toEqual({
      key: 'product',
      label: 'Ảnh sản phẩm',
      min: 1,
      max: 2,
    });
    expect('cover' in parsed).toBe(false);
    expect('preview' in parsed).toBe(false);
    expect(toTemplateJson(draft())).toBe(json);
  });

  // T-936: the api deletes a picture that a saved template.json no longer names.
  it('keeps a slot example image through load and save', () => {
    const slot = { key: 'product', label: 'Ảnh', min: 1, max: 1, example: 'example-product.jpg' };
    const loaded = normalizeTemplateDraft({ ...draft(), inputSchema: { textFields: [], imageSlots: [slot] } }, 'x');
    expect(JSON.parse(toTemplateJson(loaded)).inputSchema.imageSlots[0]).toEqual(slot);
  });

  it('normalizes an invalid list item so the form can still show and fix it', () => {
    const invalid = mockAdminTemplates.find((t) => !t.valid)!;
    const normalized = draftFromAdminDto(invalid);
    expect(normalized.slug).toBe('mau-loi');
    expect(normalized.inputSchema.imageSlots).toEqual([]);
    expect(normalized.fixedReferences).toEqual([]);
    const issues = issueMap(validateTemplateDraft(normalized, models));
    // No image slot is fine by itself since T-917 (fixed images); the unknown model is what blocks.
    expect(issues['video.model']).toBe('Model video không có trong danh sách.');
    expect(issues['inputSchema.imageSlots']).toBeUndefined();
  });

  it('offers only the durations the selected model allows', () => {
    const gemini = models.find((m) => m.model === 'veo-omni');
    const wan = models.find((m) => m.model === 'wan-3');
    expect(durationOptions(gemini)).toEqual([4, 6, 8]);
    expect(durationOptions(wan)?.slice(0, 3)).toEqual([3, 4, 5]);
    expect(durationOptions(undefined)).toEqual([]);
  });
});

describe('template-draft — validation', () => {
  it('accepts a valid draft', () => {
    expect(validateTemplateDraft(draft(), models)).toEqual([]);
  });

  it('points every problem at the field that caused it', () => {
    const bad: Template = {
      ...draft(),
      name: '   ',
      inputSchema: {
        textFields: [
          { key: 'storeName', label: '', type: 'text', required: true, maxLength: 0, multiline: false },
          { key: 'storeName', label: 'Trùng', type: 'text', required: false, maxLength: 20, multiline: false },
        ],
        imageSlots: [{ key: 'product', label: 'Ảnh', min: 3, max: 1 }],
      },
      video: { provider: 'gemini', model: 'veo-omni', params: { durationSec: 5, aspectRatio: '9:16' } },
    };
    const issues = issueMap(validateTemplateDraft(bad, models));
    expect(issues.name).toBe('Tên mẫu không được để trống.');
    expect(issues['inputSchema.textFields.0.label']).toBe('Nhãn không được để trống.');
    expect(issues['inputSchema.textFields.0.maxLength']).toBe('Độ dài tối đa từ 1 đến 1000.');
    expect(issues['inputSchema.textFields.1.key']).toBe('Trùng mã với mục khác.');
    expect(issues['inputSchema.imageSlots.0.min']).toBe(
      'Số ảnh tối thiểu phải nhỏ hơn hoặc bằng tối đa.',
    );
    expect(issues['video.params.durationSec']).toContain('không hợp lệ');
  });

  it('rejects a model that is not in the list and image counts over its limit', () => {
    const unknown = { ...draft(), video: { ...draft().video, model: 'khong-co' } };
    expect(issueMap(validateTemplateDraft(unknown, models))['video.model']).toBe(
      'Model video không có trong danh sách.',
    );

    const many = {
      ...draft(),
      inputSchema: {
        textFields: [],
        imageSlots: [{ key: 'product', label: 'Ảnh', min: 0, max: 6 }],
      },
    };
    expect(issueMap(validateTemplateDraft(many, models))['inputSchema.imageSlots']).toBe(
      'Model này nhận tối đa 3 ảnh tham chiếu (gồm ảnh cố định 0, ảnh khách tối đa 6).',
    );
  });

  it('counts fixed images in the model budget and needs at least one image overall (T-917)', () => {
    const withFixed = (n: number, slotMax: number): Template => ({
      ...draft(),
      inputSchema: {
        textFields: [],
        imageSlots: slotMax > 0 ? [{ key: 'product', label: 'Ảnh', min: 0, max: slotMax }] : [],
      },
      fixedReferences: Array.from({ length: n }, (_, i) => ({
        key: `ref${i}`,
        file: `ref-ref${i}.jpg`,
        label: `Ảnh ${i}`,
        role: 'size reference',
      })),
    });
    // the mock model takes 3 images: 2 fixed + 2 customer = 4 is too many, 2 + 1 fits
    expect(issueMap(validateTemplateDraft(withFixed(2, 2), models))['inputSchema.imageSlots']).toContain('tối đa 3');
    expect(issueMap(validateTemplateDraft(withFixed(2, 1), models))['inputSchema.imageSlots']).toBeUndefined();
    // fixed images only (no slot) is valid; nothing at all is not
    expect(validateTemplateDraft(withFixed(1, 0), models)).toEqual([]);
    expect(issueMap(validateTemplateDraft(withFixed(0, 0), models))['inputSchema.imageSlots']).toContain('ít nhất 1 ảnh');
  });

  it('follows the image limit of the selected model (T-944)', () => {
    const model = (name: string, maxRefImages: number): AdminVideoModelDto => ({
      ...defineVideoModelInfo({
        provider: 'gemini',
        model: name,
        label: name,
        durations: [8],
        aspectRatios: ['9:16'],
        maxRefImages,
        minRefImages: 1,
      }),
      configured: true,
    });
    const list = [model('takes-50', 50), model('takes-10', 10)];
    const withModel = (name: string): Template => ({
      ...draft(),
      inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 0, max: 14 }] },
      video: { ...draft().video, model: name },
    });

    expect(validateTemplateDraft(withModel('takes-50'), list)).toEqual([]);
    const issues = issueMap(validateTemplateDraft(withModel('takes-10'), list));
    expect(issues['inputSchema.imageSlots']).toBe(
      'Model này nhận tối đa 10 ảnh tham chiếu (gồm ảnh cố định 0, ảnh khách tối đa 14).',
    );
    expect(issues['inputSchema.imageSlots.0.max']).toBe('Số ảnh tối đa từ 1 đến 10.');
    expect(refImageLimitHint(list[0]!, withModel('takes-50'))).toContain('tối đa 50 ảnh');
    expect(refImageLimitHint(list[1]!, withModel('takes-10'))).toContain('tối đa 10 ảnh');
    expect(refImageLimitHint(list[1]!, withModel('takes-10'))).toContain('Đang dùng 14.');
  });

  it('validates fixed image fields and a select field (T-917)', () => {
    const bad: Template = {
      ...draft(),
      inputSchema: {
        textFields: [
          { key: 'style', label: 'Phong cách', type: 'select', required: false, maxLength: 5, multiline: false, options: [{ value: 'a', label: 'A' }] },
          { key: 'tone', label: 'Giọng', type: 'select', required: false, maxLength: 5, multiline: false, options: [
            { value: 'warm', label: 'Ấm' },
            { value: 'warm', label: 'Ấm 2' },
          ] },
          { key: 'long', label: 'Dài', type: 'select', required: false, maxLength: 3, multiline: false, options: [
            { value: 'abcd', label: 'X' },
            { value: 'b', label: 'Y' },
          ] },
        ],
        imageSlots: [{ key: 'product', label: 'Ảnh', min: 0, max: 1 }],
      },
      fixedReferences: [
        { key: 'product', file: 'ref-product.jpg', label: '', role: '' },
        { key: 'ok', file: 'ref-ok.gif', label: 'Ổn', role: 'x' },
      ],
    };
    const issues = issueMap(validateTemplateDraft(bad, models));
    expect(issues['inputSchema.textFields.0.options']).toBe('Ô chọn cần từ 2 đến 12 lựa chọn.');
    expect(issues['inputSchema.textFields.1.options']).toBe('Có giá trị lựa chọn bị trùng.');
    expect(issues['inputSchema.textFields.2.options']).toContain('dài hơn độ dài tối đa');
    expect(issues['fixedReferences.0.key']).toBe('Trùng mã với mục khác.');
    expect(issues['fixedReferences.0.label']).toBe('Tên gọi không được để trống.');
    expect(issues['fixedReferences.0.role']).toBe('Vai trò của ảnh không được để trống.');
    expect(issues['fixedReferences.1.file']).toContain('JPG, PNG hoặc WEBP');
  });

  it('writes a select and the fixed images to template.json, and a plain text field stays unchanged', () => {
    const d: Template = {
      ...draft(),
      inputSchema: {
        textFields: [
          ...draft().inputSchema.textFields,
          { key: 'style', label: 'Phong cách', type: 'select', required: true, maxLength: 20, multiline: false, options: [
            { value: 'warm', label: 'Ấm áp' },
            { value: 'fun', label: 'Vui nhộn' },
          ] },
        ],
        imageSlots: draft().inputSchema.imageSlots,
      },
      fixedReferences: [{ key: 'sizeRef', file: 'ref-sizeRef.jpg', label: 'Cỡ hộp', role: 'size reference' }],
    };
    const parsed = JSON.parse(toTemplateJson(d));
    expect('type' in parsed.inputSchema.textFields[0]).toBe(false);
    expect(parsed.inputSchema.textFields[1]).toMatchObject({ type: 'select', options: [{ value: 'warm', label: 'Ấm áp' }, { value: 'fun', label: 'Vui nhộn' }] });
    expect(parsed.fixedReferences).toEqual([{ key: 'sizeRef', file: 'ref-sizeRef.jpg', label: 'Cỡ hộp', role: 'size reference' }]);
    expect(Object.keys(parsed).indexOf('fixedReferences')).toBe(Object.keys(parsed).indexOf('inputSchema') + 1);
    // round trip
    expect(toTemplateJson(normalizeTemplateDraft(parsed, 'counter-promo'))).toBe(toTemplateJson(d));
    // an empty list is not written at all
    expect('fixedReferences' in JSON.parse(toTemplateJson(draft()))).toBe(false);
  });

  it('starts a new template from a usable default', () => {
    const fresh = emptyTemplateDraft('mau-moi', 'Mẫu mới');
    const issues = issueMap(validateTemplateDraft(fresh, models));
    // Only the video model is missing on a fresh draft.
    expect(Object.keys(issues)).toEqual(['video.model']);
  });
});

describe('template-draft — api 422 errors', () => {
  it('turns "<path>: <zod message>" into Vietnamese per-field messages', () => {
    const issues = issueMap(
      issuesFromServerErrors([
        'inputSchema.textFields.0.label: Too small: expected string to have >=1 characters',
        'video.params.durationSec: durationSec 5 not allowed for gemini/veo-omni (allowed: 4, 6, 8)',
        'slug: Invalid string: must match pattern /^[a-z0-9][a-z0-9-]{1,48}$/',
        'something: weird internal detail',
      ]),
    );
    expect(issues['inputSchema.textFields.0.label']).toBe('Không được để trống.');
    expect(issues['video.params.durationSec']).toBe('Thông số không hợp lệ cho model đã chọn.');
    expect(issues.slug).toBe('Mã mẫu không hợp lệ.');
    expect(issues.something).toBe('Giá trị chưa hợp lệ.');
    // Technical detail never reaches the admin UI.
    expect(Object.values(issues).join(' ')).not.toMatch(/expected string|not allowed|pattern/);
  });

  it('pins model-level T-917 errors (no field path) under the image / fixed image section', () => {
    const issues = issueMap(
      issuesFromServerErrors([
        'reference images exceed the limit of 6 for gemini/veo-omni (fixedReferences 5 + imageSlots max 2)',
        'fixedReferences "ghost" - file "ref-ghost.jpg" does not exist (templates/x/ref-ghost.jpg)',
        'inputSchema.textFields.0.options: select needs 2-12 options (got 1)',
      ]),
    );
    expect(issues['inputSchema.imageSlots']).toBe('Tổng số ảnh (cố định + khách) vượt giới hạn của model.');
    expect(issues.fixedReferences).toBe('Không tìm thấy mục này trong work_space.');
    expect(issues['inputSchema.textFields.0.options']).toBe('Ô chọn chưa hợp lệ: cần 2–12 lựa chọn, giá trị không trùng.');
  });
});

describe('voice (T-925)', () => {
  it('a template without voice stays free of the key and round-trips unchanged', () => {
    const d = draft();
    expect(d.voice).toBeUndefined();
    expect(JSON.parse(toTemplateJson(d))).not.toHaveProperty('voice');
  });

  it('keeps voice through normalize + toTemplateJson, and drops it when turned off', () => {
    const d = normalizeTemplateDraft(
      { ...JSON.parse(toTemplateJson(draft())), voice: { provider: 'elevenlabs', voiceId: 'abc_123', speed: 1.1 } },
      'counter-promo',
    );
    expect(d.voice).toEqual({ provider: 'elevenlabs', voiceId: 'abc_123', speed: 1.1 });
    expect(JSON.parse(toTemplateJson(d)).voice).toEqual({ provider: 'elevenlabs', voiceId: 'abc_123', speed: 1.1 });
    const { voice: _off, ...rest } = d;
    expect(JSON.parse(toTemplateJson(rest))).not.toHaveProperty('voice');
  });

  it('keeps the voice tempo (T-939) and refuses one outside 1.0-1.5', () => {
    const d = normalizeTemplateDraft(
      { ...JSON.parse(toTemplateJson(draft())), voice: { provider: 'elevenlabs', voiceId: 'abc_123', tempo: 1.4 } },
      'x',
    );
    expect(JSON.parse(toTemplateJson(d)).voice).toEqual({ provider: 'elevenlabs', voiceId: 'abc_123', tempo: 1.4 });
    const issues = issueMap(validateTemplateDraft({ ...d, voice: { provider: 'elevenlabs', voiceId: 'ok', tempo: 1.6 } }, models));
    expect(issues['voice.tempo']).toContain('1.0 đến 1.5');
  });

  it('refuses the placeholder voiceId, a bad id and out-of-range numbers', () => {
    const base = draft();
    const check = (voice: Template['voice']) =>
      issueMap(validateTemplateDraft({ ...base, ...(voice ? { voice } : {}) }, models));
    expect(check({ provider: 'elevenlabs', voiceId: 'CHON_GIONG_O_ADMIN' })['voice.voiceId']).toContain('Chưa chọn giọng');
    expect(check({ provider: 'elevenlabs', voiceId: 'bad id!' })['voice.voiceId']).toContain('Mã giọng');
    const ranges = check({ provider: 'elevenlabs', voiceId: 'ok', stability: 2, speed: 3 });
    expect(ranges['voice.stability']).toBeTruthy();
    expect(ranges['voice.speed']).toBeTruthy();
    expect(check({ provider: 'elevenlabs', voiceId: 'ok', speed: 1 })).toEqual({});
  });
});

describe('shotConfig (T-951)', () => {
  const shotConfig = { minShots: 6, maxShots: 9, minClaimShots: 1, maxClaimShots: 3 };
  const base = emptyTemplateDraft('shots', 'Shots');
  const flagged = (raw: unknown) =>
    validateTemplateDraft(normalizeTemplateDraft({ ...base, shotConfig: raw }, 'shots'), []).some(
      (i) => i.path === 'shotConfig',
    );

  it('round-trips, omits an unset one, and flags partial or invalid values', () => {
    const json = JSON.parse(toTemplateJson(normalizeTemplateDraft({ ...base, shotConfig }, 'shots')));
    expect(json.shotConfig).toEqual(shotConfig);
    expect(JSON.parse(toTemplateJson(normalizeTemplateDraft({ ...base, shotConfig: {} }, 'shots')))).not.toHaveProperty(
      'shotConfig',
    );
    expect(flagged(shotConfig)).toBe(false);
    expect(flagged(undefined)).toBe(false);
    expect(flagged({ minShots: 6 })).toBe(true);
    expect(flagged({ ...shotConfig, minShots: 10 })).toBe(true);
  });
});
