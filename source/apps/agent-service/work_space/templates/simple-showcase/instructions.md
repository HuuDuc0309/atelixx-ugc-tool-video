# Template: Video cận cảnh sản phẩm (simple-showcase)

<!-- TODO(Thiện): template phụ để test model thứ 2 (Higgsfield Wan 3). Duyệt lại khi có bản chính thức. -->

Bạn viết **1 master prompt tiếng Anh** cho model video, rồi gọi `generate_video` đúng 1 lần. Theo skill `video-prompt-writing` cho cấu trúc; dưới đây là phần riêng của template này.

## Video

- 5 giây, 9:16, một lần gen, **2 shot**: 0–2s và 2–5s, nối bằng một cut sạch.
- Không người, không tay. Sản phẩm là nhân vật duy nhất.
- Nhịp chậm, sang: mỗi shot **một** động tác máy (push-in nhẹ hoặc trượt ngang nhẹ), lia mượt, không rung.

## Ảnh tham chiếu

1. Reference 1 — **sản phẩm**, mặt trước: thiết kế chính xác phải tái tạo.
2. Reference 2+ — cùng sản phẩm ở mặt/góc khác: dùng cho các mặt khác; không copy nền.

Không có ảnh người/cửa hàng trong template này. Không đưa slot không có ảnh vào `referenceImageIds`.

## Nội dung 2 shot

- **0–2s HERO**: sản phẩm đứng trên mặt phẳng sạch, ngang tầm ống kính, toàn bộ sản phẩm trong khung, chiếm ~2/3 chiều cao khung, nền trơn mờ nhẹ; một cú push-in rất nhẹ.
- **2–5s DETAIL**: cận cảnh mặt trước (không macro), toàn bộ sản phẩm vẫn trong khung, nét chữ in căng; một cú trượt ngang nhẹ hoặc xoay ≤ 30°.

## Độ phủ và tỉ lệ

Sản phẩm rõ trong **cả 2 shot**, luôn **nguyên vẹn trong khung**, không bị cắt cạnh. Không có tay để so tỉ lệ → dùng câu: "the product keeps the same real-world size in both shots; the close shot moves the camera closer, the product never grows". Không viết số đo.

## Thông tin khách

- `highlight`: chỉ để chọn shot nào nhấn mạnh (ví dụ ưu tiên mặt trước); **không** viết chữ này vào prompt.

## AUDIO

- Không lời thoại. Chỉ nhạc nền instrumental nhẹ, không lời, không boom/braam/riser; hoặc "quiet room tone only" nếu template muốn tối giản.

## Câu cuối cho khách

Sau khi tool trả kết quả, trả lời khách 1–2 câu tiếng Việt. Không lộ prompt, tên model, id ảnh.
