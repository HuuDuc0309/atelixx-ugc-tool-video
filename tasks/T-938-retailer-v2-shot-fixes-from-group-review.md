---
id: T-938
title: "Retailer V2: sửa nội dung cảnh theo comment của nhóm sau khi xem video thật"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-929, T-931]
contracts: []
estimate: 6h
started: 2026-12-24
---

## Bối cảnh (PM xem khung hình video thật)
- Nhân viên giơ bàn tay dựng đứng như ra hiệu "dừng": do mốc kích thước "đặt phẳng bàn tay cạnh lốc" (30/61 cảnh + câu trong prompt mẫu).
- Khách đưa tiền mặt (`pay_cash`). Cảnh mở đầu nhân viên đi từ kệ ra, lốc tự hiện trên quầy (`open_shelf`).
- Đưa lốc trần cho khách, không túi. Bé ngồi một mình ở ghế đá.

## Yêu cầu đã chốt với người dùng
1. Tay: thay "đặt phẳng" bằng 11 kiểu tay, sửa ngay trong từng cảnh, rải đều. Không thêm câu cấm trong prompt / luật.
2. Thanh toán: chỉ máy tính tiền + in bill. Tả cái có trong tay (bill, túi), không viết câu phủ định.
3. Không phụ thuộc bố cục quầy: chỉ nhắc mặt quầy và người; đổi tên góc máy; mỗi cảnh ≥3 góc; luật chống jump cut vẫn chạy.
4. Túi bóng trong suốt: cho lốc vào túi sau khi tính tiền rồi đưa mẹ.
5. Cảnh bé: đa dạng vận động, khoảng 70-80% có mẹ / bạn; bé mẫu giáo khoảng 4-5 tuổi; bé uống bằng ống hút; không có lốc.
6. Tính tiền sau tư vấn (mọi khung).
7. Sửa câu có sẵn về tay trong prompt mẫu và core-rules / format (không thêm câu mới).

Ngoài phạm vi: "bé đi cùng mẹ mua hàng trong tiệm" (đợt sau), ảnh mẹ / bé cố định (người dùng tự làm), `template.json`, VO / claim, facts, lịch mùa vụ, skill / template khác.

## Phạm vi (file đã sửa)
- `atelixx-growgold-retailer-v2/`: `assets/pools.json`, `assets/selection.json`, `assets/rewrite_guide.md` (ví dụ META), `assets/examples/script_retailer_khong-lo-mat_v1.md`, `references/core-rules.md`, `references/format.md`, `scripts/check_script.py`.
- `atelixx-growgold-nhac-nen/`: `assets/nhac-nen_retailer.md`, `references/format_retailer.md` (chỉ Retailer dùng).
- Tài liệu: `docs/retailer-v2-variation/parts/05-sua-theo-comment-nhom.md`, đầu `REVIEW-THIEN.md`.

## Definition of Done
- [x] Mục 1-7 đã áp dụng.
- [x] 450 seed 15s + 150 seed 20s (mặc định, `--faceless`, `--shop`, `--deal`, shop + deal): 0 crash, 0 "không vừa", 0 ERROR của `check_script.py`, `vo_segments.py` chạy được.
- [x] Quét `pools.json` + prompt mẫu: 0 từ cũ (kệ, lối đi, đầu trái / phải, tiền mặt, QR, thẻ, túi giấy, đặt phẳng, flat beside...).
- [x] Prompt mẫu qua `assemble_prompt_json.py --silent --final`: 0 ERROR, 14.524 / 15.000 ký tự.
- [x] 3 kịch bản mẫu trong tài liệu duyệt.
- [x] Sau PM review: 600 seed, 0% video có túi mà không có nhát cho vào túi; 0% video để lốc đứng trần sau khi đã vào túi.
- [x] Sau PM review: 10 cảnh bé đều dừng hoạt động rồi mới uống.
- [ ] Anh Thiện duyệt cảnh.
- [ ] Gen video thật để xác nhận hết tay "dừng" và đúng tỉ lệ lốc.

## Ghi chú / việc còn mở
- File dùng chung, KHÔNG sửa: `atelixx-growgold-nhac-nen/references/core-rules.md` còn "a hand flat beside it" (dòng 49, 74); UGC và Promo cùng đọc.
- `check_script.py`: thêm góc "chếch", "thấp ngang mặt quầy", "nhìn xuống mặt quầy" vào regex ANGLE; đổi thông báo. `compose.py` không đổi.
- Bỏ từ "hai" trong mô tả tay (checker cấm khi video lốc 4): viết "mỗi tay", "tay trái lẫn tay phải".
- Prompt mẫu dài thêm khoảng 240 ký tự, còn dư khoảng 470 so với giới hạn 15.000.

## PM review (vòng 1)
- Lỗi: túi tự hiện (lốc đứng trên quầy, nhát sau đã trong túi; PM đo 89/125 video 15s = 71%). Sửa: cả 6 cảnh `pay` kết thúc bằng việc cho lốc vào túi (tối đa 2 thao tác); `pay` luôn đứng ngay trước `cta`.
- Lỗi: cảnh bé phi lý (vừa đá bóng vừa uống). Sửa: cả 10 cảnh viết theo "vừa làm xong, dừng lại uống", người đi cùng một việc nhỏ.
- Không xử lý: nhát 1 giây (lỗi có từ trước, PM xử lý riêng).

## Log
- 2026-12-24: soạn bản mới ở thư mục tạm, kiểm xong mới thay file thật (`os.replace` từng file). Chưa commit.
- 2026-12-24: sửa 2 lỗi PM review (`pools.json`, prompt mẫu, `format.md`, `format_retailer.md`, cảnh mẫu, tài liệu 05).

## Bổ sung 2026-12-24 (theo yêu cầu người dùng)
- Bỏ động tác lau quầy/lau kính (nhìn không hay): xoá cảnh `open_wipe` (và trọng số trong `selection.json`), bỏ động tác lau khỏi `open_lift`, bỏ gợi ý "wipes the counter top" trong `format.md` và `nhac-nen/format_retailer.md`. Kiểm 60 seed: 0 lỗi.
