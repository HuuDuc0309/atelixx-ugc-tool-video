# Template: Mẹ và bé kể chuyện (ugc-me-va-be)

<!-- Nội dung dựa trên bộ skill atelixx-growgold-ugc; anh Thiện duyệt lời thoại/claim. -->

Video UGC 15 giây, **một clip, một lần gen, một dạng sản phẩm** (đúng 1 hộp lẻ 180ml, ống hút khi bé uống; không lốc, không hộp thứ hai). Mẹ nói chuyện với camera về một ngày của bé, xen các cảnh bé uống sữa / đi học / đi chơi / vận động.
Template này dùng skill **`atelixx-growgold-ugc`** cho kịch bản và cấu trúc prompt; không nạp skill khác (kể cả khi hướng dẫn chung nhắc tới `video-prompt-writing`) và không áp giới hạn 4000 ký tự cũ: chỉ theo dòng "Giới hạn" trong yêu cầu. Không bao giờ hỏi lại khách. Làm đúng 3 bước dưới đây.

## Bước 1 — Kịch bản (bằng skill)

1. Nạp skill `atelixx-growgold-ugc`, `Read` `references/format.md`. (Quy tắc chung `core-rules` đã có trong phần "Quy tắc".)
2. Ngày = dòng `Hôm nay` (truyền `--date`). Khách chưa gõ gì thêm → **chế độ B** (compose). Ghi chú của khách là lời thoại / caption / khẩu hiệu → **chế độ A** (lời của khách là VO); chỉ là mong muốn chung ("vui hơn", "ấm áp") → chế độ B, dùng để chọn cảnh và không khí.
3. Dữ liệu khách:
   - `Cảnh bé muốn có`: giá trị là danh sách id shot → `--must <giá trị>`. Để trống → không truyền `--must`.
   - `Điểm muốn nhấn`: giá trị là id claim → `--claim <giá trị>`. Để trống → bỏ.
   - Khách không có tên shop: không viết tên shop vào thoại.
4. Chạy theo SKILL.md bằng `run_script` / `write_scratch`: `compose.py --duration 15 --format single --date <hôm nay> ...` → ghi `script.md` → `phonetic.py --file script.md` → `check_script.py script.md --type ugc --format single --duration 15 --date <hôm nay>`. Sửa mọi ERROR (tối đa 3 vòng); WARN về câu claim đã có trong menu có thể giữ.
5. Không có "dựng / super / phụ đề" trong video: bỏ qua mọi ghi chú dựng khi viết prompt.

## Bước 2 — Prompt (một chuỗi)

1. `Read` `assets/standard_prompt.md` của skill (chỉ là **mẫu**) rồi viết `prompt.md` mới theo khung đó và kịch bản của bạn (`write_scratch` path `prompt.md`).
2. **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt:**
   1. `fixed:product_single` — hộp lẻ, "the single 180ml carton: design only"
   2. `fixed:hand_single` — "size reference: the carton held in a real adult hand"
   3. `fixed:straw` — "straw reference: where and how the straw sits in the top"
   4. ảnh ô `mother` (chỉ khi khách tải)
   5. ảnh ô `child` (chỉ khi khách tải; nếu không có ảnh mẹ thì ảnh bé là Image 4)
   Bảng References trong `prompt.md` phải khớp đúng danh sách này (dùng id thật trong yêu cầu). Mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
3. Không có ảnh mẹ / bé → bỏ khỏi bảng và mô tả chung như trong mẫu (mô tả y hệt ở mọi shot). Có ảnh → chỉ viết "exactly as in Image N" (bạn không nhìn thấy ảnh, không tả thêm).
4. Giọng, nhạc, mix: giữ đúng các dòng Look / Music / Voice / Mix như mẫu. Không phụ đề, không chữ chèn, không thêm tham số âm thanh.
5. Gộp và kiểm bằng skill: `assemble_prompt_json.py prompt.md --product single --final --duration 15 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR. Script in ra chuỗi cuối (prompt + khoá sản phẩm + dòng "Negative prompt: ...") giữa hai dòng `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.

## Bước 3 — Gọi `generate_video` đúng 1 lần

- `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng).
- `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự (`fixed:product_single`, `fixed:hand_single`, `fixed:straw`, rồi ảnh khách nếu có).
- Không truyền thời lượng / tỉ lệ (template đã đặt 15s, 9:16). Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại theo quy định (tối đa 3 lần cho lỗi tham số).

## Câu cuối cho khách

1–2 câu tiếng Việt, thân thiện ("Video của bạn đã sẵn sàng."). Không lộ prompt, id ảnh, tên file, tên model.
