# 14 — Giọng đọc (ElevenLabs) + service video (ghép VO)

> v10 (T-922), v11 (T-928: giọng khớp 100% + voice bất đồng bộ). Nguồn: người dùng chốt. Code định nghĩa: `@ugc/core` (`voice.ts`, `costs.ts`, `tools.ts`, `jobs.ts`, `models.ts`, `dto.ts`, `constants.ts`, `enums.ts`), `@ugc/db` (`voice-clips`, `generations`).

## Bối cảnh

Model gen video nói tiếng Việt ngọng → template loại **V2** (có `voice`): video **chỉ có nhạc nền, không ai mở miệng nói**; lời thoại (VO) do agent viết và **tạo giọng bằng ElevenLabs** qua api; **service video** (ffmpeg) ghép VO vào video. Âm thanh model vẫn bật (nhạc nền giữ, hạ nhạc khi có VO). Template không có `voice` (cũ) chạy y như trước, không đổi gì.

## Luồng

1. Agent (skill V2): kịch bản có cột VO → skill nhạc nền ra prompt **không thoại** → gọi **2 tool độc lập, cả hai bất đồng bộ**: `generate_voice` và `generate_video` (T-920). **Thứ tự nào cũng được**; khuyến nghị gọi `generate_voice` trước. Agent chỉ đẩy việc sang backend: cả hai tool trả `accepted` ngay, agent **không** nhận/đọc/chờ audio.
2. (v11) `generate_voice` → `POST /internal/voice`: api kiểm tra đầu vào đồng bộ, ghi `voice_clips` **`pending`**, enqueue **`voice.generate`** rồi trả `{ audioId, accepted: true }` (202). Worker `voice.generate` (trong api, `ELEVENLABS_CONCURRENCY`) chọn model/cấu hình **khớp giọng** (mục "Giọng khớp 100%"), gọi TTS (retry tối đa `ELEVENLABS_MAX_RETRIES` = 3 lần cho lỗi tạm, ngay trong adapter), lưu mp3 vào MinIO, chốt clip `succeeded|failed` (`pending → …` có điều kiện) rồi **đánh thức join**. api giữ khoá ElevenLabs.
3. **Join** (api): khi video `succeeded` **và** voice clip `succeeded` (thứ tự bất kỳ; clip `pending` = **chờ**, xem "Chờ voice") → ghi `generation.compose = pending` (bước `none → pending` chỉ một bên thắng — dùng `generations.setCompose(id, {status:'pending'}, ['none'])`) rồi enqueue **`video.compose`** cho video-service. Chưa chốt run.
4. **video-service** ghép (VO đè lên nhạc nền, hạ nhạc khi có VO). VO dài hơn video → `fitAudio` (cắt các khoảng im lặng, chia đều mức cắt) → đẩy kết quả vào **`video.compose.result`**.
5. api nhận kết quả → `succeeded`: `generations.markComposed` (output = video đã ghép, `rawOutput` = video gốc) → chốt run như T-920 (`status video done` → `artifact.created` URL video cuối → `run.completed` → `run.locked`).
6. **Fallback (khách luôn nhận video):** voice lỗi cuối cùng / không có voice dù template bật `voice` → chốt ngay bằng video gốc + warning `VOICE_FAILED`; ghép lỗi → video gốc + `compose.status = failed` + warning `COMPOSE_FAILED`. Warning chỉ admin/debug thấy, **không lộ cho khách**.
7. Thành công thật của khách: `status video done` + `artifact.created` chỉ phát **sau** ghép (hoặc sau quyết định fallback) — không thêm `StatusStep` mới; các bước voice/ghép chỉ là debug event `step`.

## Tool `generate_voice` (MCP `mcp__app__generate_voice`, hằng `TOOL_GENERATE_VOICE`)

```ts
// input — GenerateVoiceToolInputSchema / GenerateVoiceToolInputShape
{ segments: { text: string /* 1–500 */; pauseAfterSec?: number /* 0–5 */ }[] /* 1–20 */ }
// output — GenerateVoiceToolOutputSchema (JSON text, tool không throw). v11: BẤT ĐỒNG BỘ
{ ok: true; accepted: true; audioId: string } | { error: ToolError }
// (nhánh cũ T-927 { ok, audioId, durationSec, characters, costUsd } còn trong schema chỉ để test/fake cũ parse; tool thật không trả nữa)
```

- Giọng/model/thông số lấy từ `template.voice` (agent **không** chọn). `projectId/runId` do closure tool inject.
- **v11: tool chỉ NHẬN** (kiểm tra đầu vào, tạo clip `pending`, enqueue `voice.generate`) và trả ngay `accepted` + `audioId`. **Không** có `durationSec`/`characters`/`costUsd` — agent không chờ, không đọc, không dùng audio (không canh prompt video theo độ dài giọng).
- **Chỉ 1 lần mỗi run** (`VOICE_MAX_CLIPS_PER_RUN`): lần 2 → `GENERATION_EXISTS`. Cho gọi lại tối đa `VOICE_MAX_INVALID_PARAMS_ATTEMPTS` = 3 lần **chỉ khi** lỗi `INVALID_PARAMS` (chưa tạo clip, chưa tốn tiền) — như `generate_video`.
- Mã lỗi **đồng bộ** (dùng mã sẵn có, **không thêm `ErrorCode`**): `INVALID_PARAMS` (segment sai/trống toàn khoảng trắng; template không có `voice`), `TEMPLATE_INVALID` (`voiceId` còn là placeholder `VOICE_ID_PLACEHOLDER` = admin chưa chọn giọng), `RUN_NOT_ACTIVE`, `GENERATION_EXISTS` (đã có clip, kể cả đang `pending`), `PROVIDER_ERROR` (**chưa cấu hình khoá** — message tiếng Việt "chưa cấu hình giọng đọc"), `INTERNAL` (không đưa được vào hàng đợi). Lỗi ElevenLabs (`PROVIDER_ERROR`/`TIMEOUT`/`INTERNAL` MinIO) xảy ra **sau** khi tool đã trả `accepted`: nó chỉ làm clip `failed` (agent không biết; join giao video không VO).
- Agent: nếu `generate_voice` trả lỗi cuối cùng **vẫn phải gọi `generate_video`** (hệ thống giao video không VO). Không viết VO trong prompt video.

## Template: `voice` (template.json, tuỳ chọn)

```ts
voice?: {
  provider: 'elevenlabs';
  voiceId: string;            // /^[A-Za-z0-9_-]{1,64}$/ ; placeholder hợp lệ: 'CHON_GIONG_O_ADMIN' (VOICE_ID_PLACEHOLDER)
  modelId?: string;           // thiếu = tự chọn theo giọng, cuối cùng ELEVENLABS_DEFAULT_MODEL → 'eleven_v4'
  stability?: number;         // 0–1
  similarityBoost?: number;   // 0–1
  style?: number;             // 0–1
  speed?: number;             // 0.7–1.2 (ElevenLabs; model v4 gần như bỏ qua)
  tempo?: number;             // v15: 1.0–1.5, thiếu = 1.3 — tốc độ giọng trong video (mục "Tốc độ giọng")
}
```
Có `voice` ⇒ template loại VO (agent phải gọi `generate_voice`). Không có ⇒ luồng cũ. Chỉ admin thấy (`PublicTemplateDto` không có). Admin chọn giọng ở editor (T-925). Hàm `isVoicePlaceholder(voice)` trong core.

## Tốc độ giọng (v15, T-939)

- Vì sao: `speed` của ElevenLabs gần như vô tác dụng với `eleven_v4` (1.2 chỉ nhanh ~3%) → tăng tốc ở bước ghép bằng ffmpeg `atempo` (giữ cao độ, không đổi giọng).
- `template.voice.tempo` (admin: ô "Tốc độ giọng") → api chụp vào `voice_clips.tempo` lúc nhận lời → job `video.compose.voiceTempo`.
- video-service: `atempo = voiceTempo` cho **cả** track giọng (khoảng nghỉ co theo) → rồi mới `fitAudio` như cũ. `voiceTempo` 1 / thiếu = hành vi cũ.
- Lời thoại dài hơn tương ứng: api trả `voiceTempo` trong context → agent-service ghi `voice.json` → script skill co giãn ngân sách âm tiết và khoảng nghỉ (09).
- Ngân sách lời của script (Retailer V2): `[min_rate, max_rate]` (âm tiết/giây ở 1.0x, `assets/types.json`) × `voiceTempo` × độ dài video; dưới sàn chỉ cảnh báo.
- TTS vẫn sinh ở tốc độ tự nhiên; độ dài / chi phí của `voice_clips` là của mp3 gốc. "Nghe thử" ở admin phát bằng `playbackRate`.
- **Triển khai:** api, video-service, agent-service phải build lại cùng đợt (video-service cũ bỏ qua `voiceTempo` → lời dài bị cắt cụt).

## Giọng khớp 100% (v11, T-928)

Nguyên nhân lỗi cũ (đã xác minh qua API ElevenLabs): model mặc định `eleven_multilingual_v2` **không hỗ trợ tiếng Việt**; giọng admin chọn có `verified_languages` cho `vi` là các model `eleven_v4*`, bản nghe thử cũng sinh từ model đó → sinh bằng model khác thì timbre/ngữ điệu khác.

**Thứ tự chọn model** (hàm `pickVoiceModel` trong core, api tra cứu):
1. `template.voice.modelId` (nếu có);
2. model trong `verified_languages` của giọng cho `vi` (`GET /v1/voices/{id}?with_settings=true`), **chỉ lấy model công khai hỗ trợ `vi`** (có trong `GET /v1/models`, `can_do_text_to_speech`): ưu tiên `eleven_v4`, rồi `eleven_v4_turbo`, rồi model đầu tiên còn lại; bỏ `_eval/_exp/_hq/_post_trained…` không công khai;
3. `ELEVENLABS_DEFAULT_MODEL` (mặc định **`eleven_v4`**; không còn `eleven_multilingual_v2`).

**Payload TTS thực gửi** (`POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128`): `{ text, model_id, language_code?, voice_settings? }`
- `language_code` = `ELEVENLABS_LANGUAGE_CODE` (mặc định `vi`; `off` = không gửi), **chỉ gửi khi model hỗ trợ ngôn ngữ đó** (theo `/v1/models`, lỗi tra cứu → bảng tĩnh `ELEVENLABS_VI_MODELS`; model lạ → không gửi);
- `voice_settings` **chỉ khi template ghi đè** (`stability`, `similarityBoost`, `style`, `speed`), và chỉ chứa các trường được ghi đè; không ghi đè thì **không gửi** → ElevenLabs dùng cấu hình đã lưu của giọng.

**Cache + chịu lỗi:** voice detail (`VOICE_DETAIL_CACHE_MS` = 5 phút) và danh sách model (`VOICE_MODELS_CACHE_MS` = 10 phút) cache ở api. Tra cứu lỗi **không bao giờ làm hỏng clip**: rơi về model mặc định / bảng tĩnh và ghi log.

**Chi phí:** `costUsd = characters × multiplier × ELEVENLABS_USD_PER_1K_CHARS / 1000` (`voiceCostUsd(characters, usdPer1k, multiplier)`), `multiplier` = `character_cost_multiplier` của model dùng thật (v4/v3 ×1; v4_turbo, v3_conversational, flash_v2_5, turbo_v2_5 ×0.5; lấy từ `/v1/models`, thiếu thì bảng tĩnh, model lạ ×1).

**Ghi nhận:** `voice_clips.modelId` = model **thực tế đã dùng** (lúc `pending` tạm ghi model của template hoặc mặc định, worker ghi đè khi chốt), `voiceId` = giọng; debug step `voice_started` / `voice_generated` hiện giọng, model, `modelSource` (`template|voice_verified|default`), `languageCode`, `voiceSettingsSent` (`[]` = dùng cấu hình đã lưu của giọng), `costMultiplier`.

## Chờ voice (v11)

Thay điều kiện chờ cũ của T-927. Khi video `succeeded` và clip chưa `succeeded`:
- clip **`pending`** → **chờ** (worker đang sinh), tối đa **`VOICE_GENERATE_TIMEOUT_MS`** (mặc định 180 000 ms, env) tính từ lúc enqueue (`clip.createdAt`). Quá hạn → clip `pending → failed` (`TIMEOUT`, **không tốn tiền**), giao video gốc + `VOICE_FAILED`. Worker trả kết quả muộn → chốt có điều kiện thua, bỏ audio, ghi debug step `voice_late`;
- clip **`failed`** → giao video gốc + `VOICE_FAILED` ngay;
- **chưa có clip** → chờ chỉ khi agent còn có thể gọi `generate_voice` (run `running` và chưa handoff), tối đa `VOICE_WAIT_AFTER_VIDEO_MS` (120 s, lưới an toàn); agent đã handoff mà không có clip → giao video gốc ngay.
Đánh thức join: worker voice chốt clip (`onVoiceSettled`), handoff, media worker, watchdog. Watchdog (`reconcile`) còn **tự đánh `failed` mọi clip `pending` quá hạn** (worker chết / mất job), không trừ tiền; `rescueRun` (run quá `RUN_STALE_MS`) cũng đánh clip `pending` thất bại trước khi giao video. Worker từ chối sinh khi run đã không còn `running` (không tốn tiền cho giọng không ai dùng).

## Queues (xem thêm `07-queue-jobs.md`)

| Queue | Producer | Consumer | jobId |
|---|---|---|---|
| `voice.generate` (`QUEUE_VOICE_GENERATE`) | api (`POST /internal/voice`) | api (worker voice, `ELEVENLABS_CONCURRENCY`) | `audioId` |
| `video.compose` (`QUEUE_VIDEO_COMPOSE`) | api (join) | video-service (`COMPOSE_CONCURRENCY`) | `generationId` |
| `video.compose.result` (`QUEUE_VIDEO_COMPOSE_RESULT`) | video-service | api (worker nhận kết quả, idempotent) | `generationId` |

```ts
// VideoComposeJobSchema
{ generationId; runId; projectId;                 // uuid
  videoKey: string;                               // MinIO: video gốc (generation.output.key)
  voiceKey: string;                               // MinIO: voice_clips.key (mp3)
  outputKey: string;                              // MinIO: nơi ghi mp4 đã ghép — composedVideoKey(projectId, generationId)
  mix: { videoVolume; duckedVideoVolume; voiceVolume };   // gain tuyến tính 0–4; mặc định VIDEO_COMPOSE_MIX_DEFAULTS = 1 / 0.3 / 1
  fit: { mode: 'trim-silence'; maxDurationSec: number }; // maxDurationSec = độ dài video thật (ffprobe)
  voiceTempo?: number }                           // v15 (T-939): 1–1.5, atempo cả track giọng trước khi fit; thiếu = 1

// VideoComposeResultSchema (discriminated union theo status)
{ generationId; runId; status: 'succeeded'; outputKey; durationSec?; fitApplied?: { removedSec; gaps; tempoApplied?; hardTrimmedSec?; voiceTempo? } }
| { generationId; runId; status: 'failed'; error: { code: string; message: string } }   // mã: COMPOSE_FAILED (mặc định) | COMPOSE_INPUT_INVALID | COMPOSE_TIMEOUT
```
- Options job: `VIDEO_COMPOSE_JOB_OPTIONS` (`attempts: 2`, backoff mũ 5 s; chỉ retry lỗi tạm như tải MinIO), kết quả: `VIDEO_COMPOSE_RESULT_JOB_OPTIONS` (`attempts: 3`). `removeOnComplete/Fail: 1000`.
- Lỗi ffmpeg/timeout/đầu vào hỏng → **result `failed`** (không throw sau khi đã chắc chắn); service **không** tự fallback — api fallback sang video gốc.
- Key MinIO: `voiceClipKey(projectId, audioId)` = `projects/<projectId>/voice/<audioId>.mp3`; `composedVideoKey(projectId, generationId)` = `projects/<projectId>/generations/<generationId>/composed.mp4` (core có hàm dựng key, validate segment `[A-Za-z0-9_-]`). Video gốc giữ `…/video.mp4`.

## Hàm `fitAudio` (T-924; module thay thế được)

Trước hết (v15) áp `voiceTempo` cho cả track (`atempo`, kể cả khi track đã vừa). Sau đó, khi VO vẫn dài hơn video (`fit.maxDurationSec`): đo khoảng im lặng (`silencedetect`, ngưỡng `FIT_AUDIO_DEFAULTS.silenceThresholdDb` = -35 dB, tối thiểu `silenceMinSec` = 0.15 s), tính tổng cần cắt, **chia đều mức cắt cho mọi khoảng lặng** (mỗi khoảng giữ tối thiểu `gapKeepSec` = 0.12 s), cắt rồi nối; nếu cắt hết mức cho phép mà vẫn dài hơn → tăng tốc `atempo` vừa đủ, ≤ `maxTempo` = 1.5 (v18, T-951; trước 1.1) rồi cắt cứng cuối. Kết quả báo qua `fitApplied` (`removedSec`, `gaps`, `tempoApplied?`, `hardTrimmedSec?`, `voiceTempo?`; `tempoApplied` là phần tăng thêm ≤ 1.5 của `fitAudio`, tính trên track đã tua). Độ dài output = độ dài video.

## Dữ liệu (xem `02-data-model.md`)

- Collection **`voice_clips`** (`VoiceClipSchema`): `{ _id (= audioId), projectId, runId, key | null, mime, durationSec | null, characters, costUsd, voiceId, modelId, segments, status: 'pending'|'succeeded'|'failed' (v11: thêm `pending`), error | null, stub, createdAt }`. `pending` = đã nhận + đã enqueue (`key`/`durationSec` null, `costUsd` 0), worker chốt bằng `voiceClips.settle(id, …)` (chỉ khi còn `pending`, trả `null` nếu đã chốt) và `listPendingBefore(date)` cho watchdog. Index: `runId` **unique** (tối đa 1 clip/run; clip `failed` cũng giữ slot để audit), `projectId`. Insert trùng run → `AppError('GENERATION_EXISTS')`.
- `generations` thêm (đều **optional**, tương thích ngược): `costs { videoUsd, voiceUsd, totalUsd }`, `warnings { code: 'VOICE_FAILED'|'COMPOSE_FAILED'; message }[]`, `compose { status: 'pending'|'succeeded'|'failed'|'skipped'; outputKey?; error?; fitApplied?; startedAt?; finishedAt? }`, `rawOutput` (video gốc khi `output` đã thay bằng bản ghép).
- Repo (`@ugc/db`): `voiceClips.insert/get/getByRunId/settle/listPendingBefore`; `generations.setCosts`, `addWarning` (idempotent theo `code`), `setCompose(id, input, from?)` (bước chuyển có điều kiện, `from` ∈ `ComposeStatus | 'none'`, trả `null` nếu không thắng), `markComposed(id, { output, fitApplied? })` (atomic `pending → succeeded`, đổi `output`/`rawOutput`; trả `null` nếu không còn `pending`).

## Chi phí (người dùng chốt: mọi chi phí quy ra USD)

- Voice: `costUsd = characters × multiplier × ELEVENLABS_USD_PER_1K_CHARS / 1000` (làm tròn 6 số lẻ, hàm `voiceCostUsd`; `characters` = tổng ký tự (code point) của các segment thực gửi, `countVoiceCharacters`; `multiplier` = `character_cost_multiplier` của model dùng thật, v11). Mặc định `0.22` USD/1K ký tự (`DEFAULT_ELEVENLABS_USD_PER_1K_CHARS`, người dùng sẽ chỉnh). Stub / clip lỗi → `costUsd = 0`.
- Video: giữ `providerCost` USD như `10-video-provider.md` (không có thì ước tính).
- `generation.costs = buildGenerationCosts({ videoUsd, voiceUsd })` → `totalUsd` (làm tròn 6 số lẻ). Credit chốt = `totalUsd × CREDIT_PER_USD` khi cả hai có; hoàn cùng generation nếu thất bại hoàn toàn; voice thành công + video thất bại → hoàn credit video, **chi phí voice vẫn ghi vào `costs`**. Logic settlement thuộc T-927.

## Admin API (xem `05-rest-api-admin.md`)

- `GET /api/admin/voices` → `ListVoicesRes = { voices: { voiceId, name, labels?, previewUrl?, verifiedModels?, suggestedModelId? }[], models?: VoiceModelInfo[], defaultModelId? }` (api cache vài phút). v11: `verifiedModels` = model công khai mà giọng được xác nhận cho `vi`; `suggestedModelId` = model api sẽ dùng cho giọng đó (template `modelId` không tính); `models` = **chỉ các model hỗ trợ `vi`** (`{ modelId, name, languages, costMultiplier, maxChars? }`) để editor gợi ý. Chưa cấu hình khoá ElevenLabs → lỗi chuẩn (`PROVIDER_ERROR`, message tiếng Việt) để UI cho nhập tay `voiceId`.
- (v11) `GET /api/admin/voices/:voiceId` → `VoiceResolutionDto = { voiceId, name?, verifiedModels, suggestedModelId, source: 'voice_verified'|'default', settings: { stability?, similarityBoost?, style?, speed?, useSpeakerBoost? } | null }` — editor tự điền `modelId` đúng khi admin chọn/nhập giọng (admin vẫn sửa được). Giọng lạ/tra cứu lỗi → `source: 'default'` (không báo lỗi); `voiceId` sai định dạng → `400`; chưa có khoá → `502`.
- (v11) `POST /api/admin/voices/preview`, body `VoicePreviewReq = { voice: VoiceConfig, text?: string (≤ 120 ký tự) }` ("Nghe thử đúng cấu hình") → 200 `audio/mpeg` + header `x-voice-model` (model thực dùng; CORS expose). **Đúng đường sinh giọng thật** (chọn model, `language_code`, chỉ voice_settings ghi đè). Giới hạn `VOICE_PREVIEW_PER_MIN` = 6/phút (quá → `429 RATE_LIMITED` + `Retry-After`); text > 120 → `400`; `voiceId` placeholder → `422`; chưa có khoá → `502`. Mỗi lần gọi là một request ElevenLabs tính phí (log mức `warn`, không lưu).
- `GET /api/admin/debug/runs/:runId/voice` → stream mp3 (HTTP Range) của clip `succeeded` của run debug; không có → 404. Đường dẫn: `AdminApiPaths.debugVoice`.
- `GET /api/admin/debug/runs/:runId/video?raw=1` → video **gốc** (`rawOutput`) khi có bản ghép; không có → 404. Không `raw` → `output` (video cuối). `AdminApiPaths.debugRawVideo`.
- `DebugRunStatusDto` thêm (optional): `voiceUrl`, `voice` (`VoiceClipDto`), và trong `generation`: `rawVideoUrl`, `costs`, `warnings`, `compose`. `GenerationLogDto` thêm `costs`, `warnings`, `compose`.
- Debug events dùng kind `step` sẵn có, `name` bắt đầu bằng `voice_` hoặc `compose_` (vd `voice_generated {audioId,durationSec,characters,costUsd}`, `voice_failed`, `compose_started`, `compose_succeeded {fitApplied}`, `compose_failed`, `compose_fallback`); **không** thêm kind mới.

## Internal API (xem `06-internal-api.md`)

`POST /internal/voice` (body `GenerateVoiceReq = { runId, projectId, segments }`, v11: **202** `GenerateVoiceRes = { audioId, accepted: true }` — **không** còn `durationSec/characters/costUsd`; lỗi = body lỗi chuẩn). Chỉ api gọi ElevenLabs; **agent-service không có `ELEVENLABS_*`**.

## Env & service (xem `11-env-and-compose.md`, `12-repo-layout.md`)

- api: `ELEVENLABS_API_KEY` (tuỳ chọn: thiếu = tính năng voice báo chưa cấu hình), `ELEVENLABS_USD_PER_1K_CHARS` (0.22), `ELEVENLABS_DEFAULT_MODEL` (v11: **`eleven_v4`**, dùng cuối cùng), `ELEVENLABS_MAX_RETRIES` (3), v11: `ELEVENLABS_LANGUAGE_CODE` (`vi`; `off` = không gửi), `ELEVENLABS_CONCURRENCY` (2: số clip sinh cùng lúc), `VOICE_GENERATE_TIMEOUT_MS` (180000: hạn clip `pending`). (Contract 11 chưa cập nhật các biến mới này — xem `env/api.env.example`.)
- video-service (`env/video.env`): Redis, MinIO (đọc/ghi), `FFMPEG_BIN`, `FFPROBE_BIN`, `COMPOSE_CONCURRENCY`, `HEALTH_PORT`, `COMPOSE_TIMEOUT_MS`. **Không có khoá provider nào.**
- Service compose `video`: `apps/video-service` (Node 22 + ffmpeg trong image), health nội bộ (không publish host), phụ thuộc redis healthy + minio-init done. Import: chỉ `core` + `shared` (+ `bullmq`, `zod`…), **không** import api/agent-service/db/providers.

## Hằng số gợi ý (core, `constants.ts`)

`VOICE_WAIT_AFTER_VIDEO_MS` (120 000: video xong mà **chưa có clip** trong khi agent chưa bàn giao thì chờ tối đa; agent đã bàn giao mà không gọi `generate_voice` = không chờ), `VOICE_GENERATE_TIMEOUT_MS` (180 000, v11: hạn clip `pending`, đọc env), `COMPOSE_STALE_MS` (600 000: `compose.pending` quá hạn → watchdog fallback video gốc + `COMPOSE_FAILED`).
