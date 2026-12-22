---
id: T-927
title: "Nối luồng VO: tool generate_voice cho agent, join voice+video → compose, chốt run, chi phí USD, fallback"
phase: P2
track: backend
type: feature
status: in_progress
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
- [ ] Luồng đủ: voice + video → compose → chốt run; fallback đúng; chi phí USD chính xác.
- [ ] Template cũ (không `voice`) không đổi hành vi.
- [ ] build + typecheck + test pass (api, agent-service, các gói liên quan).
- [ ] Đức duyệt (bao gồm bảo mật: agent-service không có ELEVENLABS_*).

## Ghi chú
- Chạy **sau** khi T-923/T-924/T-925/T-926 xong. Một mình. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Giữ LF. Không kill hàng loạt tiến trình.
