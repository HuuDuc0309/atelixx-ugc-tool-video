---
id: T-003
title: Compose hạ tầng + env examples
phase: P0
track: infra
status: todo
assignee: null
depends_on: [T-001]
contracts: [11-env-and-compose]
estimate: 1.5h
started: null
completed: null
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
- [ ] `docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d` → 5 service healthy/completed.
- [ ] Bucket `media` tồn tại (xem MinIO console :9001).
- [ ] Dashboard 9router mở được ở :20128.
- [ ] Không secret thật nào bị commit.

## Ghi chú

## Log
