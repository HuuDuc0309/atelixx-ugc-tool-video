// Admin mock fixtures for NEXT_PUBLIC_USE_MOCK=1. Shapes follow @ugc/core DTOs exactly.
// Hex colors below only live inside generated placeholder images (not UI styling).
import { defineVideoModelInfo } from '@ugc/core';
import type {
  AdminTemplateDto,
  AdminVideoModelDto,
  GenerationLogDto,
  LlmModelDto,
  PublicTemplateDto,
} from '@ugc/core';

/** Public CC0 sample clip (MDN). Real api serves /api/projects/:id/video instead. */
export const MOCK_VIDEO_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';

/** Simple vertical gradient placeholder image as a data: URI. */
export function placeholderImage(label: string, from = '#ff8f29', to = '#50301f'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960"><defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="540" height="960" fill="url(#g)"/><text x="270" y="500" font-family="sans-serif" font-size="44" font-weight="700" fill="#ffffff" fill-opacity="0.85" text-anchor="middle">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const mockTemplates: PublicTemplateDto[] = [
  {
    slug: 'review-cua-hang',
    name: 'Review tại cửa hàng',
    description: 'Chủ cửa hàng giới thiệu sữa Grow ngay tại quầy.',
    coverUrl: placeholderImage('Review', '#ff8f29', '#50301f'),
    previewUrl: null,
    previewDurationSec: null,
    inputSchema: {
      textFields: [
        {
          key: 'storeName',
          label: 'Tên cửa hàng',
          placeholder: 'VD: Cửa hàng sữa Minh Anh',
          type: 'text',
          required: true,
          maxLength: 60,
          multiline: false,
        },
        {
          key: 'promo',
          label: 'Khuyến mãi',
          placeholder: 'VD: Mua 2 tặng 1',
          type: 'text',
          required: false,
          maxLength: 120,
          multiline: false,
        },
      ],
      imageSlots: [
        { key: 'product', label: 'Hộp sữa', hint: 'Chụp rõ mặt trước hộp', min: 1, max: 2 },
        { key: 'store', label: 'Cửa hàng', hint: 'Quầy hoặc mặt tiền', min: 0, max: 1 },
      ],
    },
  },
  {
    slug: 'me-va-be',
    name: 'Mẹ và bé',
    description: 'Khoảnh khắc mẹ pha sữa Grow cho bé.',
    coverUrl: placeholderImage('Mẹ & bé', '#ff572e', '#1f222c'),
    previewUrl: null,
    previewDurationSec: null,
    inputSchema: {
      textFields: [
        {
          key: 'message',
          label: 'Lời nhắn',
          placeholder: 'VD: Con cao lớn mỗi ngày',
          type: 'text',
          required: false,
          maxLength: 100,
          multiline: true,
        },
      ],
      imageSlots: [{ key: 'product', label: 'Hộp sữa', min: 1, max: 1 }],
    },
  },
  {
    slug: 'mo-hop',
    name: 'Mở hộp sản phẩm',
    description: 'Cận cảnh mở hộp và giới thiệu sản phẩm.',
    coverUrl: null,
    previewUrl: null,
    previewDurationSec: null,
    inputSchema: {
      textFields: [],
      imageSlots: [
        { key: 'product', label: 'Hộp sữa', hint: 'Chụp rõ mặt trước hộp', min: 1, max: 3 },
      ],
    },
  },
];

/** Video duration per template. */
export const mockTemplateDurations: Record<string, number> = {
  'review-cua-hang': 8,
  'me-va-be': 8,
  'mo-hop': 6,
};

export const mockAdminTemplates: AdminTemplateDto[] = [
  ...mockTemplates.map(
    (t, i): AdminTemplateDto => ({
      slug: t.slug,
      name: t.name,
      description: t.description,
      cover: t.coverUrl ? 'cover.png' : undefined,
      enabled: true,
      order: i,
      inputSchema: t.inputSchema,
      fixedReferences: [],
      video: {
        provider: i % 2 === 0 ? 'gemini' : 'higgsfield',
        model: i % 2 === 0 ? 'veo-omni' : 'wan-3',
        params: { durationSec: mockTemplateDurations[t.slug] ?? 8, aspectRatio: '9:16' },
      },
      agent: { model: null },
      instructionsFile: 'instructions.md',
      skills: ['video-prompt-writing'],
      rules: ['brand-safety.md'],
      version: `2026-12-1${i}T08:00:00.000Z`,
      valid: true,
      errors: [],
    }),
  ),
  {
    slug: 'mau-loi',
    name: 'Mẫu đang sửa',
    version: '2026-12-16T09:30:00.000Z',
    valid: false,
    errors: ['inputSchema.imageSlots: Too small: expected array to have >=1 items'],
  },
];

export const mockLlmModels: LlmModelDto[] = [
  { id: 'prompt-writer', ownedBy: 'combo' },
  { id: 'claude-sonnet-4-5', ownedBy: 'anthropic' },
  { id: 'gemini-2.5-pro', ownedBy: 'google' },
];

export const mockVideoModels: AdminVideoModelDto[] = [
  {
    ...defineVideoModelInfo({
      provider: 'gemini',
      model: 'veo-omni',
      label: 'Gemini Omni',
      durations: [4, 6, 8],
      aspectRatios: ['9:16', '16:9'],
      maxRefImages: 3,
      minRefImages: 1,
    }),
    configured: true,
  },
  {
    ...defineVideoModelInfo({
      provider: 'higgsfield',
      model: 'wan-3',
      label: 'Higgsfield Wan 3',
      durations: { min: 3, max: 10 },
      aspectRatios: ['9:16', '16:9'],
      maxRefImages: 4,
      minRefImages: 1,
    }),
    configured: false,
  },
];

export const mockGenerations: GenerationLogDto[] = [
  {
    id: '6f1c1a52-6d1e-4b7e-9a51-0d1f8d0a0001',
    projectId: 'mock-done',
    templateSlug: 'review-cua-hang',
    templateVersion: '2026-12-10T08:00:00.000Z',
    provider: 'gemini',
    model: 'veo-omni',
    agentModel: 'prompt-writer',
    masterPrompt:
      'Vertical 9:16 UGC video. A friendly Vietnamese shop owner stands behind the counter of a small milk store, holding the Abbott Grow box (exactly as in reference image 1, label facing camera, undistorted). Natural daylight, handheld phone look...',
    referenceImages: [
      { id: 'img-1', slot: 'product', url: placeholderImage('Hộp sữa', '#3ddc97', '#171922') },
    ],
    params: { durationSec: 8, aspectRatio: '9:16' },
    status: 'succeeded',
    error: null,
    estimatedCost: 8,
    actualCost: 8,
    videoUrl: MOCK_VIDEO_URL,
    createdAt: '2026-12-16T10:00:00.000Z',
    durationMs: 142_000,
  },
  {
    id: '6f1c1a52-6d1e-4b7e-9a51-0d1f8d0a0002',
    projectId: 'mock-failed',
    templateSlug: 'me-va-be',
    templateVersion: '2026-12-11T08:00:00.000Z',
    provider: 'higgsfield',
    model: 'wan-3',
    agentModel: 'claude-sonnet-4-5',
    masterPrompt:
      'Vertical 9:16 warm home scene. A young Vietnamese mother prepares a glass of Abbott Grow milk for her child at the kitchen table...',
    referenceImages: [],
    params: { durationSec: 8, aspectRatio: '9:16' },
    status: 'failed',
    error: { code: 'PROVIDER_ERROR', message: 'Tạo video không thành công, vui lòng thử lại sau.' },
    estimatedCost: 8,
    actualCost: null,
    videoUrl: null,
    createdAt: '2026-12-15T15:20:00.000Z',
    durationMs: 61_000,
  },
];
