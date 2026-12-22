---
id: T-925
title: "Admin: chọn giọng (ElevenLabs) trong cấu hình template + hiển thị voice/ghép trong màn Chạy thử"
phase: P2
track: web
type: feature
status: in_progress
assignee: subagent
depends_on: [T-922]
contracts: [05-rest-api-admin, 14-voice-and-video-service, 13-ui-ux]
estimate: 5h
started: 2026-12-22
---

## Mục tiêu
Giao diện admin (`apps/admin`) cho tính năng giọng, theo **contract 14 + "Thiết kế chung" trong T-922** (core/db/contracts đã đóng băng — không sửa). API do T-923/T-927 làm song song; bạn code theo contract và **mock** (admin có `lib/mock`) để chạy được độc lập.

## Yêu cầu
1. **Cấu hình template (editor) — chọn giọng:** thẻ "Giọng đọc" trong editor template: bật/tắt "Template có giọng đọc (VO)"; khi bật: dropdown **chọn giọng** lấy từ `GET /api/admin/voices` (hiện tên + nhãn, **nút nghe thử** phát `previewUrl`), model (mặc định `eleven_multilingual_v2`, cho nhập/chọn), các thông số tuỳ chọn (ổn định, tương đồng, tốc độ…) gọn trong khu "Nâng cao". Lưu vào `template.json › voice` (qua cơ chế lưu template hiện có, validate bằng schema core `VoiceConfigSchema`). Lỗi tải danh sách giọng (api chưa cấu hình khoá) → thông báo tiếng Việt ngắn + cho nhập tay `voiceId`. Tắt voice → bỏ trường `voice` khỏi template.json.
2. **Danh sách template:** chip nhỏ "Có giọng đọc" cho template bật voice (không thêm cột nặng).
3. **Màn Chạy thử (debug console):** hiển thị cho run có voice: tool call `generate_voice` (đã có sẵn kiểu tool call chung), **trình phát audio VO** (`GET /api/admin/debug/runs/:runId/voice`) với lời thoại, thời lượng, ký tự, chi phí USD; các bước `compose_*` (đang ghép, fitAudio: đã cắt bao nhiêu giây, hoàn tất/lỗi); **video cuối (đã ghép)** và, khi có, nút xem **video gốc không VO**; **cảnh báo** `warnings[]` (`VOICE_FAILED`/`COMPOSE_FAILED`) hiển thị rõ cho admin; bảng **chi phí USD** (video / voice / tổng). Giữ stream tới event kết thúc cuối cùng (đã làm ở T-920; chỉ mở rộng).
4. Chữ nhãn tiếng Việt ngắn; log/nội dung kỹ thuật nguyên bản. Không viết test frontend mới trừ khi thật cần; test hiện có phải chạy được (cập nhật nếu vỡ); thêm dữ liệu mẫu vào mock để xem UI không cần backend.

## Phạm vi
`source/apps/admin/**` (editor template, template list, debug console, `lib/api*.ts`, `lib/mock/**`). Không sửa core/db/contracts/api/agent-service/web/docker.

## Definition of Done
- [ ] Chọn/lưu giọng trong editor hoạt động (mock + schema core); nghe thử giọng.
- [ ] Debug console hiện đủ: lời VO, audio, bước ghép, video cuối/gốc, cảnh báo, chi phí USD.
- [ ] build + typecheck + test pass (admin).

## Ghi chú
- Song song với T-923/T-924/T-926: chỉ chạy test admin; typecheck lỗi ở file ngoài `apps/admin` thì chờ rồi chạy lại. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Giữ LF (riêng `template-editor.test.tsx` vốn CRLF thì giữ CRLF; kiểm bằng python). Không kill hàng loạt tiến trình.
