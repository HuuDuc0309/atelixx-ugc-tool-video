# script_promo_voucher-baby-mark_v1.md

- Dạng: Promo · nhánh B voucher tại cửa hàng · oneshot 12s
- Mode: B · tự dựng từ tham chiếu thật (compose.py --deal "ưu đãi" --shop "Baby Mark" --seed 2)
- Tham chiếu: có lốc → lốc 4 · cửa hàng Baby Mark Luxury + nhân viên cầm sản phẩm (`B_voucher/`)
- Sản phẩm: Abbott Grow Gold Hương Vani 180ml · lốc 4
- Nền tảng: tiktok · Tỉ lệ: 9:16 · Thời lượng: 12s, một cú máy liền, 4 beat
- Ngày viết: 2026-12-21
- Voucher: nói chung "voucher ưu đãi", không nêu số tiền (theo brief: mỗi người dùng có voucher riêng) · không vẽ thẻ voucher: voucher chỉ nói trong VO, chữ thêm ở bước dựng
- Claim (2): Canxi Citrat dễ hấp thu (Canxi) + Cholin, Taurin hỗ trợ phát triển não bộ (trí não) · CTA lưu voucher, giỏ hàng
- Nhân vật: nhân viên nữ theo ảnh `nhan-vien_baby-mark` · mẹ khách trước quầy (không thoại) · giọng VO của shop ngoài khung
- Nhạc: commercial nhí nhảnh 118 BPM: ukulele, glockenspiel, clap (gen trong prompt) · Look: commercial sáng, quầy Baby Mark, oneshot gimbal mượt
- Nhịp: mỗi beat ≤ 3,5 âm tiết/giây, beat cuối chừa 0,5 giây

| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |
|---|---|---|---|---|---|---|---|
| 0–3 | 1 (oneshot) | MS | gimbal tiến từ cửa vào quầy | Oneshot mở: gimbal đi từ cửa vào quầy cửa hàng; nhân viên sau quầy nâng lốc 4 trên lòng bàn tay ngang ngực, mặt trước hướng camera, cười chào | lốc trên lòng bàn tay nhân viên, dài bằng bàn tay | VO shop: "Rinh sữa gờ râu gôn, voucher ưu đãi!" | vào nhạc |
| 3–6 | 1 (oneshot) | MS → WS | gimbal trượt ngang dọc quầy | Gimbal trượt ngang dọc quầy: nhân viên đặt lốc 4 đứng trên mặt quầy, xoay mặt trước về máy, bàn tay đặt phẳng cạnh lốc, tay kia bấm nhanh máy tính tiền bên cạnh | bàn tay đặt phẳng cạnh lốc | VO shop: "Bản mới có Canxi Citrat dễ hấp thu." | nhịp mạnh giây 3 |
| 6–9 | 1 (oneshot) | MCU | gimbal hạ thấp, tiến chậm | Gimbal hạ thấp, tiến chậm: nhân viên đẩy lốc 4 qua mặt quầy về phía mẹ khách; mẹ khách nâng lốc trên lòng bàn tay đọc mặt trước, khẽ gật đầu khi vẫn đang đọc | lốc trên lòng bàn tay mẹ khách | VO shop: "Cholin, Taurin hỗ trợ phát triển não bộ." | nhịp mạnh giây 6 |
| 9–12 | 1 (oneshot) | MCU | gimbal dừng ở tầm mặt quầy | Packshot cuối oneshot: lốc 4 đứng trên mặt quầy, mặt trước hướng camera, bàn tay nhân viên đặt phẳng cạnh lốc; nhân viên phía sau cười, chỉ xuống góc dưới; chừa 1/5 dưới khung | bàn tay đặt phẳng cạnh lốc | VO shop: "Lưu voucher, bấm giỏ hàng nha!" | nhịp mạnh giây 9 |

VO ≈ 36 âm tiết đọc / 12s ≈ 3,0 âm tiết/giây · hook 9/3s · claim 1 10/3s · claim 2 10/3s · CTA 7/3s

**Dựng / super (edit notes, model không vẽ chữ):**
- Giây 0: "VOUCHER ƯU ĐÃI" · Beat 2: "Canxi Citrat · dễ hấp thu · 292mg/180ml" · Beat 3: "Cholin · Taurin · não bộ" · Khung cuối: logo + nút giỏ hàng + "áp dụng theo voucher của bạn" ở 1/5 dưới
- Font: Iciel VAG Rounded Next ExtraBlack (VOUCHER), Brandon Grotesque (điều kiện)

**[CẦN DUYỆT]:** không có

**[THIẾU THAM CHIẾU]:** mẹ khách → tạm tả chung trong prompt

**Shop xác nhận:** điều kiện, thời hạn voucher · nhân viên trong ảnh đồng ý cho dùng hình ảnh

**Handoff cho bước prompt:**
- Oneshot 12 giây tại quầy Baby Mark, không cắt; lốc 4 nguyên vẹn suốt cảnh, mốc tay mỗi khi lốc lên hình
- Lốc trong ảnh nhân viên là bao bì khuyến mãi khác → thiết kế lốc chỉ lấy từ `san-pham/loc4_mat-truoc`
- Tấm voucher trơn, không chữ, nhỏ hơn lốc, không chồng lên lốc
- Thoại: giữ nguyên "gờ râu gôn" trong ngoặc kép
