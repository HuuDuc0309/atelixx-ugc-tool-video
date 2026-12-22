---
id: T-926
title: "Nội dung V2 (giọng đọc ngoài): skill v1.2 + skill nhạc nền + 4 template V2 — không đụng bản cũ"
phase: P2
track: content
type: feature
status: in_progress
assignee: subagent
depends_on: [T-922]
contracts: [01-template, 09-agent-mcp-tools, 14-voice-and-video-service]
estimate: 8h
started: 2026-12-22
---

## Mục tiêu
Tích hợp gói mới `temp/resources/templates/Temp v1.2.zip` (đã giải nén ở `temp/resources/templates/Temp v1.2/`) thành các template **V2**, **không sửa/ghi đè** skill, rule, template cũ (`atelixx-growgold-ugc|retailer|promo`, `rules/abbott-content.md`, `ugc-me-va-be`, `retailer-tu-van-quay`, `promo-qua-tang`, `promo-voucher`, `simple-showcase`, `video-prompt-writing`, các template của người dùng). Theo **contract 14 + "Thiết kế chung" trong T-922** (core đã đóng băng; template có trường `voice`).

## Bối cảnh gói v1.2
Có 3 skill kịch bản (ugc, retailer, promo) + skill mới **`atelixx-growgold-nhac-nen`** (prompt **chỉ nhạc nền, không ai mở miệng**, giữ nguyên mốc giây của kịch bản để VO ghép ngoài), nhiều prompt mẫu (kể cả "faceless", 20s), script (`to_music_only.py`, `assemble_prompt_json.py --silent`, `compose.py`, `check_script.py`…). Luồng V2: **skill kịch bản → bảng kịch bản có cột VO → skill nhạc nền → prompt không thoại → `generate_voice` (VO) + `generate_video` → service video ghép VO**.

## Việc cần làm
1. **Skill mới đặt tên khác để không đè bản cũ:** copy từ `_build/` vào `source/apps/agent-service/work_space/.claude/skills/` thành `atelixx-growgold-ugc-v2`, `atelixx-growgold-retailer-v2`, `atelixx-growgold-promo-v2`, `atelixx-growgold-nhac-nen` (sửa `name` trong frontmatter cho khớp tên thư mục). Điều chỉnh giống T-919: chạy script bằng `run_script`/`write_scratch` (không Bash/Write; script đọc/ghi trong thư mục scratch; không ghi vào thư mục skill), ngày từ dòng `Hôm nay`, bỏ nhắc giới hạn 4000 ký tự, prompt gửi đi là **một chuỗi** (prompt + khoá sản phẩm `PRODUCT LOCK` + dòng `Negative prompt:`) như đã làm ở skill v1 (`assemble_prompt_json.py --final`; xem skill v1 làm mẫu — nếu `--silent` và `--final` cần kết hợp thì thêm tuỳ chọn tương ứng, không phá chế độ cũ). Kiểm tra các script chạy được trong sandbox thật (`createScriptSandbox` của agent-service) với dữ liệu mẫu.
2. **4 template V2** trong `work_space/templates/` (slug gợi ý: `ugc-me-va-be-v2`, `retailer-tu-van-quay-v2`, `promo-qua-tang-v2`, `promo-voucher-v2`; tên hiển thị tiếng Việt thêm tiền tố loại + "V2", ví dụ "UGC V2 · Mẹ và bé (giọng đọc)"): cấu trúc như 4 template v1 (xem để làm mẫu: `fixedReferences`, `imageSlots` khách tải, `textFields`/`select`, model mặc định `tein:magi-2`, 9:16, 1080p, 15s — Promo 12s; **âm thanh model vẫn bật**), thêm `voice` (provider `elevenlabs`, `voiceId` **để trống/placeholder hợp lệ** cho admin chọn sau — nếu schema bắt buộc `voiceId` thì đặt giá trị giữ chỗ rõ ràng và ghi chú để PM/admin chọn giọng thật; đừng bịa voice id thật), `skills` gồm skill kịch bản v2 + `atelixx-growgold-nhac-nen`, `rules: ["abbott-content.md"]` (giữ rule hiện tại, **không** sửa), `instructionsFile`. Ảnh cố định/cover/ảnh mẫu copy từ nguồn (đặt tên theo quy ước `ref-<key>.<ext>`, nén hợp lý ≤ vài MB, không copy font/ảnh dư). Nếu gói có biến thể 20s: **bỏ qua ở task này** (ghi vào Ghi chú như việc sau).
3. **`instructions.md` V2** (mỗi template): 4 bước — (1) kịch bản bằng skill v2 (có cột VO, `--date`, input khách); (2) lời VO: tách thành `segments` (mỗi câu một segment, `pauseAfterSec` theo nhịp kịch bản), số/brand viết theo cách đọc (`phonetic.py`); (3) prompt không thoại bằng skill nhạc nền (kiểm `--check`/`--silent` OK, giữ đúng mốc giây của kịch bản); (4) gọi `generate_voice` rồi `generate_video` **đúng mỗi tool 1 lần**, prompt = nguyên văn chuỗi cuối, `referenceImageIds` đúng thứ tự (như v1). Sau khi cả hai tool đã nhận thì dừng, không viết thêm. Nêu rõ: nếu `generate_voice` trả lỗi, **vẫn gọi `generate_video`** (hệ thống sẽ giao video không VO).
4. **Không đụng** rule/skill/template cũ. Tạo file hướng dẫn ngắn cho người dùng: `work_space/templates/README-v2.md`? — **không** (templates/ chỉ chứa thư mục template); thay vào đó ghi hướng dẫn cấu hình vào mục Log của task (admin cần chọn giọng cho 4 template V2).
5. **Kiểm chứng:** validate 4 template qua `TemplateSchema` + `validateTemplateAgainstModels` (đã build core; có thể dùng script node tạm ngoài repo như T-919), kiểm file tồn tại, frontmatter skill; chạy `run_script` thật cho chuỗi script của từng skill (compose → check → phonetic → to_music_only/assemble --silent) với dữ liệu mẫu. Không chạy agent/LLM/provider thật (PM sẽ chạy thử bằng màn Chạy thử sau khi T-927 xong).

## Phạm vi
`source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-{ugc,retailer,promo}-v2/**`, `.../atelixx-growgold-nhac-nen/**`, `source/apps/agent-service/work_space/templates/{ugc-me-va-be-v2,retailer-tu-van-quay-v2,promo-qua-tang-v2,promo-voucher-v2}/**`, `tasks/T-926*.md`. KHÔNG sửa `work_space/rules/**`, skill/template cũ, core/db/contracts/apps/*.

## Definition of Done
- [ ] 4 skill mới + 4 template V2 hợp lệ; bản cũ không đổi (kiểm bằng `git status`/diff).
- [ ] `instructions.md` V2 đủ 4 bước, đúng thứ tự tool, đúng fallback.
- [ ] Script của skill chạy được qua sandbox thật cho cả 4.
- [ ] Ghi Log: danh sách template V2, hướng dẫn admin chọn giọng, các điểm cần anh Thiện duyệt (nội dung/claim).

## Ghi chú
- Song song với T-923/T-924/T-925. Không commit; không đụng `CLAUDE.md`, `.gitignore`, `temp/` (chỉ đọc). Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Giữ LF cho file mới. Không kill hàng loạt tiến trình. Nội dung pháp lý/claim chép đúng nguồn, giữ [CẦN DUYỆT].
