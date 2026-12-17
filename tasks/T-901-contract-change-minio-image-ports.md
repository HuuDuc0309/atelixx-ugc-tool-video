---
id: T-901
title: "Contract-change: image MinIO + host port override"
phase: P0
track: core
type: contract-change
status: done
assignee: null
depends_on: [T-003]
contracts: [11-env-and-compose]
estimate: 0.25h
started: null
completed: 2026-12-17
---

## Mục tiêu
Cập nhật `contracts/11-env-and-compose.md` khớp thực tế T-003.

## Nội dung
- Image `minio/minio`, `minio/mc` không còn trên Docker Hub (quay.io cần login) → dùng build cộng đồng cùng mã nguồn: `pgsty/minio:RELEASE.2026-08-04T00-00-00Z`, `pgsty/mc:RELEASE.2026-12-16T00-00-00Z`.
- `llm-router` pin `decolua/9router:0.6.3`; healthcheck `wget /api/health`.
- Host port override tuỳ chọn: `MONGO_HOST_PORT`, `REDIS_HOST_PORT`, `MINIO_API_HOST_PORT`, `MINIO_CONSOLE_HOST_PORT`, `ROUTER_HOST_PORT` (mặc định = port contract). Máy dev hiện tại: MinIO 9010/9011, 9router 20129 (bị project khác chiếm port).

## Phạm vi
`contracts/11-env-and-compose.md` (Đức).

## Definition of Done
- [x] Đức duyệt nguồn image MinIO (hoặc chọn nguồn khác).
- [x] Contract cập nhật + Changelog. Không cần tăng CONTRACT_VERSION (không đổi schema).

## Ghi chú
Ảnh hưởng: T-025 (compose app services), T-052 (máy sạch). Không chặn task khác.

## Log
- 2026-12-17 · PM tạo từ kết quả T-003.
- 2026-12-17 · Đức duyệt (từ khoá "tôi duyệt đồng ý") · PM đánh dấu done. DoD 2 mục đã đạt từ T-003 (compose đã dùng image pgsty/* + host port override; contracts 11 đã có ghi chú).
