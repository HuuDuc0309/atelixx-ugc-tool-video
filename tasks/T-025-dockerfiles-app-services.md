---
id: T-025
title: Dockerfiles + bật app services trong compose
phase: P2
track: infra
status: todo
assignee: null
depends_on: [T-003, T-011, T-020, T-040]
contracts: [11-env-and-compose, 12-repo-layout]
estimate: 1.5h
started: null
completed: null
---

## Mục tiêu
`docker compose up -d --build` lên đủ 8 service, kể cả api, agent-service, web.

## Nội dung
- `docker/Dockerfile.api` (node:22, có `ffmpeg`/`ffprobe`), `Dockerfile.agent` (node:22 + những gì Agent SDK cần theo `SDK_NOTES.md`), `Dockerfile.web` (Next.js standalone). Multi-stage, pnpm fetch/install, cache layer.
- Bật service `api`, `agent-service`, `web` trong compose: env_file riêng từng service, volume `work_space` (`rw` cho api, `ro` cho agent), `claude_config`, healthcheck, depends_on.
- Kiểm tra agent container không có biến `GEMINI_*`, `HIGGSFIELD_*`, `MINIO_*`.
- README ngắn ở `docker/README.md`: lệnh chạy, setup 9router, port.

## Phạm vi
`docker/**`.

## Definition of Done
- [ ] Từ máy sạch: `docker compose ... up -d --build` → mọi service healthy.
- [ ] `docker compose exec agent-service env` không chứa key model video.
- [ ] Web mở được ở :3000, gọi được api :4000.

## Ghi chú

## Log
