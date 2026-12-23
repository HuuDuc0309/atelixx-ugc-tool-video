import type { ProjectContextDto } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { buildUserPrompt, todayInVietnam } from './user-prompt.js';

function makeContext(overrides: Partial<ProjectContextDto> = {}): ProjectContextDto {
  const base: ProjectContextDto = {
    project: {
      id: 'p1',
      status: 'running',
      inputValues: { brand: 'Abbott Grow', promo: 'Giảm 20%' },
      note: 'Khách muốn tươi vui',
      templateVersion: 'v1',
      debug: false,
      stub: false,
    },
    run: { id: 'r1', status: 'running' },
    template: {
      slug: 'counter-promo',
      name: 'Khuyến mãi quầy',
      description: '',
      enabled: true,
      order: 0,
      inputSchema: {
        textFields: [
          { key: 'brand', label: 'Thương hiệu', type: 'text', required: true, maxLength: 80, multiline: false },
          { key: 'promo', label: 'Ưu đãi', type: 'text', required: false, maxLength: 120, multiline: false },
        ],
        imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 }],
      },
      fixedReferences: [],
      video: { provider: 'gemini', model: 'gemini-omni', params: { durationSec: 8, aspectRatio: '9:16' } },
      agent: { model: null },
      instructionsFile: 'instructions.md',
      skills: ['video-prompt-writing'],
      rules: ['abbott-content.md'],
    },
    instructions: 'Quay cận cảnh hộp sữa.',
    rules: [{ name: 'abbott-content', content: 'Không chỉnh sửa bao bì.' }],
    referenceImages: [{ id: 'img1', slot: 'product', slotLabel: 'Ảnh sản phẩm', mime: 'image/jpeg' }],
    fixedReferences: [],
    videoLimits: null,
    recentScripts: [],
    agentModel: 'chang-chanh',
    agentConfig: { defaultModel: 'chang-chanh', maxTurns: 20, extraSystemPrompt: '' },
  };
  return { ...base, ...overrides };
}

describe('buildUserPrompt', () => {
  it('renders the contract-09 layout with customer inputs', () => {
    const prompt = buildUserPrompt(makeContext());
    expect(prompt).toContain('Template: Khuyến mãi quầy (counter-promo)');
    expect(prompt).toContain('Model video: gemini/gemini-omni, 8s, 9:16');
    expect(prompt).toContain('- Thương hiệu: Abbott Grow');
    expect(prompt).toContain('- Ưu đãi: Giảm 20%');
    expect(prompt).toContain('Ghi chú thêm của khách: Khách muốn tươi vui');
    expect(prompt).toContain('- img1 — Ảnh sản phẩm (product)');
    expect(prompt).toContain('Hướng dẫn template:\nQuay cận cảnh hộp sữa.');
    expect(prompt).toContain('### abbott-content');
    expect(prompt).toContain('Không chỉnh sửa bao bì.');
  });

  it('uses the "(không có)" placeholder for empty values', () => {
    const prompt = buildUserPrompt(
      makeContext({
        project: { id: 'p1', status: 'running', inputValues: {}, note: '', templateVersion: null, debug: false, stub: false },
        instructions: '',
        rules: [],
        referenceImages: [],
      }),
    );
    expect(prompt).toContain('- Thương hiệu: (không có)');
    expect(prompt).toContain('Ghi chú thêm của khách: (không có)');
    expect(prompt).toContain('Ảnh tham chiếu:\n- (không có)');
    expect(prompt).toContain('Quy tắc:\n(không có)');
  });

  it('starts with today in Asia/Ho_Chi_Minh, even when UTC is still the previous day (T-917)', () => {
    // 2026-12-20 18:30 UTC = 2026-12-21 01:30 in Vietnam (UTC+7).
    const prompt = buildUserPrompt(makeContext(), { now: new Date('2026-12-20T18:30:00.000Z') });
    expect(prompt.split('\n')[0]).toBe('Hôm nay: 2026-12-21 (Asia/Ho_Chi_Minh)');
    expect(todayInVietnam(new Date('2026-12-21T16:59:59.000Z'))).toBe('2026-12-21');
    expect(todayInVietnam(new Date('2026-12-21T17:00:00.000Z'))).toBe('2026-12-22');
    expect(buildUserPrompt(makeContext())).toMatch(/^Hôm nay: \d{4}-\d{2}-\d{2} \(Asia\/Ho_Chi_Minh\)\n/);
  });

  it('lists the template fixed images with id + role, and the model limits', () => {
    const prompt = buildUserPrompt(
      makeContext({
        fixedReferences: [
          { id: 'fixed:sizeRef', key: 'sizeRef', label: 'Cỡ hộp', role: 'size reference: the 4-pack held in a real adult hand', mime: 'image/jpeg' },
        ],
        videoLimits: { maxPromptChars: 15000, maxRefImages: 10 },
      }),
    );
    expect(prompt).toContain('- fixed:sizeRef — size reference: the 4-pack held in a real adult hand (Cỡ hộp)');
    expect(prompt).toContain('Giới hạn: prompt tối đa 15000 ký tự');
    expect(prompt).toContain('tối đa 10 ảnh tham chiếu');
    // customer images stay listed on their own
    expect(prompt).toContain('- img1 — Ảnh sản phẩm (product)');
  });

  it('shows no fixed-image section nor limits line when there are none (older templates)', () => {
    const prompt = buildUserPrompt(makeContext());
    expect(prompt).not.toContain('Ảnh cố định');
    expect(prompt).not.toContain('Giới hạn:');
  });

  it('shows what a select field chose as "label (value)"', () => {
    const base = makeContext();
    const prompt = buildUserPrompt({
      ...base,
      project: { ...base.project, inputValues: { brand: 'Abbott Grow', promo: 'warm' } },
      template: {
        ...base.template,
        inputSchema: {
          ...base.template.inputSchema,
          textFields: [
            base.template.inputSchema.textFields[0]!,
            {
              key: 'promo',
              label: 'Phong cách',
              type: 'select',
              required: false,
              maxLength: 50,
              multiline: false,
              options: [
                { value: 'warm', label: 'Ấm áp' },
                { value: 'fun', label: 'Vui nhộn' },
              ],
            },
          ],
        },
      },
    });
    expect(prompt).toContain('- Phong cách: Ấm áp (warm)');
  });
});
