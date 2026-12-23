# 12 — Repo layout, ownership, import rules

```
flow_gen_video/
├─ CLAUDE.md
├─ contracts/                         # (Đức) — đóng băng
├─ tasks/                             # task files
├─ .claude/                           # settings, commands
├─ docker/
│  ├─ docker-compose.yml
│  ├─ Dockerfile.api · Dockerfile.agent · Dockerfile.web · Dockerfile.admin · Dockerfile.video
├─ env/                               # *.env.example
├─ package.json · pnpm-workspace.yaml · tsconfig.base.json · .gitignore
└─ source/
   ├─ packages/
   │  ├─ core/        @ugc/core       # zod schema, types, enums, constants, error helpers — KHÔNG side effect
   │  ├─ db/          @ugc/db         # Mongo client, collections, repositories, ensureIndexes, seed
   │  ├─ shared/      @ugc/shared     # config loader, logger (pino), redis, storage (MinIO), events.emitEvent, http error
   │  └─ providers/   @ugc/providers  # VideoProvider + adapters + pricing
   └─ apps/
      ├─ api/         @ugc/api        # Fastify
      │  └─ src/{routes/public, routes/admin, routes/internal, auth (v12: Google sign-in, sessions, guards), services, workers, workspace, sse, server.ts}
      ├─ agent-service/ @ugc/agent-service
      │  ├─ src/{worker.ts, sdk.ts, mcp-tools.ts, prompts.ts, internal-client.ts}
      │  ├─ work_space/                # cấu hình agent (Admin sửa)
      │  └─ SDK_NOTES.md
      ├─ video-service/ @ugc/video-service   # v10 (T-922): worker BullMQ `video.compose` + ffmpeg (ghép VO) — không HTTP công khai, chỉ health nội bộ
      │  └─ src/{worker.ts, config.ts, ffmpeg/(probe, fit-audio, compose), health.ts}
      ├─ web/         @ugc/web        # Next.js App Router — chỉ màn khách (port 3000)
      │  └─ app/{page.tsx, project/[id]/page.tsx}
      └─ admin/       @ugc/admin      # Next.js App Router — Admin, service riêng (port 3001, T-909)
         └─ app/{page.tsx, templates/, agent/, files/, generations/, credit/}
```

## Import rules

| Package | Được import |
|---|---|
| `@ugc/core` | chỉ `zod` |
| `@ugc/db` | core, `mongodb` |
| `@ugc/shared` | core, db, `ioredis`, `minio`, `pino` |
| `@ugc/providers` | core |
| `@ugc/api` | core, db, shared, providers, `bullmq`, `fastify` |
| `@ugc/agent-service` | core, shared (**không** db, **không** providers), `bullmq`, `@anthropic-ai/claude-agent-sdk` |
| `@ugc/video-service` | core, shared (**không** db, **không** providers, **không** api/agent-service), `bullmq`, `zod` (v10) |
| `@ugc/web` | core (chỉ types/schema) |
| `@ugc/admin` | core (chỉ types/schema) |

- `video-service` giao tiếp với api **chỉ** qua queue `video.compose` / `video.compose.result` + MinIO (key trong payload); không HTTP, không Mongo, không khoá provider (14).
- `api` ↔ `agent-service`: **cấm** import lẫn nhau. Giao tiếp duy nhất: queue `agent.run` + internal HTTP.
- `web` và `admin` gọi api qua HTTP, không import code server.
- `web` ↔ `admin`: **cấm** import lẫn nhau. **Quyết định (T-909): sao chép phần nhỏ, không tạo package chung** — `admin` có bản riêng của `lib/{api,api-types,api-error,env,cn}.ts`, `lib/mock/*` (chỉ phần admin + `getCredit`), `components/ui/{button,card,chip,status-view,toast}.tsx`, `app/globals.css` (token). `web` chỉ còn phần public. Lý do: ít xáo trộn nhất, không đổi import/test của web trước T-910; phần dùng chung nhỏ và ổn định. Nếu sau này trùng lặp đau thì tách `packages/web-kit` bằng contract-change riêng.

## Stack

- Node 22, pnpm 9, TypeScript 5 strict, ESM, `tsx` cho dev, `tsup`/`tsc` build.
- Test: vitest. Lint: eslint + prettier (cấu hình root).
- api: Fastify 5 + `@fastify/multipart` + `@fastify/cors`.
- web, admin: Next.js 15 App Router, Tailwind, không design system.

## Ownership theo track (task gán track tương ứng)

| Track | Thư mục |
|---|---|
| `infra` | `docker/`, `env/`, root config, `source/packages/db`, `source/packages/shared` |
| `core` | `source/packages/core`, `contracts/` (chỉ Đức) |
| `backend` | `source/apps/api` |
| `media` | `source/packages/providers` (video + voice adapter), `source/apps/api/src/workers/media-video.ts`, `source/apps/video-service` (v10) |
| `agent` | `source/apps/agent-service` (trừ nội dung template) |
| `content` | `source/apps/agent-service/work_space/**` (anh Thiện + Đức) |
| `web` | `source/apps/web`, `source/apps/admin` |
| `qa` | test E2E, script demo |
