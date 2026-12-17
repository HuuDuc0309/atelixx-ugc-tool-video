---
id: T-010
title: work_space mẫu + template #1
phase: P1
track: content
status: todo
assignee: null
depends_on: [T-002]
contracts: [01-template]
estimate: 1.5h
started: null
completed: null
---

## Mục tiêu
Có bộ cấu hình agent hợp lệ để test end-to-end; anh Thiện sẽ thay nội dung thật sau.

## Nội dung
- `work_space/config/agent.json` (`defaultModel` = model/combo trên 9router, `maxTurns: 20`).
- `work_space/templates/counter-promo/`:
  - `template.json` hợp lệ theo `TemplateSchema`: textFields `storeName` (required), `deal`; imageSlots `product` (1–3), `character` (1–2), `store` (0–2); video `gemini` / `gemini-omni-1.1-flash-preview` / 8s / 9:16.
  - `instructions.md`: hướng dẫn viết master prompt (tiếng Anh cho model video), dựa trên `Atelixx-UGC-Video-Tool/docs/master_prompts_txt/F_tao_video_omni.txt` (thứ tự ảnh tham chiếu, gọi sản phẩm là "the product", không viết chữ/brand lên hình, cấu trúc shot…).
  - `cover.jpg` placeholder.
- `work_space/.claude/skills/video-prompt-writing/SKILL.md`: kỹ năng chung viết prompt reference-to-video.
- `work_space/rules/abbott-content.md`: rule nội dung Abbott (không nói công dụng thay thế sữa mẹ, không hiển thị trẻ dưới 24 tháng…) — **để TODO cho anh Thiện xác nhận**.
- Template thứ 2 nhỏ (`simple-showcase`, model higgsfield) để test đa model.
- Script `validate-workspace.ts` dùng `TemplateSchema` kiểm tra mọi template.

## Phạm vi
`source/apps/agent-service/work_space/**` (trừ `.versions/`), `source/apps/agent-service/scripts/validate-workspace.ts`.

## Definition of Done
- [ ] 2 template pass `TemplateSchema`.
- [ ] Skill + rule + instructions có nội dung đủ để agent viết được prompt.
- [ ] Đánh dấu rõ chỗ cần anh Thiện điền/duyệt (`<!-- TODO(Thiện) -->`).

## Ghi chú

## Log
