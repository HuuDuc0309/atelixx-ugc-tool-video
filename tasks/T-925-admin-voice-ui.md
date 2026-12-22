---
id: T-925
title: "Admin: chọn giọng (ElevenLabs) trong cấu hình template + hiển thị voice/ghép trong màn Chạy thử"
phase: P2
track: web
type: feature
status: review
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
- [x] Chọn/lưu giọng trong editor hoạt động (mock + schema core); nghe thử giọng.
- [x] Debug console hiện đủ: lời VO, audio, bước ghép, video cuối/gốc, cảnh báo, chi phí USD.
- [x] build + typecheck + test pass (admin): tsc 0 lỗi, vitest 12 file / 88 test, `next build` OK.

## Ghi chú
- Song song với T-923/T-924/T-926: chỉ chạy test admin; typecheck lỗi ở file ngoài `apps/admin` thì chờ rồi chạy lại. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Giữ LF (riêng `template-editor.test.tsx` vốn CRLF thì giữ CRLF; kiểm bằng python). Không kill hàng loạt tiến trình.

## Log
- 22/12/2026: xong theo contract 14 (chưa thử với api thật — chỉ mock).
  - Editor: thẻ "Giọng đọc (VO)" (`template-voice-card.tsx`, trong tab Nội dung, sau thẻ Model video). Bật = thêm `voice` với `voiceId` placeholder; danh sách giọng tải lười từ `api.admin.listVoices()` (chỉ khi bật), nút Nghe thử phát `previewUrl`; lỗi tải/danh sách rỗng → báo lỗi tiếng Việt + ô nhập tay `voiceId` + nút tải lại; "Nâng cao": model (gợi ý `eleven_multilingual_v2`/…), stability/similarityBoost/style/speed (để trống = bỏ trường). Placeholder/rỗng/sai định dạng = lỗi `voice.voiceId` → chặn Lưu (`validateTemplateDraft`, bounds kiểm bằng `VoiceConfigSchema`). Tắt = bỏ trường `voice` khỏi template.json (bật lại nhớ cấu hình cũ trong phiên).
  - `template-draft.ts`: normalize/`toTemplateJson` giữ `voice` (không có thì không ghi key, file cũ giữ nguyên byte).
  - Danh sách template: chip "Có giọng đọc" cho template hợp lệ có `voice`.
  - Debug console: `run-outputs.tsx` (VoicePanel: audio `voiceUrl` + lời thoại/nghỉ + thời lượng/ký tự/USD/giọng·model/lỗi; ComposePanel: đang ghép/đã ghép (fitAudio: cắt bao nhiêu giây, số khoảng lặng, tempo, cắt cứng)/lỗi; FinalVideoPanel: video cuối + nút "Xem video gốc (không VO)" khi có `rawVideoUrl`; WarningsBanner `warnings[]` ghim trên log; CostPanel USD video/giọng/tổng). `agent-console.tsx`: các step `voice_generated|voice_failed|compose_started|compose_succeeded|compose_failed|compose_fallback` hiển thị nhãn riêng (step lạ vẫn rơi vào nhánh mặc định); `generate_voice` dùng khối tool chung.
  - API client/mock: `listVoices` (`AdminApiPaths.voices`); mock có 4 giọng (tiếng bíp wav offline), template `mo-hop` bật voice, run debug giả: thành công / `loi-voice` / `loi-ghep` (ghi vào ô ghi chú) cho đủ các nhánh.
  - Test thêm: `template-draft.test.ts` (voice), `run-outputs.test.tsx`, `template-voice-card.test.tsx`. Không sửa `template-editor.test.tsx` (CRLF giữ nguyên).
  - Chưa làm (ngoài đặc tả): trang Generations chưa hiển thị `costs`/`warnings`/`compose` của `GenerationLogDto`.
