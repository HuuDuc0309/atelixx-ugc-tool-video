---
id: T-929
title: "Content: mở rộng thư viện nội dung skill Retailer V2 (cảnh, góc máy, hook, proof, CTA, nhạc, cách xưng shop) để video đa dạng hơn"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: []
contracts: []
estimate: 6h
started: 2026-12-23
---

## Mục tiêu
`compose.py` ráp kịch bản bằng luật + ngẫu nhiên từ `assets/pools.json`, nên kho nhỏ thì video giống nhau (300 lần chạy: chỉ 53 câu lời đọc, 11 hook, 7 CTA, 3 bản nhạc; mỗi loại cảnh 2-3 lựa chọn; `cp_palm_20` chiếm 84% cảnh chỉ 20%). Mở rộng kho nhưng giữ đúng mood / giọng / luật cứng của kho cũ.

## Phạm vi
- Chỉ sửa nội dung: `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/assets/pools.json`.
- Tài liệu cho anh Thiện: `docs/retailer-v2-variation/parts/01-thu-vien-noi-dung.md`.
- KHÔNG sửa compose.py, check_script.py, facts.json, seasonal_calendar.json, SKILL.md, core-rules.md, template.

## Đã làm
- Cảnh: mỗi loại lên 7-8 lựa chọn (open 8, sell 8, pay 8, claim_point 7, point_pack 7, packshot 7, drink 8, cta 8); cảnh mới đều có bản không lộ mặt (`nf`), cờ `hero` cho claim_point / point_pack / packshot.
- Góc máy: mỗi cảnh (cả cảnh cũ, chỉ thêm vào cuối mảng `cams`) có 3-4 vị trí máy khác nhau; bản `nf` có 2.
- Lời: hook 11 → 40, proof 5 → 17, CTA 6 → 20, nhạc 3 → 11, `shop_fallback` 2 → 6. Thương hiệu theo dạng mới (`sữa grow gold` / `sữa Abbott grow gold`).
- Nguyên nhân `cp_palm_20` 84%: `place()` trong compose.py chỉ nhận "store" khi mô tả có chữ quầy / kệ / máy tính tiền / cửa hàng; mô tả `cp_palm_20` không có nên luôn được coi là "đổi địa điểm" và lọt bộ lọc chống jump cut. Sửa ở dữ liệu: thêm chữ "quầy" vào 5 mô tả cũ thiếu (cp_palm_20 thường + nf, sell_show nf, sell_bag nf, cta_handover nf); mọi cảnh mới có chữ "quầy".

## Definition of Done
- [x] Mỗi loại cảnh ≥ 6 cảnh; mỗi cảnh 3-4 vị trí máy; `nf` cho cảnh mới.
- [x] hook ≥ 30, proof ≥ 12, cta ≥ 15, music ≥ 8, shop_fallback ≥ 4.
- [x] Hàng cũ giữ nguyên chữ (trừ 5 chỗ thêm chữ "quầy", ghi trong tài liệu); hàng mới tách riêng (nối sau).
- [x] JSON hợp lệ, thụt lề 4, LF, giữ thứ tự khoá.
- [x] compose.py 300 seed × 6 cấu hình (15s, 15s không lộ mặt, 15s có ưu đãi, 15s có tên shop, 20s, 20s không lộ mặt): 0 crash, 0 "không vừa"; check_script: mọi ERROR còn lại chỉ do câu mùa vụ cũ "Cuối năm tăng ca…" trong `seasonal_calendar.json` (xem Ghi chú).
- [x] Không cảnh nào chiếm quá 20% trong cùng loại.
- [x] Tài liệu 01 cho anh Thiện (bảng từng nhóm, mục quyết định, ghi chú kỹ thuật).

## Ghi chú
- Việc của người sửa compose.py / PM: (1) `place()` nên mặc định "store" khi template là retailer (tránh lỗi tương tự với dữ liệu về sau); (2) câu mùa vụ `seasonal_calendar.json` "Cuối năm tăng ca, tan làm mẹ ghé shop." chứa chữ "tăng" nên `check_script.py` báo WARN → ERROR "claims need sign-off" (xuất hiện ở khoảng 1-6% kịch bản, có cả với kho cũ): đổi câu đó (vd "Cuối năm làm thêm giờ…") hoặc cho checker bỏ qua câu mùa vụ; (3) bản compose.py mới nhất đã cân bằng chọn cảnh hơn (cp_palm_20 còn 52% với kho cũ) nhưng `place()` vẫn dựa vào từ khoá trong mô tả; dữ liệu mới đều có từ khoá "quầy".
- Đề xuất chạm claim / pháp lý KHÔNG đưa vào kho: liệt kê trong tài liệu 01, mục "Đề xuất cần anh Thiện duyệt".

## Log
- 23/12/2026 (subagent): xong, `status: review`. Đo trước/sau và danh sách chi tiết xem tài liệu 01.
