// Pure draft model: validation mirrors contracts/01-template.md, so the editor can block a save
// without the api. No DOM involved.
import { describe, expect, it } from 'vitest';
import type { AdminVideoModelDto, Template } from '@ugc/core';
import {
  draftFromAdminDto,
  durationOptions,
  emptyTemplateDraft,
  issueMap,
  issuesFromServerErrors,
  normalizeTemplateDraft,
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
          { key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60, multiline: false },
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

  it('normalizes an invalid list item so the form can still show and fix it', () => {
    const invalid = mockAdminTemplates.find((t) => !t.valid)!;
    const normalized = draftFromAdminDto(invalid);
    expect(normalized.slug).toBe('mau-loi');
    expect(normalized.inputSchema.imageSlots).toEqual([]);
    const issues = issueMap(validateTemplateDraft(normalized, models));
    expect(issues['inputSchema.imageSlots']).toBe('Cần ít nhất 1 ô ảnh.');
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
          { key: 'storeName', label: '', required: true, maxLength: 0, multiline: false },
          { key: 'storeName', label: 'Trùng', required: false, maxLength: 20, multiline: false },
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
      'Model này nhận tối đa 3 ảnh tham chiếu.',
    );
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
});
