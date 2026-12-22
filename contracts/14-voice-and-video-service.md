# 14 — Giọng đọc (ElevenLabs) + service video (ghép VO)

> v10 (T-922). Nguồn: người dùng chốt. Code định nghĩa: `@ugc/core` (`voice.ts`, `costs.ts`, `tools.ts`, `jobs.ts`, `models.ts`, `dto.ts`, `constants.ts`, `enums.ts`), `@ugc/db` (`voice-clips`, `generations`).

## Bối cảnh

Model gen video nói tiếng Việt ngọng → template loại **V2** (có `voice`): video **chỉ có nhạc nền, không ai mở miệng nói**; lời thoại (VO) do agent viết và **tạo giọng bằng ElevenLabs** qua api; **service video** (ffmpeg) ghép VO vào video. Âm thanh model vẫn bật (nhạc nền giữ, hạ nhạc khi có VO). Template không có `voice` (cũ) chạy y như trước, không đổi gì.

## Luồng

1. Agent (skill V2): kịch bản có cột VO → skill nhạc nền ra prompt **không thoại** → gọi **2 tool độc lập**: `generate_voice` (đồng bộ, vài giây) và `generate_video` (bất đồng bộ như T-920). **Thứ tự nào cũng được**; khuyến nghị gọi `generate_voice` trước.
2. api giữ khoá ElevenLabs, gọi TTS (retry tối đa `ELEVENLABS_MAX_RETRIES` = 3 lần cho lỗi tạm), lưu mp3 vào MinIO, ghi `voice_clips`, trả cho agent `{ ok, audioId, durationSec, characters, costUsd }`.
3. **Join** (api): khi video `succeeded` **và** voice clip `succeeded` (thứ tự bất kỳ) → ghi `generation.compose = pending` (bước `none → pending` chỉ một bên thắng — dùng `generations.setCompose(id, {status:'pending'}, ['none'])`) rồi enqueue **`video.compose`** cho video-service. Chưa chốt run.
4. **video-service** ghép (VO đè lên nhạc nền, hạ nhạc khi có VO). VO dài hơn video → `fitAudio` (cắt các khoảng im lặng, chia đều mức cắt) → đẩy kết quả vào **`video.compose.result`**.
5. api nhận kết quả → `succeeded`: `generations.markComposed` (output = video đã ghép, `rawOutput` = video gốc) → chốt run như T-920 (`status video done` → `artifact.created` URL video cuối → `run.completed` → `run.locked`).
6. **Fallback (khách luôn nhận video):** voice lỗi cuối cùng / không có voice dù template bật `voice` → chốt ngay bằng video gốc + warning `VOICE_FAILED`; ghép lỗi → video gốc + `compose.status = failed` + warning `COMPOSE_FAILED`. Warning chỉ admin/debug thấy, **không lộ cho khách**.
7. Thành công thật của khách: `status video done` + `artifact.created` chỉ phát **sau** ghép (hoặc sau quyết định fallback) — không thêm `StatusStep` mới; các bước voice/ghép chỉ là debug event `step`.

## Tool `generate_voice` (MCP `mcp__app__generate_voice`, hằng `TOOL_GENERATE_VOICE`)

```ts
// input — GenerateVoiceToolInputSchema / GenerateVoiceToolInputShape
{ segments: { text: string /* 1–500 */; pauseAfterSec?: number /* 0–5 */ }[] /* 1–20 */ }
// output — GenerateVoiceToolOutputSchema (JSON text, tool không throw)
{ ok: true; audioId: string; durationSec: number | null; characters: number; costUsd: number } | { error: ToolError }
```

- Giọng/model/thông số lấy từ `template.voice` (agent **không** chọn). `projectId/runId` do closure tool inject.
- **Chỉ 1 lần mỗi run** (`VOICE_MAX_CLIPS_PER_RUN`): lần 2 → `GENERATION_EXISTS`. Cho gọi lại tối đa `VOICE_MAX_INVALID_PARAMS_ATTEMPTS` = 3 lần **chỉ khi** lỗi `INVALID_PARAMS` (chưa tạo clip, chưa tốn tiền) — như `generate_video`.
- `durationSec` có thể `null` nếu adapter không đo được (video-service đo lại khi ghép).
- Mã lỗi (dùng mã sẵn có, **không thêm `ErrorCode`**): `INVALID_PARAMS` (segment sai/trống toàn khoảng trắng; template không có `voice`), `TEMPLATE_INVALID` (`voiceId` còn là placeholder `VOICE_ID_PLACEHOLDER` = admin chưa chọn giọng), `RUN_NOT_ACTIVE`, `GENERATION_EXISTS` (đã có clip), `PROVIDER_ERROR`/`TIMEOUT` (ElevenLabs lỗi sau retry; **chưa cấu hình khoá** cũng `PROVIDER_ERROR`, message tiếng Việt "chưa cấu hình giọng đọc"), `INTERNAL`.
- Agent: nếu `generate_voice` trả lỗi cuối cùng **vẫn phải gọi `generate_video`** (hệ thống giao video không VO). Không viết VO trong prompt video.

## Template: `voice` (template.json, tuỳ chọn)

```ts
voice?: {
  provider: 'elevenlabs';
  voiceId: string;            // /^[A-Za-z0-9_-]{1,64}$/ ; placeholder hợp lệ: 'CHON_GIONG_O_ADMIN' (VOICE_ID_PLACEHOLDER)
  modelId?: string;           // mặc định env ELEVENLABS_DEFAULT_MODEL → 'eleven_multilingual_v2'
  stability?: number;         // 0–1
  similarityBoost?: number;   // 0–1
  style?: number;             // 0–1
  speed?: number;             // 0.7–1.2
}
```
Có `voice` ⇒ template loại VO (agent phải gọi `generate_voice`). Không có ⇒ luồng cũ. Chỉ admin thấy (`PublicTemplateDto` không có). Admin chọn giọng ở editor (T-925). Hàm `isVoicePlaceholder(voice)` trong core.

## Queues (xem thêm `07-queue-jobs.md`)

| Queue | Producer | Consumer | jobId |
|---|---|---|---|
| `video.compose` (`QUEUE_VIDEO_COMPOSE`) | api (join) | video-service (`COMPOSE_CONCURRENCY`) | `generationId` |
| `video.compose.result` (`QUEUE_VIDEO_COMPOSE_RESULT`) | video-service | api (worker nhận kết quả, idempotent) | `generationId` |

```ts
// VideoComposeJobSchema
{ generationId; runId; projectId;                 // uuid
  videoKey: string;                               // MinIO: video gốc (generation.output.key)
  voiceKey: string;                               // MinIO: voice_clips.key (mp3)
  outputKey: string;                              // MinIO: nơi ghi mp4 đã ghép — composedVideoKey(projectId, generationId)
  mix: { videoVolume; duckedVideoVolume; voiceVolume };   // gain tuyến tính 0–4; mặc định VIDEO_COMPOSE_MIX_DEFAULTS = 1 / 0.3 / 1
  fit: { mode: 'trim-silence'; maxDurationSec: number } } // maxDurationSec = độ dài video thật (ffprobe)

// VideoComposeResultSchema (discriminated union theo status)
{ generationId; runId; status: 'succeeded'; outputKey; durationSec?; fitApplied?: { removedSec; gaps; tempoApplied?; hardTrimmedSec? } }
| { generationId; runId; status: 'failed'; error: { code: string; message: string } }   // mã: COMPOSE_FAILED (mặc định) | COMPOSE_INPUT_INVALID | COMPOSE_TIMEOUT
```
- Options job: `VIDEO_COMPOSE_JOB_OPTIONS` (`attempts: 2`, backoff mũ 5 s; chỉ retry lỗi tạm như tải MinIO), kết quả: `VIDEO_COMPOSE_RESULT_JOB_OPTIONS` (`attempts: 3`). `removeOnComplete/Fail: 1000`.
- Lỗi ffmpeg/timeout/đầu vào hỏng → **result `failed`** (không throw sau khi đã chắc chắn); service **không** tự fallback — api fallback sang video gốc.
- Key MinIO: `voiceClipKey(projectId, audioId)` = `projects/<projectId>/voice/<audioId>.mp3`; `composedVideoKey(projectId, generationId)` = `projects/<projectId>/generations/<generationId>/composed.mp4` (core có hàm dựng key, validate segment `[A-Za-z0-9_-]`). Video gốc giữ `…/video.mp4`.

## Hàm `fitAudio` (T-924; module thay thế được)

Khi VO dài hơn video (`fit.maxDurationSec`): đo khoảng im lặng (`silencedetect`, ngưỡng `FIT_AUDIO_DEFAULTS.silenceThresholdDb` = -35 dB, tối thiểu `silenceMinSec` = 0.15 s), tính tổng cần cắt, **chia đều mức cắt cho mọi khoảng lặng** (mỗi khoảng giữ tối thiểu `gapKeepSec` = 0.12 s), cắt rồi nối; nếu cắt hết mức cho phép mà vẫn dài hơn → tăng tốc nhẹ `atempo` ≤ `maxTempo` = 1.1 rồi cắt cứng cuối. Kết quả báo qua `fitApplied` (`removedSec`, `gaps`, `tempoApplied?`, `hardTrimmedSec?`). Độ dài output = độ dài video.

## Dữ liệu (xem `02-data-model.md`)

- Collection **`voice_clips`** (`VoiceClipSchema`): `{ _id (= audioId), projectId, runId, key | null, mime, durationSec | null, characters, costUsd, voiceId, modelId, segments, status: 'succeeded'|'failed', error | null, stub, createdAt }`. Index: `runId` **unique** (tối đa 1 clip/run; clip `failed` cũng giữ slot để audit), `projectId`. Insert trùng run → `AppError('GENERATION_EXISTS')`.
- `generations` thêm (đều **optional**, tương thích ngược): `costs { videoUsd, voiceUsd, totalUsd }`, `warnings { code: 'VOICE_FAILED'|'COMPOSE_FAILED'; message }[]`, `compose { status: 'pending'|'succeeded'|'failed'|'skipped'; outputKey?; error?; fitApplied?; startedAt?; finishedAt? }`, `rawOutput` (video gốc khi `output` đã thay bằng bản ghép).
- Repo (`@ugc/db`): `voiceClips.insert/get/getByRunId`; `generations.setCosts`, `addWarning` (idempotent theo `code`), `setCompose(id, input, from?)` (bước chuyển có điều kiện, `from` ∈ `ComposeStatus | 'none'`, trả `null` nếu không thắng), `markComposed(id, { output, fitApplied? })` (atomic `pending → succeeded`, đổi `output`/`rawOutput`; trả `null` nếu không còn `pending`).

## Chi phí (người dùng chốt: mọi chi phí quy ra USD)

- Voice: `costUsd = characters × ELEVENLABS_USD_PER_1K_CHARS / 1000` (làm tròn 6 số lẻ, hàm `voiceCostUsd`; `characters` = tổng ký tự (code point) của các segment thực gửi, `countVoiceCharacters`). Mặc định `0.22` USD/1K ký tự (`DEFAULT_ELEVENLABS_USD_PER_1K_CHARS`, người dùng sẽ chỉnh). Stub / clip lỗi → `costUsd = 0`.
- Video: giữ `providerCost` USD như `10-video-provider.md` (không có thì ước tính).
- `generation.costs = buildGenerationCosts({ videoUsd, voiceUsd })` → `totalUsd` (làm tròn 6 số lẻ). Credit chốt = `totalUsd × CREDIT_PER_USD` khi cả hai có; hoàn cùng generation nếu thất bại hoàn toàn; voice thành công + video thất bại → hoàn credit video, **chi phí voice vẫn ghi vào `costs`**. Logic settlement thuộc T-927.

## Admin API (xem `05-rest-api-admin.md`)

- `GET /api/admin/voices` → `ListVoicesRes = { voices: { voiceId, name, labels?, previewUrl? }[] }` (api cache vài phút). Chưa cấu hình khoá ElevenLabs → lỗi chuẩn (`PROVIDER_ERROR`, message tiếng Việt) để UI cho nhập tay `voiceId`.
- `GET /api/admin/debug/runs/:runId/voice` → stream mp3 (HTTP Range) của clip `succeeded` của run debug; không có → 404. Đường dẫn: `AdminApiPaths.debugVoice`.
- `GET /api/admin/debug/runs/:runId/video?raw=1` → video **gốc** (`rawOutput`) khi có bản ghép; không có → 404. Không `raw` → `output` (video cuối). `AdminApiPaths.debugRawVideo`.
- `DebugRunStatusDto` thêm (optional): `voiceUrl`, `voice` (`VoiceClipDto`), và trong `generation`: `rawVideoUrl`, `costs`, `warnings`, `compose`. `GenerationLogDto` thêm `costs`, `warnings`, `compose`.
- Debug events dùng kind `step` sẵn có, `name` bắt đầu bằng `voice_` hoặc `compose_` (vd `voice_generated {audioId,durationSec,characters,costUsd}`, `voice_failed`, `compose_started`, `compose_succeeded {fitApplied}`, `compose_failed`, `compose_fallback`); **không** thêm kind mới.

## Internal API (xem `06-internal-api.md`)

`POST /internal/voice` (body `GenerateVoiceReq = { runId, projectId, segments }`, 200 `GenerateVoiceRes = { audioId, durationSec, characters, costUsd }`, lỗi = body lỗi chuẩn). Chỉ api gọi ElevenLabs; **agent-service không có `ELEVENLABS_*`**.

## Env & service (xem `11-env-and-compose.md`, `12-repo-layout.md`)

- api: `ELEVENLABS_API_KEY` (tuỳ chọn: thiếu = tính năng voice báo chưa cấu hình), `ELEVENLABS_USD_PER_1K_CHARS` (0.22), `ELEVENLABS_DEFAULT_MODEL` (`eleven_multilingual_v2`), `ELEVENLABS_MAX_RETRIES` (3).
- video-service (`env/video.env`): Redis, MinIO (đọc/ghi), `FFMPEG_BIN`, `FFPROBE_BIN`, `COMPOSE_CONCURRENCY`, `HEALTH_PORT`, `COMPOSE_TIMEOUT_MS`. **Không có khoá provider nào.**
- Service compose `video`: `apps/video-service` (Node 22 + ffmpeg trong image), health nội bộ (không publish host), phụ thuộc redis healthy + minio-init done. Import: chỉ `core` + `shared` (+ `bullmq`, `zod`…), **không** import api/agent-service/db/providers.

## Hằng số gợi ý (core, `constants.ts`)

`VOICE_WAIT_AFTER_VIDEO_MS` (120 000: video xong mà chưa có voice trong khi agent chưa bàn giao thì chờ tối đa; agent đã bàn giao mà không gọi `generate_voice` = không chờ), `COMPOSE_STALE_MS` (600 000: `compose.pending` quá hạn → watchdog fallback video gốc + `COMPOSE_FAILED`). T-927 quyết định cơ chế chờ/hạn cuối, có thể đọc env.
