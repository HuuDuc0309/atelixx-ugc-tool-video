---
id: T-918
title: "Agent chạy được script Python của skill (Bash hạn chế, Python trong image agent-service)"
phase: P1
track: backend
type: contract-change
status: in_progress
assignee: subagent (opus)
depends_on: [T-917]
contracts: [09-agent-mcp-tools, 11-env-and-compose]
estimate: 6h
started: 2026-12-21
---

## Mục tiêu
Skill Grow Gold gọi script Python (`compose.py`, `check_script.py`, `pace.py`, `season.py`, `phonetic.py`, `assemble_prompt_json.py` — xem `temp/resources/templates/TEMPLATES_DEMO_V7/_build/atelixx-growgold-ugc/scripts/`). Agent hiện chỉ có `Skill/Read/Glob/Grep` + 2 MCP tool, `Bash/Write/Edit` bị chặn, image `agent-service` là Node không có Python. Quyết định (user): **cho agent chạy script Python** nhưng thật hạn chế.

## Yêu cầu
- `docker/Dockerfile.agent`: cài `python3` (đủ cho script stdlib — xác nhận các script chỉ dùng thư viện chuẩn; nếu cần gói khác thì liệt kê và cân nhắc).
- Quyền công cụ cho agent (Claude Agent SDK): chỉ cho chạy **`python3 -I <skill>/scripts/<tên>.py <args>`** nằm trong `/workspace/.claude/skills/*/scripts/` (allowlist cứng, kiểm bằng `canUseTool`/permission rules của SDK), **không** shell tuỳ ý, không pipe/redirect/`;`/`&&`/`$()`, không mạng, không truy cập `env` nhạy cảm (script chạy với env đã lọc: không truyền `ROUTER_API_KEY`, `MONGO_URL`, `REDIS_URL`… — kiểm tra cách SDK truyền env cho Bash).
- Script cần đọc file kịch bản agent vừa viết: cung cấp **thư mục scratch riêng cho mỗi run** (vd `/tmp/run-<runId>/`, tạo/xoá cùng vòng đời run) và cho agent `Write` **chỉ vào thư mục đó** (canUseTool kiểm đường dẫn sau `realpath`, chặn `..`/symlink); script được đọc scratch + skill dir. Workspace vẫn `ro`.
- Giới hạn tài nguyên: timeout mỗi lệnh (vd 20s), giới hạn kích thước output (cắt), giới hạn số lần gọi Bash mỗi run (vd 40).
- Debug console (T-913) hiển thị tool call/kết quả của Bash/Write bình thường — kiểm tra không vỡ.
- Run thật của khách và run debug dùng chung cấu hình quyền này (an toàn như nhau).
- Contract 09 (`allowedTools`/`disallowedTools`) + 11 (image agent có Python) + changelog. `agent-service` vẫn không có env GEMINI_*/HIGGSFIELD_*/MINIO_*/TEIN_*.

## Phạm vi
`docker/Dockerfile.agent`, `source/apps/agent-service/src/**` (+ test), `source/packages/core/src/**` (nếu thêm hằng/tên tool), `contracts/09`, `contracts/11`, `contracts/README.md`. Không đụng work_space.

## Definition of Done
- [ ] Test: lệnh hợp lệ chạy được; lệnh ngoài allowlist/ngoài skill dir/có metachar bị từ chối; Write ngoài scratch bị từ chối; path traversal/symlink bị chặn; timeout/giới hạn output hoạt động; env nhạy cảm không lọt vào tiến trình.
- [ ] Image agent build được (kiểm `docker build` nếu Docker phản hồi; không rebuild container đang chạy).
- [ ] Chạy thử một script mẫu thật (vd `phonetic.py`/`pace.py` từ bản skill demo copy sang thư mục tạm) qua tầng quyền trong test tích hợp.
- [ ] build + typecheck + test pass (agent-service, core).
- [ ] Đức duyệt contract-change (mở quyền Bash có kiểm soát — **bắt buộc xem xét bảo mật**).

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. LF line ending.
