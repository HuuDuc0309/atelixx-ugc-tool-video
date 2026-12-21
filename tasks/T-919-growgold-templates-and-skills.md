---
id: T-919
title: "Tích hợp 4 template Grow Gold (UGC, Retailer, Promo quà tặng, Promo voucher) + 3 skill + core-rules"
phase: P1
track: content
type: feature
status: in_progress
assignee: subagent (opus)
depends_on: [T-917, T-918]
contracts: [01-template, 09-agent-mcp-tools]
estimate: 8h
started: 2026-12-21
---

## Mục tiêu
Đưa nội dung gói `temp/resources/templates/TEMPLATES_DEMO_V7` vào work_space của agent, chạy được qua admin (cấu hình động) + Chạy thử (debug stub) + luồng khách.

## Quyết định đã chốt (người dùng)
1 project = 1 video = 1 lần gen (không nối clip); prompt gửi nguyên văn đầy đủ (prompt + negative gộp), định dạng `.md` (agent tự sinh mỗi session, file chuẩn chỉ là mẫu/ví dụ); âm thanh bỏ qua ở M1; không dừng duyệt kịch bản; ngày tự lấy; Promo thành **2 template** (quà tặng, voucher) và **khách tự tải ảnh quà**; model video cấu hình theo từng template trên admin; `core-rules.md` **thay thế** `rules/abbott-content.md`.

## Việc cần làm
1. **3 skill** → `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-{ugc,retailer,promo}/` (nguồn: `_build/atelixx-growgold-*` hoặc giải nén `.skill`; bỏ file build/`.DS_Store`). Điều chỉnh:
   - UGC: bỏ định dạng `mix`/ghép 2 clip → **một clip, một dạng sản phẩm** (`--format single|4pack` theo ảnh sản phẩm cố định của template; mặc định hộp lẻ `single`); sửa `SKILL.md`, `references/format.md`, `check_script`/`compose` cho phù hợp, và chuyển 2 prompt A/B thành **một** prompt chuẩn mẫu. Promo: giữ 2 nhánh nhưng mỗi nhánh một template.
   - Đường dẫn/lệnh trong SKILL.md khớp quy ước chạy của T-918 (script đọc file trong scratch của run; không ghi vào skill dir).
   - Các file `standard_prompt*.md` trở thành **mẫu/ví dụ** cho agent (agent viết prompt mới theo khung + kịch bản của session; phần `product_C`/scale lock lấy từ `assets/prompt_presets/*.json` — định rõ cách đưa vào prompt `.md` gửi đi: gộp văn bản khoá sản phẩm vào prompt, vì prompt gửi nguyên văn).
2. **Rule:** thay nội dung `work_space/rules/abbott-content.md` bằng nội dung tương đương `core-rules.md` (giữ tên file vì các template đang tham chiếu; người dùng đã đồng ý thay thế). Lưu ý file này người dùng đang sửa dở (chỉ khác khoảng trắng) — ghi đè là chủ ý.
3. **4 template** trong `work_space/templates/` (slug gợi ý: `ugc-me-va-be`, `retailer-tu-van-quay`, `promo-qua-tang`, `promo-voucher`; tên hiển thị tiếng Việt ngắn), mỗi cái có:
   - `template.json`: `fixedReferences` (ảnh sản phẩm + ảnh tay/tỉ lệ + ống hút… copy từ `01_tham-chieu`, kèm `role` tiếng Anh như bảng References trong prompt chuẩn), `imageSlots` cho ảnh khách tải (Retailer/Voucher: bối cảnh cửa hàng, nhân viên; UGC: mẹ, bé (tuỳ chọn); Quà tặng: ảnh quà + bé (tuỳ chọn)), `textFields` (tên shop, deal/ưu đãi, ghi chú… dùng `select` ở nơi hợp lý, vd use case mong muốn/loại ưu đãi/định dạng sản phẩm), `video` (model mặc định `tein:magi-2`, 9:16, 15s — Promo 12s, resolution 1080p; admin đổi được), `skills`, `rules`, `instructionsFile`, cover.
   - `instructions.md` điều phối đúng 3 bước: (1) đọc ngày + input, chạy skill để ra kịch bản (compose/check/phonetic/pace); (2) viết prompt `.md` theo khung chuẩn + gắn ánh xạ ảnh (Image 1..N đúng thứ tự `referenceImageIds`) và khoá sản phẩm; kiểm bằng script assemble; (3) gọi `generate_video` đúng 1 lần với prompt đầy đủ (prompt + "Negative prompt:") và danh sách ảnh theo thứ tự. Không hỏi lại khách; xử lý thiếu ảnh bằng mô tả chung như hướng dẫn skill.
4. **Chạy thử** từng template bằng màn Chạy thử (stub) với ảnh mẫu: agent chạy hết 3 bước, prompt ≤ giới hạn model, ảnh đúng thứ tự, 1 lần gọi `generate_video`. Ghi kết quả (độ dài prompt, số ảnh, số turn, thời gian) vào task. Không gen video thật trả tiền.

## Phạm vi
`source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-*/**`, `work_space/rules/abbott-content.md`, `work_space/templates/{ugc-me-va-be,retailer-tu-van-quay,promo-qua-tang,promo-voucher}/**` (mới), `tasks/`, tài liệu hướng dẫn admin ngắn nếu cần (`docs` hoặc ghi vào task). Không đụng template/skill cũ khác (`video-prompt-writing` do người dùng sửa dở; template cũ `test`, `test123`, `counter-promo`, `simple-showcase` giữ nguyên).

## Definition of Done
- [ ] 3 skill + rule mới nằm đúng chỗ; skill UGC là một clip.
- [ ] 4 template hợp lệ (`validate-workspace` hoặc `GET /api/admin/templates` không báo lỗi), hiển thị trong admin và màn khách.
- [ ] Chạy thử stub xong cho cả 4: kịch bản → prompt → `generate_video` một lần; log đính kèm trong task.
- [ ] Đức/anh Thiện duyệt nội dung (quy tắc claim/pháp lý là của họ).

## Ghi chú
- Một subagent một lúc; không commit (PM commit). Giữ LF. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart (PM làm).
