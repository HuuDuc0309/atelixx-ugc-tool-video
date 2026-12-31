# 10 — Video provider

Chỉ **api** dùng (`@ugc/providers`). Key model video chỉ có trong env của api.

## Interface (CONTRACT_VERSION = 3; v9 thêm `limits`, xem mục "Giới hạn tốc độ theo model")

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
  provider: 'gemini' | 'higgsfield' | 'tein' | 'rapidstory';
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
      unit: 'credit'; formula: 'perSec(resolution) * durationSec';
      perSec: number | null;                          // mức mặc định (credit/giây)
      byResolution: Record<string, number> | null;    // v3: mức theo độ phân giải, null = không cấu hình
      env: 'VIDEO_PRICING';
    };
  };
  requiredEnv: string[][];       // mỗi inner array là 1 phương án env đầy đủ
  sourceUrl: string;
  notes: string[];
  limits?: VideoModelLimits;     // v9 (T-921): giới hạn tốc độ của NHÀ CUNG CẤP (không có = chưa biết)
  available: boolean;            // false = catalog-only, không được gọi paid API
  unavailableReason: string | null;
};
```

- `null` nghĩa là **not documented/unknown**, không dùng `0` để giả dữ liệu.
- `AdminVideoModelDto = VideoModelInfo & { configured: boolean; effectiveLimits?: EffectiveVideoLimits }` (v9: `effectiveLimits` do api điền).
- `configured = available && adapter có đủ env`; không trả giá trị secret.
- `pricing.provider` là giá công khai của nhà cung cấp. `pricing.internal` là credit app, lấy
  `VIDEO_PRICING`; tuyệt đối không trộn hai lớp.

`listVideoModels()` trả metadata + `configured`.

**v5 (T-911) — stub path:** worker `media.video` cho generation `stub: true` (chỉ từ lượt debug admin) dùng `FakeVideoProvider` thay adapter thật qua seam `getStubVideoProvider` (mặc định: fake với cùng model list của adapter). Không chạm `VIDEO_FAKE` env — stub bật theo từng generation, không theo process.
`estimateCost(provider, model, durationSec, pricing?, resolution?)` = `rate(resolution) × durationSec`
credit nội bộ, với `rate = byResolution[resolution] ?? perSec`; không có rate nào → `400 INVALID_PARAMS`.
`getPricePerSec`/`hasPricing` nhận thêm `resolution?` cùng quy tắc.

### Generate input/output (v3)

```ts
type GenerateVideoInput = {
  model: string; prompt: string;
  referenceImages: { id: string; mime: string; data: Uint8Array }[];
  durationSec: number; aspectRatio: AspectRatio;
  resolution?: string;      // v3: từ template.video.resolution; thiếu = mặc định provider. Adapter không hỗ trợ thì bỏ qua.
  signal?: AbortSignal;
};
type GenerateVideoOutput = {
  data: Uint8Array; mime: 'video/mp4'; durationSec: number | null; providerJobId: string | null;
  providerCost?: { amount: number; currency: 'USD' } | null;  // v3: cost thật nếu provider báo; adapter nào chưa có thì bỏ qua/null
};
```

- Resolution do **Admin chọn trên template**, không phải agent: tool `generate_video` và
  `POST /internal/media/jobs` không nhận `resolution`; api đọc từ template, lưu `generation.params.resolution`.
- Higgsfield: Wan 3 mặc định 720p, Happy Wan mặc định 1080p khi thiếu `resolution`; Gemini bỏ qua (luôn 720p).
- `checkVideoParams(model, { …, resolution? })` báo lỗi khi `model.output.resolutions` có danh sách mà
  `resolution` không thuộc danh sách.

### Cost thật của provider → credit cuối (v3)

Worker `media.video` sau khi sinh video xong:
1. `providerCost` hợp lệ (số hữu hạn ≥ 0, `USD`) → `actualCost = providerCost.amount × CREDIT_PER_USD`
   (env api, mặc định `1000`), **không làm tròn thành số nguyên** (credit là double, `deduct` nhận số lẻ);
   chỉ làm tròn 6 chữ số thập phân để bỏ nhiễu float (`0.07 × 1000 → 70`).
2. Không có / không hợp lệ (bị bỏ qua + warn log, không làm hỏng video đã trả tiền) → fallback công thức cũ:
   `estimatedCost × durationSec thực / durationSec yêu cầu` (giữ nguyên đơn giá lúc reserve).
3. `actualCost < estimatedCost` → hoàn phần chênh. `actualCost > estimatedCost` → **vẫn giao video**, khách chỉ bị
   trừ đúng khoản đã reserve (`deduct` không trừ thêm để balance không âm); `generation.actualCost` và
   `generation.providerCost` lưu số thật, ledger ghi `over estimate, not charged`, worker log `warn`.
4. Thứ tự settlement không đổi: `markSucceeded` → `credit.finalize` → emit, **ngoài** `catch` của provider —
   lỗi lưu/trừ tiền/emit không bao giờ gọi provider lần 2 hay refund sau khi đã có video.

## Giới hạn dùng chung cho template/job (v7, T-917)

- **Prompt:** `effectivePromptMaxChars(model) = min(MAX_PROMPT_CHARS = 25 000, prompt.maxChars ?? DEFAULT_MODEL_PROMPT_CHARS = 20 000)`. Giá trị hiện tại: Gemini Omni **20 000** (catalog `null`), Wan 3 **20 000** (`null`), Happy Wan **25 000**, MAGI-2 **15 000**. `POST /internal/media/jobs` vượt → `400 INVALID_PARAMS` (message nêu số ký tự + giới hạn) **trước** rate limit/credit. Adapter vẫn tự kiểm lần cuối (Higgsfield theo `prompt.maxChars`, Tein 15 000).
- **Ảnh tham chiếu:** `effectiveMaxRefImages(model) = min(maxRefImages, inputs.images.maxCount ?? ∞, REF_IMAGES_HARD_CEILING = 50)` (v16: Gemini 6, Wan 3 6, Happy Wan 50, MAGI-2 10; Tein 720p vẫn tự chặn > 9). Happy Wan > 10 ảnh mới theo tài liệu, chưa kiểm chứng bằng request thật. Đếm cả ảnh khách lẫn ảnh cố định của template; kiểm khi lưu template (`validateTemplateAgainstModels`), khi submit và khi tạo job (`checkVideoParams.refImageCount`).
- **Thứ tự ảnh:** `GenerateVideoInput.referenceImages[i]` = "Image i+1" trong prompt. Worker nạp theo đúng thứ tự `referenceImageIds` (ảnh khách từ MinIO, `fixed:<key>` từ work_space — api mount rw); cả 3 adapter giữ thứ tự (Higgsfield `image_urls` theo thứ tự đầu vào dù upload song song; Tein `images[]`; Gemini `input[1..N]`) — có test `reference-order.test.ts`.
- Prompt gửi đi là **một chuỗi** (agent nối "Negative prompt:" vào cuối); không có tham số phủ định riêng.

## Catalog đã xác minh

| Provider/model | Prompt | Input docs | Output docs | Giá provider | Trạng thái app |
|---|---|---|---|---|---|
| `higgsfield:alibaba/wan-3.0/reference-to-video` | bắt buộc; min/max `null` | ảnh count/format/size `null`; video ≤5, 1–30s, tổng ≤30s; audio ≤5 WAV/MP3, tổng ≤30s | 2–30s; 480p/720p/1080p; 16:9,4:3,1:1,3:4,9:16,adaptive; fps/output count `null`; audio có | `null` — docs không công bố | adapter chạy; app 1–6 ảnh, 720p, 9:16/16:9, audio on |
| `higgsfield:alibaba/happy-wan/reference-to-video` | 1–25.000 ký tự | ảnh 1–50; video 1–10 tổng ≤45s; audio 1–10; MIME/size/resolution `null`; ít nhất một media array | 2–45s; 480p/720p/1080p; auto,21:9,16:9,4:3,1:1,3:4,9:16; audio có; fps/output count `null` | `(input video sec + output sec) × rate`: $0.05/$0.10/$0.20 theo 480p/720p/1080p | adapter chạy; app gửi ảnh, 1080p, 9:16/16:9, audio on |
| `tein:magi-2` | 1–15.000 ký tự | ảnh ≤10 (≤9 ở 720p), JPEG/PNG/WebP; video ≤5 MP4/MOV, 2–30s, tổng ≤30s; audio ≤5 WAV/MP3; adapter Abbott chỉ gửi ảnh | 4–30s (720p: 4–15s); 720p/1080p/1080p-uhd; audio native; 21:9/16:9/4:3/1:1/3:4/9:16 | $0.048/$0.089/$0.13128 mỗi giây theo 720p/1080p/UHD; ảnh/audio reference và audio output không tính thêm | adapter chạy; `configured` theo `TEIN_API_KEY` |

Nguồn canonical:
- `https://open.higgsfield.ai/models/alibaba/wan-3.0/reference-to-video/api-reference`
- `https://open.higgsfield.ai/models/alibaba/happy-wan/reference-to-video/api-reference`
- `https://tein.ai/models/magi/magi-2`
- `https://tein.ai/docs` (endpoint upload + media input HTTPS/base64 + polling/error semantics)

### Tein MAGI-2 protocol

- Auth: `Authorization: Bearer TEIN_API_KEY`; submit `POST /v1/generate`, poll
  `GET /v1/jobs/{id}` đến `succeeded`, rồi tải ngay `data[0].url` (URL có hạn).
- Ảnh tham chiếu: Tein docs công bố media input nhận HTTPS URL hoặc base64 data và có thêm
  `POST /v1/uploads`. Adapter chọn **base64 data URI** từ bytes đã chuẩn hoá JPEG: không cần URL
  public/tunnel, không mở quyền MinIO và không lộ key storage.
- Adapter gửi `mode=multi_reference` khi có ảnh, `text_to_video` khi không; `generate_audio=true`;
  mặc định 1080p. 720p giới hạn 4–15 giây và tối đa 9 ảnh.
- Job thành công trả `usage.cost`; chỉ lấy khi không có `estimated:true`, lưu `providerCost` USD.
- Sau khi submit có id, adapter tự retry lỗi poll tạm trên đúng `providerJobId`; deadline/terminal error
  trả non-retryable để BullMQ không chạy lại `generate()` và không tạo job tính phí thứ hai.

## Higgsfield protocol chung

- Auth submit/poll: `Authorization: Key KEY_ID:KEY_SECRET`.
- Upload ảnh: `POST /files/generate-upload-url` với `hf-api-key`/`hf-secret`, sau đó PUT đúng
  `upload_headers` được trả về.
- Submit `POST /<model-path>`, poll `GET /requests/<request_id>/status`, terminal:
  `completed`, `failed`, `nsfw`, `canceled`; success download `video.url`.
- Validate model/prompt/duration/aspect/image count **trước** resize/upload/submit.
- Timeout 15 phút. Mạng/5xx/429/timeout retryable; 4xx/content filter/config không retryable.

## Giới hạn tốc độ theo model (v9, T-921)

```ts
type VideoModelLimits = {
  concurrency: number | null;   // job chạy cùng lúc nhà cung cấp cho phép; null = không công bố
  perMin: number | null;        // generation MỚI mỗi phút; null = không công bố
  scope: 'account' | 'api-key' | 'unknown';
  verified: boolean;            // true = số đọc từ tài liệu chính thức (sourceUrl)
  sourceUrl: string; notes: string[];
};
type EffectiveVideoLimits = {   // thứ app thực sự chạy
  concurrency: number; perMin: number;
  source: { concurrency: 'env'|'catalog'|'default'; perMin: 'env'|'catalog'|'default' };
  declared: { concurrency: number | null; perMin: number | null };   // số gốc trước khi trừ 1
};
```

Ghi đè bằng env `VIDEO_LIMITS` (contract 11). Giới hạn hiệu dụng = `max(1, giới hạn − 1)` cho concurrency và perMin (queue/worker: contract 07). Kết quả đọc tài liệu (22/12/2026, chỉ đọc, không gọi API trả phí):

| Model | concurrency | perMin | Phạm vi | Nguồn / độ chắc |
|---|---|---|---|---|
| `tein:magi-2` | **10** (job chạy cùng lúc) | **60** (generation mới/phút) | **workspace/tài khoản Tein, gộp mọi API key** (không theo key) và **theo gói**: Starter 10/60, Plus User 25/120, Scale 40/240, Enterprise 200/theo thỏa thuận | `https://tein.ai/docs` mục "Rate limits" (đọc từ bundle JS của SPA, chuỗi `limits.lead`). Chắc cho ý nghĩa + số của từng gói; catalog đặt theo **Starter** (thấp nhất, an toàn) — gói thật của tài khoản phải xác nhận ở dashboard Tein, gói cao hơn thì đặt `VIDEO_LIMITS`. Số "10" thấy trên trang Tein = 10 job đồng thời của Starter (không phải 10 request/phút). 429 `concurrency_limit_exceeded` (hết slot) / `rate_limited` (quá số mới/phút) kèm `Retry-After`; submit bị từ chối thì không tạo job/không tính phí. Mỗi key thêm: 1 200 lượt kiểm tra trạng thái/phút, 120 upload/phút |
| `higgsfield:alibaba/wan-3.0/reference-to-video` | `null` | `null` | `unknown` | `https://open.higgsfield.ai/models/alibaba/wan-3.0/reference-to-video/api-reference` **không công bố** giới hạn → **chưa xác minh**, mặc định concurrency 1 |
| `higgsfield:alibaba/happy-wan/reference-to-video` | `null` | `null` | `unknown` | `https://open.higgsfield.ai/models/alibaba/happy-wan/reference-to-video/api-reference` **không công bố** → **chưa xác minh**, mặc định concurrency 1 |
| `gemini:gemini-omni-1.1-flash` | `null` | `null` | `unknown` | `https://aistudio.google.com/docs/rate-limits` chỉ liệt kê `gemini-omni-1.2-flash` (Tier 1 8 RPM / 40 RPD, Tier 2 16/200, Tier 3 40/2 000, theo **project**, không có giới hạn đồng thời); 1.1-flash không có trong bảng → **chưa xác minh** |

Ghi chú: trang MAGI-2 của Higgsfield (`https://open.higgsfield.ai/models/sand/magi-2/reference-to-video/api-reference`, **không** phải model app dùng) ghi "One generation can run at a time per account across all three MAGI-2 modes. Additional requests wait in the queue." — chỉ tham khảo, không suy ra cho Wan 3/Happy Wan. Wan 3 và Happy Wan cùng một tài khoản Higgsfield nhưng mỗi model một queue, nên có thể chạy song song 1+1 trên cùng tài khoản; nếu Higgsfield giới hạn theo tài khoản, đặt `RATE_VIDEO_GLOBAL_CONCURRENCY` hoặc `VIDEO_LIMITS` thích hợp.

### 429 trước khi nhà cung cấp nhận job

`ProviderError.rateLimit?: { retryAfterMs: number | null }` chỉ được adapter đặt khi 429 xảy ra ở request **trước** khi job tồn tại: Tein `POST /v1/generate`; Higgsfield `POST /files/generate-upload-url`, PUT upload ảnh, submit `POST /<model>`; Gemini `POST /interactions`. 429 ở poll/tải video thì **không** đặt (đã trả tiền; adapter tự re-poll hoặc lỗi như cũ). `parseRetryAfterMs` đọc `Retry-After` (giây hoặc HTTP date), kẹp 1 s–10 phút. Cách worker xử lý: contract 07.

## Pricing nội bộ

```json
{
  "gemini:gemini-omni-1.1-flash": { "perSec": 100 },
  "higgsfield:alibaba/wan-3.0/reference-to-video": { "perSec": 80 },
  "higgsfield:alibaba/happy-wan/reference-to-video": {
    "perSec": 200,
    "byResolution": { "480p": 50, "720p": 100, "1080p": 200 }
  },
  "tein:magi-2": {
    "perSec": 89,
    "byResolution": { "720p": 48, "1080p": 89, "1080p-uhd": 131 }
  }
}
```

Mỗi key nhận `perSec`, `byResolution` hoặc cả hai (ít nhất một; zod refine). Tra giá:
`byResolution[resolution]` nếu có → ngược lại `perSec` → không có gì = chưa có giá. Dạng cũ `{ "perSec": n }`
và template không có `resolution` vẫn chạy như cũ. Với model có `byResolution` mà template không đặt
`resolution`, `perSec` phải khớp mặc định của provider (Happy Wan: 1080p = 200).
Gợi ý quy đổi: `credit/giây = USD/giây × CREDIT_PER_USD` (Happy Wan $0.05/$0.10/$0.20 × 1000).

Model không có internal pricing (cho resolution đó) → không cho gen (`400 INVALID_PARAMS`). MAGI-2 dùng
mức mặc định 1080p = 89 credit/giây; UHD làm tròn từ $0.13128 thành 131 credit/giây trong ví dụ env,
nhưng settlement cuối lấy `usage.cost × CREDIT_PER_USD` nên vẫn đối soát đúng cost thật.

## Chi phí quy ra USD + giọng đọc (v10, T-922)

**Nguyên tắc (người dùng chốt): mọi chi phí AI/voice quy hết ra USD** (`GenerationCosts` trong core); credit chỉ là phép nhân cuối `USD × CREDIT_PER_USD` lúc chốt.

- Video: `videoUsd = providerCost.amount` khi provider báo cost thật; không có → ước tính từ `actualCost / CREDIT_PER_USD` (công thức credit hiện tại quy ngược). Cách chọn do worker `media.video`/join (T-927).
- Voice: `voiceUsd = costUsd` của clip = `characters × ELEVENLABS_USD_PER_1K_CHARS / 1000` (`voiceCostUsd`, mặc định 0.22 USD/1K ký tự — người dùng chỉnh bằng env). Stub / clip lỗi = 0.
- `generation.costs = buildGenerationCosts({ videoUsd, voiceUsd })` → `{ videoUsd, voiceUsd, totalUsd }` (6 số lẻ). Credit chốt = `totalUsd × CREDIT_PER_USD` khi cả hai có; hoàn cùng generation nếu thất bại hoàn toàn; voice xong mà video hỏng → hoàn phần video, `costs.voiceUsd` vẫn ghi (đã tốn thật). Idempotent như T-904. Settlement: T-927.

### Interface `VoiceProvider` (core `voice.ts`; adapter ở `@ugc/providers`, chỉ api dùng)

```ts
interface VoiceProvider<TData extends Uint8Array = Uint8Array> {
  id: 'elevenlabs';
  isConfigured(): boolean;                              // có ELEVENLABS_API_KEY
  listVoices(): Promise<VoiceDto[]>;                    // { voiceId, name, labels?, previewUrl? }[]
  synthesize(input: { segments: VoiceSegment[]; voice: VoiceConfig; signal?: AbortSignal }):
    Promise<{ data: TData; mime: 'audio/mpeg'; durationSec: number | null; characters: number }>;   // ONE mp3 cho mọi segment
}
```
- Adapter retry lỗi tạm (429, 5xx, mạng, timeout) tối đa `ELEVENLABS_MAX_RETRIES` (3) với backoff; 4xx xác thực/validation **không** retry; lỗi map sang `ProviderError` (`PROVIDER_ERROR`/`TIMEOUT`/`INVALID_PARAMS`). Không bao giờ log khoá. `characters` = tổng ký tự thực gửi (`countVoiceCharacters`); **api** tính `costUsd` từ đó (adapter không trả giá). Khoá chỉ có trong env của api.
