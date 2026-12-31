---
id: T-940
title: "Retailer V2: tinh giảm chỉ dẫn agent nạp, gom mọi luật về lời / giọng vào references/vo.md"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-938, T-939]
contracts: []
estimate: 3h
started: 2026-12-24
---

## Yêu cầu (người dùng chốt)
- Mọi luật về **lời và giọng** nằm ở một file: `references/vo.md` (người không rành code tự thêm được).
- Quy trình viết một chỗ (SKILL.md); `instructions.md` chỉ còn phần riêng của template.
- **Đổi phạm vi giữa chừng:** giữ nguyên chữ mọi luật **hình**; `core-rules.md`, `format.md` giữ tại chỗ, vẫn được đọc. Không thêm kiểm tra mới, không đổi chính sách sửa ERROR.
- Không sửa script, `.json`, `template.json`, skill nhạc nền.

## Phạm vi (chỉ markdown)
- Skill `atelixx-growgold-retailer-v2`: `references/vo.md` (mới), `SKILL.md`, `references/core-rules.md`, `references/format.md`, `assets/script_template.md`, `assets/rewrite_guide.md` (chỉ thêm ghi chú "không còn dùng").
- `templates/retailer-tu-van-quay-v2/instructions.md`, `docs/retailer-v2-variation/REVIEW-THIEN.md`.

## Definition of Done
- [x] `vo.md` chứa luật lời / giọng; nơi cũ chỉ còn dòng trỏ; không còn chỗ nào trỏ agent tới `rewrite_guide.md`.
- [x] Luật hình giữ nguyên chữ.
- [x] compose → check_script → vo_segments: 40/40 (10 seed × 2 tốc độ × có / không ưu đãi), 0 ERROR.
- [x] `pnpm validate:workspace`: chỉ còn 8 lỗi "video model is not available" (máy không có key); vitest script-runner / skill-flags / tool-policy 151 pass.
- [ ] Gen 1 video thật để xem agent chạy đúng.

## Số ký tự agent nạp
| File | Trước | Sau |
|---|---|---|
| instructions.md | 8461 | 2337 |
| SKILL.md | 14200 | 9923 |
| format.md | 6759 | 6228 |
| core-rules.md | 18374 | 9448 |
| vo.md | 0 | 5678 |
| **Cộng** | **47794** | **33614** (-30%) |
| Cả skill nhạc nền (không đổi, 25783) | 73577 | 59397 (-19%) |
| Thêm rewrite_guide.md khi ghi chú phức tạp | 80626 | 59397 (-26%) |

Mục tiêu cũ (SKILL 4-5k, vo 3,5-4,5k, instructions 1,5-2k) không đạt vì giữ nguyên luật hình và gom thêm luật claim / ưu đãi vào `vo.md`.

## Đối chiếu luật cũ → chỗ mới
"SP" = system prompt (`apps/agent-service/src/prompts.ts`) đã nói.

### Lời và giọng
| Luật cũ (nguồn) | Chỗ mới |
|---|---|
| Câu mềm / cứng theo role META; câu mềm giữ hàng, được bỏ, giữ cta; nhát không lời được thêm câu (SKILL 2b, core §1, guide §1) | vo §1 |
| Không có META (composer cũ) thì tự nhận câu claim | bỏ: `compose.py` hiện luôn in META |
| Phân loại ghi chú, không dán nguyên, không hỏi / không báo khách, không thêm chi tiết (instructions, SKILL 0, core §1) | vo §2, §4; SKILL Step 0 trỏ sang |
| Ưu tiên khi thiếu chỗ; header "Từ ghi chú khách"; [CẦN DUYỆT] | vo §2 |
| Thương hiệu chữ thường, "sữa" trước lần đầu, nhắc sớm (core §5, format) | vo §3 (in trên bao bì / super giữ "Abbott Grow Gold": core §5) |
| Tên shop, ưu đãi nguyên chữ, không đoán / không bịa, không [TÊN SHOP] | vo §3 |
| Đọc tên shop trên ảnh (core §2) | bỏ: mâu thuẫn (agent không thấy ảnh) |
| ≥ 2 claim khác nhau, mỗi claim một câu một nhát; nhóm claim; dinh dưỡng sớm (core §6) | vo §4 |
| Menu claim / add-on / ưu đãi và giới hạn của chúng; version phrase; Synergy 1 (core §6) | vo §4 |
| Claim registry only; xoay cách nói giữa các video | vo §5 (chưa được duyệt); compose + `recent.json` |
| Số được phép (20% đủ 3 ý, 292mg, 2 câu insight), được nói / chưa được nói (core §3) | vo §4; super `292mg/180ml` giữ ở core §3 |
| Bảng platform registry | bỏ: template chỉ dùng tiktok |
| Không nhất / so sánh hơn / tuổi; chỉ mua trong app; không né luật (core §3, §6) | vo §5 |
| Chữ số, ngày / thời hạn đủ (core §1, §8, SKILL, instructions) | vo §4 |
| Count trong VO được phép; "sale lớn" thay "ngày đôi" (core §4) | vo §4, §5 (luật đếm cho **hình** giữ ở core §4) |
| Mùa vụ được nhắc (core §2) | vo §5 |
| Tốc độ giọng, ngân sách câu / cả video, đếm âm tiết, thứ tự rút gọn, câu claim tách "…", không emoji (core §8, SKILL 2, format VO) | vo §6, §1 |
| Số cứng 3,5 / 4,0 / 2,8 / 3,2; cắt nhát theo câu (10 âm tiết = 3s) | bỏ: compose in `NGÂN SÁCH LỜI`, `check_script` kiểm (line too long / VO budget); agent không sửa được số nhát |
| Giọng điệu, xưng hô, mở và cta khác từ đầu, "pha sẵn", CTA "săn / hời" (guide §2, core §6) | vo §7 |
| Người nói luôn là `VO:` (format); core §11 cho phép `Mẹ:` | vo §1; bỏ câu cho phép (mâu thuẫn) |
| Ví dụ, xử lý khi checker báo (guide §3, §4) | vo §8 (2 ví dụ), §6; "tên shop", "sữa" đã có lỗi ERROR tự giải thích |
| Danh sách "shop / khách xác nhận", claim ngoài menu (core §10) | vo §4 |

### Quy trình và phần hình
| Luật cũ | Chỗ mới |
|---|---|
| Compose (tham số, `--recent`, `voice.json`, không chép META, không `--faceless`), check, tối đa 3 vòng, trả câu compose, ưu đãi chưa được nhắc | SKILL Step 2, 3 (chữ cũ) |
| vo_segments: gộp / giảm nghỉ, không đổi chữ | SKILL Step 4 |
| Viết prompt: cùng mốc giây / hành động, bỏ VO, hành vi im lặng, Audio, không phụ đề / super, cảnh bé không lốc, lệnh assemble, cách rút gọn (instructions Bước 3) | SKILL Step 5 (chuyển từ instructions) |
| Thứ tự ảnh, vai trò, ô trống, ảnh không nhìn thấy, chỉ nhân viên + một mẹ | instructions "Ảnh" (nguyên chữ) |
| Gọi giọng trước, video sau; prompt nguyên văn; id theo REFERENCE ORDER; gọi lại tối đa 3 lần | SKILL Step 5.4, 5.5 |
| Không hỏi khách; mỗi công cụ 1 lần; voice bất đồng bộ; voice lỗi vẫn gọi video; không truyền thời lượng; dừng không viết; không lộ thông tin; không có shell / chỉ ghi vào scratch | bỏ: SP (rule 4-7, 9, V2-V5) |
| Giọng do template chọn | bỏ: SP V2 |
| Không nạp skill khác; chỉ theo dòng "Giới hạn" | instructions "Skill" |
| Theo core-rules khi lệch với "Quy tắc" | SKILL "Read before writing" |
| Luật hình: core §4, §7, §8 (lens, talking, faces, jump cut, người, nhạc, bé, SFX), §9, format.md, SKILL Step 3 (tỉ lệ, chuẩn thương mại, người) | giữ nguyên chữ tại chỗ; skill nhạc nền + mẫu prompt đã đủ cho bước prompt |

## Mâu thuẫn đã sửa
1. core §2 đọc tên shop trên ảnh ↔ "không đoán tên từ ảnh".
2. core §6 "claim ngoài menu vẫn giữ, gắn [CẦN DUYỆT]" ↔ "nói đúng luật hoặc bỏ": nay không đưa vào lời.
3. [CẦN DUYỆT] "cuối kịch bản" (core §10) ↔ "ở header": chọn header.
4. core §11 cho nhãn `Mẹ:` ↔ "luôn là VO:".
5. "Điều kiện quà là vướng luật" ↔ ví dụ dùng "mua 2 lốc tặng 1 lốc": nêu rõ đó là khuyến mãi.
6. "Lỗi thì sửa cột VO" ↔ "không đổi chữ nào": rút câu mềm là ngoại lệ duy nhất.
7. SKILL "trả lời ngắn" ↔ SP "không viết gì thêm".
8. `script_template.md` "Mode A: note khách là VO" ↔ "không dán ghi chú".

## Ghi chú / rủi ro (chưa sửa)
- `prompts.ts` rule 6 chỉ cho gọi lại `generate_video` khi prompt quá dài; SKILL (như cũ) còn cho gọi lại khi id sai (tool cho phép `INVALID_PARAMS`).
- Skill nhạc nền: `references/core-rules.md`, `format_retailer.md` còn luật cũ (Mode A, phiên âm "gờ râu gôn") và SKILL của nó bảo đọc. Không sửa (dùng chung). Retailer chỉ yêu cầu đọc `rules.md` + mẫu.
- Câu mở ở 1.3x thường chỉ 2-3 giây (thử 79 seed: 6 seed có 4 giây) nên khó chứa "đến hết 27/12" từ ghi chú; 2 ví dụ trong `vo.md` chỉ qua checker khi câu mở dài 4 giây. Ưu đãi gõ ở ô riêng không bị ảnh hưởng (compose tự đặt).
- Ưu đãi khách gõ có từ cấm: "giữ nguyên chữ" và "từ cấm" đá nhau (có sẵn).
- `rewrite_guide.md` còn trong skill (không ai trỏ tới); xoá khi người dùng đồng ý.
- `check_script.py` còn thông báo nhắc `phonetic.py` (không bao giờ chạy vì map rỗng).

## Log
- 2026-12-24 (subagent, opus): làm xong theo phạm vi mới. Chưa commit.
