# Tham chiếu · Retailer (03)

Thứ tự ảnh gửi cho model (cũng là thứ tự `referenceImageIds` và số "Image N" trong prompt):

## Ảnh khách tải (xếp trước)
1. **Bối cảnh cửa hàng** (bắt buộc): quầy, góc chính diện, ngang ngực, mặt quầy trống. → "store counter plate: the background of every store shot, reproduced exactly"
2. **Nhân viên bán hàng** (bắt buộc): nửa người hoặc toàn thân, đúng đồng phục. Lốc/bao bì nhân viên đang cầm trong ảnh bị bỏ qua. → "shop assistant: face, hair and uniform only; ignore any product they hold"

## Ảnh cố định của template (khách không thấy, luôn gửi)
3. `fixed:product_pack` · lốc 4 mặt trước, nền trơn · "the 4-pack: design only"
4. `fixed:hand_pack` · bàn tay người lớn cầm lốc 4 (mốc tỉ lệ) · "size reference: the 4-pack in a real adult hand"

## Ảnh khách tải thêm (tuỳ chọn, xếp cuối)
5. **Mẹ khách**: áo sáng màu, khác màu đồng phục nhân viên.
6. **Bé cho cảnh phụ**: toàn thân, trông rõ là bé mẫu giáo.
- Không có ảnh mẹ / bé: bỏ khỏi bảng, đánh số lại, tả chung (giữ y hệt câu tả ở mọi shot).
- Bạn không nhìn thấy ảnh khách: không tả biển hiệu, màu, đồng phục; chỉ viết "exactly as in Image N".
- Tên cửa hàng chỉ lấy từ ô khách gõ; không có thì xưng "shop em".
