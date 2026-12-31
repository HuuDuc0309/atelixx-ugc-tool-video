# 07 — Queue & jobs (BullMQ trên Redis)

| Queue | Producer | Consumer | Concurrency |
|---|---|---|---|
| `agent.run` | api (submit) | agent-service | env `WORKER_CONCURRENCY` (M1 = 1) |
| `media.video.<provider>.<model>` | api (internal media job) | api (media worker, **1 worker/model**) | v9: giới hạn hiệu dụng của model (`VIDEO_LIMITS` > catalog > mặc định, trừ 1) — concurrency + limiter `perMin`/phút |
| `media.video` (cũ) | — (không enqueue nữa) | api (1 worker thoát hàng, concurrency 1) | v9: chỉ để xử lý job tồn từ trước T-921 |
| `voice.generate` | api (`POST /internal/voice`) | api (worker voice, 1 worker) | v11 (T-928): env `ELEVENLABS_CONCURRENCY` (mặc định 2) + limiter `VOICE_GENERATE_LIMITER` (30 clip/phút) |
| `video.compose` | api (bước join voice+video) | **video-service** | v10 (T-922): env `COMPOSE_CONCURRENCY` |
| `video.compose.result` | video-service | api (worker nhận kết quả) | v10: 1 |

Tên queue export từ `@ugc/core`: `QUEUE_VOICE_GENERATE = 'voice.generate'` (v11), `QUEUE_VIDEO_COMPOSE = 'video.compose'`, `QUEUE_VIDEO_COMPOSE_RESULT = 'video.compose.result'` (v10), `QUEUE_AGENT_RUN = 'agent.run'`, `QUEUE_MEDIA_VIDEO = 'media.video'` (tên **cũ**, chỉ để thoát hàng) và hàm `mediaVideoQueueName(provider, model)` → `media.video.<provider>.<model>`.

### v9 (T-921): mỗi model video một queue + một worker

- **Tên queue:** `mediaVideoQueueName` chữ thường, `/` → `.`, ký tự ngoài `[a-z0-9._-]` → `-` (BullMQ cấm `:`). Vd `media.video.tein.magi-2`, `media.video.higgsfield.alibaba.wan-3.0.reference-to-video`, `media.video.gemini.gemini-omni-1.1-flash`. Không bao giờ trùng `media.video`.
- **Enqueue:** `POST /internal/media/jobs` chọn queue theo `provider/model` của template (`ctx.queues.mediaVideo.forModel(provider, model)`, producer tạo lười, 1/queue). Job name = tên queue; `jobId = generationId`, options không đổi.
- **Worker:** lúc khởi động api lập kế hoạch từ catalog: mỗi model `available` **và có entry `VIDEO_PRICING`** (model chưa có giá không enqueue được) có 1 worker với `concurrency` = `limits.concurrency` hiệu dụng, `limiter { max: perMin hiệu dụng, duration: 60000 }`. Log mỗi worker + tổng.
- **Giới hạn hiệu dụng** (`resolveVideoLimits`, từng field): env `VIDEO_LIMITS` > `VideoModelInfo.limits` (catalog, từ tài liệu nhà cung cấp) > mặc định (`RATE_VIDEO_CONCURRENCY`, `RATE_VIDEO_PER_MIN`). Giá trị env/catalog bị **trừ buffer 1: `max(1, n − 1)`** cho cả concurrency lẫn perMin; mặc định dùng nguyên (đó là số do vận hành đặt). Trần tuỳ chọn `RATE_VIDEO_GLOBAL_CONCURRENCY` bớt từng slot của model rộng nhất tới khi tổng vừa (mỗi model ≥ 1); log cảnh báo khi trần làm giảm, khi trần < số model, và khi tổng concurrency > `VIDEO_TOTAL_CONCURRENCY_WARN` (20).
- **Queue cũ `media.video`:** 1 worker thoát hàng (concurrency 1, limiter `RATE_VIDEO_PER_MIN`), dùng cùng hàm xử lý (đọc provider/model từ generation) nên job tồn đọng không mồ côi. Không còn ai enqueue vào đây.
- **429 của nhà cung cấp (không báo lỗi cho khách, không trả tiền hai lần):** adapter chỉ gắn `ProviderError.rateLimit { retryAfterMs }` khi 429 xảy ra ở request **trước khi** nhà cung cấp nhận job (upload ảnh, submit). Worker khi gặp: generation `running` → `queued` (không `markFailed`, không refund, không event, không chốt run, không tốn attempt), ghi debug `media_job_status queued {rateLimited, retryAfterMs}`, rồi `worker.rateLimit(retryAfterMs ?? 30 000)` + `throw Worker.RateLimitError()` → BullMQ trả job về hàng đợi và **tạm dừng cả queue của model đó** tới hết `Retry-After` (kẹp 1 s–10 phút; thiếu header → 30 s); queue khác không bị ảnh hưởng. Không có giới hạn số lần hoãn riêng: watchdog (`RUN_STALE_MS`) vẫn đóng run + fail generation + hoàn credit nếu hoãn quá lâu. 429 khi **poll/tải video** (job đã được nhận và tính phí) **không** dùng đường này: giữ nguyên hành vi từng adapter (Tein re-poll cùng job id).

## `agent.run`

```ts
const AgentRunJobSchema = z.object({
  runId: z.string().uuid(),
  projectId: z.string().uuid(),
  trigger: z.literal('create'),
});
```
- `jobId` BullMQ = `runId` (chống enqueue trùng).
- Options: `attempts: 1` (agent không tự retry — lỗi thì run `failed`), `removeOnComplete: 1000`, `removeOnFail: 1000`.
- Consumer luôn "chốt" run trong `finally` (kể cả crash bắt được) để project không kẹt `running`: **đã có job media được nhận** → `POST /internal/runs/:runId/handoff` (run vẫn `running`, worker `media.video` chốt; v8, T-920), **chưa có job** → `POST /internal/runs/:runId/finish` (`failed`).
- v8: job `agent.run` kết thúc ngay sau khi `generate_video` được nhận (phiên SDK bị cắt bằng hook `PostToolUse`, 09), nên worker (concurrency `WORKER_CONCURRENCY`) được giải phóng trong vài giây thay vì giữ tới khi video xong — các run kế tiếp không chờ nhau.

## `media.video`

```ts
const MediaVideoJobSchema = z.object({
  generationId: z.string().uuid(),
  stub: z.boolean().optional(),   // v5 (T-911): chỉ tham khảo; worker quyết theo generation.stub
});
```
- `jobId` BullMQ = `generationId`.
- Options: `attempts: 2`, `backoff: { type: 'exponential', delay: 10000 }` — chỉ retry lỗi tạm thời (network, 5xx, timeout provider). Lỗi vĩnh viễn (400 từ provider, nội dung bị chặn) → `UnrecoverableError`.
- Worker cập nhật `generations.status` `running` → `succeeded|failed`, xử lý credit (deduct/refund) và phát event (`08-events-sse.md`).
- **v8 (T-920): worker chốt run.** Khi generation kết thúc **cuối cùng** — `succeeded`, hoặc `failed` không retry (kể cả nhánh `UnrecoverableError` + hoàn credit) — worker gọi hàm chốt run dùng chung (`createRunFinalizer`, 06): run `completed|failed`, project (`expectedStatus:'running'`), lưu tin nhắn assistant mặc định (thành công: `RUN_COMPLETED_MESSAGE`; lỗi: `error.message` chuẩn), phát `run.completed`\|`run.error` + `run.locked`. Thứ tự: `status video done` → `artifact.created` → `run.completed` → `run.locked` (lỗi: `status video error` → `run.error` → `run.locked`). **Không** chốt khi lỗi tạm sẽ retry (job quay lại `queued`). Credit/event lỗi sau khi video đã giao vẫn chốt run `completed` (rồi mới báo lỗi đối soát). Hàm chốt idempotent: run đã đóng bởi watchdog/agent → no-op (không phát lại); generation bị watchdog giành trước (`markSucceeded/markFailed` = null) → worker không đụng run.
- **v8 debug:** với project `debug`, worker ghi `debug_events` (+ publish `debug:<runId>`, cùng seq/collection với agent-service): `step media_job_status` mỗi lần đổi trạng thái (`running`, `queued` + `retry:true`, `succeeded` kèm `durationSec`/`actualCost`/`providerCost`, `failed` kèm `error`) và cuối cùng `step run_finished {status, error, generation:{id,status}, source:'media_worker', closedByWorker}` (`closedByWorker:false` = run đã được bên khác đóng).
- **v5 (T-911):** generation có `stub: true` (chỉ tạo bởi project debug) → worker dùng `FakeVideoProvider` (`getStubVideoProvider`, mặc định fake cho provider đó), `actualCost = 0`, **không reserve/deduct/refund credit**, vẫn lưu MinIO + emit `status`/`artifact.created` như thường. `stub` trên job payload chỉ mang tính thông tin — worker đọc `generation.stub` từ Mongo nên message cũ/giả không thể biến lượt trả tiền thành lượt miễn phí.

## Watchdog (api, mỗi 60s)

- Run `running` quá `RUN_STALE_MS` (mặc định 20', tính từ `startedAt`) → set `failed` + `TIMEOUT`, project `failed`, refund generation chưa xong.
- v8: áp dụng **cả run đã bàn giao** (`agentFinishedAt` đã ghi nhưng job không bao giờ xong — vd worker chết/kẹt hàng đợi). Run đã được worker đóng thì không bị đụng (điều kiện `queued|running`). Project debug: watchdog ghi thêm `media_job_status failed` + `run_finished {source:'watchdog'}` để console admin dừng. Không đổi `MEDIA_JOB_TIMEOUT_MS`.

## `voice.generate` (v11, T-928)

Chi tiết: `14-voice-and-video-service.md`. Chỉ có khi template bật `voice`. Giọng đọc sinh **bất đồng bộ**: tool `generate_voice` chỉ nhận + enqueue, worker trong api sinh.

```ts
// VoiceGenerateJobSchema — api → api worker, jobId = audioId (= voice_clips._id)
{ audioId, runId, projectId,                      // uuid
  voice: VoiceConfig }                            // snapshot template.voice lúc agent gọi (đổi template giữa chừng không ảnh hưởng clip đã xếp hàng)
```
- Options: `VOICE_GENERATE_JOB_OPTIONS` = `attempts: 1` (retry lỗi tạm nằm **trong adapter**, tối đa `ELEVENLABS_MAX_RETRIES` = 3; retry cấp job có thể trả tiền 2 lần cho cùng một clip), `removeOnComplete/Fail: 1000`. Worker: concurrency `ELEVENLABS_CONCURRENCY` + limiter `VOICE_GENERATE_LIMITER = { max: 30, duration: 60000 }`.
- Worker **không throw** vì lỗi provider/MinIO: clip chuyển `failed` (join giao video không VO). Payload sai schema → bỏ (UnrecoverableError). Idempotent: clip không còn `pending` (giao trùng / đã quá hạn) → bỏ qua, không gọi ElevenLabs. Run không còn `running` → clip `failed` (`RUN_NOT_ACTIVE`), không tốn tiền.
- Hạn: clip `pending` quá `VOICE_GENERATE_TIMEOUT_MS` (180 000) kể từ lúc enqueue → join/watchdog đánh `failed` (`TIMEOUT`); worker huỷ lời gọi ElevenLabs đúng hạn đó; kết quả đến muộn bị bỏ (`voice_late`). Sau khi clip chốt → worker gọi `onVoiceSettled` để join (T-927) chạy lại.

## `video.compose` và `video.compose.result` (v10, T-922)

Chi tiết + lý do: `14-voice-and-video-service.md`. Chỉ có khi template bật `voice`.

```ts
// VideoComposeJobSchema — api → video-service, jobId = generationId
{ generationId, runId, projectId,                 // uuid
  videoKey, voiceKey, outputKey,                  // MinIO key (video gốc, mp3 VO, nơi ghi mp4 đã ghép)
  mix: { videoVolume, duckedVideoVolume, voiceVolume },        // gain 0–4; VIDEO_COMPOSE_MIX_DEFAULTS = 1 / 0.3 / 1
  fit: { mode: 'trim-silence', maxDurationSec },               // maxDurationSec = độ dài video thật
  voiceTempo? }                                                // v15 (T-939): 1–1.5, atempo cả track giọng trước khi fit; thiếu = 1

// VideoComposeResultSchema — video-service → api, jobId = generationId
{ generationId, runId, status: 'succeeded', outputKey, durationSec?, fitApplied?: { removedSec, gaps, tempoApplied?, hardTrimmedSec?, voiceTempo? } }
| { generationId, runId, status: 'failed', error: { code, message } }
```
- Options: `VIDEO_COMPOSE_JOB_OPTIONS` = `attempts: 2` + backoff mũ 5 s (chỉ lỗi tạm: tải MinIO, I/O); `VIDEO_COMPOSE_RESULT_JOB_OPTIONS` = `attempts: 3`; cả hai `removeOnComplete/Fail: 1000`.
- Lỗi ffmpeg/timeout/đầu vào hỏng → result `failed` (mã `COMPOSE_FAILED` | `COMPOSE_INPUT_INVALID` | `COMPOSE_TIMEOUT`); service không tự fallback. Worker nhận kết quả (api) **idempotent**: `generations.markComposed` (thành công) / `setCompose(failed, ['pending'])` chỉ một bên thắng; bên thua (kết quả trùng, hoặc watchdog đã fallback) không làm gì.
- **Join (api):** `compose: pending` rồi enqueue, hoặc chốt ngay bằng video gốc (fallback) — xem 14. Run chỉ chốt sau ghép/fallback; watchdog giữ `RUN_STALE_MS` cho cả run đang chờ compose, riêng `compose.pending` quá `COMPOSE_STALE_MS` (600 000) → fallback video gốc.
