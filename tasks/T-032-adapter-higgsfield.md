---
id: T-032
title: Adapter Higgsfield Wan 3
phase: P1
track: media
status: done
assignee: media-dev
depends_on: [T-030]
contracts: [10-video-provider]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Model video thứ 2 để so sánh với Omni trên cùng template.

## Nội dung
- Tham khảo `Atelixx-UGC-Video-Tool/apps/worker/src/providers/higgsfield-video.ts` (upload ảnh lấy URL, `image_urls`, prompt có nhãn ảnh theo thứ tự, giới hạn 20k ký tự, poll `queued → in_progress → done`).
- `models()`: Wan 3 reference-to-video, 2–30s, 9:16/16:9, 1–6 ảnh.
- Map lỗi → `ProviderError`.
- Script `scripts/try-higgsfield.ts`.

## Phạm vi
`source/packages/providers/src/higgsfield.ts`, `source/packages/providers/scripts/try-higgsfield.ts`.

## Definition of Done
- [x] Gen thành công 1 video thật (Log).
- [x] Unit test với HTTP mock.

## Ghi chú
Không chặn đường găng — nếu thiếu key, để `blocked` và E2E chạy với Omni.
- **Blocked: chờ key — code + test xong, chỉ còn chạy try-script** (PM flip sang done sau khi user thêm key):
  `pnpm --filter @ugc/providers exec tsx scripts/try-higgsfield.ts --images ảnh1.jpg --out temp` (default 8s, 9:16; tốn 1 lần gen thật).
- **Quyết định ảnh tham chiếu (cho api/T-016):** Higgsfield cần URL công khai (`image_urls`), MinIO private. Adapter **tự upload** ảnh đã chuẩn hoá (JPEG ≤2048px từ `prepareReferenceImages`) lên storage của Higgsfield qua `POST /files/generate-upload-url` (auth header v1 `hf-api-key`/`hf-secret`) rồi `PUT` đúng `upload_headers` provider trả về. **Interface `VideoProvider` không đổi**: T-016 truyền bytes ảnh từ MinIO y như Gemini, **không cần presign** gì thêm, MinIO vẫn private.
- Model id xác nhận từ repo cũ: `alibaba/wan-3.0/reference-to-video`. Endpoint submit: `POST https://api.higgsfield.ai/<model-id>` (body: `prompt, duration, resolution:"720p", aspect_ratio, generate_audio:false, image_urls[]`), poll `GET /requests/<id>/status` (`queued|in_progress|completed|failed|nsfw`). Prompt > 20 000 ký tự → reject sớm (Wan cắt im lặng).
- Wan không nhận caption từng ảnh → agent/template đặt các dòng "Image 1: …" ở đầu master prompt, đúng thứ tự `image_urls`.
- Key: `HIGGSFIELD_API_KEY` + `HIGGSFIELD_SECRET` (hoặc gộp `KEY_ID:KEY_SECRET` vào một biến). Chưa có key → `isConfigured()` false.

## Log
- 2026-12-17 · PM · **Gen thật OK**: `try-higgsfield.ts` với 1 ảnh cover, prompt 5s/9:16 → job `01a282cb-834c-7cfd-a923-da8738ffa282`, **173.2s**, output `720x1280` 5s MP4 4.5MB (`temp/hf-out/higgsfield-1797490876301.mp4`, ffprobe verified). Credential `HIGGSFIELD_API_KEY`/`HIGGSFIELD_SECRET` trong `env/api.env` dùng được. → Task done.
- 2026-12-17 · media-dev · Adapter `src/higgsfield.ts` (upload ảnh → submit → poll → tải mp4, map lỗi, timeout 15', AbortSignal), cắm `adapters.ts`, script `scripts/try-higgsfield.ts`, 15 unit test HTTP-mock pass (65 test cả package). File: `source/packages/providers/{src/higgsfield.ts,src/higgsfield.test.ts,src/adapters.ts,scripts/try-higgsfield.ts}`.
