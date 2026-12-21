---
id: T-918
title: "Agent chạy được script Python của skill (Bash hạn chế, Python trong image agent-service)"
phase: P1
track: backend
type: contract-change
status: review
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
- [x] Test: lệnh hợp lệ chạy được; lệnh ngoài allowlist/ngoài skill dir/có metachar bị từ chối; Write ngoài scratch bị từ chối; path traversal/symlink bị chặn; timeout/giới hạn output hoạt động; env nhạy cảm không lọt vào tiến trình. (`script-runner.test.ts`, `scratch.test.ts`, `tool-policy.test.ts`, `sdk.test.ts`, `mcp-tools.test.ts`, `worker.test.ts`; test symlink tự bỏ qua trên Windows không có quyền symlink — đã chạy lại trên Linux, xem Log)
- [x] Image agent build được (`docker build` OK, tag tạm `t918-test` đã xoá; không rebuild container đang chạy).
- [x] Chạy thử script mẫu thật (6 script skill `atelixx-growgold-ugc` copy sang thư mục tạm) qua tầng quyền: `script-runner.skills.test.ts` (Windows) + kiểm Linux trong image.
- [x] build + typecheck + test pass (agent-service, core).
- [ ] Đức duyệt contract-change (**quyết định thiết kế khác đặc tả: không mở `Bash`, dùng 2 MCP tool — xem Ghi chú**; bắt buộc xem xét bảo mật).

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. LF line ending.
- **Quyết định thiết kế (khác đặc tả, cần Đức duyệt):** không bật `Bash`/`Write` built-in + `canUseTool`. Lý do: Bash đi qua shell (parse chuỗi/metachar là chỗ dễ bị lách), thừa hưởng toàn bộ env của CLI, có tham số thoát (`dangerouslyDisableSandbox`, `run_in_background`); với `permissionMode: 'dontAsk'` + `allowedTools` thì `canUseTool` không được gọi (SDK tự cảnh báo, khuyên dùng hook `PreToolUse`). Thay bằng 2 MCP tool in-process `run_script` (argv array, `spawn` không shell) + `write_scratch`, cộng cổng `PreToolUse` deny-by-default. `Bash/Write/Edit/WebFetch/WebSearch` vẫn `disallowedTools`. Hệ quả cho T-919: nội dung skill nói "chạy `python3 scripts/x.py ...`" vẫn dùng được (system prompt luật 9 ánh xạ sang `run_script`), nhưng nên ghi rõ tên tool trong skill; text tự do đi nguyên văn qua argv (không cần quote).
- Chi tiết kỹ thuật + allowlist + giới hạn: `contracts/09-agent-mcp-tools.md` §"run_script"/"write_scratch"; file mới: `src/{fs-guard,scratch,script-runner,script-sandbox,tool-policy}.ts` (+ test); sửa `sdk.ts` (hook, `strictMcpConfig`, lọc env CLI, chỉ `generate_video` chặn retry), `mcp-tools.ts`, `worker.ts` (tạo/xoá scratch mỗi run), `config.ts`, `index.ts` (dọn scratch mồ côi), `prompts.ts`, core `constants.ts`/`tools.ts`.
- Ngoài phạm vi, cần PM/Đức: (1) `docker/docker-compose.yml` thêm `init: true` cho `agent-service` (tiến trình con bị kill khi timeout thành zombie vì PID 1 là node không reap) và nên `tmpfs: /tmp`; (2) `SDK_NOTES.md` ghi thêm hook/`strictMcpConfig`; (3) T-919 chỉnh nội dung skill; (4) admin M1 chưa auth — `.py` không upload được qua admin API (đuôi cho phép: json/md/jpg/png/webp/mp4/webm) nên script chỉ vào work_space bằng cách copy thẳng file; nếu sau này cho upload `.py` thì phải review lại.
- Rủi ro còn lại: mạng không bị chặn ở mức OS (script chạy được socket nếu script có mã đó); chưa giới hạn `RLIMIT_NPROC` (chống fork bomb nhờ timeout + kill process group); ghi vào skills dir qua đối số vị trí không có cờ ghi (vd `md` của `assemble_prompt_json.py` không `--out` ghi cạnh file nguồn) chỉ được chặn bởi mount `ro`; CLI vẫn giữ `ANTHROPIC_AUTH_TOKEN` trong env (Read `/proc` bị cổng chặn, không còn tool shell nào); đường dẫn tuyệt đối của scratch lộ cho model (không lộ cho khách).

## Log
- 2026-12-21 · subagent (opus): làm xong. core build + typecheck + test: core 93/93; agent-service 230/230. Smoke với CLI thật (server Anthropic giả): `Bash`/`Write` biến mất khỏi danh sách tool của model, `Read` ngoài work_space/scratch bị hook deny (`PreToolUse:Read hook error`), `Read` work_space OK, `write_scratch` + `run_script` chạy đúng, `demo/scripts/x.py; id` bị từ chối, `strictMcpConfig` vẫn kết nối server `app`. Image: `python3` 3.11.2, kiểm Linux (user `node`): 35/35 — env script chỉ `HOME LANG LC_ALL PATH TMPDIR TZ`, TZ ra giờ ICT, 6 script thật chạy được, timeout 4 s kill cả process group, output 30 MB cắt còn 4 KB trong 63 ms, `RLIMIT_AS` (MemoryError) + `RLIMIT_FSIZE` hoạt động, symlink scratch → /etc/passwd bị chặn, `write_scratch` qua symlink bị chặn.
