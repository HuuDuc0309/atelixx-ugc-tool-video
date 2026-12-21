---
id: T-915
title: "Thumbnail cho video preview template: upload ảnh bìa riêng hoặc lấy 1 frame từ video (không còn nền cam)"
phase: P1
track: web
type: feature
status: in_progress
assignee: subagent (sonnet)
depends_on: [T-914]
contracts: [01-template, 05-rest-api-admin, 13-ui-ux]
estimate: 3h
started: 2026-12-21
---

## Mục tiêu
Lưới khách đang hiện `cover` (ảnh nền cam placeholder) làm thumbnail của card. Cần để admin chọn thumbnail đẹp cho video preview:
1. **Upload ảnh bìa riêng** ngay trong cấu hình template (đã có "Ảnh bìa" trong editor; thêm vào cả ô "Video xem trước" ở danh sách template cho dễ thấy).
2. **Hoặc lấy 1 frame từ video preview**: nút **"Lấy ảnh từ video"** — chọn thời điểm (mặc định ~1s hoặc giữa video; có thanh trượt/nút "khung khác" để chọn frame) rồi lưu thành ảnh bìa (`cover.jpg`, JPEG ~q0.85, giữ tỉ lệ video, ≤ 10 MB) qua API admin sẵn có (cùng đường `PUT /api/admin/files?path=<slug>/cover.jpg` + cập nhật `cover` trong `template.json` giống cách preview đang làm trong `apps/admin/lib/template-preview.ts`). Lấy frame **phía trình duyệt** (video → canvas → blob); không thêm ffmpeg vào api.
3. **Tự động khi hợp lý**: khi tải video preview lên mà template **chưa có `cover`** (key `cover` vắng trong template.json) → tự lấy 1 frame làm ảnh bìa. Nếu template **đã có cover** thì KHÔNG ghi đè (người dùng bấm "Lấy ảnh từ video" nếu muốn). Báo bằng toast ngắn.
4. **Màn khách (web)**: nếu template không có `coverUrl` nhưng có `previewUrl` → card/modal hiện frame đầu của video (thẻ `<video preload="metadata" muted playsInline>` với `#t=0.1`, không autoplay) thay vì nền gradient cam; vẫn hover mới phát. Không lỗi khi video hỏng.
5. Không đổi contract/API; không đổi bố cục T-910.

## Phạm vi
`source/apps/admin/components/admin/{template-preview-control,template-list,template-editor}.tsx` (+ test hiện có nếu vỡ), `source/apps/admin/lib/{template-preview,api}.ts` (+ test nhỏ cho hàm xử lý nếu cần), `source/apps/web/components/ui/{template-card,preview-player}.tsx`, `source/apps/web/components/home/{template-grid,template-modal}.tsx`. Chỉ đụng `source/apps/api/**` nếu thật cần (không dự kiến).

## Definition of Done
- [ ] Danh sách template có: tải ảnh bìa riêng + "Lấy ảnh từ video" với chọn frame; editor dùng chung component.
- [ ] Tải video preview lên template chưa có cover → tự tạo cover từ frame; template đã có cover → giữ nguyên.
- [ ] Khách: card không còn nền cam khi chưa có cover nhưng có preview; hover vẫn phát muted.
- [ ] Xác minh với `source/packages/providers/assets/sample.mp4` trên **template tạm** (tạo và xoá sạch, kể cả `.versions` backup); không đụng template của người dùng.
- [ ] build + typecheck + test pass (admin, web).

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/rules/**`, ảnh/template.json có sẵn trong `work_space/templates/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart.
- Giữ line ending **LF** (riêng `template-editor.test.tsx` vốn CRLF thì giữ CRLF). Không viết test frontend mới trừ khi thật cần.
