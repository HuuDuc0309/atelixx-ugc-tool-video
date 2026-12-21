# Tham chiếu · Promo oneshot (05)

Thứ tự ảnh gửi cho model (cũng là thứ tự `referenceImageIds` và số "Image N" trong prompt). Promo có 2 template, mỗi template một nhánh.

## A. Quà tặng (template promo-qua-tang)
1. **Ảnh món quà** (khách tải, bắt buộc): đúng mẫu, đúng màu. Chữ/mã in quanh quà bị bỏ qua. → "the gift: design only; ignore any printed code or caption text around it"
2. `fixed:product_pack` · lốc 4 mặt trước · "the 4-pack: design only"
3. `fixed:hand_pack` · bàn tay người lớn cầm lốc 4 (mốc tỉ lệ) · "size reference: the 4-pack in a real adult hand"
4. **Bé** (khách tải, tuỳ chọn): toàn thân, trông rõ là bé mẫu giáo. Không có ảnh: tả chung.

## B. Voucher (template promo-voucher)
1. **Bối cảnh cửa hàng** (khách tải, bắt buộc): quầy chính diện. → "store counter plate: the background of the whole shot, reproduced exactly"
2. **Nhân viên bán hàng** (khách tải, bắt buộc): đúng đồng phục. Bao bì nhân viên đang cầm bị bỏ qua. → "shop assistant: face, hair and uniform only; ignore any product they hold"
3. `fixed:product_pack` · lốc 4 mặt trước · "the 4-pack: design only"
4. `fixed:hand_pack` · bàn tay người lớn cầm lốc 4 · "size reference: the 4-pack in a real adult hand"
5. **Mẹ khách** (khách tải, tuỳ chọn). Không có ảnh: tả chung.

- Bạn không nhìn thấy ảnh khách: không tả quà, biển hiệu, màu, đồng phục; chỉ viết "exactly as in Image N".
- Mức voucher / điều kiện quà do khách gõ; chữ trên voucher chỉ thêm ở bước dựng, tấm thẻ trong prompt luôn trơn.
