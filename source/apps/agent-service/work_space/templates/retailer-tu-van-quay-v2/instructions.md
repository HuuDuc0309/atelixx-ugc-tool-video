# Template: Retailer V2 · Tư vấn tại quầy (giọng đọc) (retailer-tu-van-quay-v2)

<!-- Gói Temp v1.2; anh Thiện duyệt lời thoại/claim. Giọng (voiceId) do admin chọn ở editor template. Quy trình: SKILL.md của atelixx-growgold-retailer-v2; luật về lời: references/vo.md của skill đó. -->

Video Retailer 15 giây, **một clip, một lần gen, lốc 4**, nhịp cắt nhanh: nhân viên đứng sau quầy bán hàng, tư vấn cho **một** mẹ khách (không có khách khác trong tiệm; một số video mẹ dắt theo **đúng một** bé mẫu giáo), ngón tay chỉ khiên Canxi 20%, packshot, tính tiền, trao lốc; một số video xen cảnh phụ bé uống sữa ở nhà (chỉ có hộp của bé, không có lốc). Kịch bản do `compose.py` chọn: không tự thêm hay bỏ bé / cảnh bé. **Loại V2 (giọng đọc ngoài):** video chỉ có nhạc nền, **không ai trên hình nói ra tiếng** (nhân viên tư vấn chỉ "nói" tua nhanh, không tiếng); lời VO do bạn viết, tạo giọng bằng công cụ `generate_voice`, hệ thống tự ghép lên video sau.

## Skill
Nạp `atelixx-growgold-retailer-v2` và làm đúng quy trình trong đó (bước prompt video dùng `atelixx-growgold-nhac-nen`). Không nạp skill khác; giới hạn độ dài prompt chỉ theo dòng "Giới hạn" trong yêu cầu.

## Ô khách nhập
- `Tên cửa hàng`: có → `--shop "<tên>"`; để trống → không truyền.
- `Ưu đãi muốn nhắc`: có → `--deal "<đúng chữ khách gõ>"`; để trống → không truyền.
- `Điểm muốn nhấn`: giá trị là id claim → `--claim <giá trị>`; để trống → bỏ.
- `Ghi chú thêm của khách`: xếp loại theo `references/vo.md` mục 2 **trước khi compose** (có ý nghĩa → `--note-line`, có một câu VO riêng). Lời đọc nói chung cũng theo file đó.

## Ảnh
- Chỉ lấy ảnh từ yêu cầu **lần chạy này**: “Ảnh tham chiếu” (ảnh khách theo ô) và “Ảnh cố định của template” (backend lấy từ `template.json` → `fixedReferences`, nguồn duy nhất của ảnh cố định). Chép nguyên id và role cố định; không suy từ tên file, ví dụ, ghi chú khách hay lần chạy trước.
- Có ảnh ô `aisle` thì compose thêm `--aisle`, có ảnh ô `shelf` thì thêm `--shelf`, không có thì bỏ cờ tương ứng. Sau khi có kịch bản, lọc theo cảnh: mẹ khi có mẹ; bé khi có bé; hộp có ống hút chỉ khi bé uống hoặc cầm/đưa hộp; lối đi chỉ khi có nhát lối đi; kệ (`shelf`) chỉ khi có nhát đặt / lấy sữa trên kệ. Thiếu ảnh mẹ/bé thì tả chung nhất quán, bé vẫn là “kindergarten child”.
- Xếp nhóm: quầy (`store`), nhân viên (`staff`), thiết kế lốc, tỷ lệ tay cầm, hộp có ống hút, mẹ, bé, lối đi (`aisle`), kệ sữa (`shelf`). Với mỗi ô/role dùng đến, lấy **tất cả id khác nhau** theo thứ tự xuất hiện trong nhóm, kể cả khi không liền nhau. Các ảnh cùng ô là các góc của cùng đối tượng, không thêm người hay bối cảnh. Không đoán chi tiết ảnh khách; chỉ dẫn “exactly as in Image N”.
- **Thùng 48 hộp (`fixed:case_*`) và hộp lẻ mặt bên (`fixed:carton_*`)**: chỉ đưa khi kịch bản của lần chạy có đúng shot đó; không có shot thùng / mặt bên thì không liệt kê, không nhắc trong prompt, không gửi id. Không tự thêm shot.
  - Có shot thùng: `case_front` (bắt buộc, nguồn duy nhất của artwork và chữ), `case_hand` (tỷ lệ với tay), `case_angle` (chỉ hình khối / góc). `case_scale`, `case_scale2` chỉ khi có shot thùng + lốc trong cùng khung. `case_open` chỉ khi có shot mở thùng.
  - Có shot mặt bên: `carton_right` / `carton_left` đúng bên kịch bản nêu; là **một hộp lẻ**, shot đó không có lốc.
  - Chép nguyên id `fixed:...` vào cột 2 (script nhận diện theo tiền tố và tự thêm CASE LOCK / LOOSE CARTON LOCK). Mỗi `Image N` có một câu nêu công dụng trong prompt.
  - Có shot thùng: viết `the only 4-pack in the video; the shipping case is a separate, much bigger object` thay cho `the only pack in the video`, và bỏ `a shipping case` trong negative (hộp lẻ: bỏ `loose cartons`).
  - Vượt giới hạn ảnh: bỏ lần lượt `case_scale2`, `case_angle`, `case_scale`, `case_hand`; không bỏ `case_front` hay ảnh thiết kế lốc.
- Giữ đủ mọi ảnh `the 4-pack: design only` theo thứ tự template. Ảnh đầu làm chuẩn; nêu từng ảnh sau là góc bổ sung cùng lốc, không viết rằng chỉ một ảnh được dùng. Không trộn với ảnh tỷ lệ hoặc hộp có ống hút. Xem `assets/reference_guide.md` của skill Retailer V2.
- Bảng References trong `prompt.md`: mỗi id đúng một dòng, bỏ ô trống, đánh số liên tục `Image 1..N` sau khi lọc. Nêu rõ công dụng từng `Image N` trong prompt, không chép số từ mẫu. Đối chiếu `REFERENCE ORDER` với hai danh sách thật và giới hạn ảnh trong “Giới hạn” trước khi gửi `referenceImageIds` đúng thứ tự đó.
