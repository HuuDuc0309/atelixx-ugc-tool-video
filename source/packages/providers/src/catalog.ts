// Static video model catalog (contracts/10-video-provider.md, CONTRACT_VERSION 3).
// Every documented limit is copied from the cited sourceUrl; anything the docs do not state is `null`.
import type { VideoModelInfo } from './types.js';

export const GEMINI_MODEL = 'gemini-omni-1.1-flash';
export const WAN_MODEL = 'alibaba/wan-3.0/reference-to-video';
export const HAPPY_WAN_MODEL = 'alibaba/happy-wan/reference-to-video';
export const MAGI2_MODEL = 'sandai/magi-2/reference-to-video';

const NOT_DOCUMENTED = 'Các giới hạn còn lại không được tài liệu công bố.';

const unknownMedia = (minCount: number | null, maxCount: number | null) => ({
  minCount,
  maxCount,
  formats: null,
  mimeTypes: null,
  maxSizeMb: null,
  minDurationSec: null,
  maxDurationSec: null,
  totalMaxDurationSec: null,
  resolutions: null,
  notes: [NOT_DOCUMENTED],
});

const internalPricing = {
  unit: 'credit',
  formula: 'perSec(resolution) * durationSec',
  perSec: null,
  byResolution: null,
  env: 'VIDEO_PRICING',
} as const;

export const GEMINI_MODEL_INFO: VideoModelInfo = {
  provider: 'gemini',
  model: GEMINI_MODEL,
  label: 'Gemini Omni 1.1 Flash',
  inputMode: 'reference-to-video',
  durations: { min: 3, max: 10 },
  aspectRatios: ['9:16', '16:9'],
  minRefImages: 1,
  maxRefImages: 6,
  prompt: { required: true, minChars: 1, maxChars: null },
  inputs: {
    images: unknownMedia(1, 6),
    videos: unknownMedia(0, 0),
    audio: unknownMedia(0, 0),
  },
  output: {
    durations: { min: 3, max: 10 },
    aspectRatios: ['9:16', '16:9'],
    resolutions: ['720p'],
    fps: null,
    audio: null,
    maxOutputs: 1,
    notes: ['Metadata giữ nguyên từ adapter đang chạy; chưa đối chiếu nguồn mới trong T-906.'],
  },
  pricing: {
    provider: {
      formula: null,
      rates: null,
      notes: ['Giá nhà cung cấp không thuộc nguồn nghiên cứu T-906.'],
    },
    internal: { ...internalPricing },
  },
  requiredEnv: [
    ['GEMINI_API_KEY'],
    ['GOOGLE_APPLICATION_CREDENTIALS', 'VERTEX_PROJECT', 'VERTEX_LOCATION'],
  ],
  sourceUrl: 'https://ai.google.dev/gemini-api/docs',
  notes: ['Có thể dùng API key hoặc Vertex ADC.'],
  available: true,
  unavailableReason: null,
};

export const WAN_MODEL_INFO: VideoModelInfo = {
  provider: 'higgsfield',
  model: WAN_MODEL,
  label: 'Wan 3 reference-to-video',
  inputMode: 'reference-to-video',
  durations: { min: 2, max: 30 },
  aspectRatios: ['9:16', '16:9'],
  // Higgsfield docs do not state an image count. The app keeps its existing 1-6 integration limit.
  minRefImages: 1,
  maxRefImages: 6,
  prompt: { required: true, minChars: null, maxChars: null },
  inputs: {
    images: {
      ...unknownMedia(null, null),
      notes: ['Số lượng/định dạng/kích thước ảnh không được tài liệu công bố; app hỗ trợ 1–6 ảnh.'],
    },
    videos: {
      ...unknownMedia(0, 5),
      minDurationSec: 1,
      maxDurationSec: 30,
      totalMaxDurationSec: 30,
      notes: ['Định dạng, MIME, kích thước và độ phân giải không được công bố.'],
    },
    audio: {
      ...unknownMedia(0, 5),
      formats: ['WAV', 'MP3'],
      totalMaxDurationSec: 30,
      notes: ['Kích thước và thông số audio không được công bố.'],
    },
  },
  output: {
    durations: { min: 2, max: 30 },
    aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'],
    resolutions: ['480p', '720p', '1080p'],
    fps: null,
    audio: true,
    maxOutputs: null,
    notes: ['FPS và số output không được tài liệu công bố. App gửi 720p (mặc định) hoặc resolution của template, tắt audio.'],
  },
  pricing: {
    provider: {
      formula: null,
      rates: null,
      notes: ['Tài liệu công khai không công bố giá.'],
    },
    internal: { ...internalPricing },
  },
  requiredEnv: [['HIGGSFIELD_API_KEY', 'HIGGSFIELD_SECRET']],
  sourceUrl: 'https://open.higgsfield.ai/models/alibaba/wan-3.0/reference-to-video/api-reference',
  notes: [
    'Endpoint submit/status đã được adapter hiện tại xác minh qua Higgsfield SDK; docs model không mô tả response HTTP đầy đủ.',
    'Giới hạn độ dài prompt không được docs công bố; không dùng lại con số 20.000 chưa có nguồn công khai.',
  ],
  available: true,
  unavailableReason: null,
};

export const HAPPY_WAN_MODEL_INFO: VideoModelInfo = {
  provider: 'higgsfield',
  model: HAPPY_WAN_MODEL,
  label: 'Happy Wan reference-to-video',
  inputMode: 'reference-to-video',
  durations: { min: 2, max: 45 },
  aspectRatios: ['9:16', '16:9'],
  minRefImages: 1,
  maxRefImages: 50,
  prompt: { required: true, minChars: 1, maxChars: 25_000 },
  inputs: {
    images: {
      ...unknownMedia(1, 50),
      notes: ['MIME, kích thước và độ phân giải ảnh không được tài liệu công bố.'],
    },
    videos: {
      ...unknownMedia(1, 10),
      totalMaxDurationSec: 45,
      notes: ['MIME, kích thước và thời lượng từng clip không được công bố.'],
    },
    audio: {
      ...unknownMedia(1, 10),
      notes: ['MIME, kích thước và thời lượng audio không được công bố.'],
    },
  },
  output: {
    durations: { min: 2, max: 45 },
    aspectRatios: ['auto', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    resolutions: ['480p', '720p', '1080p'],
    fps: null,
    audio: true,
    maxOutputs: null,
    notes: ['FPS và số output không được tài liệu công bố. App gửi 1080p (mặc định) hoặc resolution của template, tắt audio.'],
  },
  pricing: {
    provider: {
      formula: '(inputVideoSeconds + outputVideoSeconds) * rateByResolution',
      rates: [
        { amount: 0.05, currency: 'USD', unit: 'second', conditions: { resolution: '480p' } },
        { amount: 0.1, currency: 'USD', unit: 'second', conditions: { resolution: '720p' } },
        { amount: 0.2, currency: 'USD', unit: 'second', conditions: { resolution: '1080p' } },
      ],
      notes: ['Ảnh/audio tham chiếu không tính phí; input video được đo trước khi tính.'],
    },
    internal: { ...internalPricing },
  },
  requiredEnv: [['HIGGSFIELD_API_KEY', 'HIGGSFIELD_SECRET']],
  sourceUrl: 'https://open.higgsfield.ai/models/alibaba/happy-wan/reference-to-video/api-reference',
  notes: [
    'Provider cho phép ít nhất một trong image/video/audio; luồng Abbott hiện chỉ gửi ảnh.',
    'Adapter tái dùng upload/auth/poll Higgsfield và validate trước mọi upload/request trả phí.',
  ],
  available: true,
  unavailableReason: null,
};

export const MAGI2_MODEL_INFO: VideoModelInfo = {
  provider: 'sandbase',
  model: MAGI2_MODEL,
  label: 'MAGI-2 reference-to-video',
  inputMode: 'reference-to-video',
  durations: { min: 4, max: 30 },
  aspectRatios: ['9:16', '16:9'],
  minRefImages: 1,
  maxRefImages: 10,
  prompt: { required: true, minChars: 1, maxChars: 15_000 },
  inputs: {
    images: {
      minCount: 0,
      maxCount: 10,
      formats: ['PNG', 'JPEG', 'WebP', 'GIF'],
      mimeTypes: null,
      maxSizeMb: null,
      minDurationSec: null,
      maxDurationSec: null,
      totalMaxDurationSec: null,
      resolutions: null,
      notes: ['Trang mâu thuẫn: 20 MiB ở uploader, dưới 30 MB ở mô tả; lưu null để không đoán.'],
    },
    videos: {
      minCount: 0,
      maxCount: 5,
      formats: ['MP4', 'MOV'],
      mimeTypes: null,
      maxSizeMb: 200,
      minDurationSec: 2,
      maxDurationSec: 30,
      totalMaxDurationSec: 30,
      resolutions: null,
      notes: [],
    },
    audio: {
      minCount: 0,
      maxCount: 5,
      formats: ['WAV', 'MP3'],
      mimeTypes: null,
      maxSizeMb: 15,
      minDurationSec: 2,
      maxDurationSec: 30,
      totalMaxDurationSec: 30,
      resolutions: null,
      notes: [],
    },
  },
  output: {
    durations: { min: 4, max: 30 },
    aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    resolutions: ['1080p'],
    fps: [25],
    audio: true,
    maxOutputs: null,
    notes: ['Output count không được công bố; ví dụ đọc outputs[0].url.'],
  },
  pricing: {
    provider: {
      formula: 'outputSeconds * 0.08 USD',
      rates: [{ amount: 0.08, currency: 'USD', unit: 'output-second', conditions: {} }],
      notes: ['Audio đã gồm trong giá; reference không đổi giá; run thất bại không bị tính phí.'],
    },
    internal: { ...internalPricing },
  },
  requiredEnv: [['SANDBASE_API_KEY']],
  sourceUrl: 'https://www.sandbase.ai/models/sandai/magi-2/reference-to-video',
  notes: [
    'Trang SandBase công bố unified API POST/GET https://api.sandbase.ai/v1/run với model sandai/magi-2/reference-to-video.',
    'Higgsfield docs/network công bố path sand/magi-2/reference-to-video; request hợp lệ 5s với ảnh upload thành công vẫn trả 403 model_unavailable trước khi tạo request_id, trong khi Wan control trả 400 prompt is required.',
    'Catalog-only trong M1: account hiện tại chưa được cấp quyền model; không có job/charge từ request xác minh.',
    'Giới hạn đồng thời theo docs: 1 request/account.',
  ],
  available: false,
  unavailableReason:
    'Probe xác thực trả 403 model_unavailable; account chưa có quyền model nên chưa gọi paid API.',
};

export function cloneModelInfo(model: VideoModelInfo): VideoModelInfo {
  return structuredClone(model);
}
