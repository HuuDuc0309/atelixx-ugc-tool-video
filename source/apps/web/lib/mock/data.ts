// Mock fixtures for NEXT_PUBLIC_USE_MOCK=1. Shapes follow @ugc/core DTOs exactly.
// Hex colors below only live inside generated placeholder images (not UI styling).
import type { PublicTemplateDto } from '@ugc/core';

/** Public CC0 sample clip (MDN). Real api serves /api/projects/:id/video instead. */
export const MOCK_VIDEO_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';

/** Simple vertical gradient placeholder image as a data: URI. */
export function placeholderImage(label: string, from = '#ff8f29', to = '#50301f'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960"><defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="540" height="960" fill="url(#g)"/><text x="270" y="500" font-family="sans-serif" font-size="44" font-weight="700" fill="#ffffff" fill-opacity="0.85" text-anchor="middle">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const mockTemplates: PublicTemplateDto[] = [
  {
    slug: 'review-cua-hang',
    name: 'Review tại cửa hàng',
    description: 'Chủ cửa hàng giới thiệu sữa Grow ngay tại quầy.',
    coverUrl: placeholderImage('Review', '#ff8f29', '#50301f'),
    previewUrl: MOCK_VIDEO_URL,
    previewDurationSec: 8,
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
    previewUrl: MOCK_VIDEO_URL,
    previewDurationSec: 10,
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
