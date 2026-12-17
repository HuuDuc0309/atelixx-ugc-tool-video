---
id: T-031
title: Adapter Gemini Omni
phase: P1
track: media
status: blocked
assignee: media-dev
depends_on: [T-030]
contracts: [10-video-provider]
estimate: 2h
started: 2026-12-17
completed: null
---

## Mục tiêu
Gọi `gemini-omni-1.1-flash-preview` reference-to-video: master prompt + ảnh tham chiếu → 1 video mp4.

## Nội dung
- Đọc tham khảo `Atelixx-UGC-Video-Tool/apps/worker/src/providers/vertex-agent-video.ts` + `vertex-agent-client.ts` (chỉ đọc, không copy nguyên khối).
- Gửi prompt + ảnh (mỗi ảnh có nhãn "Reference N: <slot label>" nếu template muốn — truyền qua prompt), `response_format` video (aspect, resolution 720p, duration), task `reference_to_video`; poll tới khi xong (timeout 15').
- Map lỗi → `ProviderError` (retryable đúng loại).
- `models()` khai báo giới hạn (3–10s, 9:16/16:9, 1–6 ảnh).
- Script thủ công `scripts/try-gemini.ts` gen 1 video với ảnh mẫu (tốn tiền — chỉ chạy khi cần).

## Phạm vi
`source/packages/providers/src/gemini.ts`, `source/packages/providers/scripts/try-gemini.ts`.

## Definition of Done
- [ ] Gen thành công 1 video thật (ghi lại thời gian + link trong Log).
- [x] `isConfigured()` false khi thiếu key → registry báo `configured:false`.
- [x] Unit test với HTTP mock.

## Ghi chú
Cần Đức cung cấp key / credential Vertex.
- **2026-12-17 PM probe key thật:** key Gemini hợp lệ (`GET /v1beta/models` 200) nhưng là **Free Tier**, cả 3 model omni (`gemini-omni-flash-preview`, `gemini-omni-1.1-flash`, `gemini-omni-1.2-flash`) đều trả `429 limit: 0 requests per day on Free Tier`. Ngoài ra id trong contract (`gemini-omni-1.1-flash-preview`) **không tồn tại** → xem **T-902** (contract-change chờ Đức duyệt).
- Cần Đức quyết: nâng tier / cấp Vertex / M1 chỉ dùng Higgsfield. Trong lúc chờ, adapter + unit test đã xong, DoD gen thật chưa đạt.
- **Blocked: chờ key — code + test xong, chỉ còn chạy try-script** (PM flip sang done sau khi user thêm key):
  `pnpm --filter @ugc/providers exec tsx scripts/try-gemini.ts --images ảnh1.jpg --out temp` (default 5s, 9:16; thêm `--duration/--aspect/--prompt` nếu cần; tốn 1 lần gen thật).
- Key chưa có trong `env/*.env` (không đọc file env) → chạy script phải export `GEMINI_API_KEY` hoặc `GOOGLE_APPLICATION_CREDENTIALS` + `VERTEX_PROJECT` + `VERTEX_LOCATION` trong shell.
- Hỗ trợ cả 2 chế độ auth: Gemini API (`x-goog-api-key`, `generativelanguage.googleapis.com/v1beta`) và Vertex service account (`Bearer` token qua google-auth-library, URL project-scoped `aiplatform.googleapis.com/v1beta1/projects/<p>/locations/<l>`); API key ưu tiên khi có cả hai.
- Endpoint: `POST /interactions` với `input` (text + ảnh base64 `mime_type`), `response_format` dạng **mảng** `[{"type":"video","aspect_ratio","resolution":"720p","duration":"5s"}]` (theo code cũ đã chạy production), `generation_config.video_config.task=reference_to_video`; Vertex thêm `background:true, store:true`. Poll `GET /interactions/{id}` tới `completed` (5s/lần, deadline 15'), video đọc từ `steps[].content` (inline base64) hoặc `output_video.uri` (GET có `alt=media`).
- Nhãn ảnh ("Reference N: …") không gửi riêng — master prompt của agent tự gọi tên ảnh theo thứ tự (giống Higgsfield).

## Log
- 2026-12-17 · media-dev · Adapter `src/gemini.ts` (auth 2 chế độ, poll, map lỗi, timeout 15', AbortSignal), cắm `adapters.ts`, script `scripts/try-gemini.ts`, 18 unit test HTTP-mock pass (65 test cả package). File: `source/packages/providers/{src/gemini.ts,src/gemini.test.ts,src/adapters.ts,scripts/try-gemini.ts}`.
