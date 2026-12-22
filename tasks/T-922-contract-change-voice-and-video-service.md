---
id: T-922
title: "Contract-change (nền tảng): giọng đọc ElevenLabs + service video (ghép VO) — contracts, core, db"
phase: P2
track: backend
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-921]
contracts: [06-internal-api, 07-queue-jobs, 09-agent-mcp-tools, 10-video-provider, 11-env-and-compose, 12-repo-layout]
estimate: 4h
started: 2026-12-22
---

## Bối cảnh (người dùng chốt)
Model gen video nói tiếng Việt ngọng → template loại mới **V2**: video **chỉ có nhạc nền, không ai mở miệng nói**; lời thoại (VO) do agent viết và **tạo giọng bằng ElevenLabs** qua backend; một **service video mới** (ffmpeg) ghép VO vào video. Âm thanh model vẫn bật (nhạc nền giữ, hạ nhạc khi có VO). Template cũ giữ nguyên.

Đây là task **nền tảng (làm trước, một mình)**: contracts + `@ugc/core` + `@ugc/db` + env example. Sau khi xong, 4 task chạy song song dựa vào nó: T-923 (ElevenLabs + api), T-924 (service video), T-925 (admin UI), T-926 (nội dung V2); rồi T-927 (nối luồng). **Không viết logic nghiệp vụ** — chỉ schema, hằng, interface, test schema, tài liệu.

## Thiết kế chung (đây là nguồn sự thật cho cả bộ T-922…T-927)

### Luồng
1. Agent (skill V2) viết kịch bản có cột VO → skill nhạc nền ra prompt **không thoại** → gọi **2 tool độc lập**: `generate_voice` (đồng bộ, vài giây) và `generate_video` (bất đồng bộ, như T-920). **Thứ tự nào cũng được**; khuyến nghị gọi `generate_voice` trước.
2. api giữ khoá ElevenLabs, gọi TTS (retry tối đa 3 lần), lưu mp3 vào MinIO, ghi `voice_clips`, trả cho agent `{ ok, audioId, durationSec, characters, costUsd }`.
3. Video xong (worker `media.video`) và voice đã có → api (bước "join") đẩy job **`video.compose`** vào Redis cho **video-service**; service ghép (VO đè lên nhạc nền video, hạ nhạc khi có VO), nếu VO dài hơn video thì chạy hàm `fitAudio` (cắt bớt các đoạn im lặng, chia đều mức cắt cho các khoảng lặng), rồi đẩy kết quả vào queue **`video.compose.result`**.
4. api nhận kết quả → chốt run (như T-920 nhưng sau bước ghép). **Fallback:** nếu voice lỗi (sau 3 lần retry) hoặc ghép lỗi → khách vẫn nhận **video gốc không VO**; ghi `warnings[]` (mã `VOICE_FAILED` / `COMPOSE_FAILED`, chỉ admin/debug thấy, không lộ cho khách).
5. Template không bật voice (`voice` vắng) → luồng hiện tại, không đổi.

### Tên và hình dạng (core định nghĩa chính xác, subagent chi tiết hoá cho khớp zod style hiện có)
- **Tool** `generate_voice` (hằng `TOOL_GENERATE_VOICE`, MCP `mcp__app__generate_voice`): input `{ segments: { text: string(1–500), pauseAfterSec?: number(0–5) }[] (1–20) }` (giọng/model lấy từ template, **agent không chọn**). Output `{ ok: true, audioId, durationSec, characters, costUsd } | { error: ToolError }`. Chỉ 1 lần mỗi run; cho gọi lại tối đa 3 lần khi `INVALID_PARAMS` (như video).
- **Template** (`template.json`): trường tuỳ chọn `voice?: { provider: 'elevenlabs', voiceId: string, modelId?: string, stability?: number, similarityBoost?: number, style?: number, speed?: number }`. Có `voice` ⇒ template là loại VO: agent phải gọi `generate_voice`. Admin chọn giọng ở editor (T-925).
- **Queues** (BullMQ/Redis): `video.compose` (api → video-service) payload `{ generationId, runId, projectId, videoKey, voiceKey, outputKey, mix: { videoVolume, duckedVideoVolume, voiceVolume }, fit: { mode: 'trim-silence', maxDurationSec } }`; `video.compose.result` (video-service → api) payload `{ generationId, runId, status: 'succeeded'|'failed', outputKey?, durationSec?, fitApplied?: { removedSec, gaps }, error?: { code, message } }`. Tên hằng + schema zod trong core.
- **Dữ liệu**: collection `voice_clips` `{ _id(audioId), projectId, runId, key, mime, durationSec, characters, costUsd, voiceId, modelId, segments, status: 'succeeded'|'failed', error?, createdAt }`; `generations` thêm (tuỳ chọn, tương thích ngược): `costs: { videoUsd, voiceUsd, totalUsd }`, `warnings: { code, message }[]`, `compose?: { status: 'pending'|'succeeded'|'failed'|'skipped', outputKey?, error? }`, `rawOutput?` (video gốc khi có bản ghép).
- **Chi phí (người dùng chốt):** mọi chi phí AI/voice **quy hết ra USD**. ElevenLabs: `costUsd = characters × ELEVENLABS_USD_PER_1K_CHARS / 1000` (env, mặc định 0.22 — gói Creator xấp xỉ; người dùng sẽ chỉnh); video giữ `providerCost` USD như hiện nay. Chi phí voice được cộng vào `costs.totalUsd` và vào credit khi chốt (`× CREDIT_PER_USD`), hoàn cùng generation nếu thất bại hoàn toàn.
- **Admin API**: `GET /api/admin/voices` (danh sách giọng ElevenLabs: `{ voiceId, name, labels?, previewUrl? }[]`, api cache ngắn); `GET /api/admin/debug/runs/:runId/voice` (stream mp3 của run debug, hỗ trợ Range). Debug events dùng kind `step` sẵn có (`voice_*`, `compose_*`) — nếu cần kind mới thì thêm.
- **Env**: api — `ELEVENLABS_API_KEY`, `ELEVENLABS_USD_PER_1K_CHARS`, `ELEVENLABS_DEFAULT_MODEL` (mặc định `eleven_multilingual_v2`), `ELEVENLABS_MAX_RETRIES=3`; video-service — `env/video.env.example`: Redis, MinIO (đủ để đọc/ghi), `FFMPEG_BIN`, `COMPOSE_CONCURRENCY`, `HEALTH_PORT`. **video-service không có khoá provider nào; agent-service không có `ELEVENLABS_*`**.
- **Service video**: `apps/video-service` (Node 22 + ffmpeg trong image), nhận job từ Redis, có cổng health nội bộ (không publish ra host), nằm trong `docker-compose.yml` (service `video`), phụ thuộc redis/minio. Ghi vào contract 11/12 (`apps/video-service`, quy tắc import: chỉ `packages/*`, không import api/agent).
- **Hàm `fitAudio`** (T-924): khi VO dài hơn video: đo các khoảng im lặng (`silencedetect`), tính tổng thời gian cần cắt, **chia đều mức cắt cho mọi khoảng lặng** (mỗi khoảng giữ tối thiểu ~0.12s), cắt, nối lại; nếu cắt hết mức cho phép mà vẫn dài hơn: tăng tốc nhẹ (`atempo` ≤ 1.1) rồi cắt cứng cuối. Thiết kế dạng module thay thế được (sẽ sửa logic sau).

## Việc của T-922
1. Viết/cập nhật contracts: **mới** `contracts/14-voice-and-video-service.md` (toàn bộ thiết kế trên, dạng contract) + sửa 06 (route internal voice: `POST /internal/voice` body = tool input + `projectId/runId`), 07 (2 queue mới), 09 (tool mới), 10 (chi phí USD), 11 (env + service compose), 12 (repo layout `apps/video-service`), README changelog; `CONTRACT_VERSION` +1.
2. `@ugc/core`: hằng (tên queue, tool, giới hạn), zod schema (tool in/out, `VoiceConfigSchema` + `TemplateSchema.voice`, `VideoComposeJob`/`Result`, `VoiceClip`, `VoiceDto`/`ListVoicesRes`, `GenerationCosts`, `GenerationWarning`, field mới của generation), kiểu `VoiceProvider` (interface: `listVoices()`, `synthesize({segments, voice}) → { data, mime, durationSec|null, characters }`) tương tự `VideoProvider`, test schema.
3. `@ugc/db`: collection + index `voice_clips`, field tuỳ chọn mới của `generations` (repo methods tối thiểu để T-923/T-927 dùng: `voiceClips.insert/get/getByRunId`, `generations.setCompose/setCosts/addWarning`), test (skip Mongo nếu không có).
4. `env/api.env.example` thêm biến ElevenLabs; không tạo `env/*.env` thật (người dùng đã tự đặt `ELEVENLABS_API_KEY` trong `env/api.env`).
5. Tương thích ngược: template/generation cũ parse bình thường.

## Phạm vi
`contracts/**`, `source/packages/core/src/**`, `source/packages/db/src/**`, `env/api.env.example`, `tasks/T-922*.md`. Không đụng apps/*, providers, docker.

## Definition of Done
- [x] Contract 14 + các contract liên quan cập nhật (00, 01, 02, 03, 05, 06, 07, 09, 10, 11, 12, README); `CONTRACT_VERSION` 9 → 10; changelog.
- [x] Core + db build/typecheck/test pass (core 130 test; db 10 pass + 37 Mongo-test skip vì máy không có Mongo/Docker); schema cũ tương thích (typecheck shared, providers, api, agent-service, admin cũng pass).
- [x] Mọi tên/hình dạng ở "Thiết kế chung" có trong core đúng như mô tả; khác biệt ghi ở mục "Khác biệt so với Thiết kế chung" bên dưới và trong contract 14.
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chỉ một mình task này chạy ở giai đoạn 1; không commit (PM commit); không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env` thật. KHÔNG docker compose up/restart. Giữ LF (file CRLF giữ CRLF). Không kill hàng loạt tiến trình.
- Sau task này, **core/db/contracts đóng băng** cho các task song song (họ không sửa chúng; cần đổi thì ghi vào Ghi chú để PM xử lý).

## Khác biệt so với "Thiết kế chung" (core/contract 14 là nguồn sự thật cho T-923…T-927)
- `generate_voice` output `durationSec: number | null` (thiết kế: number) — khớp `VoiceProvider.synthesize` có thể không đo được.
- `video.compose.result` là union phân biệt theo `status` (`succeeded` bắt buộc `outputKey`, `failed` bắt buộc `error`); `fitApplied` thêm `tempoApplied?`, `hardTrimmedSec?` (khớp kết quả `fitAudio` của T-924). `error.code` là string (mã đã biết: `COMPOSE_FAILED`, `COMPOSE_INPUT_INVALID`, `COMPOSE_TIMEOUT`).
- `generations.warnings` là **optional** (không `default([])`) để không đổi kiểu `Generation` làm vỡ fixture cũ; `compose` thêm `startedAt?`/`finishedAt?`/`fitApplied?` (watchdog cần mốc thời gian); `voice_clips` thêm `stub`, `key`/`durationSec` nullable (clip `failed`), `error` mặc định `null`.
- Không thêm `ErrorCode` mới: chưa cấu hình khoá ElevenLabs / lỗi ElevenLabs → `PROVIDER_ERROR`; placeholder `voiceId` → `TEMPLATE_INVALID`; template không có `voice` mà gọi tool → `INVALID_PARAMS`; clip thứ 2 → `GENERATION_EXISTS`.
- Thêm ngoài danh sách: `VoiceClipDto`, field optional trong `DebugRunStatusDto`/`GenerationLogDto` (admin UI cần), `GET .../debug/runs/:runId/video?raw=1` (xem video gốc; **chưa có ai cài** — T-927 cài cùng bước ghi `rawOutput`), `AdminApiPaths.{debugRawVideo,debugVoice,voices}`, hàm thuần `voiceCostUsd`/`countVoiceCharacters`/`buildGenerationCosts`/`roundUsd`/`isVoicePlaceholder`/`voiceClipKey`/`composedVideoKey`, hằng `VIDEO_COMPOSE_MIX_DEFAULTS`/`FIT_AUDIO_DEFAULTS`/`VOICE_WAIT_AFTER_VIDEO_MS`/`COMPOSE_STALE_MS`, repo `generations.markComposed` + guard `from` của `setCompose` (join an toàn khi 2 bên cùng thấy "đủ").
- Giá voice do **api** tính (`voiceCostUsd`), adapter `synthesize` chỉ trả `characters`.
- `@ugc/shared` `keys` (storage) chưa có `voice`/`composed` — core có hàm dựng key; T-923 có thể thêm `keys.voice` gọi lại core.
- `VideoComposeJob.mix` bắt buộc đủ 3 gain (api điền `VIDEO_COMPOSE_MIX_DEFAULTS`); không có env cho mix (T-927 muốn thêm env thì tự quyết, không cần core).

## Log
- 22/12/2026: contract 14 + sửa 00/01/02/03/05/06/07/09/10/11/12/README (changelog v10). Core: `voice.ts` (VoiceSegment/VoiceConfig/VoiceDto/VoiceProvider, helper), `costs.ts`, `tools.ts` (`generate_voice`), `jobs.ts` (compose job/result), `models.ts` (`voice_clips`, field generation), `dto.ts`, `constants.ts`, `enums.ts`; test `voice.test.ts`. Db: collection + index `voice_clips`, repo `voiceClips`, `generations.setCosts/addWarning/setCompose/markComposed`; test `voice-clips.test.ts` (in-memory) + khối Mongo trong `index.test.ts` (skip khi không có Mongo — **chưa chạy với Mongo thật**, các update dạng pipeline `$literal/$mergeObjects` của `setCompose`/`markComposed` cần chạy thử khi có Mongo). `env/api.env.example` thêm `ELEVENLABS_*`.
