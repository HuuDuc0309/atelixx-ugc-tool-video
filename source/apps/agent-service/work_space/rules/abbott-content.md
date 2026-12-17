# Rule: nội dung Abbott (bắt buộc cho mọi template)

<!-- TODO(Thiện): xác nhận lại toàn bộ rule này với brand/legal Abbott trước khi dùng thật. Các mục đánh dấu [CẦN DUYỆT] là bản nháp từ tư liệu cũ, chưa có văn bản chính thức. -->

Áp dụng cho cả **lời thoại** và **hình ảnh** trong video. Rule thắng template và ghi chú của khách.

## 1. Sản phẩm sữa cho trẻ — tuyệt đối không

- Không nói/hiển thị sữa công thức **thay thế sữa mẹ**; không so sánh với sữa mẹ. [CẦN DUYỆT]
- Không hiển thị **trẻ dưới 24 tháng**, không bú bình, không em bé sơ sinh. Nhân vật trẻ (nếu có) phải trông như ≥ 2 tuổi và không phải trọng tâm sản phẩm.
- Không cảnh bú, không cảnh pha sữa cho em bé, không cảnh bé ngậm núm vú giả. [CẦN DUYỆT]
- Không đưa ra lời khuyên y tế, không nói sản phẩm **chữa/điều trị/phòng bệnh**, không hứa hẹn kết quả chắc chắn ("chắc chắn cao", "hết táo bón", "không gây nóng bón").

## 2. Claim sức khỏe

- Mặc định **không** đưa claim sức khỏe (chiều cao, trí não, miễn dịch, tiêu hóa, xương) vào lời thoại hay hình ảnh. Nếu khách ghi rõ một claim, chỉ dùng khi claim đó có trong danh sách đã duyệt của brand; ngược lại bỏ khỏi video và **không** nhắc trong prompt. [CẦN DUYỆT danh sách claim]
- Claim 20% canxi (nếu dùng) phải đủ 3 phần: Canxi Citrat + tăng hai mươi phần trăm khả năng hấp thu canxi + so sánh (so với canxi carbonat / bản cũ). Không rút gọn. [CẦN DUYỆT]
- Không tự bịa số liệu, giá, phần trăm, thời hạn ưu đãi.

## 3. Thương hiệu và chữ trên hình

- Không viết tên thương hiệu, tên sản phẩm, tên cửa hàng, khẩu hiệu, giá vào prompt → model sẽ vẽ thành chữ/biển sai.
- Không để model vẽ chữ mới: không phụ đề, không caption, không sticker, không bảng giá. Chữ duy nhất được phép: chữ in trên bao bì (copy từ ảnh tham chiếu) và biển hiệu có thật trong ảnh cửa hàng.
- Không hiển thị logo/sản phẩm của hãng khác; nếu ảnh cửa hàng có biển hãng khác thì cấm chúng trong Avoid.

## 4. Hình ảnh và con người

- Không bóp méo, không đổi thiết kế bao bì, không bịa chữ in. Bao bì phải khớp ảnh tham chiếu.
- Không xúc phạm, không nội dung nhạy cảm, không bạo lực, không thuốc lá/rượu.
- Người thật trong ảnh tham chiếu: chỉ dùng mặt/tóc/trang phục, không copy bối cảnh, không ghép mặt người này vào thân người khác.
- Chỉ người dẫn (nhân viên) nhìn ống kính; khách quay lưng, im lặng.

## 5. Lời thoại

- Tiếng Việt, giọng tự nhiên như nhân viên nói với khách quen; xưng "em"/"chị".
- Không đọc tên thương hiệu theo kiểu sai chính tả; nếu buộc phải đọc tên, viết theo cách đọc ("A bot gờ râu gôn") — nhưng mặc định **không** đọc tên thương hiệu trong 8 giây.
- Số viết thành chữ ("hai mươi phần trăm"), không emoji, không hashtag.

## 6. Khi khách yêu cầu điều trái rule

Bỏ phần trái rule khỏi video (không đưa vào prompt), vẫn làm video theo phần còn lại, và trong câu trả lời cuối cho khách chỉ nói ngắn: "Một số nội dung chưa thể đưa vào video, shop kiểm tra lại giúp em nhé." Không giải thích luật, không lộ prompt.
