---
id: T-937
title: "Ẩn skill video-prompt-writing khỏi agent bằng cờ (giữ lại để A/B testing)"
phase: P2
track: backend
type: feature
status: review
assignee: subagent (sonnet)
depends_on: []
contracts: [09-agent-mcp-tools]
estimate: 2h
started: 2026-12-24
---

## Yêu cầu
1. `SYSTEM_PROMPT` và `extraSystemPrompt` không nhắc tới skill `video-prompt-writing` nữa.
2. Skill có cờ để agent **không nhìn thấy**; chưa xoá (A/B testing sau, bỏ cờ là dùng lại).

## Phạm vi
`source/apps/agent-service/src/**`, `work_space/config/agent.json`, `work_space/.claude/skills/video-prompt-writing/SKILL.md` (frontmatter), `work_space/templates/*/instructions.md` (chỉ xoá cụm trong ngoặc nhắc tên skill). Không đụng `template.json`, skill khác, admin UI, api, web.

## Cách làm
- Cờ: `disable-model-invocation: true` trong frontmatter `SKILL.md`. Không có cờ = bật. Đọc lỗi = coi là bật + log cảnh báo. Đọc ở mỗi lượt chạy (không cần restart).
- `src/skill-flags.ts`: tìm skill bị tắt. `src/sdk.ts`: loại khỏi `skills` truyền vào `query()` (kể cả template có liệt kê).
- `src/tool-policy.ts` (khi có skill bị tắt):
  - `Skill` gọi tên đó → từ chối.
  - `Read` vào thư mục skill (tương đối/tuyệt đối/symlink/hoa thường/khoảng trắng thừa) và vào `work_space/.versions/` (bản sao lưu cũ của Admin, còn nội dung skill) → từ chối.
  - `Glob`/`Grep` có gốc quét **chứa** hoặc nằm trong các thư mục trên → từ chối; agent phải truyền `path` hẹp hơn (một skill hoặc `templates/<slug>`).
  - `run_script` chạy script hoặc nhận đường dẫn vào skill đó → từ chối.
- Prompt: theo skill mà hướng dẫn template nêu tên; không nêu thì viết theo hướng dẫn template.

## Definition of Done
- [x] `SYSTEM_PROMPT`, `extraSystemPrompt`, `instructions.md` của 8 template không còn nhắc `video-prompt-writing`.
- [x] Bật cờ: skill không có trong danh sách của SDK; `Skill`/`Read`/`Grep`/`Glob` bị từ chối. Bỏ cờ: dùng lại được (test).
- [x] Kiểm chứng bằng CLI thật + model giả (bản copy `work_space` ngoài repo, test tạm đã xoá): tên/mô tả skill không có trong request đầu tiên, kể cả khi `skills` rỗng.
- [x] typecheck + test agent-service pass.
- [ ] Đức review.

## Cách A/B testing
1. Xoá dòng `disable-model-invocation: true` trong `work_space/.claude/skills/video-prompt-writing/SKILL.md` (sửa file hoặc qua Admin › Files; không cần restart).
2. Nhân bản 1 template (slug mới) làm bản B.
3. Ở bản B: thêm `"video-prompt-writing"` vào `skills` trong `template.json`.
4. Ở bản B: sửa `instructions.md` để **nêu tên** skill cần dùng và bỏ câu "không nạp skill khác" (agent chỉ theo skill mà hướng dẫn nêu; không còn luật mặc định).
5. Chạy thử cả A và B cùng input, cùng model; xem log (tool `Skill` đã nạp gì, master prompt, video).
6. Xong: thêm lại dòng cờ, tắt bản B.

Lưu ý: khi bỏ cờ, template không liệt kê skill vẫn không thấy nó trong danh sách, nhưng file đọc được bằng `Read`/`Grep` như mọi skill khác.

## Ghi chú / giới hạn
- Transcript các lượt chạy **trước đó** (`<CLAUDE_CONFIG_DIR>/projects`, agent được phép đọc) có thể còn nội dung skill. Muốn sạch hẳn: dọn thư mục này.
- Template nào liệt kê skill bị tắt: agent vẫn có thể thấy **tên** (không thấy nội dung) qua `get_project_context`. Hiện không template nào liệt kê.
- Nội dung skill được chép sang nơi khác (rules, template, skill khác) thì cờ không chặn.
- Đổi hành vi: khi còn skill bị tắt, `Glob`/`Grep` không truyền `path` (quét cả `work_space`) bị từ chối.
- Contract 09 (mục "Cổng PreToolUse") chưa ghi luật này; task này không sửa contract.
- Cần build lại image `agent-service`.

## Log
- 24/12/2026 (subagent): xong, `status: review`.
