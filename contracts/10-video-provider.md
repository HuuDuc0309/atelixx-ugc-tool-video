# 10 — Video provider

Chỉ **api** dùng (`@ugc/providers`). Key model video chỉ có trong env của api.

## Interface (CONTRACT_VERSION = 2)

`VideoModelInfo` giữ các field selector cũ (`durations`, `aspectRatios`, `minRefImages`,
`maxRefImages`) để template hiện tại không vỡ, đồng thời thêm catalog metadata:

```ts
type NullableMediaLimit = {
  minCount: number | null;
  maxCount: number | null;
  formats: string[] | null;
  mimeTypes: string[] | null;
  maxSizeMb: number | null;
  minDurationSec: number | null;
  maxDurationSec: number | null;
  totalMaxDurationSec: number | null;
  resolutions: string[] | null;
  notes: string[];
};

type VideoModelInfo = {
  provider: 'gemini' | 'higgsfield' | 'sandbase';
  model: string;
  label: string;
  inputMode: 'reference-to-video';

  // Giới hạn app thực sự hỗ trợ, dùng bởi template/model selector.
  durations: number[] | { min: number; max: number };
  aspectRatios: ('9:16' | '16:9')[];
  minRefImages: number;
  maxRefImages: number;

  prompt: { required: boolean; minChars: number | null; maxChars: number | null };
  inputs: {
    images: NullableMediaLimit;
    videos: NullableMediaLimit;
    audio: NullableMediaLimit;
  };
  output: {
    durations: number[] | { min: number; max: number } | null;
    aspectRatios: string[] | null;
    resolutions: string[] | null;
    fps: number[] | null;
    audio: boolean | null;
    maxOutputs: number | null;
    notes: string[];
  };
  pricing: {
    provider: {
      formula: string | null;
      rates: { amount: number; currency: string; unit: string; conditions: Record<string, string | number | boolean> }[] | null;
      notes: string[];
    };
    internal: {
      unit: 'credit'; formula: 'perSec * durationSec'; perSec: number | null; env: 'VIDEO_PRICING';
    };
  };
  requiredEnv: string[][];       // mỗi inner array là 1 phương án env đầy đủ
  sourceUrl: string;
  notes: string[];
  available: boolean;            // false = catalog-only, không được gọi paid API
  unavailableReason: string | null;
};
```

- `null` nghĩa là **not documented/unknown**, không dùng `0` để giả dữ liệu.
- `AdminVideoModelDto = VideoModelInfo & { configured: boolean }`.
- `configured = available && adapter có đủ env`; không trả giá trị secret.
- `pricing.provider` là giá công khai của nhà cung cấp. `pricing.internal` là credit app, lấy
  `VIDEO_PRICING`; tuyệt đối không trộn hai lớp.

Các type generate/interface/error giữ nguyên contract v1. `listVideoModels()` trả metadata +
`configured`; `estimateCost()` vẫn là `perSec × durationSec` credit nội bộ.

## Catalog đã xác minh

| Provider/model | Prompt | Input docs | Output docs | Giá provider | Trạng thái app |
|---|---|---|---|---|---|
| `higgsfield:alibaba/wan-3.0/reference-to-video` | bắt buộc; min/max `null` | ảnh count/format/size `null`; video ≤5, 1–30s, tổng ≤30s; audio ≤5 WAV/MP3, tổng ≤30s | 2–30s; 480p/720p/1080p; 16:9,4:3,1:1,3:4,9:16,adaptive; fps/output count `null`; audio có | `null` — docs không công bố | adapter chạy; app 1–6 ảnh, 720p, 9:16/16:9, audio off |
| `higgsfield:alibaba/happy-wan/reference-to-video` | 1–25.000 ký tự | ảnh 1–50; video 1–10 tổng ≤45s; audio 1–10; MIME/size/resolution `null`; ít nhất một media array | 2–45s; 480p/720p/1080p; auto,21:9,16:9,4:3,1:1,3:4,9:16; audio có; fps/output count `null` | `(input video sec + output sec) × rate`: $0.05/$0.10/$0.20 theo 480p/720p/1080p | adapter chạy; app gửi ảnh, 1080p, 9:16/16:9, audio off |
| `sandbase:sandai/magi-2/reference-to-video` | 1–15.000 ký tự | ảnh ≤10; video ≤5 MP4/MOV, 2–30s, tổng ≤30s, ≤200MB; audio ≤5 WAV/MP3, 2–30s, tổng ≤30s, ≤15MB; ảnh size `null` vì docs mâu thuẫn 20MiB/30MB | 4–30s, 1080p, 25fps, audio native, 21:9/16:9/4:3/1:1/3:4/9:16; output count `null` | $0.08/output-second; audio gồm trong giá | **catalog-only**: request hợp lệ vẫn 403 `model_unavailable`, không có request_id/charge |

Nguồn canonical:
- `https://open.higgsfield.ai/models/alibaba/wan-3.0/reference-to-video/api-reference`
- `https://open.higgsfield.ai/models/alibaba/happy-wan/reference-to-video/api-reference`
- `https://www.sandbase.ai/models/sandai/magi-2/reference-to-video`

### MAGI-2 blocker

- SandBase public docs công bố `POST /v1/run`, `GET /v1/run/:id`, Bearer key và model
  `sandai/magi-2/reference-to-video`.
- Higgsfield docs/network công bố path `sand/magi-2/reference-to-video`.
- Probe cùng key: Wan control trả `400 prompt is required` (auth hợp lệ); MAGI-2 request hợp lệ 5s
  với ảnh upload thành công trả `403 {"detail":"model_unavailable"}` trước khi tạo `request_id`.
- Vì account chưa có entitlement, registry không gọi paid request; Admin vẫn thấy capability + blocker.

## Higgsfield protocol chung

- Auth submit/poll: `Authorization: Key KEY_ID:KEY_SECRET`.
- Upload ảnh: `POST /files/generate-upload-url` với `hf-api-key`/`hf-secret`, sau đó PUT đúng
  `upload_headers` được trả về.
- Submit `POST /<model-path>`, poll `GET /requests/<request_id>/status`, terminal:
  `completed`, `failed`, `nsfw`, `canceled`; success download `video.url`.
- Validate model/prompt/duration/aspect/image count **trước** resize/upload/submit.
- Timeout 15 phút. Mạng/5xx/429/timeout retryable; 4xx/content filter/config không retryable.

## Pricing nội bộ

```json
{
  "gemini:gemini-omni-1.1-flash": { "perSec": 100 },
  "higgsfield:alibaba/wan-3.0/reference-to-video": { "perSec": 80 },
  "higgsfield:alibaba/happy-wan/reference-to-video": { "perSec": 200 }
}
```

Model không có internal pricing → không cho gen (`400 INVALID_PARAMS`). MAGI-2 không thêm pricing
nội bộ khi còn catalog-only.
