---
id: T-012
title: Public REST API
phase: P1
track: backend
status: review
assignee: api-dev
depends_on: [T-011]
contracts: [04-rest-api-public, 02-data-model, 03-storage, 07-queue-jobs, 08-events-sse]
estimate: 3h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Toàn bộ endpoint cho màn khách, gồm submit multipart và enqueue `agent.run`.

## Nội dung
- `GET /api/templates`, `GET /api/templates/:slug/cover`.
- `POST /api/projects`, `GET /api/projects` (cursor), `GET /api/projects/:id` (kèm `lastEventSeq`, `result` từ generation).
- `POST /api/projects/:id/submit`: validate theo inputSchema (required, maxLength, min/max ảnh từng slot, mime, size) → upload MinIO → cập nhật project → lock → message user (nếu note) → run `queued` → enqueue `agent.run` (jobId = runId) → `emitEvent run.started` → 202.
- `GET /api/projects/:id/video` (stream + Range), `GET /api/projects/:id/images/:imageId`.
- `GET /api/credit`.
- Test: validate submit (thiếu field/ảnh, sai mime), submit 2 lần → 409, Range video trả 206.

## Phạm vi
`source/apps/api/src/routes/public/**`, `source/apps/api/src/services/projects.ts`.

## Definition of Done
- [x] Response đúng DTO contract 04.
- [x] Submit lỗi validate không để lại project ở `running`; upload ảnh lỗi giữa chừng không lock project.
- [x] Test pass.

## Ghi chú
Lệch / quyết định so với contract (kèm lý do):
- **Gộp "push referenceImages + set inputValues/note/templateVersion + lock" thành 1 `updateOne` điều kiện `{status:'draft'}`** (`lockWithInput` trong `services/projects.ts`) thay vì gọi riêng `pushReferenceImages` → `setInput` → `lock` như thứ tự contract 04. Lý do: ngăn race — nếu để tách rời, 2 submit đồng thời đều `$push` ảnh trước khi 1 cái thắng lock → ảnh rác. Draft luôn có `referenceImages: []` (chỉ submit mới ghi và submit thì lock), nên `$set` tương đương `$push` của contract. Thứ tự nghiệp vụ còn lại (message → run → enqueue → event) giữ nguyên.
- **`thumbnailUrl` của ProjectSummaryDto**: contract không định nghĩa rule. Dùng = cover của template, chỉ khi project `completed` (giống mock web). Dự án chưa có video → `null`.
- **`run.started` emit tách khỏi try chính**: sau khi enqueue thành công, lỗi khi emit event chỉ log warn, KHÔNG rollback (job đã vào queue, có người finish run; event chỉ là thông báo, client vẫn đọc `run` qua GET /projects/:id). Nếu enqueue lỗi (job chưa vào queue) → compensate: `runs.finish(failed)` + project `failed` (tránh spinner vĩnh viễn). Contract chỉ mô tả happy-path.
- **416 Range**: body lỗi dùng code `INVALID_PARAMS` (contract 09 không có mã riêng cho 416) + header `content-range: bytes */size`, message tiếng Việt.
- **Validate mime = declared mimetype** từ multipart part (chưa sniff magic-byte). Đủ cho M1; có thể siết ở M2.
- Không thêm schema local nào ngoài `@ugc/core` (core không thiếu schema).

Ngoài phạm vi (đã sửa, cần Đức review):
- **`source/apps/api/src/server.test.ts`**: test skeleton `route plugin skeletons` trước đây tự `register(createPublicRoutes)` lần 2 ở prefix `/api` — nay public đã có route thật nên gây `FST_ERR_DUPLICATED_ROUTE` ("GET /api/templates already declared"). Đã bỏ phần re-register public (createServer đã mount), đổi tên test thành `admin/sse plugins mount...`. Chỉ sửa 1 test obsolete, không đụng `server.ts`.

## Log
- Thêm `services/projects.ts` (logic), `routes/public/{index,media,multipart}.ts` (HTTP: multipart, Range, stream MinIO/work_space), `routes/public/public.test.ts` (29 test).
- Endpoint: GET /templates, GET /templates/:slug/cover, POST /projects, GET /projects (cursor), GET /projects/:id, POST /projects/:id/submit (multipart→202), GET /projects/:id/video (Range→206/416), GET /projects/:id/images/:imageId, GET /credit.
- `pnpm --filter @ugc/api test` → 84 pass / 1 skip. `typecheck` + `build` pass.
