---
id: T-025
title: Dockerfiles + bật app services trong compose
phase: P2
track: infra
status: review
assignee: infra-dev
depends_on: [T-003, T-011, T-020, T-040]
contracts: [11-env-and-compose, 12-repo-layout]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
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
- [x] Từ máy sạch: `docker compose ... up -d --build` → mọi service healthy.
      (đã build 3 image + `up` đủ 8 service ở project test `abbott-t025`, port host override 3100/4100/27027/6389/9020/9021/20139 → 8/8 healthy; xem Log)
- [x] `docker compose exec agent-service env` không chứa key model video (grep `GEMINI|HIGGSFIELD|MINIO|GOOGLE_APPLICATION|VERTEX` = 0 dòng).
- [x] Web mở được ở :3000, gọi được api :4000 (test :3100 → api :4100; `/health` = 200).

## Ghi chú
- `next.config.ts` chưa có `output: 'standalone'` (file của web track). `Dockerfile.web` tự chèn bằng
  `sed` idempotent trong stage build, nên không sửa file ngoài phạm vi. **Đề nghị web track thêm
  `output: 'standalone'` vào config** để bỏ bước sed.
- `NEXT_PUBLIC_API_URL` được nhúng vào bundle lúc build → compose truyền qua build arg
  `http://localhost:${API_HOST_PORT:-4000}` (URL nhìn từ browser), không phải `API_URL` nội bộ.
  Đổi port api phải build lại web.
- Compose `environment:` của api/agent-service/web chỉ **pin** host nội bộ (mongo/redis/minio/api,
  `/workspace`, `/claude-config`) để cùng 1 file env dùng được cả khi chạy local lẫn trong Docker;
  không thêm biến nào ngoài contract 11, agent-service vẫn không có key model video.
- Đã thêm `API_HOST_PORT` / `WEB_HOST_PORT` (override port host, giống các `*_HOST_PORT` của T-003).
- Build context = repo root; ignore list riêng `docker/Dockerfile.<svc>.dockerignore` (BuildKit tự dùng
  file `<dockerfile>.dockerignore`) để không gửi `node_modules`, `.git`, `env/*.env` vào context.
- Agent-service không có HTTP port → healthcheck `docker/healthcheck-agent.mjs` (PING Redis; process
  chết thì container thoát). Ổn cho M1, M2 có thể thêm endpoint nếu cần.
- Đã test trên máy có sẵn `env/*.env`; "máy sạch" chỉ cần copy 4 file `.env.example` (xem `docker/README.md`).

## Log
- 2026-12-17 (infra-dev): thêm `docker/Dockerfile.{api,agent,web}` (multi-stage: base → deps
  `pnpm install --frozen-lockfile --filter` có cache mount → build → `pnpm deploy --prod` → runtime
  node:22-bookworm-slim, user `node`), `docker/Dockerfile.<svc>.dockerignore`, `docker/healthcheck-agent.mjs`,
  `docker/README.md`; bật api/agent-service/web trong compose (env_file riêng, volume work_space
  rw/ro + claude_config, depends_on, healthcheck, stop_grace_period cho agent).
- Verify: `docker compose config -q` OK; `docker build` 3 image OK (api có ffmpeg/ffprobe 5.1.9);
  `docker compose -p abbott-t025 up -d --no-build` (port override, không đụng infra `abbott-ugc`) →
  8/8 service healthy; `curl :4100/health` 200 (`mongo:ok, redis:ok`); web `:3100` 200 + bundle chứa
  `localhost:4100`; agent-service env không có key model video; `/workspace` ro với agent, rw với api.
- Dọn dẹp: `docker compose -p abbott-t025 down --volumes`; image test đã xoá. Không commit.
