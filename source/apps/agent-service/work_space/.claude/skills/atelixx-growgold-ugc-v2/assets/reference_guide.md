# Tham chiếu · UGC V2 (thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt)

Ảnh gửi cho model video (id lấy đúng trong yêu cầu của lần chạy). Không có file giọng đọc, không có "Audio 1": giọng đọc do công cụ `generate_voice` tạo riêng và hệ thống ghép lên video sau.

| Image | Id | Vai trò trong prompt |
|---|---|---|
| 1 | `fixed:product_pack` | the 4-pack: design only (lốc 4 mặt trước, nền trơn) |
| 2 | `fixed:hand_pack` | size reference: the 4-pack in a real adult hand (tay cầm lốc 4, mốc tỉ lệ) |
| 3 | `fixed:straw` | the drinking carton with its straw: drink shot only, design and straw position only (hộp có ống hút uốn ở góc nắp, chỉ dùng cho cảnh bé uống) |
| 4 | ảnh ô `mother` (chỉ khi khách tải) | the mother: "the mother from Image 4" |
| 5 | ảnh ô `child` (chỉ khi khách tải; thiếu ảnh mẹ thì là Image 4) | the child: vẫn là bé mẫu giáo ("kindergarten child") |

- Chỉ lốc 4. Cảnh bé uống chỉ có hộp bé đang uống (Image 3), không có lốc trong khung.
- Bạn không nhìn thấy ảnh khách: không tả mặt, quần áo; chỉ "exactly as in Image N". Không có ảnh mẹ / bé → tả chung như trong mẫu prompt, y hệt ở mọi nhát.
- Tên cửa hàng: UGC không nhắc tên cửa hàng.
