# Template: Voucher tại cửa hàng (promo-voucher)

<!-- Nội dung dựa trên bộ skill atelixx-growgold-promo (nhánh voucher); anh Thiện duyệt lời thoại/claim. -->

Video Promo 12 giây, **một cú máy liền (không cắt), một lần gen**, lốc 4 hộp, tại quầy cửa hàng: nhân viên nâng lốc sữa, đặt cạnh một tấm thẻ voucher **trơn** (không chữ, không số), đưa cho một mẹ khách, cú máy dừng ở packshot lốc 4 cạnh tấm thẻ. Giọng shop (ngoài hình) làm VO; nhân viên và mẹ khách không nói.
Template này dùng skill **`atelixx-growgold-promo`** (nhánh **voucher**) cho kịch bản và cấu trúc prompt; không nạp skill khác (kể cả khi hướng dẫn chung nhắc tới `video-prompt-writing`) và không áp giới hạn 4000 ký tự cũ: chỉ theo dòng "Giới hạn" trong yêu cầu. Không bao giờ hỏi lại khách. Làm đúng 3 bước dưới đây.

## Bước 1 — Kịch bản (bằng skill)

1. Nạp skill `atelixx-growgold-promo`, `Read` `references/format.md` (phần B · Voucher). (Quy tắc chung `core-rules` đã có trong phần "Quy tắc".)
2. Ngày = dòng `Hôm nay` (truyền `--date`). Ghi chú của khách là lời thoại / caption / khẩu hiệu → **chế độ A**; không có hoặc chỉ là mong muốn chung → **chế độ B** (compose).
3. Dữ liệu khách (chỉ dùng đúng những gì khách gõ, không bịa mức giảm, điều kiện, hạn):
   - `Mức giảm của voucher`: có → `--deal "<mức giảm viết bằng chữ>"` (vd `giảm năm mươi nghìn`); để trống → `--deal "ưu đãi"` (nói chung "voucher ưu đãi", không nêu số).
   - `Tên cửa hàng`: có → `--shop "<tên>"`; để trống → giọng shop xưng "shop em".
4. Chạy theo SKILL.md bằng `run_script` / `write_scratch`: `compose.py --duration 12 --format 4pack --date <hôm nay> --deal ...` (không truyền `--gift`) → ghi `script.md` → `phonetic.py --file script.md` → `check_script.py script.md --type promo --format 4pack --duration 12 --date <hôm nay> --deal "<cùng giá trị>"`. Sửa mọi ERROR (tối đa 3 vòng); WARN về câu claim đã có trong menu có thể giữ.
5. Không có "dựng / super / phụ đề" trong video: chữ và mức voucher trên thẻ là việc của khâu dựng, **không** viết vào prompt; tấm thẻ trong prompt luôn trơn.

## Bước 2 — Prompt (một chuỗi)

1. `Read` `assets/standard_prompt_voucher.md` của skill (chỉ là **mẫu**) rồi viết `prompt.md` mới theo khung đó và kịch bản của bạn (`write_scratch` path `prompt.md`).
2. **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt:**
   1. ảnh ô `store` (quầy cửa hàng): "store counter plate: the background of the whole shot, reproduced exactly"
   2. ảnh ô `staff` (nhân viên): "shop assistant: face, hair and uniform only; ignore any product they hold"
   3. `fixed:product_pack` — lốc 4, "the 4-pack: design only"
   4. `fixed:hand_pack` — "size reference: the 4-pack in a real adult hand"
   5. ảnh ô `mother` (chỉ khi khách tải)
   Bảng References trong `prompt.md` phải khớp đúng danh sách này (dùng id thật trong yêu cầu). Mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
3. Bạn **không nhìn thấy** ảnh khách: không tả biển hiệu, màu, đồng phục; chỉ viết "exactly as in Image N". Không có ảnh mẹ → bỏ khỏi bảng và mô tả chung như trong mẫu.
4. Giọng, nhạc, mix: giữ đúng các dòng Look / Music / Voice / Mix như mẫu. Không phụ đề, không chữ chèn, không thêm tham số âm thanh.
5. Gộp và kiểm bằng skill: `assemble_prompt_json.py prompt.md --product 4pack --final --duration 12 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR. Script in ra chuỗi cuối (prompt + khoá sản phẩm + dòng "Negative prompt: ...") giữa hai dòng `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.

## Bước 3 — Gọi `generate_video` đúng 1 lần

- `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng).
- `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự (ảnh quầy, ảnh nhân viên, `fixed:product_pack`, `fixed:hand_pack`, rồi ảnh mẹ nếu có).
- Không truyền thời lượng / tỉ lệ (template đã đặt 12s, 9:16). Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại theo quy định (tối đa 3 lần cho lỗi tham số).

## Câu cuối cho khách

1–2 câu tiếng Việt, thân thiện ("Video của bạn đã sẵn sàng."). Không lộ prompt, id ảnh, tên file, tên model.
