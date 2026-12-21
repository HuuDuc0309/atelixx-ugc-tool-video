# script_retailer_baby-mark_v1.md

- Dạng: Retailer (nhân viên tư vấn tại quầy + cảnh phụ bé chơi đùa)
- Mode: B · tự dựng từ tham chiếu thật (compose.py --shop "Baby Mark" --seed 287)
- Tham chiếu: có lốc → lốc 4 · tên cửa hàng đọc từ biển hiệu "BABY MARK LUXURY" → thoại gọi "Baby Mark"
- Sản phẩm: Abbott Grow Gold Hương Vani 180ml · lốc 4
- Nền tảng: tiktok · Tỉ lệ: 9:16 · Thời lượng: 15s, 5 nhát
- Ngày viết: 2026-12-21
- Claim (2): Canxi Citrat dễ hấp thu (Canxi) + Cholin, Taurin hỗ trợ phát triển não bộ (trí não) · hook gói cả chiều cao lẫn trí não (góc khách duyệt) · CTA giỏ hàng giá hời
- Nhân vật: nhân viên nữ theo ảnh `nhan-vat/nhan-vien_baby-mark` (polo đỏ có logo Baby Mark ở ngực trái, váy đen, kính gọng mảnh, tóc dài thả) · mẹ khách trước quầy (quay lưng hoặc ba phần tư, không thoại) · bé ở cảnh phụ (bé mẫu giáo, khỏe, năng động)
- Bối cảnh: quầy Baby Mark Luxury theo ảnh `boi-canh/cua-hang_quay` (vòm cam có biển hiệu đèn, quầy kính trắng, kệ sữa hai bên)
- Nhạc: pop điện tử nhẹ 120 BPM · Look: commercial sáng high-key, slider êm; cảnh phụ nắng tự nhiên, máy ngang tầm bé
- Nhịp: mỗi nhát ≤ 3,5 âm tiết/giây (đếm theo cách đọc), nhát cuối chừa 0,5 giây; cảnh phụ chỉ có nhạc

| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |
|---|---|---|---|---|---|---|---|
| 0–4 | 1 | MS qua vai | qua vai, gimbal nhích sang | Góc qua vai mẹ khách: nhân viên phía sau quầy nâng lốc 4 trên lòng bàn tay, nhìn ống kính cười | lốc trên lòng bàn tay nhân viên | NV: "Baby Mark có gờ râu gôn lo chiều cao, trí não!" | vào nhạc |
| 4–6 | 2 | WS | gimbal chạy theo ngang tầm bé | Cảnh phụ: bé mẫu giáo mặc áo khoác mỏng chạy trên sân trường, cười tươi, nắng sáng | — | (nhạc) | nhịp mạnh giây 4 |
| 6–9 | 3 | MS | máy tĩnh phía khách, ngang quầy | Mẹ khách nâng lốc 4 trên lòng bàn tay ngắm mặt trước, nhân viên nghiêng qua quầy nói, tay chỉ nhẹ vào huy hiệu | lốc trên lòng bàn tay mẹ khách | NV: "Bản mới có Canxi Citrat dễ hấp thu." | nhịp mạnh giây 6 |
| 9–12 | 4 | MCU | máy tĩnh trực diện | Packshot: nhân viên đặt lốc 4 đứng lên mặt quầy, mặt trước hướng ống kính, bàn tay đặt phẳng cạnh lốc, giữ yên | bàn tay đặt phẳng cạnh lốc | NV: "Cholin, Taurin hỗ trợ phát triển não bộ." | nhịp mạnh giây 9 |
| 12–15 | 5 | MS | slider lùi chậm | Mẹ khách ôm lốc 4 bằng cả bàn tay, xoay ba phần tư về phía ống kính, mắt nhìn lốc, cười; nhân viên phía sau giơ ngón cái; chừa 1/5 dưới khung | cả bàn tay mẹ khách đỡ lốc | NV: "Giá hời trong giỏ hàng, săn liền nha!" | nhịp mạnh giây 12 |

VO ≈ 40 âm tiết đọc / 15s ≈ 2,7 âm tiết/giây · hook 12/4s · claim 1 10/3s · claim 2 10/3s · CTA 8/3s

**Dựng / super (edit notes, model không vẽ chữ):**
- Shot 1: "Abbott Grow Gold · chiều cao & trí não" · Shot 3: "Canxi Citrat · dễ hấp thu · 292mg/180ml" cạnh lốc · Shot 4: "Cholin · Taurin · não bộ" · Shot 5: logo + nút giỏ hàng + "giá hời" ở 1/5 dưới
- Font: Brandon Grotesque cho chữ thường, Iciel VAG Rounded Next ExtraBlack cho chữ nhấn (thư mục `font/`)

**[CẦN DUYỆT]:** không có (2 claim ngắn citrat_20 + brain_four lấy từ facts, không nêu con số)

**[THIẾU THAM CHIẾU]:** mẹ khách · bé ở cảnh phụ → tạm tả chung trong prompt; có ảnh thì gắn thêm, không đổi kịch bản

**Shop xác nhận:** gọi tên "Baby Mark" trong thoại · nhân viên trong ảnh đồng ý cho dùng hình ảnh để tạo video

**Handoff cho bước prompt:**
- Lốc 4, đúng 4 hộp, mặt trước, mốc tay ở mọi shot có lốc; cảnh phụ bé không có sản phẩm, không có sữa
- Ảnh nhân viên: chỉ lấy người + đồng phục; lốc chị cầm trong ảnh là bao bì khuyến mãi khác → thiết kế lốc chỉ lấy từ `san-pham/loc4_mat-truoc`
- Thoại: giữ nguyên "gờ râu gôn" trong ngoặc kép
- Tham chiếu: nhân viên · quầy cửa hàng · tay + lốc · lốc 4 mặt trước
