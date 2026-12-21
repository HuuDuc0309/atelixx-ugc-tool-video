---
id: T-915
title: "Thumbnail cho video preview template: upload ảnh bìa riêng hoặc lấy 1 frame từ video (không còn nền cam)"
phase: P1
track: web
type: feature
status: review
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
- [x] Danh sách template có: tải ảnh bìa riêng + "Lấy ảnh từ video" với chọn frame; editor dùng chung component.
- [x] Tải video preview lên template chưa có cover → tự tạo cover từ frame; template đã có cover → giữ nguyên.
- [x] Khách: card không còn nền cam khi chưa có cover nhưng có preview; hover vẫn phát muted.
- [x] Xác minh với `source/packages/providers/assets/sample.mp4` trên **template tạm** (tạo và xoá sạch, kể cả `.versions` backup); không đụng template của người dùng.
- [x] build + typecheck + test pass (admin, web).

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/rules/**`, ảnh/template.json có sẵn trong `work_space/templates/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart.
- Giữ line ending **LF** (riêng `template-editor.test.tsx` vốn CRLF thì giữ CRLF). Không viết test frontend mới trừ khi thật cần.

## Log
- 21/12/2026 (subagent): admin — component mới `components/admin/template-cover-control.tsx`: `TemplateCoverControl` (ảnh bìa: thumbnail, "Tải ảnh bìa/Đổi ảnh" JPG/PNG/WEBP ≤ 10 MB, nút **"Lấy ảnh từ video"** mở khung chọn frame: video tải về blob + thanh trượt 0..độ dài (mặc định ~1s hoặc giữa video nếu ngắn) + "Dùng khung này"/"Huỷ"; lưu `cover.jpg` JPEG q0.85, cạnh dài ≤ 1280, giữ tỉ lệ) và `TemplateMediaControl` (ảnh bìa + video xem trước cạnh nhau, dùng chung cho **danh sách template** và **editor** — editor gộp 2 thẻ cũ thành thẻ "Ảnh bìa và video xem trước"). Mọi thao tác là 1 bước giống preview: upload `<slug>/cover.<ext>` rồi chỉ đổi key `cover` trong template.json (`applyTemplateCover`, api vẫn validate + backup); đổi đuôi thì xoá file cover cũ. Lấy frame phía trình duyệt (`lib/video-frame.ts`: video → canvas → JPEG), không đụng api/contract.
- Tự động: `TemplatePreviewControl` có thêm `onUploaded(file)`; sau khi tải video xong, `autoCoverFromVideo` đọc template.json — **không có key `cover`** → lấy frame (~1s) làm `cover.jpg` + toast "Đã lấy 1 khung hình làm ảnh bìa."; **đã có `cover` thì giữ nguyên**; lỗi lấy frame chỉ báo toast nhẹ, video vẫn đã áp dụng.
- Editor: bỏ lưu ảnh bìa theo kiểu "chọn rồi bấm Lưu" (và lời gọi `listTemplateFiles` chỉ để kiểm cover); ảnh bìa áp dụng ngay, đồng bộ `draft.cover` + snapshot đã lưu (không thành "Chưa lưu"). Test cover của editor sửa theo (giữ CRLF).
- web — `template-card.tsx`: không có `coverUrl` nhưng có `previewUrl` → poster là frame đầu của video (`<video preload="metadata" muted playsInline src="...#t=0.1">`, không autoplay, lỗi → quay về nền gradient); hover vẫn phát muted như cũ. `preview-player.tsx` (modal): không có poster thì `src#t=0.1` để hiện frame đầu thay vì khung đen. `template-grid/template-modal` không cần đổi.
- Test: admin 64 pass (thêm test helper cover/auto-cover/frame mặc định trong `template-preview.test.ts`), web 88 pass; typecheck admin/web sạch; `next build` admin + web ok.
- E2E (api :4000, template tạm `tmp-t915-e2e` tạo bằng API, Edge headless bundle chính `template-preview.ts` + `video-frame.ts`, `sample.mp4`): `applyTemplatePreview` → `autoCoverFromVideo` tạo `cover.jpg` (180x320, image/jpeg ~10 KB); chạy lại lần 2 trả null (không ghi đè); chọn frame 3.5s → `applyTemplateCover` ok; `GET /api/templates` có `coverUrl` + `previewUrl`, `/api/templates/<slug>/cover` trả 200 image/jpeg. Đã xoá template tạm + dọn sạch `.versions` (14 snapshot của slug này). Chưa kiểm tay giao diện admin/web trên trình duyệt thật.

## Ghi chú (bổ sung)
- 2 file mới ngoài tên file nêu trong Phạm vi nhưng cùng thư mục: `admin/components/admin/template-cover-control.tsx`, `admin/lib/video-frame.ts`.
- Header cache route ảnh bìa/preview là `public, max-age=300` nên khách có thể thấy bản cũ tối đa 5 phút sau khi đổi ảnh bìa.
- Cần build/restart `admin` + `web` để thấy thay đổi (PM tự làm).
