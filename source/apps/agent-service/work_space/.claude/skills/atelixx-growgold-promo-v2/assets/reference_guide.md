# Tham chiếu · Promo V2 (thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt)

Ảnh gửi cho model video (id lấy đúng trong yêu cầu của lần chạy). Không có file giọng đọc, không có "Audio 1": giọng đọc do công cụ `generate_voice` tạo riêng và hệ thống ghép lên video sau.

## A · Quà tặng
| Image | Id | Vai trò trong prompt |
|---|---|---|
| 1 | ảnh ô `gift` (món quà của khách) | the gift: design only; ignore any printed code or caption text around it |
| 2 | `fixed:product_pack` | the 4-pack: design only |
| 3 | `fixed:hand_pack` | size reference: the 4-pack in a real adult hand |
| 4 | ảnh ô `child` (chỉ khi khách tải) | the child: vẫn là bé mẫu giáo ("kindergarten child") |

## B · Voucher tại cửa hàng
| Image | Id | Vai trò trong prompt |
|---|---|---|
| 1 | ảnh ô `store` (quầy cửa hàng của khách) | store counter plate: the background of the whole shot, reproduced exactly |
| 2 | ảnh ô `staff` (nhân viên của khách) | shop assistant: face, hair and uniform only; ignore any product they hold |
| 3 | `fixed:product_pack` | the 4-pack: design only |
| 4 | `fixed:hand_pack` | size reference: the 4-pack in a real adult hand |
| 5 | ảnh ô `mother` (chỉ khi khách tải) | the mother customer: "the mother from Image 5" |

- Chỉ lốc 4. Không vẽ thẻ / phiếu voucher trong hình.
- Bạn không nhìn thấy ảnh khách: không tả quà, biển hiệu, màu, đồng phục; chỉ "exactly as in Image N". Quà gọi bằng loại + tên khách gõ.
