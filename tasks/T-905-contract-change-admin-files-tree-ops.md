---
id: T-905
title: "Contract-change: admin files API thêm mkdir / rename / xoá thư mục"
phase: P1
track: backend
type: contract-change
status: review
assignee: PM
depends_on: [T-017]
contracts: [05-rest-api-admin]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Màn `/admin/files` cần thao tác kiểu file explorer (VS Code): tạo tệp/thư mục, đổi tên, xoá thư mục. Contract 05 hiện chỉ có `PUT`/`DELETE` theo 1 tệp và không tạo được thư mục.

## Nội dung
- `POST /api/admin/files/mkdir` body `{ path }` → tạo thư mục (mkdir -p) trong các root được phép; 409 nếu đã tồn tại.
- `POST /api/admin/files/rename` body `{ path, newPath }` → đổi tên/duy nhất 1 entry (tệp hoặc thư mục); backup tệp cũ; từ chối nếu đích đã tồn tại; không cho đổi tên file bắt buộc (`template.json`, `instructions.md`, `config/agent.json`) hay thư mục template.
- `DELETE /api/admin/files?path=` mở rộng: cho xoá **thư mục rỗng** hoặc thư mục do admin tạo (không nằm trong danh sách bảo vệ); xoá tệp vẫn như cũ.
- Không đổi schema dữ liệu; thêm DTO vào `@ugc/core` → không tăng `CONTRACT_VERSION` major.

## Phạm vi
`contracts/05-rest-api-admin.md`, `contracts/README.md` (Changelog), `source/packages/core/src/dto.ts` (+ test), `source/apps/api/src/routes/admin/files.ts`, `source/apps/api/src/services/workspace-admin.ts` (+ test), `source/apps/web/lib/api-types.ts`, `source/apps/web/lib/api.ts`, `source/apps/web/lib/mock/mock-api.ts`.

## Definition of Done
- [x] Contract 05 mô tả 2 endpoint mới + hành vi delete thư mục.
- [x] api: mkdir/rename/delete-dir có test (path traversal, đích đã tồn tại, bảo vệ file bắt buộc).
- [x] build + typecheck + test pass.
- [ ] Đức duyệt.

## Ghi chú
- Yêu cầu từ anh Đức (2026-12-17): đổi màn `/admin/files` sang giao diện kiểu VS Code.
- Đây là contract-change nên cần Đức duyệt; code làm luôn vì yêu cầu trực tiếp.

## Log
- 2026-12-17 · PM: backend (`POST /files/mkdir`, `POST /files/rename`, `DELETE /files` cho thư mục rỗng) + DTO core + contract 05; 21 test admin pass.
- 2026-12-17 · PM: web `/admin/files` viết lại kiểu VS Code — cây thư mục lồng nhau, context menu chuột phải (tệp mới, thư mục mới, đổi tên, xoá, copy đường dẫn), tab + toolbar (lưu, tải lại, lịch sử), thanh trạng thái. 35 test admin web + 121 test web pass, build pass.
- 2026-12-17 · PM: tạo task từ yêu cầu đổi UI màn files.
