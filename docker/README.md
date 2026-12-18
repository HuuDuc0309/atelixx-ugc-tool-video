# docker/ — chạy tool bằng Docker

Contract: `contracts/11-env-and-compose.md`. Build context của mọi Dockerfile = **repo root**.

## Chuẩn bị (1 lần)

```bash
cp env/infra.env.example env/infra.env
cp env/api.env.example   env/api.env
cp env/agent.env.example env/agent.env
cp env/web.env.example   env/web.env
cp env/admin.env.example env/admin.env   # tuỳ chọn (chỉ có NEXT_PUBLIC_API_URL)
```

- `infra.env`: mongo/minio root user + password, secret 9router.
- `api.env`: `MONGO_URL` = `<MONGO_ROOT_USER>:<MONGO_ROOT_PASSWORD>@mongo:27017/ugc?authSource=admin`,
  `MINIO_ACCESS_KEY/SECRET_KEY` = root MinIO, `GEMINI_API_KEY`/`HIGGSFIELD_*`, `SERVICE_TOKEN`.
- `agent.env`: **cùng** `SERVICE_TOKEN`, `ROUTER_API_KEY`, `AGENT_MODEL`. Không có key model video.
- `web.env`: `NEXT_PUBLIC_API_URL=http://localhost:4000` (URL api nhìn từ **browser**, được nhúng vào
  bundle lúc `next build`, đổi phải build lại).

- `admin.env` (tuỳ chọn): chỉ `NEXT_PUBLIC_API_URL`, giống `web.env`; không có secret.
- CORS: api đọc `WEB_ORIGIN` (`api.env`) + `ADMIN_ORIGIN`. Compose tự gán `ADMIN_ORIGIN=http://localhost:${ADMIN_HOST_PORT:-3001}`
  cho container api; deploy host khác thì đặt `ADMIN_ORIGIN` trong `infra.env` (đổi xong restart api).

Port bị chiếm thì thêm override vào `infra.env`: `API_HOST_PORT`, `WEB_HOST_PORT`, `ADMIN_HOST_PORT`, `MONGO_HOST_PORT`,
`REDIS_HOST_PORT`, `MINIO_API_HOST_PORT`, `MINIO_CONSOLE_HOST_PORT`, `ROUTER_HOST_PORT`.

## Chạy

```bash
# tất cả (infra + api + agent-service + web + admin)
docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d --build

# chỉ infra
docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d mongo redis minio minio-init llm-router

# chỉ app (đã có image)
docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d api agent-service web admin

docker compose -f docker/docker-compose.yml --env-file env/infra.env ps
docker compose -f docker/docker-compose.yml --env-file env/infra.env logs -f api agent-service web admin
```

Build lẻ:

```bash
docker build -f docker/Dockerfile.api   -t abbott-ugc-api:local .
docker build -f docker/Dockerfile.agent -t abbott-ugc-agent-service:local .
docker build -f docker/Dockerfile.web   --build-arg NEXT_PUBLIC_API_URL=http://localhost:4000 -t abbott-ugc-web:local .
docker build -f docker/Dockerfile.admin --build-arg NEXT_PUBLIC_API_URL=http://localhost:4000 -t abbott-ugc-admin:local .
```

Compose đặt sẵn `image:` (`abbott-ugc-*:local`) nên `up --no-build` dùng image đã build.

## Port

| Service | Host | Ghi chú |
|---|---|---|
| web | 3000 | màn khách (không còn `/admin`) |
| admin | 3001 | màn quản trị (service riêng, `ADMIN_HOST_PORT`) |
| api | 4000 | `GET /health` |
| llm-router | 20128 | dashboard `http://localhost:20128/dashboard` |
| minio | 9000 / 9001 | API S3 / console (`http://localhost:9001`) |
| mongo | 27017 | |
| redis | 6379 | |

## Setup 9router (lần đầu)

1. Mở `http://localhost:20128/dashboard`, login bằng `ROUTER_INITIAL_PASSWORD` (trong `infra.env`).
2. Kết nối provider LLM → (tuỳ chọn) tạo combo → tạo API key.
3. Điền cùng key đó vào `ROUTER_API_KEY` của `env/api.env` và `env/agent.env`; `AGENT_MODEL` = tên
   model/combo trên 9router. `restart` api + agent-service.
4. Kiểm tra:
   ```bash
   curl -X POST http://localhost:20128/v1/messages -H "Authorization: Bearer $KEY" \
     -H "anthropic-version: 2023-06-01" -H "content-type: application/json" \
     -d '{"model":"<model>","max_tokens":32,"messages":[{"role":"user","content":"ping"}]}'
   ```

## Ghi chú image

- `Dockerfile.api`: node:22-bookworm-slim + `ffmpeg`/`ffprobe` (probe video), chạy `node dist/index.js`
  (user `node`, cổng 4000).
- `Dockerfile.agent`: node:22-bookworm-slim; Claude Agent SDK kéo binary CLI native
  `@anthropic-ai/claude-agent-sdk-linux-x64` (glibc) qua optionalDependencies — không cần cài thêm.
  `/workspace` mount `ro`, `/claude-config` là volume ghi được (`CLAUDE_CONFIG_DIR`).
  Healthcheck = `healthcheck-agent.mjs` (PING Redis; container chết nếu worker chết).
- `Dockerfile.web`: Next.js standalone. **Cần `output: 'standalone'` trong `next.config.ts`** — Dockerfile
  tự chèn nếu chưa có (bước `sed` idempotent); khi web track thêm vào config thì bước này thành no-op.
- `Dockerfile.admin`: giống `Dockerfile.web` (Next standalone, cổng 3001) nhưng build `source/apps/admin`.
- Image production (`NODE_ENV=production`), chỉ chứa `pnpm deploy --prod` output — không có devDeps,
  không có source TS.
- Dockerfile không COPY `env/*.env`; secret chỉ vào container qua `env_file` của compose.
