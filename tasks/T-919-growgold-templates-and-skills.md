---
id: T-919
title: "Tích hợp 4 template Grow Gold (UGC, Retailer, Promo quà tặng, Promo voucher) + 3 skill + core-rules"
phase: P1
track: content
type: feature
status: review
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
- [x] 3 skill + rule mới nằm đúng chỗ; skill UGC là một clip (một dạng sản phẩm, mặc định `single`).
- [x] 4 template hợp lệ: `TemplateSchema` + `validateTemplateAgainstModels` (catalog `@ugc/providers`, tein/magi-2) + file (cover, ảnh cố định, instructions, skill, rule) + `validateSubmission` mẫu — không lỗi (script tạm ngoài repo, xem Log). _(`validate-workspace.ts` hiện báo `video model tein/magi-2 is not available` vì danh sách model cứng chỉ có Gemini + Wan 3 — lỗi cũ, cả `simple-showcase` cũng báo; sửa script ngoài phạm vi task này. Hiển thị trong màn admin/khách: PM xác nhận sau khi rebuild.)_
- [ ] Chạy thử stub xong cho cả 4: kịch bản → prompt → `generate_video` một lần; log đính kèm trong task. **PM chạy bằng màn Chạy thử** (không gọi LLM trong task này); kết quả điền vào mục "Kết quả Chạy thử" bên dưới.
- [ ] Đức/anh Thiện duyệt nội dung (quy tắc claim/pháp lý là của họ).

## Ghi chú
- Một subagent một lúc; không commit (PM commit). Giữ LF. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart (PM làm).

## Thiết kế đã làm (T-919)
**4 template** (`video`: tein / magi-2, 9:16, 1080p; UGC + Retailer 15s, Promo 12s; skill + rule `abbott-content.md`; mỗi cái có `cover.jpg` 720x1280 và `instructions.md` 3 bước):

| Template | Ảnh cố định (`ref-<key>.jpg`) | Ô ảnh khách | Ô chữ |
|---|---|---|---|
| `ugc-me-va-be` "Mẹ và bé kể chuyện" (order 0) | `product_single` (hộp lẻ), `hand_single` (tay cầm hộp), `straw` (ống hút) | `mother` 0–1, `child` 0–1 | `usecase` (select: đi học / đi chơi / vận động / uống ở nhà; value = danh sách id shot cho `--must`), `focus` (select: canxi / chiều cao / trí não; value = id claim cho `--claim`) |
| `retailer-tu-van-quay` "Tư vấn tại quầy" (order 1) | `product_pack` (lốc 4), `hand_pack` (tay cầm lốc) | `store` 1, `staff` 1, `mother` 0–1, `child` 0–1 | `shopName`, `deal`, `focus` (select) |
| `promo-qua-tang` "Quà tặng cho bé" (order 3) | `product_pack`, `hand_pack` | `gift` 1, `child` 0–1 | `giftName` (bắt buộc), `giftType` (select bắt buộc: tặng kèm khi mua / cơ hội nhận trên live), `condition`, `shopName` |
| `promo-voucher` "Voucher tại cửa hàng" (order 4) | `product_pack`, `hand_pack` | `store` 1, `staff` 1, `mother` 0–1 | `amount` (mức giảm, để trống = "voucher ưu đãi" không nêu số), `shopName` |

Ảnh mẫu cho Chạy thử (slot bắt buộc): `store.jpg`, `staff.jpg` (Retailer, Voucher — quầy + nhân viên Baby Mark từ nguồn), `gift.jpg` (Quà tặng — balo hươu). Slot tuỳ chọn không có ảnh mẫu. Số ảnh tối đa mỗi template: UGC 5, Retailer 6, Quà tặng 4, Voucher 5 (≤ 10 của magi-2). Giới hạn prompt magi-2 = 15 000 ký tự.

**Thứ tự ảnh (= `referenceImageIds` = "Image N")**: UGC: product_single, hand_single, straw, mẹ?, bé? · Retailer/Voucher: store, staff, product_pack, hand_pack, mẹ? (Retailer thêm bé?) · Quà tặng: gift, product_pack, hand_pack, bé?. Agent **không nhìn thấy ảnh khách** nên prompt mẫu chỉ viết "exactly as in Image N", không tả quà/biển hiệu/đồng phục (đã bỏ chi tiết riêng Baby Mark / balo hươu khỏi prompt mẫu).

**Skill (3 thư mục `atelixx-growgold-{ugc,retailer,promo}`)** — nguồn `_build/atelixx-growgold-*`; bỏ `.DS_Store`, `analyze_reference_video.sh`, `gen_pools.py` (promo), `assets/master_prompt.md`, các `.skill`/`standard_prompt*.json`:
- UGC thành **một clip, một dạng sản phẩm**: bỏ `mix` khỏi `compose.py`/`check_script.py`/`facts.json`/`format.md`/`SKILL.md`; `pools.json` mặc định `single`, mỗi shot gắn `format` (`single|4pack|any`), thêm shot hộp lẻ (hook, packshot, CTA) và shot lốc cho `--format 4pack`; 2 prompt A/B → **một** `assets/standard_prompt.md` (15s, 5 nhát, 1 hộp, ống hút chỉ khi bé uống); 2 ví dụ script mix → `assets/examples/script_ugc_ngay-cua-be_single_v1.md` (check_script OK).
- `SKILL.md` ×3 viết lại: mục "Running inside the Atelixx tool" (không có shell → `run_script` `{script:"<skill>/scripts/x.py", args:[...]}` + `write_scratch` `script.md` / `prompt.md`; arg tự do không chứa `/` `\`; không hỏi khách, mặc định theo ô khách điền; `--date` lấy từ dòng `Hôm nay`), 5 bước kịch bản → prompt → hand-off, không còn giới hạn 4000.
- `core-rules.md` (3 skill) thêm "Tool note"; `rules/abbott-content.md` = nội dung `core-rules.md` (giữ nguyên các mục [CẦN DUYỆT]; thêm 1 dòng chú thích HTML).
- `standard_prompt*.md` (UGC, Retailer, Promo quà tặng, Promo voucher) = **mẫu** với bảng References theo id thật + vai trò (giữ chữ "design only"/"size reference" vì script bám vào đó); khối "(see product_C)" → "(see the PRODUCT LOCK below)".
- **`assemble_prompt_json.py --final`** (mới, giữ nguyên chế độ JSON cũ): ghép **một chuỗi** = PROMPT + khối `PRODUCT LOCK` render từ `assets/prompt_presets/*.json` (`--lock compact` mặc định ≈ 3,3–3,5k ký tự; `full` ≈ 4,8k) + dòng `Negative prompt: <NEGATIVE PROMPT>, <addendum_product_C>`; in chuỗi cuối giữa `BEGIN/END FINAL PROMPT` + dòng `REFERENCE ORDER`; kiểm độ dài theo `--limit`, bảng ảnh phải là Image 1..K liên tiếp, không trùng id, mỗi ảnh được nhắc trong prompt, "Beat N (a–bs)" cũng được kiểm timeline/scale; `--product single|4pack` (tên ngắn, khỏi truyền đường dẫn skill); từ chối ghi vào thư mục skill, `--final-out` chỉ nhận tên file trần.
- Độ dài chuỗi cuối của prompt mẫu (limit 15 000): UGC 10 405 · Retailer 12 110 · Quà tặng 9 938 · Voucher 10 667 ký tự.

## Điểm cần PM / anh Thiện / Đức biết
- **`config/agent.json` `extraSystemPrompt`** vẫn bảo agent "follow `video-prompt-writing`" (và skill đó còn giới hạn 4000). `instructions.md` của 4 template ghi rõ dùng skill Grow Gold thay thế, nhưng system prompt thắng template → nên sửa câu đó (vd "trừ khi hướng dẫn template chỉ định skill khác") hoặc quan sát lượt Chạy thử. Cũng `maxTurns: 20` khá sát (≈ 10–14 lượt khi mọi thứ suôn sẻ: Skill, Read, compose, ghi script, phonetic, check, ghi prompt, assemble, generate_video + vòng sửa) — cân nhắc 30.
- Nội dung claim/pháp lý (core-rules §3 "Client override", menu claim, `[CẦN DUYỆT]`) chép nguyên văn từ nguồn, **chưa có người duyệt**. Câu hook "chiều cao, trí não" trong prompt mẫu Retailer/UGC bị `check_script` cảnh báo "claim not found in the menus" (như bản gốc, "góc khách duyệt").
- `validate-workspace.ts` cần cập nhật danh sách model (thêm `tein/magi-2`, Happy Wan) — ngoài phạm vi.
- `focus`/`usecase` là select với `value` là id kỹ thuật (id claim / id shot) → admin sửa label được, đừng sửa value.
- Compose UGC `single` qua 20 seed: 18 qua `check_script` ngay lần đầu (2 seed thiếu cặp claim — agent sửa trong vòng lặp); `4pack` 14/14 sau khi bỏ chữ "hai" trong 1 shot mới.
- Skill Python cần `python3` trong image agent (T-918, đã có); script chỉ dùng stdlib.

## Cách chạy thử (PM)
1. Rebuild/restart theo quy trình (T-917/T-918 chưa rebuild nếu chưa làm) để api đọc template mới và agent-service có `run_script`.
2. Admin → Chạy thử → chọn từng template, bật **stub**, để trống ảnh (slot bắt buộc tự dùng ảnh mẫu `store/staff/gift`), điền ô chữ (vd Quà tặng: `giftName` "balo hươu", `giftType` "Cơ hội nhận trên live"; Voucher: để trống `amount`; UGC/Retailer: chọn `focus`).
3. Kiểm trong log debug: tool `run_script` (compose → phonetic → check → assemble `--final`) chạy `exit 0`; `generate_video` gọi **một** lần, `prompt` ≤ 15 000 ký tự và kết thúc bằng dòng `Negative prompt: ...`, `referenceImageIds` đúng thứ tự (xem bảng trên); ghi số turn/thời gian vào mục dưới.

## Kết quả Chạy thử (PM điền)
| Template | Độ dài prompt | Số ảnh | Số turn | Thời gian | Ghi chú |
|---|---|---|---|---|---|
| ugc-me-va-be | | | | | |
| retailer-tu-van-quay | | | | | |
| promo-qua-tang | | | | | |
| promo-voucher | | | | | |

## Log
- 2026-12-21 · subagent (opus): làm xong phần nội dung; chưa chạy debug stack (PM). Kiểm chứng: (1) script Node tạm (ngoài repo) với `@ugc/core` + catalog `@ugc/providers`: 4 template `TemplateSchema` + `validateTemplateAgainstModels` + file tồn tại + `validateSubmission` OK, 3 SKILL.md frontmatter hợp lệ (description ≤ 1024, không còn `: `); (2) module thật `createScriptSandbox` (agent-service `src/script-sandbox.ts`, Python 3.11 Windows) chạy trọn chuỗi `season.py` → `compose.py` → `write_scratch` → `phonetic.py --file` → `check_script.py` → `write_scratch prompt.md` → `assemble_prompt_json.py --final` cho cả 4 template: mọi lệnh exit 0, `check_script` OK, `assemble` OK, `--out` ra ngoài scratch bị từ chối; (3) `assemble --final` trên prompt mẫu: 10 405 / 12 110 / 9 938 / 10 667 ký tự. Không đụng `CLAUDE.md`, `.gitignore`, `video-prompt-writing`, `simple-showcase`, `temp/`; không commit.

