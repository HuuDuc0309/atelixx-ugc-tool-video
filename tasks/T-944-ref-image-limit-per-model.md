---
id: T-944
title: "Contract-change: số ảnh tham chiếu tối đa theo model video (bỏ trần cứng 10)"
phase: P2
track: backend+web
type: contract-change
status: review
assignee: subagent (sonnet)
depends_on: []
contracts: [00-glossary, 01-template, 05-rest-api-admin, 06-internal-api, 09-agent-mcp-tools, 10-video-provider, 11-env-and-compose]
estimate: 2h
started: 2026-12-25
---

## Lỗi
Admin báo "Tổng số ảnh tối đa (14) vượt giới hạn 10" với template dùng `higgsfield alibaba/happy-wan/reference-to-video` (catalog: tối đa 50). `MAX_REF_IMAGES = 10` trong core chặn cứng mọi model.

## Yêu cầu (đã chốt)
- Giới hạn hiệu lực = giới hạn của model trong catalog (`effectiveMaxRefImages`).
- Schema không biết model dùng 1 trần an toàn `REF_IMAGES_HARD_CEILING = 50` (bằng giới hạn lớn nhất trong catalog).
- Nơi biết model (template validate, admin, api submit, internal media job, adapter) kiểm theo model.
- Model giới hạn thấp hơn (Gemini 6, Wan 3 6, MAGI-2 10) giữ nguyên.

## Phạm vi
- `source/packages/core` (hằng, schema), `source/apps/api` (giới hạn multipart), `source/apps/admin` (validation + hiển thị giới hạn), comment `source/apps/web`.
- Test: core, providers, api, admin.
- Contracts 00/01/05/06/09/10/11 + README, `CONTRACT_VERSION` +1.
- Không sửa `template.json`, skill, instructions; không đổi số trong catalog.

## Definition of Done
- Template 14 ảnh + happy-wan hợp lệ; cùng template + magi-2 bị từ chối kèm số đúng.
- Admin hiển thị giới hạn theo model đang chọn.
- Internal/tool nhận > 10 id khi model cho phép; adapter happy-wan gửi đủ 14 ảnh (fetch giả).
- Typecheck + test pass các package đụng tới.

## Log
- 2026-12-25: `MAX_REF_IMAGES` → `REF_IMAGES_HARD_CEILING = 50`; `effectiveMaxRefImages` theo model; nâng giới hạn multipart api (12/24 → theo trần); admin kiểm + hiển thị theo model; CONTRACT_VERSION 16.
- Test pass: core 174, providers 139, api 516 (1 skip), admin 100, web 89, agent-service 315; typecheck api/admin/web/agent-service sạch.

## Ghi chú
- Happy Wan > 10 ảnh: chỉ theo tài liệu catalog, chưa gọi provider thật (test adapter dùng fetch giả).
- MAGI-2 720p: adapter chặn > 9 ảnh trong khi catalog ghi 10 (template 10 ảnh + 720p lưu được nhưng lỗi khi gen). Chưa sửa.
- Env `MAX_REF_IMAGES` (`@ugc/shared`, max 6) không code nào đọc; để nguyên.
- api giữ toàn bộ ảnh upload trong RAM; trần số file tăng làm tăng RAM tối đa mỗi request (tới ~500 MB).
