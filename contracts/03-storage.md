# 03 — Storage (MinIO)

- Bucket duy nhất: `media` (env `MINIO_BUCKET`), tạo bởi service `minio-init`.
- **api** đọc/ghi MinIO; v10: **video-service** cũng đọc/ghi (chỉ qua key trong job `video.compose`: đọc video gốc + mp3 VO, ghi `composed.mp4`; credential riêng ở `env/video.env`). agent-service và web **không** truy cập trực tiếp.
- Client: `@ugc/shared/storage` — `putObject(key, buffer, mime)`, `getObject(key)`, `statObject(key)`, `presignGet(key, ttlSec=3600)`, `getRange(key, start, end)`.

## Key convention

| Loại | Key |
|---|---|
| Ảnh tham chiếu khách upload | `projects/<projectId>/inputs/<imageId>.<ext>` |
| Video output | `projects/<projectId>/generations/<generationId>/video.mp4` |
| Giọng đọc (v10) | `projects/<projectId>/voice/<audioId>.mp3` (`voiceClipKey` trong core) |
| Video đã ghép giọng (v10) | `projects/<projectId>/generations/<generationId>/composed.mp4` (`composedVideoKey` trong core; ghi bởi video-service) |

- `<ext>` theo mime: `jpg` | `png` | `webp`.
- Không lưu file template/cover trong MinIO (nằm ở `work_space/`).

## Phục vụ file cho web

- Video: `GET /api/projects/:id/video` — api stream từ MinIO, hỗ trợ header `Range` (206) để `<video>` tua được; hoặc trả `302` tới presigned URL (chọn 1, mặc định: stream).
- Ảnh tham chiếu: `GET /api/projects/:id/images/:imageId` — stream.
- Cover template: `GET /api/templates/:slug/cover` — đọc từ `work_space`.
- Preview template (v4): `GET /api/templates/:slug/preview` — đọc từ `work_space`, hỗ trợ `Range` (206).

## Ảnh gửi cho model video

- api tải từ MinIO → (nếu adapter yêu cầu) resize cạnh dài ≤ 2048px, convert JPEG → gửi provider. Không sửa file gốc trong MinIO.

## Video đã ghép giọng (v10)

- Khi `generation.compose.status = 'succeeded'`: `generation.output.key` = `composed.mp4` (khách và `GET /api/projects/:id/video` phục vụ file này), `generation.rawOutput.key` = `video.mp4` (video gốc không VO; chỉ admin xem qua `GET /api/admin/debug/runs/:runId/video?raw=1`). Fallback (không ghép được): `output` giữ nguyên video gốc.
