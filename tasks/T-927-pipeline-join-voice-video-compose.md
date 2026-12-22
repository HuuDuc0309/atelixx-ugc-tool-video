---
id: T-927
title: "Nối luồng VO: tool generate_voice cho agent, join voice+video → compose, chốt run, chi phí USD, fallback"
phase: P2
track: backend
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-923, T-924, T-925, T-926]
contracts: [06-internal-api, 07-queue-jobs, 09-agent-mcp-tools, 14-voice-and-video-service]
estimate: 8h
started: 2026-12-22
---

## Mục tiêu
Ghép các mảnh của T-922…T-926 thành luồng chạy được, theo **contract 14 + "Thiết kế chung" trong T-922**.

## Yêu cầu
1. **agent-service:** thêm MCP tool `generate_voice` (gọi `POST /internal/voice` của api, như `generate_video` gọi internal API), đăng ký trong allowedTools/tool policy (T-918), system prompt/rules (chỉ gọi 1 lần; lỗi thì vẫn gọi `generate_video`; không viết VO trong prompt video). **Hook dừng phiên (T-920)** sửa lại: với template có `voice`, chỉ dừng khi **cả hai** tool đã được gọi (hoặc `generate_voice` đã trả lỗi cuối); thứ tự nào cũng đúng. Debug events cho tool voice (kết quả: audioId, durationSec, characters, costUsd).
2. **api — bước join:** khi (a) video generation `succeeded` **và** (b) voice clip `succeeded` (theo thứ tự bất kỳ) → ghi `compose: pending`, enqueue `video.compose` (schema core, `mix` mặc định từ cấu hình/env, `fit.maxDurationSec` = độ dài video thật), **chưa** chốt run. Voice lỗi cuối cùng hoặc không có voice trong khi template có `voice` (agent không gọi/hết hạn chờ) → **chốt ngay bằng video gốc** + warning `VOICE_FAILED`. Cần cơ chế chờ có hạn cho trường hợp video xong nhưng voice chưa tới (agent đang gọi) — dùng điều kiện đơn giản đáng tin (vd: agent đã handoff = không còn tool nào sắp gọi; hoặc timeout ngắn); ghi rõ lựa chọn.
3. **api — nhận kết quả** từ `video.compose.result`: `succeeded` → cập nhật output của generation thành video đã ghép (giữ `rawOutput` = video gốc, MinIO), `costs`, rồi **chốt run** như T-920 (status video done → artifact.created (URL video cuối) → run.completed → run.locked); `failed` → **fallback video gốc**, `compose: failed`, warning `COMPOSE_FAILED`, vẫn chốt thành công cho khách. Worker nhận result nằm trong api (cùng pattern worker hiện có), idempotent, an toàn race với watchdog (watchdog đóng run treo quá hạn kể cả đang chờ compose; thêm hạn riêng cho compose).
4. **Chi phí USD & credit:** `generation.costs = { videoUsd (providerCost nếu có, else ước tính), voiceUsd, totalUsd }`; credit chốt = `totalUsd × CREDIT_PER_USD` khi cả hai có, hoàn toàn bộ nếu generation thất bại hoàn toàn (video lỗi). Voice thành công + video thất bại → hoàn credit video, **voice cost vẫn ghi vào `costs`** (đã tốn thật) và ghi chú ở debug. Không double-charge/refund (idempotent như T-904).
5. **Stub (debug):** video stub + voice stub (T-923) + **ghép thật bằng ffmpeg** nếu video-service chạy; nếu không, ghi `compose: skipped`.
6. **Test:** join đủ thứ tự (voice trước/ video trước), voice lỗi, compose lỗi → fallback, watchdog, race, chi phí USD & credit, hook dừng phiên với/không voice. Kiểm thử tích hợp end-to-end với **ElevenLabs giả (fetch giả) + video giả + ffmpeg thật** nếu máy có ffmpeg (skip có điều kiện). Chạy thử bằng màn Chạy thử là việc của PM sau khi build lại.

## Phạm vi
`source/apps/agent-service/src/**`, `source/apps/api/src/{services/**,workers/**,routes/internal/**,bootstrap.ts}` (+ test). Core/db/contracts đã đóng băng — nếu thật sự cần đổi thì ghi vào Ghi chú và dừng ở chỗ đó, không tự sửa.

## Definition of Done
- [x] Luồng đủ: voice + video → compose → chốt run; fallback đúng; chi phí USD chính xác (test đơn vị + e2e ffmpeg thật).
- [x] Template cũ (không `voice`) không đổi hành vi (tool voice không đăng ký, hook 1 tool, prompt không đổi, worker/watchdog đi đường cũ; test riêng).
- [x] build + typecheck + test pass (api 393 pass/1 skip, agent-service 257 pass; core/db/providers build lại không đổi). Admin không đụng (UI T-925 đọc được payload `voice_failed`/`compose_*` sẵn).
- [ ] Đức duyệt (bao gồm bảo mật: agent-service không có ELEVENLABS_*).

## Ghi chú
- Chạy **sau** khi T-923/T-924/T-925/T-926 xong. Một mình. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Giữ LF. Không kill hàng loạt tiến trình.

## Quyết định thiết kế (T-927)
- **Join idempotent, nhiều cò súng:** `services/compose.ts` (`createComposeService`). Kích hoạt từ (1) media worker sau khi lưu video, (2) route voice sau khi ghi `voice_clips` (cả succeeded/failed, qua `onClipSettled`), (3) route handoff (`onAgentHandoff`), (4) watchdog `reconcile()`. Mỗi bước kết thúc có đúng 1 người thắng nhờ chuyển trạng thái có điều kiện (`setCompose(...,['none'])`, `markComposed`, `setCompose(...,['pending'])`).
- **Chờ voice (video xong, chưa có clip):** chỉ chờ khi run còn `running` VÀ agent chưa handoff (`agentFinishedAt` rỗng), tối đa `VOICE_WAIT_AFTER_VIDEO_MS` (120 s, hằng core) tính từ `generation.finishedAt`. Handoff không clip / run đã đóng / hết hạn → chốt video gốc + `VOICE_FAILED` (compose `skipped`). Không dùng timer trong tiến trình: clip tới, handoff, hoặc watchdog (60 s/lần) tự chạy lại join.
- **Tail dùng chung (`deliver`):** costs → (run còn `running`) status video done → artifact.created (URL video cuối, độ dài thật) → `finalizeRun(completed)` → (nếu run do mình đóng và voice thật sự nằm trong video) trừ credit voice. Worker voice-template không còn tự emit/đóng run (nhánh `compose.isVoiceTemplate`); template cũ đi đường cũ y nguyên.
- **Credit:** video giữ cơ chế cũ (`deduct` ở media worker, không quá mức đặt trước). Voice trừ **thêm** bằng `CreditService.charge` = `repo.adjust(-voiceUsd×CREDIT_PER_USD)` (có chặn trùng theo generationId+note `voice-over`, hết credit thì log, khách vẫn nhận video). Chỉ trừ khi compose thành công. Compose lỗi/voice lỗi → không trừ voice nhưng `costs.voiceUsd` vẫn ghi phần đã tốn. Video lỗi + voice đã tốn → hoàn credit video (như cũ), `costs={0,voiceUsd,voiceUsd}`, debug step `voice_unused`.
- **Watchdog:** mỗi lượt `reconcile()` trước (compose `pending` quá `COMPOSE_STALE_MS` → `COMPOSE_TIMEOUT`, fallback video gốc + chốt run thành công; voice-wait quá hạn); run quá `RUN_STALE_MS` mà generation đã có video → `rescueRun` giao video thay vì fail TIMEOUT (chỉ voice-template/đã có `compose`); generation bị watchdog fail → ghi voice đã tốn. Result muộn sau fallback bị bỏ qua (`markComposed` chỉ thắng khi còn `pending`).
- **Stub:** video stub + voice stub (T-923); ghép thật nếu `video.compose` có worker (`queue.getWorkers()`), không thì `compose: skipped` + step `compose_fallback` (không warning). Run thật luôn enqueue.
- **Hook agent:** `stopAfter.tool` nhận mảng; voice-template dừng khi `mediaJobId !== null && jobCtx.voice !== undefined` (voice settled = có clip hoặc lỗi cuối), thứ tự bất kỳ; INVALID_PARAMS còn sửa được thì chưa settle. `generate_voice` chỉ đăng ký/allow khi template có `voice`; tính là tool trả phí (không retry khi rate-limit sau khi đã gọi).
- **Debug events:** agent ghi `voice_requested`; api ghi `voice_started/voice_generated/voice_failed` (T-923), `compose_waiting_voice`, `compose_started`, `compose_succeeded {fitApplied}`, `compose_failed {error:{code,message}}`, `compose_fallback {reason,error}`, `voice_charged`, `voice_unused`, `run_finished` (có `compose`, `warnings`).

## Việc ngoài Phạm vi ghi trong task (đã làm tối thiểu, báo PM)
- `source/apps/api/tsconfig.build.json`: loại `src/**/*.test-util.ts` khỏi bản build (helper test dùng chung, như video-service).
- `source/apps/api/src/services/workspace-admin.ts`: `GenerationLogDto` điền thêm `costs/warnings/compose` (admin log). `services/**` thuộc phạm vi; ghi để rõ.
- Không có thay đổi cần ở core/db/contracts/admin.

## Chưa chắc / lưu ý vận hành
- `Queue.getWorkers()` (BullMQ) dựa vào `CLIENT LIST` của Redis: chưa chạy với Redis thật (chỉ dùng cho run stub; lỗi → coi như service đang chạy).
- Credit voice trừ qua `repo.adjust` (ledger `deduct` âm, note `voice-over`); chưa chạy với Mongo thật (cùng hạn chế T-922).
- `RUN_STALE_MS` mặc định 20 phút < video tối đa (~15 phút) + compose tối đa 10 phút: run sát hạn sẽ bị `rescueRun` giao video gốc trước khi compose đủ `COMPOSE_STALE_MS`. Nên đặt RUN_STALE_MS >= 30 phút nếu muốn compose luôn có đủ thời gian.
- Agent gọi `generate_voice` thành công nhưng không bao giờ tạo video (không có generation) → chi phí voice không được ghi vào `costs` (chỉ nằm ở `voice_clips`).
- Cần `env/video.env` (từ `env/video.env.example`) và build lại image api, agent-service, admin, video (`docker/Dockerfile.video`).

## Log
- 22/12/2026: T-927 xong. agent-service: `generate_voice` + prompt VO + hook nhiều tool. api: `services/compose.ts` (join, deliver, fallback, costs, credit), `workers/compose-result.ts` (worker `video.compose.result`, producer `video.compose`), nối media worker/voice/handoff/watchdog/bootstrap, `credit.charge`, route `video?raw=1` + `DebugRunStatusDto` (voice, rawVideoUrl, costs, warnings, compose). Test: compose 38, e2e ffmpeg thật 5 (voice trước/video trước, VO dài → fitAudio, compose lỗi → video gốc, ElevenLabs lỗi), worker/watchdog/route/credit/hook/prompt/tool-policy.
