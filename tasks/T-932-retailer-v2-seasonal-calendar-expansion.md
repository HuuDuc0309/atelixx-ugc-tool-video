---
id: T-932
title: "Content: Retailer V2 — mở rộng lịch sự kiện theo mùa (hook/câu mùa vụ đa dạng, phủ mọi ngày 2026-2027)"
phase: P2
track: content
type: feature
status: review
assignee: subagent (sonnet)
depends_on: []
contracts: []
estimate: 3h
started: 2026-12-23
---

## Vấn đề
- `assets/seasonal_calendar.json` chỉ có 20 sự kiện / 27 câu; compose.py chỉ lấy câu mùa vụ ≤ 10 âm tiết (`syl` trong `pace.py`) nên chỉ **10 câu** dùng được.
- Trong 14 tháng tới có **133 ngày** không có câu mùa vụ nào dùng được, **15 ngày** (16/4 → 30/4/2027) không có sự kiện nào.
- "Sắm Tết" còn kéo sang 7 ngày sau Tết (sai ngữ cảnh).

## Việc làm
- Thêm câu ≤ 10 âm tiết cho 19 sự kiện cũ + "mua sắm giữa tháng"; thêm 19 sự kiện mới: Sát Tết, Mùng Tết, Đi học lại sau Tết, Học kỳ hai, Trời nồm ẩm, Nghỉ lễ cuối tháng tư, Trời nắng nóng, Mùa mưa, Ngày của Mẹ, Mùa thi cuối năm học, Trại hè / lớp hè, Ngày của Cha, Ngày Gia đình, Sắm đồ chuẩn bị năm học mới, Nghỉ lễ đầu tháng chín, Tuần đầu đi học, Trời se lạnh đầu đông, Mùa mua sắm cuối năm, Đầu năm mới dương lịch.
- Mỗi sự kiện ≥ 6 câu dùng được; luật nội dung: không chữ số, không giá/quà/khuyến mãi, không claim sức khoẻ, không "nhất/số 1", không tuổi bé, không thương hiệu, không nhắc Abbott tổ chức sự kiện, không tôn giáo/chính trị.
- Giữ nguyên toàn bộ câu cũ (chỉ xoá 1 câu trùng y hệt ở "Giao mùa xuân–hè"). Đổi `window_days` của `tet_am` từ `[30, 7]` thành `[30, -1]` (dừng "Sắm Tết" trước mùng một; mùng Tết và đi học lại có sự kiện riêng).
- Lịch Tết/Trung thu giữ bảng cũ; Ngày của Mẹ/Cha ghi ngày cụ thể 2026-2030 trong `lunar_by_year`; `window_days` số âm (`[-7, 21]`) cho "Đi học lại sau Tết".

## Phạm vi
- `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/assets/seasonal_calendar.json`
- `docs/retailer-v2-variation/parts/04-lich-su-kien-theo-mua.md` (MỚI, tài liệu cho anh Thiện)
- `tasks/T-932-retailer-v2-seasonal-calendar-expansion.md` (file này)
- KHÔNG sửa `season.py`, `compose.py`, `check_script.py`, `pools.json`, `facts.json`, SKILL.md, instructions.md, core-rules.md.

## Definition of Done
- [x] JSON hợp lệ, giữ thụt lề 2 dấu cách, LF, không dòng thừa; không trùng câu; không chữ số trong câu.
- [x] Mọi câu mới ≤ 10 âm tiết theo `pace.syl`; mỗi sự kiện ≥ 6 câu dùng được.
- [x] `season.py --date` mỗi 10 ngày từ 2026-12-23 đến 2028-03-01 (44 mốc): không lỗi, luôn có ≥ 1 sự kiện đang diễn ra; kiểm từng ngày trong 14 tháng: 0 ngày trống, 0 ngày không có câu dùng được.
- [x] Ngày 2026-12-23 vẫn ra các sự kiện cũ (Noel, Cuối học kỳ 1, Tết Dương lịch, Tất niên, Trời lạnh, Q4) + Tết Nguyên đán "sắp".
- [x] `compose.py` chạy được nhiều seed/ngày (2026-12-23, 2027-02-06, 2027-05-09, 2027-07-15, 2027-09-20, 2028-02-10), không lỗi.
- [x] Tài liệu cho anh Thiện: bảng trước/sau, bảng câu theo tháng (Mới/Cũ, ☐ Duyệt, Ý kiến), mục cần quyết định.
- [ ] Anh Thiện duyệt các câu mới và 9 điểm cần quyết định.

## Ghi chú
- Số đo (434 ngày từ 2026-12-23): sự kiện 20 → 39; câu 27 → 291; câu dùng được (≤ 10 âm tiết) 10 → 275; ngày không có sự kiện 15 → 0; ngày không có câu dùng được 133 → 0; trung bình câu để chọn mỗi ngày 1 → 32.
- Câu mùa vụ là slot tuỳ chọn (`optional_slots`); với video 15 giây compose thường bỏ slot này khi nén lời (40 seed ngày 2026-12-23 không seed nào dùng), với 20 giây thì có dùng. Muốn câu mùa vụ lên video 15 giây thường xuyên hơn cần chỉnh `pools.json`/`compose.py` (ngoài phạm vi T-932).
- 16 câu cũ dài hơn 10 âm tiết vẫn nằm trong file nhưng compose bỏ qua; chưa viết lại (hỏi anh Thiện).
- Câu cũ có "quà" ("Sắp Quốc tế Thiếu nhi, mẹ sắm quà cho con nè.") để nguyên, đề xuất bỏ (ghi trong tài liệu).
- Từ khoá `words` của sự kiện mới chọn cụ thể (tránh từ chung như "mưa") để `check_script.py` ít cảnh báo nhầm "ngoài mùa".

## Log
- 2026-12-23: đo trước/sau, viết câu mới, kiểm tra season.py/compose.py, tạo tài liệu và task. Chuyển `review`.
