# 11 — Env & docker compose

## File env

- `env/*.env.example` commit; `env/*.env` thật **không commit**, agent không đọc.
- Mỗi service 1 file → agent-service **không** nhận key model video.

| File | Service |
|---|---|
| `env/infra.env` | mongo, minio, llm-router (compose dùng `--env-file`) |
| `env/api.env` | api |
| `env/agent.env` | agent-service |
| `env/web.env` | web |
| `env/admin.env` | admin (tuỳ chọn, không secret) |
| `env/video.env` | video-service (v10, tuỳ chọn như admin; chỉ Redis + MinIO + ffmpeg, không có khoá provider) |

## Biến theo service

### infra
```
MONGO_ROOT_USER= MONGO_ROOT_PASSWORD=
MINIO_ROOT_USER= MINIO_ROOT_PASSWORD=
ROUTER_JWT_SECRET= ROUTER_INITIAL_PASSWORD= ROUTER_API_KEY_SECRET= ROUTER_MACHINE_ID_SALT=
```

### api
```
NODE_ENV=development
API_PORT=4000
WEB_ORIGIN=http://localhost:3000
ADMIN_ORIGIN=http://localhost:3001   # tuỳ chọn (T-909): origin app admin, thêm vào CORS allow-list; bỏ trống = chỉ WEB_ORIGIN
MONGO_URL=mongodb://<user>:<pass>@mongo:27017/ugc?authSource=admin
REDIS_URL=redis://redis:6379
MINIO_ENDPOINT=minio  MINIO_PORT=9000  MINIO_USE_SSL=false
MINIO_ACCESS_KEY=  MINIO_SECRET_KEY=  MINIO_BUCKET=media
WORK_SPACE_DIR=/workspace
SERVICE_TOKEN=
DEFAULT_CREDIT_BALANCE=100000
VIDEO_PRICING={"gemini:gemini-omni-1.1-flash":{"perSec":100},"higgsfield:alibaba/wan-3.0/reference-to-video":{"perSec":80},"higgsfield:alibaba/happy-wan/reference-to-video":{"perSec":200,"byResolution":{"480p":50,"720p":100,"1080p":200}},"tein:magi-2":{"perSec":89,"byResolution":{"720p":48,"1080p":89,"1080p-uhd":131}},"rapidstory:happywan/video":{"byResolution":{"480p":1755,"720p":3510,"1080p":7020}}}   # mỗi key: perSec và/hoặc byResolution (credit/giây)
CREDIT_PER_USD=1000             # v3: credit trên 1 USD, dùng khi provider trả cost thật (actualCost = USD × CREDIT_PER_USD); mặc định 1000
VIDEO_LIMITS=                     # v9 (T-921): JSON ghi đè giới hạn nhà cung cấp theo model, vd {"tein:magi-2":{"concurrency":25,"perMin":120}} — giống VIDEO_PRICING (key `provider:model`, ít nhất 1 trong 2 field, số nguyên ≥ 1). Là số CỦA NHÀ CUNG CẤP: app tự trừ 1 (`max(1, n-1)`). Ưu tiên env > catalog > mặc định
RATE_VIDEO_CONCURRENCY=1          # v9: mặc định concurrency cho model CHƯA biết giới hạn (không còn là concurrency chung của 1 queue)
RATE_VIDEO_PER_MIN=10             # v9: (a) cổng submit toàn cục `POST /internal/media/jobs` (mọi model cộng lại) → 429; (b) perMin mặc định của model chưa biết giới hạn + worker thoát queue cũ. Nên ≥ perMin của model bận nhất
RATE_VIDEO_GLOBAL_CONCURRENCY=    # v9: tuỳ chọn, trần TỔNG concurrency của mọi worker model (rỗng = không giới hạn); vượt → bớt dần model rộng nhất, mỗi model giữ ≥ 1
RUN_STALE_MS=1200000
MAX_PROMPT_CHARS=4000             # v7: KHÔNG còn là giới hạn thật (trần toàn cục 25000 nằm trong @ugc/core; theo model qua VideoModelInfo.prompt.maxChars) — chưa có code đọc biến này
MAX_REF_IMAGES=6                # KHÔNG code nào đọc, không giới hạn gì (v16: giới hạn ảnh theo model, effectiveMaxRefImages)
GEMINI_API_KEY=                 # hoặc GOOGLE_APPLICATION_CREDENTIALS + VERTEX_PROJECT/VERTEX_LOCATION
HIGGSFIELD_API_KEY=  HIGGSFIELD_SECRET=
TEIN_API_KEY=                    # api only; MAGI-2 qua api.tein.ai
ROUTER_INTERNAL_URL=http://llm-router:20128
ROUTER_API_KEY=                 # để proxy /v1/models cho Admin
ELEVENLABS_API_KEY=             # v10 (T-922): api only; tuỳ chọn — thiếu thì tính năng voice báo "chưa cấu hình". KHÔNG đưa cho agent-service/video-service/web
ELEVENLABS_USD_PER_1K_CHARS=0.22   # v10: USD / 1000 ký tự (≈ gói Creator; người dùng chỉnh) — costUsd = ký tự × giá / 1000
ELEVENLABS_DEFAULT_MODEL=eleven_multilingual_v2   # v10: model khi template.voice không có modelId
ELEVENLABS_MAX_RETRIES=3        # v10: số lần thử lại lỗi tạm (429/5xx/mạng/timeout)
# --- v12 (T-933): đăng nhập Google. Chỉ api giữ; KHÔNG đưa cho agent-service/video-service/web/admin ---
GOOGLE_CLIENT_ID=               # OAuth client "Web application" (Google Cloud Console). Bắt buộc khi NODE_ENV=production
GOOGLE_CLIENT_SECRET=           # như trên
GOOGLE_CALLBACK_URL=http://localhost:4000/api/auth/google/callback   # phải TRÙNG "Authorized redirect URI" trên Google
FRONTEND_URL=http://localhost:3000           # nơi redirect sau đăng nhập (web); mặc định = WEB_ORIGIN
ADMIN_FRONTEND_URL=http://localhost:3001     # (admin); mặc định = ADMIN_ORIGIN, rồi http://localhost:3001
SESSION_SECRET=                 # >= 32 ký tự ngẫu nhiên; BẮT BUỘC khi production; dev thiếu → sinh ngẫu nhiên mỗi lần chạy + cảnh báo log (đăng nhập mất khi restart)
SESSION_TTL_DAYS=14             # thời hạn phiên (cố định, không gia hạn trượt)
NEW_USER_CREDIT=5000            # credit ví riêng của tài khoản MỚI (CREDIT_PER_USD=1000 ⇒ ≈ 3 video)
ADMIN_EMAILS=                   # email Google được vào admin, phân tách dấu phẩy, không phân biệt hoa thường; rỗng = không ai
COOKIE_SECURE=false             # true khi chạy HTTPS (thêm Secure + tiền tố __Host-); production mà false → cảnh báo log
AUTH_REQUIRED=true              # chỉ để test nội bộ: false = KHÔNG đăng nhập (mọi request = admin, ví 'default'); config từ chối false khi production
SCRIPT_MEMORY_SIZE=5            # (v13 T-934) nhớ N video gần nhất của MỖI khách theo template (cảnh/claim/câu không lặp); 0 = tắt hẳn; tối đa 20
SCRIPT_MEMORY_TTL_DAYS=7        # (v13 T-934) quên sau N ngày (1–90; áp lúc đọc, TTL index cứng 90 ngày chỉ để dọn rác)
```

### agent-service
```
NODE_ENV=development
MONGO_URL=...                   # chỉ đọc nếu cần; M1 agent đi qua internal API
REDIS_URL=redis://redis:6379
API_INTERNAL_URL=http://api:4000
SERVICE_TOKEN=
WORKER_CONCURRENCY=1
ROUTER_BASE_URL=http://llm-router:20128     # KHÔNG có /v1
ROUTER_API_KEY=
AGENT_MODEL=                    # fallback model/combo trên 9router
WORK_SPACE_DIR=/workspace
CLAUDE_CONFIG_DIR=/claude-config
AGENT_PYTHON_BIN=python3                    # tuỳ chọn (v7 T-918): interpreter chạy script skill; mặc định python3 (Dockerfile.agent đã set)
AGENT_SCRATCH_ROOT=/tmp/agent-scratch       # tuỳ chọn (v7 T-918): cha của thư mục scratch mỗi run (run-<runId>/); mặc định <tmpdir>/agent-scratch
```
Agent-service **không được** có `GEMINI_*`, `HIGGSFIELD_*`, `TEIN_*`, `MINIO_*`.
- **Image agent (T-918)**: `Dockerfile.agent` (stage runtime) cài `python3` (apt, chỉ stdlib — không pip, không gói ngoài) để chạy script của skill qua tool `run_script` (xem `09-agent-mcp-tools.md` §"run_script"). Script skill chỉ được dùng thư viện chuẩn.
- Scratch nằm trong `/tmp` của container (user `node`); `work_space` vẫn mount `:ro`. Biến env của agent-service (token, URL redis/mongo, router key) **không** được truyền cho script (env tiến trình script dựng từ đầu) và bị lọc khỏi env của tiến trình CLI Claude (chỉ `ANTHROPIC_BASE_URL`/`ANTHROPIC_AUTH_TOKEN`/`CLAUDE_CONFIG_DIR` được đặt tường minh).
- Khuyến nghị (không bắt buộc, chưa đổi compose): `agent-service` thêm `tmpfs: /tmp` để scratch không ghi xuống layer container.

Agent-service **không được** có `ELEVENLABS_*` (v10).

### video-service (v10, T-922)
```
NODE_ENV=production
REDIS_URL=redis://redis:6379
MINIO_ENDPOINT=minio  MINIO_PORT=9000  MINIO_USE_SSL=false
MINIO_ACCESS_KEY=  MINIO_SECRET_KEY=  MINIO_BUCKET=media     # đọc video gốc + mp3 VO, ghi mp4 đã ghép
FFMPEG_BIN=ffmpeg  FFPROBE_BIN=ffprobe
COMPOSE_CONCURRENCY=2           # số job ghép chạy cùng lúc
COMPOSE_TIMEOUT_MS=             # trần thời gian 1 job ffmpeg (T-924 chọn mặc định)
HEALTH_PORT=3002                # GET /health nội bộ, KHÔNG publish ra host
```
Video-service **không** có `GEMINI_*`/`HIGGSFIELD_*`/`TEIN_*`/`ELEVENLABS_*`/`MONGO_*`/`SERVICE_TOKEN`. Mẫu: `env/video.env.example` (T-924).

### web
```
NEXT_PUBLIC_API_URL=http://localhost:4000
```
v12: không thêm biến. Phiên là cookie httpOnly do api đặt cho origin của api → web và api phải **cùng site** (localhost:3000 ↔ localhost:4000, hoặc `app.x.com` ↔ `api.x.com`); khác domain gốc thì cần `SameSite=None; Secure` (chưa hỗ trợ).

### admin
```
NEXT_PUBLIC_API_URL=http://localhost:4000   # build-time, như web; không có secret
```
v12: ai được vào admin do `ADMIN_EMAILS` ở `env/api.env` quyết định; admin không giữ secret nào.

### CORS (api)
- Allow-list = `WEB_ORIGIN` + `ADMIN_ORIGIN` + `FRONTEND_URL` + `ADMIN_FRONTEND_URL` (nếu có; lấy origin, bỏ `/` cuối, bỏ trùng). Methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`.
- **v12:** `credentials: true` (cookie phiên đi cùng request) với **origin cụ thể**, không bao giờ `*`. Cùng danh sách này là danh sách cho kiểm `Origin` chống CSRF trên POST/PUT/PATCH/DELETE `/api/*`. Header mới phải được thêm vào `allowedHeaders` nếu cần.
- Compose gán `ADMIN_ORIGIN=${ADMIN_ORIGIN:-http://localhost:${ADMIN_HOST_PORT:-3001}}` cho container api (đè `api.env`).

## Services & port (`docker/docker-compose.yml`)

| Service | Image/build | Port host | Volume | Phụ thuộc |
|---|---|---|---|---|
| `mongo` | `mongo:7` | 27017 | `mongo_data:/data/db` | — |
| `redis` | `redis:7` | 6379 | — | — |
| `minio` | `minio/minio` | 9000, 9001 | `minio_data:/data` | — |
| `minio-init` | `minio/mc` | — | — | minio healthy |
| `llm-router` | `decolua/9router:<pinned>` | 20128 | `router_data:/app/data` | — |
| `api` | `docker/Dockerfile.api` | 4000 | `../source/apps/agent-service/work_space:/workspace:rw` | mongo, redis healthy; minio-init done |
| `agent-service` | `docker/Dockerfile.agent` | — | `work_space:/workspace:ro`, `claude_config:/claude-config` | api, llm-router, redis |
| `web` | `docker/Dockerfile.web` | 3000 | — | api |
| `admin` | `docker/Dockerfile.admin` (image `abbott-ugc-admin:local`) | `${ADMIN_HOST_PORT:-3001}` → 3001 | — | api |
| `video` | `docker/Dockerfile.video` (Node 22 + ffmpeg; v10, T-924) | — (health `HEALTH_PORT` chỉ nội bộ) | — | redis healthy, minio-init done |

- Mọi service có `healthcheck` (api: `GET /health`).
- `llm-router` env: `DATA_DIR=/app/data PORT=20128 HOSTNAME=0.0.0.0 REQUIRE_API_KEY=true` + các secret ở infra.
- Lệnh chuẩn: `docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d --build`.

## Setup 9router lần đầu

1. Mở `http://localhost:20128/dashboard`, login bằng `ROUTER_INITIAL_PASSWORD`.
2. Kết nối provider LLM → (tuỳ chọn) tạo combo → tạo API key → điền `ROUTER_API_KEY` vào `env/api.env` + `env/agent.env`.
3. Kiểm tra: `curl -X POST http://localhost:20128/v1/messages -H "Authorization: Bearer $KEY" -H "anthropic-version: 2023-06-01" -H "content-type: application/json" -d '{"model":"<model>","max_tokens":32,"messages":[{"role":"user","content":"ping"}]}'`.
