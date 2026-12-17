# 10 — Video provider

Chỉ **api** dùng (`@ugc/providers`). Key model video chỉ có trong env của api.

## Interface

```ts
export type VideoModelInfo = {
  provider: 'gemini' | 'higgsfield';
  model: string;
  label: string;
  durations: number[] | { min: number; max: number };   // giây, số nguyên
  aspectRatios: ('9:16' | '16:9')[];
  maxRefImages: number;
  minRefImages: number;
};

export type GenerateVideoInput = {
  model: string;
  prompt: string;
  referenceImages: { id: string; mime: string; data: Buffer }[];
  durationSec: number;
  aspectRatio: '9:16' | '16:9';
  signal?: AbortSignal;
};

export type GenerateVideoOutput = {
  data: Buffer;
  mime: 'video/mp4';
  durationSec: number | null;     // đo bằng ffprobe nếu có
  providerJobId: string | null;
};

export interface VideoProvider {
  id: 'gemini' | 'higgsfield';
  models(): VideoModelInfo[];
  isConfigured(): boolean;        // đủ env key
  generate(input: GenerateVideoInput): Promise<GenerateVideoOutput>;
}

export class ProviderError extends Error {
  constructor(message: string, public code: 'PROVIDER_ERROR' | 'TIMEOUT' | 'INVALID_PARAMS', public retryable: boolean) { super(message); }
}

export function getVideoProvider(id: 'gemini' | 'higgsfield'): VideoProvider;
export function listVideoModels(): (VideoModelInfo & { configured: boolean })[];
export function estimateCost(provider: string, model: string, durationSec: number): number;  // từ env VIDEO_PRICING
```

## Adapters M1

| Provider | Model | Kiểu | Duration | Aspect | Ảnh tham chiếu | Tham khảo repo cũ |
|---|---|---|---|---|---|---|
| `gemini` | `gemini-omni-1.1-flash-preview` | reference-to-video (Vertex AI / Gemini API) | 3–10s nguyên | 9:16, 16:9 | 1–6 (≥1 bắt buộc) | `apps/worker/src/providers/vertex-agent-video.ts` |
| `higgsfield` | Wan 3 `…/reference-to-video` | reference-to-video (ảnh qua `image_urls`) | 2–30s nguyên | 9:16, 16:9 | 1–6 | `apps/worker/src/providers/higgsfield-video.ts` |

- Con số giới hạn ở trên lấy từ code cũ — adapter phải đọc lại tài liệu provider khi implement và cập nhật `models()` nếu khác.
- Ảnh gửi đi: resize cạnh dài ≤ 2048px, JPEG (nền trắng nếu PNG trong suốt).
- Timeout 1 lần gọi: 15 phút. Poll trạng thái provider nếu là job async.
- Lỗi mạng/5xx/timeout → `retryable: true`; lỗi 4xx/nội dung bị chặn → `retryable: false`.

## Pricing (env `VIDEO_PRICING`, JSON)

```json
{ "gemini:gemini-omni-1.1-flash-preview": { "perSec": 100 },
  "higgsfield:<model-id>": { "perSec": 80 } }
```
`estimateCost = perSec × durationSec` (credit nội bộ, không phải USD). Model không có giá → không cho gen (`400 INVALID_PARAMS`).

## Thêm model mới (sau M1)

1 file adapter mới + đăng ký trong `getVideoProvider` + thêm `VideoProviderId` (contract-change) + giá trong `VIDEO_PRICING`. Không sửa api/agent.
