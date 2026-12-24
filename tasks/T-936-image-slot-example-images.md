---
id: T-936
title: "Contract-change: ảnh ví dụ cho từng ô tải ảnh của template (admin cấu hình, khách bấm để phóng to)"
phase: P2
track: backend+web
type: contract-change
status: review
assignee: subagent (sonnet)
depends_on: [T-917, T-935]
contracts: [01-template, 04-rest-api-public, 05-rest-api-admin, 13-ui-ux]
estimate: 5h
started: 2026-12-24
---

## Mục tiêu
- Màn khách: mỗi ô tải ảnh (nếu admin đã cấu hình) có 1 ảnh ví dụ nhỏ bên cạnh, bấm để phóng to → khách biết cần tải ảnh trông thế nào.
- Admin: tải / đổi / xoá ảnh ví dụ cho từng ô ảnh. Ô không cấu hình giữ nguyên như cũ.

## Phạm vi
`contracts/**`, `source/packages/core`, `source/apps/api`, `source/apps/admin`, `source/apps/web`. Không đụng agent-service, video-service, `work_space/**`.

## Thiết kế
- `imageSlots[].example?` = `example-<slotKey>.<ext>` trong thư mục template. Khác hẳn ảnh mẫu chạy thử `<slotKey>.<ext>` (mã ô không có `-`); không được trùng ảnh cố định; api bỏ field này khỏi context của agent.
- DTO khách: `exampleUrl` (nullable, `?v=<mtime-size>`); route công khai `GET /api/templates/:slug/slots/:slotKey/example` chỉ phục vụ đúng file khai trong template.
- Admin: `PUT|DELETE /api/admin/templates/:slug/slots/:slotKey/example` — áp dụng ngay (giống ảnh cố định), ô phải được Lưu trước; "Lưu" bị khoá trong lúc đang tải ảnh.
- Lưu `template.json` bỏ ô / bỏ `example` → file ảnh được backup rồi xoá. Nhân bản copy cả ảnh.
- Không kiểm tra file tồn tại khi lưu (giống `cover`), để khôi phục bản cũ không bị chặn.

## Definition of Done
- [x] core: field optional, DTO `exampleUrl`, template cũ vẫn hợp lệ, `CONTRACT_VERSION` 14.
- [x] api: upload/xoá (auth admin, mime + magic bytes + cỡ, backup), route công khai, đồng bộ khi bỏ ô, agent không nhận, debug run không dùng.
- [x] admin: khu "Ảnh ví dụ" ở mỗi ô ảnh.
- [x] web: thumbnail 64px nhãn "Ví dụ" + lightbox (X / bấm nền / ESC chỉ đóng lớp trên, trả focus).
- [x] Contracts 01/04/05 + changelog.
- [x] Test: core 172 · api 509 (1 skip) · admin (gồm 1 test giữ `example` khi lưu) · web 89; typecheck core/api/admin/web sạch.
- [ ] Rà bằng mắt trên trình duyệt thật (320 → 1536) — chưa chạy.
- [ ] Đức duyệt contract-change.

## Cách test thủ công
1. Build lại `api`, `admin`, `web` (cùng lúc).
2. Admin → mở 1 mẫu → tab Nội dung → Ô ảnh → "Ảnh ví dụ" → Tải lên. Ô mới thêm: bấm Lưu trước.
3. Web → mở mẫu đó: cạnh ô tải ảnh có ảnh "Ví dụ" → bấm → xem lớn → đóng bằng X / bấm nền / ESC (modal vẫn mở).
4. Admin "Đổi" ảnh → tải lại web thấy ảnh mới. "Xoá" → web như cũ.
5. Thử ở điện thoại 320px (bottom sheet) và desktop.
6. Chạy thử (debug): ô bắt buộc chỉ có ảnh ví dụ, không có ảnh mẫu → vẫn báo thiếu ảnh.

## Ghi chú
- Phải build lại `admin` cùng `api`: bản admin cũ không biết field `example`, bấm Lưu sẽ làm rơi field → api xoá file (còn bản sao trong `.versions`).
- Khôi phục `template.json` cũ không tự khôi phục file ảnh đã xoá.
- Agent vẫn có quyền `Read` cả work_space (như cover/ảnh mẫu) nhưng không được đưa tên file và không thể chọn ảnh ví dụ làm ảnh tham chiếu.

## Log
- 2026-12-24: làm xong theo thiết kế trên; không commit.
