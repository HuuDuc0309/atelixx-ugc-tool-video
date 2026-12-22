# Tham chiếu · Retailer V2 (thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt)

Ảnh gửi cho model video (id lấy đúng trong yêu cầu của lần chạy). Không có file giọng đọc, không có "Audio 1": giọng đọc do công cụ `generate_voice` tạo riêng và hệ thống ghép lên video sau.

| Image | Id | Vai trò trong prompt |
|---|---|---|
| 1 | ảnh ô `store` (quầy cửa hàng của khách) | store counter plate: the background of every store shot, reproduced exactly |
| 2 | ảnh ô `staff` (nhân viên của khách) | shop assistant: face, hair and uniform only; ignore any product they hold |
| 3 | `fixed:product_pack` | the 4-pack: design only |
| 4 | `fixed:hand_pack` | size reference: the 4-pack in a real adult hand |
| 5 | `fixed:straw` | the drinking carton with its straw: drink shot only, design and straw position only (chỉ cho cảnh bé uống) |
| 6 | ảnh ô `mother` (chỉ khi khách tải) | the mother customer: "the mother from Image 6" |
| 7 | ảnh ô `child` (chỉ khi khách tải; thiếu ảnh mẹ thì là Image 6) | the child: vẫn là bé mẫu giáo ("kindergarten child") |

- Một lốc 4 trong mọi cảnh quầy; cảnh bé uống chỉ có hộp bé đang uống (Image 5), không có lốc trong khung.
- Trong tiệm chỉ có nhân viên và một mẹ khách, không khách khác.
- Bạn không nhìn thấy ảnh khách: không tả biển hiệu, màu, đồng phục; chỉ "exactly as in Image N". Tên cửa hàng chỉ lấy từ ô chữ khách gõ (không đoán từ ảnh).
