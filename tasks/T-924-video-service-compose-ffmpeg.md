---
id: T-924
title: "Service video mới: nhận job video.compose từ Redis, ghép VO vào video bằng ffmpeg (fitAudio, ducking nhạc), trả kết quả"
phase: P2
track: backend
type: feature
status: review
assignee: subagent
depends_on: [T-922]
contracts: [07-queue-jobs, 11-env-and-compose, 12-repo-layout, 14-voice-and-video-service]
estimate: 8h
started: 2026-12-22
---

## Mục tiêu
Dựng `apps/video-service` theo **contract 14 + "Thiết kế chung" trong T-922** (đọc kỹ; core/db/contracts đã đóng băng — không sửa, cần đổi thì ghi vào Ghi chú).

## Yêu cầu
1. **App** `source/apps/video-service` (Node 22, TS strict ESM, pnpm, scope `@ugc/video-service`; package.json, tsconfig, vitest như các app khác): worker BullMQ consume `video.compose`, validate bằng zod của core, đọc `videoKey` và `voiceKey` từ MinIO (dùng client `@ugc/shared`), ghi `outputKey`, publish kết quả vào queue `video.compose.result` (schema core). **Không** có khoá provider nào; chỉ Redis + MinIO + ffmpeg. Config env qua module config riêng (zod): Redis, MinIO, `FFMPEG_BIN`/`FFPROBE_BIN`, `COMPOSE_CONCURRENCY` (mặc định 2), `HEALTH_PORT` (mặc định 3002), `COMPOSE_TIMEOUT_MS`.
2. **Xử lý ffmpeg** (module riêng, hàm thuần dễ test, chạy `spawn` không shell):
   - `probe(file)` → thời lượng video/audio, có audio stream không.
   - **`fitAudio(voice, maxDurationSec)`** (module thay thế được): nếu VO ≤ video → giữ nguyên; nếu dài hơn → `silencedetect` (ngưỡng ~-35dB, tối thiểu ~0.15s), tính tổng cần cắt, **chia đều mức cắt cho mọi khoảng lặng** (mỗi khoảng giữ tối thiểu ~0.12s), cắt + nối lại; nếu vẫn dài hơn → `atempo` ≤ 1.1 rồi cắt cứng cuối. Trả `{ file, removedSec, gaps, tempoApplied, hardTrimmedSec }`.
   - `compose`: giữ video stream (`-c:v copy`), mix audio: nhạc/âm thanh gốc video hạ xuống `duckedVideoVolume` khi có VO (dùng `sidechaincompress` hoặc volume envelope theo khoảng VO — chọn cách ổn định), VO `voiceVolume`; video không có audio stream thì chỉ VO; output mp4 AAC, `-movflags +faststart`; độ dài output = độ dài video.
   - Tạo file tạm trong thư mục riêng cho mỗi job, **luôn dọn** (kể cả lỗi).
3. **Lỗi:** ffmpeg lỗi/timeout → result `failed` kèm mã (`COMPOSE_FAILED`) + message ngắn; **không** retry mù vô hạn (BullMQ attempts ≤ 2 cho lỗi tạm như tải MinIO); input hỏng (không phải mp4/mp3) → failed ngay. api sẽ fallback sang video gốc (T-927), nên service không cần tự fallback.
4. **Health**: HTTP nhỏ `GET /health` trên `HEALTH_PORT` (không publish ra host) kiểm Redis + ffmpeg có chạy được; graceful shutdown.
5. **Docker**: `docker/Dockerfile.video` (+ `.dockerignore`, multi-stage như các Dockerfile khác, cài `ffmpeg`), service `video` trong `docker/docker-compose.yml` (depends_on redis healthy + minio-init completed, healthcheck, `restart: unless-stopped`, `init: true`, env_file `../env/video.env` với `required: false` như admin), `env/video.env.example` (không secret thật). Thêm `COPY source/apps/video-service/package.json …` vào các Dockerfile khác nếu `--frozen-lockfile` cần (như T-909 làm cho admin); cập nhật `pnpm-lock.yaml` (`pnpm install --offline/--prefer-offline`, không đổi version dependency hiện có). `docker compose config` phải hợp lệ; được `docker build` thử với tag tạm (xoá sau) nếu Docker phản hồi trong 60s.
6. **Test** (vitest): `fitAudio` với âm thanh tổng hợp bằng ffmpeg `lavfi` (tiếng sine + khoảng lặng) — kịch bản: ngắn hơn, dài hơn cần cắt, dài hơn mức cắt tối đa (tempo + trim); compose với video mẫu `source/packages/providers/assets/sample.mp4` + VO tổng hợp (kiểm output có 1 video + 1 audio stream, độ dài đúng, VO nghe được = mức âm lượng phân đoạn VO cao hơn nhạc nền); xử lý input hỏng; dọn file tạm; schema job/result. Test cần ffmpeg: skip có điều kiện nếu máy không có (ghi rõ), và kiểm chứng trong image Docker nếu build được.

## Phạm vi
`source/apps/video-service/**`, `docker/Dockerfile.video*`, `docker/docker-compose.yml` (chỉ thêm service `video` + COPY trong Dockerfile khác), `env/video.env.example`, `pnpm-lock.yaml`/workspace nếu cần. Không sửa core/db/contracts/api/agent-service/admin/web.

## Definition of Done
- [x] Service nhận job → ghép → trả kết quả: `processComposeJob` + `createComposeHandler` test với MinIO giả (in-memory) và ffmpeg thật (sample.mp4 + VO/nhạc tổng hợp); `fitAudio` đủ 4 kịch bản (ngắn hơn / cắt khoảng lặng / +tempo / +cắt cứng) có test. **Chưa chạy với Redis thật** (máy không có Redis/Docker): phần dây BullMQ (`createComposeWorker`) chỉ kiểm bằng typecheck + boot thử (health 503 khi Redis tắt) — PM nên chạy 1 job thật sau `docker compose up -d --build video`.
- [~] Image: `docker/Dockerfile.video` viết xong, `docker compose config` hợp lệ (cả file, service `video` có healthcheck), `pnpm install --frozen-lockfile --offline` pass với lockfile mới. **Chưa `docker build` được** (Docker Desktop không chạy: "cannot find dockerDesktopLinuxEngine") và chưa kiểm ffmpeg 5.1 của Debian bookworm — máy chỉ có ffmpeg 9.0.2. Code chỉ dùng filter có từ ffmpeg ≤ 5.1 (silencedetect, atrim+concat, atempo, afade, volume eval=frame, amix normalize=0 (≥4.4), alimiter, apad).
- [x] build + typecheck + test pass (video-service: 5 file, 45 test, ffmpeg 9.0.2 cục bộ); lockfile chỉ thêm importer video-service.

## Ghi chú
- Song song với T-923/T-925/T-926 trên cùng cây: chỉ chạy test gói mình; typecheck lỗi ở file không phải của bạn thì chờ rồi chạy lại. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env` thật. KHÔNG `docker compose up/restart` container đang chạy (chỉ `config`/`build` tag tạm). Giữ LF. Không kill hàng loạt tiến trình (chỉ tiến trình bạn mở). Máy yếu: ffmpeg test dùng clip ngắn.

## Log
- 22/12/2026: dựng `source/apps/video-service` (@ugc/video-service). Cấu trúc: `config.ts` (zod, env trống = chưa đặt), `storage.ts` (MinIO → file/ file → MinIO; NoSuchKey = input hỏng, lỗi khác = tạm), `processor.ts` (validate → tải → probe → fitAudio → compose → probe output → upload → result; luôn dọn thư mục tạm), `worker.ts` (BullMQ `video.compose` → `video.compose.result`, jobId = generationId), `health.ts` (`GET /health`: Redis PING + ffmpeg/ffprobe chạy được + worker running; 200/503), `index.ts` (fail fast env + ffmpeg, graceful shutdown), `ffmpeg/{run,probe,silence,fit-audio,compose,errors}.ts`.
- **fitAudio** (module thay thế được qua kiểu `FitAudio`, processor nhận qua deps): ≤ max+0.05 s → giữ nguyên; `silencedetect` -35 dB / ≥0.15 s; cắt chia đều kiểu water-filling (mỗi khoảng giữ ≥0.12 s, khoảng ngắn cho hết mức có thể, phần còn lại các khoảng khác chia đều), cắt GIỮA khoảng lặng, `atrim`+`concat` ra wav; vẫn dài → `atempo` = đúng mức cần, trần 1.1; vẫn dài → cắt đuôi (fade-out 0.12 s). Trả `removedSec, gaps, tempoApplied?, hardTrimmedSec?`. Mức cắt lấy theo `min(fit.maxDurationSec, độ dài video ffprobe)`.
- **Ducking** = volume envelope (không dùng sidechaincompress): `silencedetect` trên VO đã fit (-38 dB) → các đoạn có tiếng, gộp nếu nghỉ < 0.6 s → biểu thức `volume` (`eval=frame`): `videoVolume` khi im, `duckedVideoVolume` khi VO nói, dốc xuống 0.25 s trước VO, dốc lên 0.5 s sau VO. VO nhân `voiceVolume`; `amix normalize=0` + `alimiter 0.97`; `apad` + `-t` = độ dài video; `-c:v copy`, AAC 160k 48 kHz stereo, `+faststart`. Video không có audio: chỉ VO.
- Lỗi: input hỏng / thiếu object / không có stream video|audio → result `failed` `COMPOSE_INPUT_INVALID`; ffmpeg lỗi / không chạy được → `COMPOSE_FAILED`; quá `COMPOSE_TIMEOUT_MS` (mặc định 180 s, ngân sách chung cho mọi lệnh ffmpeg của 1 job, SIGKILL) → `COMPOSE_TIMEOUT`. Lỗi tạm (MinIO tải/ghi) → throw để BullMQ thử lại (attempts 2); lần cuối thì trả `failed COMPOSE_FAILED`. Payload hỏng: có generationId+runId hợp lệ → result failed, không có → `UnrecoverableError` (không retry, không result). Service không tự fallback (api lo, T-927).
- Docker: `docker/Dockerfile.video` (+ `.dockerignore`; cài ffmpeg + ffprobe, kiểm `-version` lúc build), service `video` trong compose (depends_on redis healthy + minio-init completed, healthcheck Node fetch `/health`, `init: true`, `stop_grace_period: 60s`, tmpfs `/tmp` 512 MB, env_file `../env/video.env` required:false, không publish port), `env/video.env.example`; thêm `COPY source/apps/video-service/package.json` vào Dockerfile api/agent/web/admin.
- Ghi chú cho PM: (1) `env/video.env` phải tự tạo từ example và điền `MINIO_ACCESS_KEY/SECRET_KEY` (như api.env), không có thì service thoát ngay vì thiếu key; (2) `@ugc/shared` (index) kéo theo `@ugc/db`/mongodb khi import → image video nặng hơn cần thiết; nếu muốn gọn, tách subpath `@ugc/shared/storage` (ngoài phạm vi, contract 12); (3) `-filter_complex_script` bị bỏ ở ffmpeg 9 nên đồ thị filter đi inline.
