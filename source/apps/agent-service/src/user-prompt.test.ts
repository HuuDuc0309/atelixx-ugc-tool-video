import type { ProjectContextDto } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { buildUserPrompt } from './user-prompt.js';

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
          { key: 'brand', label: 'Thương hiệu', required: true, maxLength: 80, multiline: false },
          { key: 'promo', label: 'Ưu đãi', required: false, maxLength: 120, multiline: false },
        ],
        imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 }],
      },
      video: { provider: 'gemini', model: 'gemini-omni', params: { durationSec: 8, aspectRatio: '9:16' } },
      agent: { model: null },
      instructionsFile: 'instructions.md',
      skills: ['video-prompt-writing'],
      rules: ['abbott-content.md'],
    },
    instructions: 'Quay cận cảnh hộp sữa.',
    rules: [{ name: 'abbott-content', content: 'Không chỉnh sửa bao bì.' }],
    referenceImages: [{ id: 'img1', slot: 'product', slotLabel: 'Ảnh sản phẩm', mime: 'image/jpeg' }],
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
});
