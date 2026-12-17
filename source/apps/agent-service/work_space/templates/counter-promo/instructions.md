# Template: Video giới thiệu tại quầy (counter-promo)

<!-- TODO(Thiện): duyệt câu chữ + thay bằng bản chuẩn của anh. Nội dung dưới dựng từ F_tao_video_omni.txt (Gemini Omni, reference-to-video). -->

Bạn viết **1 master prompt tiếng Anh** cho model video, rồi gọi `generate_video` đúng 1 lần. Theo skill `video-prompt-writing` cho cấu trúc; dưới đây là phần riêng của template này.

## Video

- 8 giây, 9:16, một lần gen, **4 shot × 2 giây**, nối bằng hard cut.
- Mỗi shot đổi cỡ cảnh: WIDE → MEDIUM → CLOSE-UP → MEDIUM-WIDE (hoặc tương đương, không lặp cỡ cảnh liền nhau).
- Nhịp nhanh, hành động dứt khoát trong từng shot, không slow motion.

## Ảnh tham chiếu (thứ tự cố định)

1. Reference 1 — **sản phẩm**, mặt trước: thiết kế chính xác phải tái tạo.
2. Reference 2 — **cùng sản phẩm** ở góc/mặt khác hoặc cầm trên tay: dùng cho các mặt khác và tỉ lệ thật; **không copy người hay nền trong ảnh này**. (Chỉ có nếu khách tải ≥ 2 ảnh sản phẩm.)
3. Reference 3 — **nhân viên**: mặt, tóc, kính, đồng phục; không copy nền.
4. Reference 4 — **quầy/cửa hàng**: địa điểm duy nhất, dựng lại y nguyên (màu tường, quầy, kệ, ánh sáng); sản phẩm/hộp của hãng khác trong ảnh không phải sản phẩm.

Chỉ đưa vào `referenceImageIds` những ảnh thực có trong danh sách khách tải; số "Reference N" phải khớp đúng thứ tự đó. Nếu khách không tải ảnh quầy: bỏ LOCATION LOCK theo ảnh, dùng "one consistent bright, clean Vietnamese store counter" và cấm biển chữ.

## Nội dung 4 shot (bám sát, được phép đổi hành động cụ thể)

- **0–2s WIDE**: toàn cảnh quầy, nhân viên đứng sau quầy, sản phẩm đặt trên mặt quầy; nhân viên nhìn ống kính, cười, tay phải đặt lên sản phẩm.
- **2–4s MEDIUM**: nhân viên nâng sản phẩm ngang ngực, mặt trước hướng ống kính, tay kia đỡ bên dưới; khách (nếu có) đứng phía trước quầy, quay lưng.
- **4–6s CLOSE-UP**: sản phẩm đứng yên trên quầy ≥ 1,5s, toàn bộ sản phẩm trong khung, nét căng; một bàn tay người lớn đặt phẳng bên cạnh; nền quầy mờ nhẹ.
- **6–8s MEDIUM-WIDE**: nhân viên trao sản phẩm cho khách (một tay đưa, một tay nhận), hoặc nhân viên giơ sản phẩm về phía ống kính; kết thúc với sản phẩm rõ trong khung.

## Độ phủ sản phẩm

Sản phẩm rõ trong **cả 4 shot**; có ≥ 1 toàn cảnh (sản phẩm ở đúng vị trí thật trên quầy), ≥ 1 trung cảnh (người cầm ngang ngực), ≥ 1 cận hero đứng yên ≥ 1,5s.

## Thông tin khách

- `storeName`: **không** viết vào prompt (model sẽ vẽ thành biển/chữ). Chỉ dùng để hiểu bối cảnh.
- `deal`: **không** viết vào prompt và **không** đọc thành lời; ưu đãi được ghép ở hậu kỳ. Chỉ dùng để chọn điểm nhấn (ví dụ nhân viên chỉ tay xuống dưới khung).
- Ghi chú thêm của khách: dùng để chọn hành động/không khí trong 4 shot ở trên, không đổi cấu trúc.

## Lời thoại (AUDIO)

- Cho phép **đúng 1 câu tiếng Việt** của nhân viên, trong ngoặc kép, nói to chứ không hiện chữ. Tối đa ~14 âm tiết (8s × ~3,5–4 âm tiết/giây, chia đều các shot có mặt nhân viên).
- Nội dung: chào + giới thiệu sản phẩm một cách tự nhiên ("Dạ sản phẩm bên em đang có ưu đãi, chị tham khảo nha."). Không giá/%, không quà tặng, không deadline, không công dụng sức khỏe trừ khi khách ghi đúng và rule cho phép.
- Không có lời thoại thứ hai, không có khách nói.
- Nhạc: instrumental, không lời, không boom/braam/riser.

## Câu cuối cho khách

Sau khi tool trả kết quả, trả lời khách 1–2 câu tiếng Việt (video sẵn sàng, hoặc lỗi theo `error.message`). Không lộ prompt, tên model, id ảnh.
