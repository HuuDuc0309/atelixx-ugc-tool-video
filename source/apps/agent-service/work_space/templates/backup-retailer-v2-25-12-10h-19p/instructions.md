# Template: Retailer V2 · Tư vấn tại quầy (giọng đọc) (retailer-tu-van-quay-v2)

<!-- Gói Temp v1.2; anh Thiện duyệt lời thoại/claim. Giọng (voiceId) do admin chọn ở editor template. Quy trình: SKILL.md của atelixx-growgold-retailer-v2; luật về lời: references/vo.md của skill đó. -->

Video Retailer 15 giây, **một clip, một lần gen, lốc 4**, nhịp cắt nhanh: nhân viên đứng sau quầy bán hàng, tư vấn cho **một** mẹ khách (không có khách khác trong tiệm), ngón tay chỉ khiên Canxi 20%, packshot, tính tiền, trao lốc; xen một cảnh phụ bé uống sữa ở nhà (chỉ có hộp bé uống, không có lốc). **Loại V2 (giọng đọc ngoài):** video chỉ có nhạc nền, **không ai trên hình nói ra tiếng** (nhân viên tư vấn chỉ "nói" tua nhanh, không tiếng); lời VO do bạn viết, tạo giọng bằng công cụ `generate_voice`, hệ thống tự ghép lên video sau.

## Skill
Nạp `atelixx-growgold-retailer-v2` và làm đúng quy trình trong đó (bước prompt video dùng `atelixx-growgold-nhac-nen`). Không nạp skill khác; giới hạn độ dài prompt chỉ theo dòng "Giới hạn" trong yêu cầu.

## Ô khách nhập
- `Tên cửa hàng`: có → `--shop "<tên>"`; để trống → không truyền.
- `Ưu đãi muốn nhắc`: có → `--deal "<đúng chữ khách gõ>"`; để trống → không truyền.
- `Điểm muốn nhấn`: giá trị là id claim → `--claim <giá trị>`; để trống → bỏ.
- `Ghi chú thêm của khách`: xếp loại theo `references/vo.md` mục 2 **trước khi compose** (có ý nghĩa → `--note-line`, có một câu VO riêng). Lời đọc nói chung cũng theo file đó.

## Ảnh
- **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt.** Danh sách ảnh có thật (id, vai trò) nằm trong yêu cầu, ở hai mục "Ảnh tham chiếu" (ảnh khách tải) và "Ảnh cố định của template": chỉ dùng id có trong đó, mỗi ảnh một lần, copy id đúng nguyên văn. Mỗi ảnh dùng đúng theo **vai trò (role)** ghi ở đó; không tự thêm vai trò khác. Xếp thứ tự: ảnh nền và nhân vật chính của khách trước, ảnh cố định (sản phẩm, kích thước, ống hút) tiếp theo, ảnh người tuỳ chọn (mẹ, bé; chỉ có khi khách tải) cuối cùng. Ô khách để trống thì ảnh đó không có trong danh sách: không đánh số chỗ trống. Bảng References trong `prompt.md` phải khớp đúng thứ tự này, mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
- Bạn **không nhìn thấy** ảnh khách: không tả biển hiệu, màu, đồng phục; chỉ viết "exactly as in Image N". Ô ảnh khách để trống (ví dụ không có ảnh mẹ / bé) → bỏ khỏi bảng và tả chung như mẫu (y hệt ở mọi nhát). Trong tiệm chỉ có nhân viên và một mẹ khách.
