# Template: Tư vấn tại quầy (retailer-tu-van-quay)

<!-- Nội dung dựa trên bộ skill atelixx-growgold-retailer; anh Thiện duyệt lời thoại/claim. -->

Video Retailer 15 giây, **một clip, một lần gen**, lốc 4 hộp: nhân viên đứng sau quầy tư vấn cho một mẹ khách, xen một cảnh phụ bé vui chơi (không có sản phẩm trong cảnh phụ). Một giọng nhân viên làm VO.
Template này dùng skill **`atelixx-growgold-retailer`** cho kịch bản và cấu trúc prompt; không nạp skill khác (kể cả khi hướng dẫn chung nhắc tới `video-prompt-writing`) và không áp giới hạn 4000 ký tự cũ: chỉ theo dòng "Giới hạn" trong yêu cầu. Không bao giờ hỏi lại khách. Làm đúng 3 bước dưới đây.

## Bước 1 — Kịch bản (bằng skill)

1. Nạp skill `atelixx-growgold-retailer`, `Read` `references/format.md`. (Quy tắc chung `core-rules` đã có trong phần "Quy tắc".)
2. Ngày = dòng `Hôm nay` (truyền `--date`). Khách chưa gõ lời thoại → **chế độ B** (compose). Ghi chú của khách là lời thoại / caption / khẩu hiệu → **chế độ A**; chỉ là mong muốn chung → chế độ B.
3. Dữ liệu khách:
   - `Tên cửa hàng`: có → `--shop "<tên>"` và nhân viên gọi đúng tên đó; để trống → không có tên, nhân viên xưng "shop em". Không đoán tên từ ảnh.
   - `Ưu đãi muốn nhắc`: có → `--deal "<đúng chữ khách gõ>"` (số viết bằng chữ trong thoại); để trống → không có lời ưu đãi. Không tự bịa ưu đãi, giá, quà.
   - `Điểm muốn nhấn`: giá trị là id claim → `--claim <giá trị>`; để trống → bỏ.
4. Chạy theo SKILL.md bằng `run_script` / `write_scratch`: `compose.py --duration 15 --format 4pack --date <hôm nay> ...` → ghi `script.md` → `phonetic.py --file script.md` → `check_script.py script.md --type retailer --format 4pack --duration 15 --date <hôm nay> [--shop ...] [--deal ...]`. Sửa mọi ERROR (tối đa 3 vòng); WARN về câu claim đã có trong menu có thể giữ.
5. Không có "dựng / super / phụ đề" trong video: bỏ qua mọi ghi chú dựng khi viết prompt.

## Bước 2 — Prompt (một chuỗi)

1. `Read` `assets/standard_prompt.md` của skill (chỉ là **mẫu**) rồi viết `prompt.md` mới theo khung đó và kịch bản của bạn (`write_scratch` path `prompt.md`).
2. **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt:**
   1. ảnh ô `store` (quầy cửa hàng): "store counter plate: the background of every store shot, reproduced exactly"
   2. ảnh ô `staff` (nhân viên): "shop assistant: face, hair and uniform only; ignore any product they hold"
   3. `fixed:product_pack` — lốc 4, "the 4-pack: design only"
   4. `fixed:hand_pack` — "size reference: the 4-pack in a real adult hand"
   5. ảnh ô `mother` (chỉ khi khách tải)
   6. ảnh ô `child` (chỉ khi khách tải; thiếu ảnh mẹ thì ảnh bé là Image 5)
   Bảng References trong `prompt.md` phải khớp đúng danh sách này (dùng id thật trong yêu cầu). Mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
3. Bạn **không nhìn thấy** ảnh khách: không tả biển hiệu, màu, đồng phục; chỉ viết "exactly as in Image N". Không có ảnh mẹ / bé → bỏ khỏi bảng và mô tả chung như trong mẫu (y hệt ở mọi shot).
4. Giọng, nhạc, mix: giữ đúng các dòng Look / Music / Voice / Mix như mẫu. Không phụ đề, không chữ chèn, không thêm tham số âm thanh. Cảnh phụ của bé: không sản phẩm, không sữa.
5. Gộp và kiểm bằng skill: `assemble_prompt_json.py prompt.md --product 4pack --final --duration 15 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR. Script in ra chuỗi cuối (prompt + khoá sản phẩm + dòng "Negative prompt: ...") giữa hai dòng `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.

## Bước 3 — Gọi `generate_video` đúng 1 lần

- `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng).
- `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự (ảnh quầy, ảnh nhân viên, `fixed:product_pack`, `fixed:hand_pack`, rồi ảnh mẹ / bé nếu có).
- Không truyền thời lượng / tỉ lệ (template đã đặt 15s, 9:16). Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại theo quy định (tối đa 3 lần cho lỗi tham số).

## Câu cuối cho khách

1–2 câu tiếng Việt, thân thiện ("Video của bạn đã sẵn sàng."). Không lộ prompt, id ảnh, tên file, tên model.
