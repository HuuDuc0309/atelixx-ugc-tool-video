# script_promo_balo-huou-live_v1.md

- Dạng: Promo · nhánh A quà tặng · oneshot 12s
- Mode: B · tự dựng từ tham chiếu thật (compose.py --gift "balo hươu" --condition "tương tác trong live, trả lời đúng và nhanh nhất có cơ hội nhận quà" --seed 2)
- Quà: Balo Hươu sừng (`A_qua-tang/01_Balo Hươu sừng`, mã GRO-C-98-25) · theo brief livestream là quà ENGAGEMENT: trả lời đúng và nhanh nhất mới có cơ hội nhận → thoại dùng "săn / cơ hội nhận", không nói "tặng"
- Tham chiếu: có lốc → lốc 4 · không có tên cửa hàng → giọng VO của shop, không nêu tên
- Sản phẩm: Abbott Grow Gold Hương Vani 180ml · lốc 4
- Nền tảng: tiktok · Tỉ lệ: 9:16 · Thời lượng: 12s, một cú máy liền, 4 beat
- Ngày viết: 2026-12-21
- Claim (2): Canxi Citrat quý, dễ hấp thu (Canxi) + Cholin, Taurin hỗ trợ phát triển não bộ (trí não) · CTA hẹn trên live
- Nhân vật: bé trông rõ là bé mẫu giáo (không nói tuổi) · mẹ chỉ thấy bàn tay · giọng VO của shop ngoài khung
- Nhạc: commercial nhí nhảnh 120 BPM: chuông nhẹ, glockenspiel, clap (gen trong prompt) · Look: commercial sáng ấm, phòng khách gọn, oneshot gimbal mượt
- Nhịp: mỗi beat ≤ 3,5 âm tiết/giây, beat cuối chừa 0,5 giây

| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |
|---|---|---|---|---|---|---|---|
| 0–3 | 1 (oneshot) | MS | gimbal mở ở MS ngang tầm bé | Oneshot mở: bé ngồi trên thảm phòng khách mở gói quà, lấy ra chiếc balo hươu mới; lốc 4 đứng trên bàn trà thấp phía trước, bàn tay mẹ đặt phẳng cạnh lốc | bàn tay mẹ đặt cạnh lốc; balo cao hơn hẳn lốc | VO shop: "Live sữa gờ râu gôn, săn balo hươu nè!" | vào nhạc |
| 3–6 | 1 (oneshot) | MS → WS | gimbal lùi chậm theo bé | Bé đứng dậy đeo balo hươu lên vai, xoay người khoe với camera, cười tít mắt; lốc 4 vẫn đứng trên bàn trà phía sau | balo cao hơn hẳn lốc | VO shop: "Bản mới: Canxi Citrat quý, dễ hấp thu." | nhịp mạnh giây 3 |
| 6–9 | 1 (oneshot) | MCU | gimbal hạ thấp, tiến chậm | Bé chạy lại bàn trà, đặt bàn tay cạnh lốc 4, thở hổn hển rồi ngước nhìn camera cười ngượng | bàn tay bé đặt cạnh lốc | VO shop: "Cholin, Taurin hỗ trợ phát triển não bộ." | nhịp mạnh giây 6 |
| 9–12 | 1 (oneshot) | MCU | gimbal dừng, hạ về mặt bàn | Packshot cuối oneshot: lốc 4 đứng trên bàn trà, mặt trước hướng camera, balo hươu mới đặt cạnh, bàn tay bé đặt phẳng cạnh lốc; bé ló mặt phía sau cười nhìn camera; chừa 1/5 dưới khung | bàn tay bé đặt phẳng cạnh lốc | VO shop: "Hẹn các mẹ trên live nha!" | nhịp mạnh giây 9 |

VO ≈ 36 âm tiết đọc / 12s ≈ 3,0 âm tiết/giây · hook 10/3s · claim 1 10/3s · claim 2 10/3s · CTA 6/3s

**Dựng / super (edit notes, model không vẽ chữ):**
- Giây 0: "SĂN QUÀ TRÊN LIVE · BALO HƯƠU GROW" · Beat 2: "Canxi Citrat · dễ hấp thu" · Beat 3: "Cholin · Taurin · não bộ" · Khung cuối: logo + "LIVE · Abbott Grow chính hãng" + thể lệ ngắn ở 1/5 dưới
- Ngày giờ live thêm ở super khi có lịch mới (lịch trong brief là tháng 11, đã qua) · Font: Iciel VAG Rounded Next ExtraBlack (tiêu đề), Brandon Grotesque (thể lệ)

**[CẦN DUYỆT]:** không có

**Shop xác nhận:** lịch live, thể lệ (trả lời đúng và nhanh nhất), số lượng quà

**Handoff cho bước prompt:**
- Oneshot 12 giây trong phòng khách, không cắt; lốc 4 nguyên vẹn đứng trên bàn trà suốt cảnh, mốc tay mỗi khi lốc lên hình
- Balo đúng ảnh tham chiếu: mặt hươu vàng, sừng và tai cam, mắt to, ba trái tim cam trên trán, má xoáy cam, miệng cười đen, túi lưới vàng hai bên, logo Abbott Grow Gold trên túi trước; balo cao hơn hẳn lốc
- Thoại: giữ nguyên "gờ râu gôn" trong ngoặc kép
- Tham chiếu: balo hươu · tay + lốc · lốc 4 mặt trước
