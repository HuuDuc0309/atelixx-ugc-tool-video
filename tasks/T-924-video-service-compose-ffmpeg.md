---
id: T-924
title: "Service video mới: nhận job video.compose từ Redis, ghép VO vào video bằng ffmpeg (fitAudio, ducking nhạc), trả kết quả"
phase: P2
track: backend
type: feature
status: in_progress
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
- [ ] Service nhận job → ghép → trả kết quả (test với Redis/MinIO giả hoặc thật nếu có); `fitAudio` đúng như mô tả có test.
- [ ] Image build được; `docker compose config` hợp lệ; healthcheck có.
- [ ] build + typecheck + test pass (video-service; các gói khác không vỡ do lockfile).

## Ghi chú
- Song song với T-923/T-925/T-926 trên cùng cây: chỉ chạy test gói mình; typecheck lỗi ở file không phải của bạn thì chờ rồi chạy lại. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env` thật. KHÔNG `docker compose up/restart` container đang chạy (chỉ `config`/`build` tag tạm). Giữ LF. Không kill hàng loạt tiến trình (chỉ tiến trình bạn mở). Máy yếu: ffmpeg test dùng clip ngắn.
