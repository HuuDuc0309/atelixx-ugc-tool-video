// Static video model catalog (contracts/10-video-provider.md, CONTRACT_VERSION 3).
// Every documented limit is copied from the cited sourceUrl; anything the docs do not state is `null`.
import type { VideoModelInfo } from './types.js';
export { RAPIDSTORY_MODEL, RAPIDSTORY_MODEL_INFO } from './rapidstory-model.js';

export const GEMINI_MODEL = 'gemini-omni-1.1-flash';
export const WAN_MODEL = 'alibaba/wan-3.0/reference-to-video';
export const HAPPY_WAN_MODEL = 'alibaba/happy-wan/reference-to-video';
export const MAGI2_MODEL = 'magi-2';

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

/** T-921: undocumented limits stay `null` (never 0); the app then runs the model at the default concurrency. */
const UNVERIFIED_LIMITS_NOTE =
  'Chưa xác minh: tài liệu chính thức không công bố giới hạn đồng thời/số request mỗi phút; app dùng mặc định (RATE_VIDEO_CONCURRENCY, RATE_VIDEO_PER_MIN) cho tới khi đặt VIDEO_LIMITS.';

const internalPricing = {
  unit: 'USD',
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
  limits: {
    concurrency: null,
    perMin: null,
    scope: 'unknown',
    verified: false,
    sourceUrl: 'https://aistudio.google.com/docs/rate-limits',
    notes: [
      UNVERIFIED_LIMITS_NOTE,
      'Trang rate-limits chỉ liệt kê gemini-omni-1.2-flash (Tier 1: 8 RPM / 40 RPD; Tier 2: 16 / 200; Tier 3: 40 / 2.000), tính theo project (không theo API key), không có giới hạn đồng thời; gemini-omni-1.1-flash không có trong bảng.',
    ],
  },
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
    notes: ['FPS và số output không được tài liệu công bố. App gửi 720p (mặc định) hoặc resolution của template, bật audio (generate_audio=true).'],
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
  limits: {
    concurrency: null,
    perMin: null,
    scope: 'unknown',
    verified: false,
    sourceUrl: 'https://open.higgsfield.ai/models/alibaba/wan-3.0/reference-to-video/api-reference',
    notes: [
      UNVERIFIED_LIMITS_NOTE,
      'Tham khảo: trang MAGI-2 của Higgsfield ghi "One generation can run at a time per account" (https://open.higgsfield.ai/models/sand/magi-2/reference-to-video/api-reference) — chỉ nói về MAGI-2, chưa xác nhận cho Wan 3. Wan 3 và Happy Wan dùng chung một tài khoản Higgsfield nên mỗi model một queue vẫn có thể chạy song song trên cùng tài khoản.',
    ],
  },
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
    notes: ['FPS và số output không được tài liệu công bố. App gửi 1080p (mặc định) hoặc resolution của template, bật audio (generate_audio=true).'],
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
  limits: {
    concurrency: null,
    perMin: null,
    scope: 'unknown',
    verified: false,
    sourceUrl: 'https://open.higgsfield.ai/models/alibaba/happy-wan/reference-to-video/api-reference',
    notes: [
      UNVERIFIED_LIMITS_NOTE,
      'Tham khảo: trang MAGI-2 của Higgsfield ghi 1 generation đồng thời mỗi tài khoản (chỉ cho MAGI-2). Wan 3 và Happy Wan dùng chung tài khoản Higgsfield.',
    ],
  },
  notes: [
    'Provider cho phép ít nhất một trong image/video/audio; luồng Abbott hiện chỉ gửi ảnh.',
    'Adapter tái dùng upload/auth/poll Higgsfield và validate trước mọi upload/request trả phí.',
  ],
  available: true,
  unavailableReason: null,
};

export const MAGI2_MODEL_INFO: VideoModelInfo = {
  provider: 'tein',
  model: MAGI2_MODEL,
  label: 'MAGI-2 reference-to-video',
  inputMode: 'reference-to-video',
  durations: { min: 4, max: 30 },
  aspectRatios: ['9:16', '16:9'],
  minRefImages: 0,
  maxRefImages: 10,
  prompt: { required: true, minChars: 1, maxChars: 15_000 },
  inputs: {
    images: {
      minCount: 0,
      maxCount: 10,
      formats: ['PNG', 'JPEG', 'WebP'],
      mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
      maxSizeMb: null,
      minDurationSec: null,
      maxDurationSec: null,
      totalMaxDurationSec: null,
      resolutions: null,
      notes: ['720p nhận tối đa 9 ảnh; adapter gửi ảnh dưới dạng base64 data URI.'],
    },
    videos: {
      minCount: 0,
      maxCount: 5,
      formats: ['MP4', 'MOV'],
      mimeTypes: null,
      maxSizeMb: null,
      minDurationSec: 2,
      maxDurationSec: 30,
      totalMaxDurationSec: 30,
      resolutions: null,
      notes: ['Luồng Abbott hiện không gửi video tham chiếu.'],
    },
    audio: {
      minCount: 0,
      maxCount: 5,
      formats: ['WAV', 'MP3'],
      mimeTypes: null,
      maxSizeMb: null,
      minDurationSec: null,
      maxDurationSec: null,
      totalMaxDurationSec: null,
      resolutions: null,
      notes: ['Luồng Abbott hiện không gửi audio tham chiếu.'],
    },
  },
  output: {
    durations: { min: 4, max: 30 },
    aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    resolutions: ['720p', '1080p', '1080p-uhd'],
    fps: null,
    audio: true,
    maxOutputs: 1,
    notes: ['720p giới hạn 4–15 giây; adapter bật audio mặc định.'],
  },
  pricing: {
    provider: {
      formula: 'outputSeconds * rateByResolution',
      rates: [
        { amount: 0.048, currency: 'USD', unit: 'second', conditions: { resolution: '720p' } },
        { amount: 0.089, currency: 'USD', unit: 'second', conditions: { resolution: '1080p' } },
        { amount: 0.13128, currency: 'USD', unit: 'second', conditions: { resolution: '1080p-uhd' } },
      ],
      notes: ['Ảnh/audio tham chiếu và audio đầu ra không tính thêm.'],
    },
    internal: { ...internalPricing },
  },
  requiredEnv: [['TEIN_API_KEY']],
  sourceUrl: 'https://tein.ai/models/magi/magi-2',
  limits: {
    concurrency: 10,
    perMin: 60,
    scope: 'account',
    verified: true,
    sourceUrl: 'https://tein.ai/docs',
    notes: [
      'tein.ai/docs, mục "Rate limits": giới hạn tính theo workspace (gộp mọi key) và theo gói: Starter 10 job chạy cùng lúc + 60 generation mới/phút; Plus User 25 + 120; Scale 40 + 240; Enterprise 200 + theo thỏa thuận.',
      'Số trong catalog = gói Starter (thấp nhất, an toàn). Gói cao hơn: đặt VIDEO_LIMITS={"tein:magi-2":{"concurrency":25,"perMin":120}}.',
      'Vượt giới hạn: 429 concurrency_limit_exceeded (hết slot chạy cùng lúc) hoặc rate_limited (quá số mới/phút), kèm Retry-After; submit bị từ chối thì không tạo job, không tính phí.',
      'Mỗi key còn bị giới hạn 1.200 lượt kiểm tra trạng thái job/phút (adapter poll 5 giây/job: không đáng kể).',
    ],
  },
  notes: [
    'Tein unified API: POST /v1/generate, GET /v1/jobs/{id}.',
    'Docs Tein cho phép file tham chiếu là HTTPS URL hoặc base64 data; adapter dùng data URI để không cần mở MinIO ra public.',
  ],
  available: true,
  unavailableReason: null,
};

export function cloneModelInfo(model: VideoModelInfo): VideoModelInfo {
  return structuredClone(model);
}
