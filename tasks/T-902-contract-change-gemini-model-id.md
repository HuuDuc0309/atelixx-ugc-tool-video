---
id: T-902
title: "Contract-change: sửa model id Gemini Omni + ghi chú quota"
phase: P1
track: core
type: contract-change
status: done
assignee: null
depends_on: [T-030]
contracts: [10-video-provider, 01-template, 11-env-and-compose]
estimate: 0.25h
started: null
completed: 2026-12-17
---

## Mục tiêu
Model id `gemini-omni-1.1-flash-preview` **không tồn tại** trên Gemini API — mọi chỗ đang tham chiếu id này sẽ 404. Sửa về id thật.

## Nội dung
- Bằng chứng (PM probe 2026-12-17, key thật):
  - `GET /v1beta/models` → 3 model omni: `gemini-omni-flash-preview`, `gemini-omni-1.1-flash`, `gemini-omni-1.2-flash`.
  - `POST /v1beta/interactions` với `gemini-omni-1.1-flash-preview` → 404 "Model not found. Did you mean 'gemini-omni-flash-preview'?"
- Đổi id chuẩn M1 → **`gemini-omni-1.1-flash`** (bản 1.1 ổn định, không phải `-preview`).
- Phạm vi sửa (sau khi duyệt):
  - `contracts/10-video-provider.md` (bảng adapter + ví dụ `VIDEO_PRICING`).
  - `source/packages/providers/src/gemini.ts` (`GEMINI_MODEL`) + `src/fake.ts` + test liên quan.
  - `source/apps/agent-service/work_space/templates/counter-promo/template.json` (`video.model`).
  - `env/*.env.example` (`VIDEO_PRICING` key) — `.env` thật PM tự sửa.
- **Ghi chú quota (không phải lỗi code):** key Gemini hiện tại là **Free Tier**, cả 3 model omni đều trả `429 Rate limit exceeded … limit: 0 requests per day on Free Tier`. Muốn gen video thật bằng Gemini phải: upgrade tier tại https://aistudio.google.com/rate-limit, **hoặc** cấp tài khoản Vertex AI (project + service account) và đổi adapter sang Vertex endpoint.
- Không tăng `CONTRACT_VERSION` (không đổi schema, chỉ đổi giá trị model id).

## Phạm vi
`contracts/10-video-provider.md`, `source/packages/providers/src/{gemini,fake}.ts` + test, `source/apps/agent-service/work_space/templates/counter-promo/template.json`, `env/*.env.example`.

## Definition of Done
- [x] Đổi id sang `gemini-omni-1.1-flash` (Đức: "cứ code cả luồng gemini đi, chưa test được do key thì để sau").
- [x] Contract 10 cập nhật + Changelog.
- [x] Code/test/template dùng id mới, test pass (providers 65, core 55, shared 28, api 84; validate-workspace 3 ok).
- [ ] Đức quyết hướng quota Gemini (upgrade tier / Vertex / chỉ dùng Higgsfield ở M1) — ghi vào Ghi chú. **(chờ Đức update key/tier; không chặn code)**

## Ghi chú
- Chặn: T-031 (adapter Gemini) DoD "gen thật" và T-050 (E2E) nếu Gemini là provider bắt buộc.
- Higgsfield đã validate được credential (200) — có thể là provider chính cho M1 nếu Gemini chưa có quota.

## Log
- 2026-12-17 · PM tạo từ probe key Gemini thật (404 model id + 429 quota).
- 2026-12-17 · PM: Đức yêu cầu code hết luồng Gemini trước, test sau → áp dụng đổi id trên toàn bộ code/test/template/contract/env example. Rebuild providers, chạy lại test toàn bộ: xanh.
