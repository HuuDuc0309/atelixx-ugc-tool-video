---
id: T-003
title: Compose hạ tầng + env examples
phase: P0
track: infra
status: done
assignee: infra-dev
depends_on: [T-001]
contracts: [11-env-and-compose]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
`docker compose up -d` lên đủ hạ tầng nền: mongo, redis, minio, minio-init, llm-router (9router).

## Nội dung
- `docker/docker-compose.yml` với 5 service trên: healthcheck, volume (`mongo_data`, `minio_data`, `router_data`, `claude_config`), port theo contract.
- `minio-init` tạo bucket `media`.
- `llm-router`: image `decolua/9router` pin 1 tag cụ thể (ghi tag vào Ghi chú), `REQUIRE_API_KEY=true`.
- `env/infra.env.example`, `env/api.env.example`, `env/agent.env.example`, `env/web.env.example` đủ biến theo contract (giá trị trống/placeholder).
- Để sẵn khối service `api`, `agent-service`, `web` dạng comment (T-025 bật).

## Phạm vi
`docker/docker-compose.yml`, `env/*.env.example`.

## Definition of Done
- [x] `docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d` → 5 service healthy/completed.
- [x] Bucket `media` tồn tại (xem MinIO console :9001).
- [x] Dashboard 9router mở được ở :20128.
- [x] Không secret thật nào bị commit.

## Ghi chú
- **9router pin:** `decolua/9router:0.6.3` (= `latest` lúc làm, digest `sha256:b85b40e1f1685a77e2594e634124e6ff6bb934668bbd4bbbade646d8dd2ff5f4`). Image khớp contract: port 20128, `DATA_DIR=/app/data`, chạy user `node`. Alpine, **không có curl** → healthcheck `wget` vào `/api/health` (`{"ok":true}`); `/dashboard` trả 307 → `/login`.
- **Lệch contract — MinIO image:** `minio/minio` + `minio/mc` đã bị gỡ khỏi Docker Hub (pull bị từ chối/404; quay.io đòi auth). Dùng bản community build của upstream: `pgsty/minio:RELEASE.2026-08-04T00-00-00Z` (có curl → healthcheck `curl /minio/health/live`), `pgsty/mc:RELEASE.2026-12-16T00-00-00Z`. Cần T-9xx cập nhật bảng contract 11 (hoặc Đức chọn nguồn khác).
- **Thêm (không đổi hành vi mặc định):** host port override qua `MONGO_HOST_PORT`, `REDIS_HOST_PORT`, `MINIO_API_HOST_PORT`, `MINIO_CONSOLE_HOST_PORT`, `ROUTER_HOST_PORT` (mặc định = port contract). Máy dev hiện tại 9000/9001/20128 đã bị container project khác chiếm → `env/infra.env` local đặt 9010/9011/20129. Tên project compose: `abbott-ugc`.
- `minio-init` idempotent (`mc mb --ignore-existing`), chạy lại vẫn exit 0.
- Khối `api`/`agent-service`/`web` đã comment sẵn; healthcheck trong đó (wget `/health`, agent placeholder) để T-025 điều chỉnh theo image thật.
- Theo yêu cầu PM: đã tạo `env/infra.env`, `api.env`, `agent.env`, `web.env` giá trị dev ngẫu nhiên (gitignored, đã `git check-ignore`). Còn trống cho người dùng điền: `GEMINI_API_KEY`/Vertex, `HIGGSFIELD_API_KEY`, `HIGGSFIELD_SECRET`, `ROUTER_API_KEY` (api + agent), `AGENT_MODEL`.

## Log
- 2026-12-17 · infra-dev · compose 5 service hạ tầng (mongo, redis, minio, minio-init, llm-router 0.6.3) + 4 env example + env dev local; verify all healthy, bucket `media`, dashboard OK · `docker/docker-compose.yml`, `env/*.env.example`
