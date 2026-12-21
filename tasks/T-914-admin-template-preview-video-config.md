---
id: T-914
title: "Admin: cấu hình video preview cho template dễ thấy + đảm bảo hover phát video không tiếng ở màn khách"
phase: P1
track: web
type: feature
status: in_progress
assignee: subagent (sonnet)
depends_on: [T-910]
contracts: [01-template, 05-rest-api-admin, 13-ui-ux]
estimate: 3h
started: 2026-12-21
---

## Mục tiêu
Hiện mọi template đều chưa có video preview (`templates/*/template.json` không có `preview`, `GET /api/templates` trả `previewUrl: null`), nên lưới khách chỉ hiện ảnh cover (màu cam). T-910 đã có chỗ tải video trong **editor template** (card "Video xem trước", `components/admin/template-editor.tsx` ~dòng 925) nhưng người dùng không thấy/không biết phải bấm **Lưu** sau khi chọn video, nên không có kết quả. Cần:

1. **Admin — cấu hình preview dễ thấy, 1 bước:**
   - Trong **danh sách template** (`apps/admin/app/templates/page.tsx` + `components/admin/template-list.tsx`): mỗi template hiện trạng thái preview (có/chưa) và nút **"Video xem trước"** (tải lên / thay / xoá) ngay tại card, có player nhỏ xem lại.
   - Tải lên = **một thao tác**: upload file (`PUT /api/admin/files?path=<slug>/preview.<ext>` multipart, đã có) **rồi tự ghi `preview: "preview.<ext>"` vào `template.json`** (qua API admin template hiện có, giữ nguyên các field khác, tôn trọng backup/validate hiện có). Không bắt người dùng bấm Lưu thêm. Xoá = bỏ `preview` khỏi `template.json` (+ xoá file nếu API cho phép).
   - Editor template (card hiện có) giữ nguyên nhưng cũng **tự lưu `preview`** khi tải xong (hoặc ghi rõ nhãn "Bấm Lưu để áp dụng" nổi bật) — chọn cách ít lỗi nhất, thống nhất với danh sách.
   - Validate phía client: chỉ MP4/WEBM, ≤ 50 MB, thông báo tiếng Việt ngắn nếu sai. Thông báo thành công/thất bại bằng toast.
2. **Màn khách — hover phát video không tiếng:** kiểm tra lại `apps/web/components/ui/template-card.tsx` + `template-grid.tsx` + `preview-player.tsx`: khi rê chuột vào card có `previewUrl` → phát **muted, loop, playsInline**, đặt `muted` trước khi `play()` (autoplay policy), poster = cover, rời chuột thì dừng và về poster, chỉ 1 card phát một lúc, lỗi tải/phát thì giữ poster (không lỗi hiển thị). Sửa nếu thấy lỗi; không đổi bố cục T-910. Trong modal vẫn có điều khiển tiếng như hiện tại.
3. Kiểm chứng end-to-end (không cần gọi provider): dùng `source/packages/providers/assets/sample.mp4` (video 2 giây) tải vào một template **tạm** qua API admin rồi gọi `GET /api/templates` thấy `previewUrl` khác null và `GET /api/templates/<slug>/preview` trả 206 với `Range`; **sau đó xoá file + bỏ `preview` khỏi template.json để trả về như cũ** (không để lại dữ liệu test trong template của người dùng).

## Phạm vi
`source/apps/admin/app/templates/**`, `source/apps/admin/components/admin/{template-list,template-editor,template-draft}.tsx(+ test)`, `source/apps/admin/lib/**`, `source/apps/web/components/{ui/template-card,ui/preview-player,home/template-grid}.tsx` (+ test hiện có nếu vỡ), và **chỉ khi thật cần** `source/apps/api/src/{routes/admin,routes/public,services/workspace-admin}.ts` (+ test) — ví dụ route cập nhật nhẹ chỉ field `preview` của `template.json`. Không đổi contract (đã có `preview`/`previewUrl` từ T-910).

## Definition of Done
- [ ] Danh sách template trong admin có nút tải/thay/xoá video xem trước; tải xong là áp dụng ngay (không cần Lưu thêm).
- [ ] Sau khi tải, `GET /api/templates` trả `previewUrl`; route preview trả 206 theo Range.
- [ ] Màn khách: hover card phát video muted + loop, rời thì dừng; không lỗi khi video hỏng.
- [ ] Dữ liệu test được dọn sạch.
- [ ] build + typecheck + test pass (admin, web; api nếu đụng).

## Ghi chú
- Chỉ 1 subagent một lúc; không commit; không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/rules/**`, ảnh mẫu trong `work_space/templates/**` (chỉ được thêm/xoá file test tạm của chính mình). Không đọc/sửa `env/*.env` thật. KHÔNG chạy `docker compose up/restart` (PM tự làm).
- Giữ line ending **LF** khi sửa file (repo dùng LF; lần trước subagent tạo CRLF làm diff phình).
- Không viết test frontend mới trừ khi thật cần (CLAUDE.md §9).
