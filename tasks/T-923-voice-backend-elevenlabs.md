---
id: T-923
title: "ElevenLabs: adapter TTS (retry 3, chi phí USD) + route internal voice + route admin danh sách giọng/nghe thử"
phase: P2
track: backend
type: feature
status: review
assignee: subagent
depends_on: [T-922]
contracts: [06-internal-api, 14-voice-and-video-service, 11-env-and-compose]
estimate: 6h
started: 2026-12-22
---

## Mục tiêu
Phần backend của giọng đọc, theo **contract 14 + "Thiết kế chung" trong T-922** (đọc kỹ; core/db/contracts đã đóng băng — không sửa, cần đổi thì ghi vào Ghi chú).

## Yêu cầu
1. **Adapter ElevenLabs** trong `packages/providers` (thư mục `voice/` hoặc tên khớp convention) cài interface `VoiceProvider` của core:
   - `listVoices()` gọi `GET https://api.elevenlabs.io/v1/voices` (header `xi-api-key`), map sang `VoiceDto` (kèm `previewUrl`).
   - `synthesize()` gọi TTS (`POST /v1/text-to-speech/{voice_id}`), `model_id` từ template (mặc định `eleven_multilingual_v2`), `voice_settings` từ template, output mp3. Nhiều `segments` + `pauseAfterSec`: sinh **một file mp3** (một request có thẻ `<break time="…s"/>` nếu model hỗ trợ, hoặc nhiều request rồi nối kèm khoảng lặng bằng cách an toàn không cần ffmpeg trong api — chọn cách đơn giản, đáng tin; ghi rõ lựa chọn). Đo `durationSec` (đọc từ header mp3/ước tính chính xác từ bitrate hoặc dùng `ffprobe` nếu api image đã có — api đã dùng ffprobe cho video).
   - **Retry tối đa 3 lần** (`ELEVENLABS_MAX_RETRIES`) cho lỗi tạm thời (429, 5xx, timeout/mạng) với backoff; lỗi 4xx xác thực/validation **không** retry. Map lỗi sang `ProviderError`/mã chuẩn của core. Không bao giờ log khoá.
   - **Chi phí USD:** `characters × ELEVENLABS_USD_PER_1K_CHARS / 1000` (ký tự = tổng ký tự của các segment thực gửi).
   - Test với `fetch` giả (thành công, 429→retry→OK, 3 lần fail, 401, timeout), không gọi mạng thật.
2. **api:**
   - Config (`packages/shared/src/config.ts` — nếu core/shared đã được T-922 chuẩn bị thì dùng; nếu thiếu biến env thì thêm trong `shared/src/config.ts` là việc của task này) cho `ELEVENLABS_API_KEY` (tuỳ chọn: thiếu thì tính năng voice báo "chưa cấu hình"), `ELEVENLABS_USD_PER_1K_CHARS`, `ELEVENLABS_DEFAULT_MODEL`, `ELEVENLABS_MAX_RETRIES`.
   - `services/voice.ts`: nhận `{projectId, runId, segments}` → kiểm tra run/project/template có `voice` → tạo clip (lưu MinIO `projects/<projectId>/voice/<audioId>.mp3`) → ghi `voice_clips` (kể cả `failed` để audit) → trả đúng output tool (kèm `costUsd`); quota: chỉ 1 clip mỗi run (lần 2 → lỗi `GENERATION_EXISTS`-tương-đương theo contract), `INVALID_PARAMS` cho đầu vào sai.
   - `routes/internal/voice.ts`: `POST /internal/voice` (chỉ internal; cùng cơ chế xác thực internal hiện có).
   - `routes/admin/voices.ts`: `GET /api/admin/voices` (cache vài phút), `GET /api/admin/debug/runs/:runId/voice` (stream mp3 của run debug, Range, giống route video debug).
   - Đăng ký route/service tối thiểu trong `bootstrap.ts`/`server.ts` (task khác cũng sửa các file này — chỉ thêm dòng đăng ký, không refactor).
3. Stub/debug: project debug với `stub` → **không gọi ElevenLabs thật**: trả mp3 giả ngắn (tạo từ `packages/providers/assets` hoặc sinh im lặng hợp lệ nhỏ) với `characters` thật, `costUsd = 0`.
4. Không đổi luồng video/credit (T-927 làm phần cộng chi phí voice vào credit/join).

## Phạm vi
`source/packages/providers/src/voice/**` (+ `index.ts`, assets nếu cần), `source/packages/shared/src/config.ts` (+ test), `source/apps/api/src/{services/voice.ts,routes/internal/voice.ts,routes/admin/voices.ts}` (+ test), `bootstrap.ts`/`server.ts`/`routes/**/index.ts` chỉ thêm đăng ký, `env/api.env.example` nếu thiếu. Không sửa core/db/contracts, không sửa agent-service/admin/web/docker.

## Definition of Done
- [x] Adapter + test (retry 3, lỗi 4xx không retry, tính phí USD đúng).
- [x] 3 route hoạt động (test), có chế độ stub không gọi mạng.
- [x] Không lộ khoá trong log/lỗi.
- [x] build + typecheck + test pass (providers, shared, api).

## Ghi chú
- Chạy song song với T-924/T-925/T-926 trên cùng cây làm việc: chỉ chạy test của gói mình; nếu typecheck lỗi ở file không phải của bạn, chờ ít phút rồi chạy lại (người khác đang sửa). Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env` thật (khoá ElevenLabs người dùng đã đặt vào `env/api.env`; **cấm gọi ElevenLabs thật trong test**; nếu cần nghe thử giọng thật, PM sẽ làm). KHÔNG docker compose up/restart. Giữ LF. Không kill hàng loạt tiến trình.

## Log
- 22/12/2026 (subagent): xong, `status: review`.
  - **Adapter** `packages/providers/src/voice/` (`elevenlabs.ts`, `mp3.ts`, `stub.ts`, `voice.test.ts`; export qua `index.ts`): `ElevenLabsVoiceProvider` (cài `VoiceProvider`), `synthesizeStubVoice`.
  - **Nhiều segment/pause -> 1 mp3 (không ffmpeg):** gộp các segment liên tiếp không có pause thành 1 request TTS (giữ ngữ điệu); segment có `pauseAfterSec > 0` đóng nhóm; khoảng lặng chèn bằng **frame mp3 im lặng chính xác** (cùng header/sample rate với clip), nối các clip bằng cách nối byte frame (bỏ ID3/Xing/Info). Không dùng `<break>` vì phụ thuộc model (eleven_v3 bỏ qua), tối đa 3s, dễ làm giọng bất ổn. Pause sau segment cuối bị bỏ. Tối đa 2 request song song (giới hạn concurrency của ElevenLabs).
  - **durationSec:** đếm frame mp3 (`frames x samplesPerFrame / sampleRate`), chính xác, không cần ffprobe.
  - **Retry:** `ELEVENLABS_MAX_RETRIES` = số lần retry sau lần đầu (3 -> tối đa 4 request); retry 429/5xx/408/504/mạng/timeout/body không đọc được; backoff 0.5s x 2^n (tối đa 8s, +0-20% jitter), tôn trọng `Retry-After` (<=15s); 4xx khác (401, 404, 422...) không retry. Khoá chỉ gửi qua header `xi-api-key`, bị che khỏi mọi message.
  - **Chi phí:** `voiceCostUsd(characters, ELEVENLABS_USD_PER_1K_CHARS)` tính ở api; stub/clip lỗi = 0.
  - **shared:** `ApiEnvSchema` thêm `ELEVENLABS_API_KEY?`, `ELEVENLABS_USD_PER_1K_CHARS` (0.22), `ELEVENLABS_DEFAULT_MODEL`, `ELEVENLABS_MAX_RETRIES` (3); `keys.voice` (gọi `voiceClipKey` của core).
  - **api:** `services/voice.ts` (`createVoiceService`, `createVoiceProvider`), `routes/internal/voice.ts` (`POST /internal/voice`, X-Service-Token như mọi route internal), `routes/admin/voices.ts` (`GET /api/admin/voices` cache 5 phút + `GET /api/admin/debug/runs/:runId/voice` có Range), đăng ký trong `routes/internal/index.ts` và `routes/admin/index.ts` (không đổi `bootstrap.ts`/`server.ts`/`ApiContext`).
  - **Stub:** project `debug` + `stub` (cờ sẵn có của project) -> mp3 im lặng hợp lệ dài theo số ký tự, `characters` thật, `costUsd = 0`, không cần khoá, không gọi mạng. Project khách không bao giờ stub.
  - **Mã lỗi:** `INVALID_PARAMS` (segment sai/trống chữ, template không có `voice`), `TEMPLATE_INVALID` (voiceId còn placeholder), `RUN_NOT_ACTIVE`, `GENERATION_EXISTS` (đã có clip, kể cả clip failed; hoặc đang tạo song song - chặn bằng Set in-process + unique `runId`), `PROVIDER_ERROR`/`TIMEOUT` (thiếu khoá cũng PROVIDER_ERROR, "Chưa cấu hình giọng đọc"), `INTERNAL` (MinIO lỗi). Clip lỗi sau khi đã thử provider/MinIO ghi `voice_clips` status `failed` (giữ slot của run); lỗi đầu vào không ghi clip.
  - Debug step (chỉ project debug): `voice_started`, `voice_generated`, `voice_failed`.
  - Test: providers 125 pass (voice 23), shared 32 pass, api 324 pass (voice 18). Không gọi ElevenLabs thật (fetch giả / `vi.stubGlobal`).
- Chưa làm (không thuộc task): cộng chi phí voice vào `generations.costs`/credit, `VOICE_FAILED` warning, join + compose (T-927); route `video?raw=1` (T-927).
- Điểm chưa chắc: (1) chưa nghe thử giọng thật/nối clip thật (nối byte frame + im lặng đã test với mp3 tổng hợp; PM nên nghe 1 clip nhiều segment có pause thật); (2) `GET /v1/voices` chỉ trả giọng trong "My Voices", không có giọng Voice Library chưa thêm vào tài khoản (admin nhập voiceId thủ công); (3) hàng đợi in-process chỉ chặn trùng trong 1 instance api, instance khác dựa vào unique `runId` (có thể tốn 1 clip thừa, hiếm).
