---
id: T-950
title: "Retailer V2: ảnh từ template, nhiều ảnh sản phẩm trong PRODUCT LOCK"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
started: 2026-12-29
depends_on: []
contracts: [01-template.md, 09-agent-mcp-tools.md]
---

## Phạm vi
Trong `source/apps/agent-service/work_space/`:
- `.claude/skills/atelixx-growgold-retailer-v2/assets/reference_guide.md` và `templates/retailer-tu-van-quay-v2/instructions.md`.
- `.claude/skills/atelixx-growgold-nhac-nen/scripts/assemble_prompt_json.py` và test nhỏ cho script; sửa tối thiểu `assets/nhac-nen_retailer.md` để bỏ mâu thuẫn chỉ lấy một ảnh thiết kế. Chỉ chỉnh dòng về ảnh trong hai `SKILL.md` nếu cần.
- Không sửa template.json, preset, skill backup, contracts, API, env. Không tạo video, không commit.

## DoD
- [x] Agent sử dụng danh sách thực trong yêu cầu do backend lấy từ template và dự án. Không giữ danh sách ID hoặc số ảnh cố định trong guide. Chọn đủ ảnh lốc cùng vai trò, giữ vai trò ảnh khách cùng ô, quy tắc điều kiện mẹ/bé, ống hút và lối đi; đánh số lại liên tục.
- [x] PRODUCT LOCK: ảnh thiết kế đầu tiên theo thứ tự trong template làm chuẩn; các ảnh thiết kế cùng sản phẩm còn lại hỗ trợ đúng cùng một lốc. Không lẫn ảnh tỷ lệ, hộp uống, người hoặc bối cảnh. Tương thích preset cũ và 1 ảnh.
- [x] Test 1 và nhiều ảnh, số thay đổi, ID trùng, giới hạn và mẫu cũ. `python -X utf8 -I -B .../tests/test_assemble_prompt_json.py`: 4 tests passed.

## Log

- 2026-12-29 · Dùng danh sách ảnh runtime, hỗ trợ nhiều design refs primary/supplementary, giữ preset compact/full/JSON cũ; thêm test focused · `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-nhac-nen/scripts/assemble_prompt_json.py`, `instructions.md`, guides
