---
id: T-945
title: "Retailer V2: gộp ưu đãi vào câu ghi chú (đặt sau claim), mở khoá câu mở; gộp 2 claim thành 1 câu"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-943]
contracts: []
estimate: 3h
started: 2026-12-25
---

## Vấn đề (từ debug run 081dc4d5)
- Khách có ưu đãi + ghi chú: câu mở buộc chứa ưu đãi (chỉ 7 câu, H1–H6 bị loại) → 100 kịch bản chỉ ra 6 câu mở, 1 câu chiếm 45%.
- Ưu đãi bị nói 2 lần (câu mở và câu ghi chú).
- 2 claim là 2 câu rời, nghe như liệt kê.

## Người dùng đã chốt (25/12)
1. Có `--note-line` và `--deal`: ưu đãi nằm trong câu ghi chú, không nằm ở câu mở.
2. Câu ghi chú đặt **sau khối claim**, trước câu chốt. Câu mở được chọn tự do, kể cả H1–H6.
3. Gộp 2 claim thành 1 câu dài hơn bằng từ nối, thay vì bỏ 1 claim.
4. VO nhắm gần trần: 15s ở 1.3x (khoảng 67–80) nhắm ~74–80, tính chung theo khoảng (chỉnh được trong json). Không vượt trần; không đạt thì giữ bản dài nhất trong khoảng. Câu ghi chú viết sát trên, không cắt chữ câu có sẵn.
5. Từ nối giữa các câu như video mẫu ("Chưa kể…", "Mà…", "Vậy nên…", "Sẵn đang có…"): danh sách sửa được trong `pools.json`, chia theo vị trí; 2–3 từ nối mỗi video, không đặt ở câu mở, không đổi nghĩa; chỉ đứng trước / sau câu claim, không chen vào trong.
6. (Đè lên mục 1–2) Ưu đãi **không bao giờ** ở câu mở. Có ghi chú: ưu đãi trong câu ghi chú. Không ghi chú: ưu đãi là một câu riêng (`pools.json > deal_lines`) sau khối claim, trước câu chốt. Câu mở luôn tự do.
7. VO giữ đủ ưu đãi và ghi chú: ưu đãi đúng nguyên chữ, ngày / số của ghi chú còn nguyên; `check_script.py` ERROR khi VO thiếu ưu đãi; khi rút gọn thì bỏ phần phụ trước, không bỏ / nói lược ưu đãi và ghi chú.
8. Trần lên 85 âm tiết cho 15s ở 1.3x (`types.json` retailer `max_rate` 4.36); sàn giữ; mức nhắm lên theo (~76–85). Hiệu chỉnh ước lượng giọng của `vo_segments.py` theo số đo thật (81 âm tiết / 14,8s ở 1.3x), cập nhật test `script-meta.test.ts` và số trong `vo.md`.

## Phạm vi
- `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/`: `scripts/{compose,check_script,vo_segments,lines,pace}.py`, `assets/{pools,types}.json`, `references/vo.md`, `SKILL.md`.
- Thêm theo mục 8: `source/apps/agent-service/src/script-meta.test.ts`.
- Không sửa: skill khác, `template.json`, `facts.json` (lời claim giữ nguyên chữ), code ứng dụng, `contracts/`.

## Definition of Done
- [x] Đúng đầu vào debug (deal + claim citrat_20 + note-line + aisle, 1.3x): 100 seed không lỗi, câu mở đa dạng, có H1–H6, ưu đãi chỉ nói trong câu ghi chú.
- [x] `check_script.py` bắt được: câu ghi chú thiếu ưu đãi; còn chỗ trống.
- [x] Gộp claim: mỗi câu ≤ 40 âm tiết (dài hơn thì giữ 2 câu); từ nối nằm trong `pools.json` để sửa được.
- [x] 150 seed không nhập gì và 20s vẫn chạy như trước, tổng âm tiết trong khoảng.
- [x] `vo_segments.py` và dòng META (agent-service đọc) vẫn đúng.
- [x] Ưu đãi không nằm ở câu mở trong mọi lượt; không ghi chú thì có câu `deal` riêng trước câu chốt; VO thiếu ưu đãi = ERROR.
- [x] Trần 85 (15s, 1.3x): `vo_segments.py` không từ chối bản ở trần, vẫn chặn bản quá dài; test `script-meta` pass.
- [x] Phân bố âm tiết dồn về phần trên của khoảng (đo trước / sau, cùng seed), không bản nào vượt trần; `check_script.py` WARN (không ERROR) khi dưới mức nhắm.
- [x] Từ nối nằm trong `pools.json`, ≤ 3 mỗi video, không ở câu mở, lời claim giữ nguyên chữ, âm tiết được tính vào ngân sách; `vo.md` có luật ngắn.

## Cần duyệt sau
- Lời mới, chờ anh Thiện: `claim_join` ("lại thêm", "chưa kể"), `links` (từ nối), `deal_lines` (6 câu ưu đãi) trong `pools.json`.
- Câu chốt voucher đã duyệt C5 ("Sẵn đang có voucher {DEAL}…") và các câu mở có {DEAL} không còn được chọn (ưu đãi chỉ nói một chỗ).
- Không dùng "Nhất là": chữ "nhất" nằm trong `flag_always` của facts, check sẽ đòi `[CẦN DUYỆT]`.

## Log (25/12)
- `compose.py`: câu ghi chú chuyển xuống sau khối claim; ưu đãi nằm trong câu ghi chú hoặc câu `deal` riêng; gộp 2 claim; nhắm 76–85; tự đặt từ nối.
- `check_script.py`: ERROR khi VO / câu ghi chú thiếu ưu đãi; đếm câu gộp là 2 claim; WARN khi dưới mức nhắm.
- Trần: `max_rate` 4.36; `NATURAL_RATE` 4.2 (đo 81 âm tiết / 14,76s ở 1.3x); `vo_segments` chặn từ 89 âm tiết (15s, 1.3x).
- `vo.md`, `SKILL.md` cập nhật; test `script-meta` 16/16 pass. `script-meta.ts` không đổi, không cần build lại agent-service (skill là file mount).
- Số đo 100 seed đầu vào debug (trước → sau): câu mở khác nhau 6 → 26; câu mở nhiều nhất 45% → 23%; H1–H6 0% → 53%; VO khi câu ghi chú viết ở mức thấp nhất 67–74 → 75–81; sát trên 78–84.
- Chưa kiểm: giọng thật ở trần 85 âm tiết (ước 15,4–15,6s, mixer phải tua thêm ~4%); chưa gen video / voice.

- 25/12 (PM): sửa `references/core-rules.md` cho khớp: 2 claim được gộp thành 1 câu; VO đọc liền, câu không cần vừa từng nhát.

- 25/12 (PM): bỏ phiên âm trong `vo_segments.py` (DHA, D3, K2, 3A gửi nguyên chữ; DHA không còn bị cảnh báo chữ hoa).
