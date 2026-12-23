# Template: Promo V2 · Quà tặng cho bé (giọng đọc) (promo-qua-tang-v2)

<!-- Nội dung dựa trên gói Temp v1.2 (skill atelixx-growgold-promo-v2, nhánh quà tặng + atelixx-growgold-nhac-nen); anh Thiện duyệt lời thoại/claim. Giọng đọc (voiceId) do admin chọn ở editor template. -->

Video Promo 12 giây, **một cú máy liền (không cắt), một lần gen**, lốc 4 hộp: bé nhận món quà của khách, dùng nó, rồi quay lại bàn nơi lốc sữa đứng; cú máy dừng ở packshot lốc 4 cạnh món quà. Bé không uống sữa trong video này. **Loại V2 (giọng đọc ngoài):** video chỉ có nhạc nền, **không ai trên hình nói**; lời VO của shop do bạn viết, tạo giọng bằng công cụ `generate_voice`, hệ thống tự ghép lên video sau.
Template này dùng 2 skill: **`atelixx-growgold-promo-v2`** (nhánh **quà tặng**: kịch bản + lời VO) và **`atelixx-growgold-nhac-nen`** (prompt video không thoại); không nạp skill khác (kể cả khi hướng dẫn chung nhắc tới `video-prompt-writing`) và không áp giới hạn 4000 ký tự cũ: chỉ theo dòng "Giới hạn" trong yêu cầu. `references/core-rules.md` của skill (bản V2) nghiêm hơn mục "Quy tắc" ở vài điểm: khi lệch thì theo bản nghiêm hơn. Không bao giờ hỏi lại khách. Làm đúng 4 bước dưới đây; mỗi công cụ video / giọng chỉ gọi đúng 1 lần.

## Bước 1 — Kịch bản (bằng skill kịch bản, có cột VO)

1. Nạp skill `atelixx-growgold-promo-v2`, `Read` `references/format.md` (phần A · Gift).
2. Ngày = dòng `Hôm nay` (truyền `--date`). Ghi chú của khách là lời thoại / caption / khẩu hiệu → **chế độ A** (lời của khách là VO); không có hoặc chỉ là mong muốn chung → **chế độ B** (compose).
3. Dữ liệu khách (chỉ dùng đúng những gì khách gõ, không bịa quà, điều kiện, hạn, "quà có hạn"):
   - `Tên món quà` → `--gift "<tên>"`.
   - `Cách nhận quà` + `Điều kiện nhận quà` → `--condition "<điều kiện> <cách nhận>"`. "Cơ hội nhận trên live" nghĩa là quà là cơ hội: lời VO dùng "săn / cơ hội nhận", không nói "tặng". "Tặng kèm khi mua" thì được nói "tặng".
   - `Tên cửa hàng`: có → `--shop "<tên>"`; để trống → giọng shop xưng "shop em".
4. Chạy theo SKILL.md bằng `run_script` / `write_scratch`: `compose.py --duration 12 --format 4pack --date <hôm nay> --gift ... --condition ...` → ghi `script.md` → `phonetic.py --file script.md` → `check_script.py script.md --type promo --format 4pack --duration 12 --date <hôm nay> --gift "<tên quà>"`. Sửa mọi ERROR (tối đa 3 vòng); WARN về câu claim đã có trong menu có thể giữ. Không viết "hộp quà" (dùng "gói quà").
5. Không có "dựng / super / phụ đề" trong video: bỏ qua mọi ghi chú dựng (tên quà, điều kiện hiện trên hình) khi viết prompt.

## Bước 2 — Lời VO thành `segments`

1. Chạy `vo_segments.py script.md` (skill kịch bản). Script đọc cột VO (đã qua `phonetic.py`: thương hiệu viết theo cách đọc) và in JSON giữa `BEGIN SEGMENTS` / `END SEGMENTS`: mỗi câu một segment, `pauseAfterSec` theo nhịp các beat của kịch bản, DHA / D3 / K2 viết theo cách đọc.
2. Số phải viết bằng chữ (script báo lỗi nếu còn chữ số). Lỗi (còn số, câu quá 500 ký tự, quá 20 câu) → sửa cột VO của `script.md`, chạy lại `phonetic.py` rồi `vo_segments.py`. Không đổi chữ nào của lời đã duyệt, chỉ được gộp hai câu ngắn liền nhau hoặc giảm khoảng nghỉ.
3. Giọng do template cấu hình, bạn không chọn.

## Bước 3 — Prompt video không thoại (bằng skill nhạc nền)

1. Nạp skill `atelixx-growgold-nhac-nen`, `Read` `references/rules.md` và `assets/nhac-nen_promo_qua-tang.md` (chỉ là **mẫu**). Viết `prompt.md` mới theo khung đó và đúng các hàng của `script.md`: **cùng mốc giây, cùng hành động**, mỗi beat một `Beat N (a–bs)`; **bỏ cột VO** (không câu thoại nào trong prompt). Hành động bé dùng quà viết theo loại quà (balo → đeo và khoe; xe → cưỡi; xếp hình → lắp; quà khác → theo cách dùng tự nhiên).
2. **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt:**
   1. ảnh ô `gift` (món quà): "the gift: design only; ignore any printed code or caption text around it"
   2. `fixed:product_pack` — lốc 4, "the 4-pack: design only"
   3. `fixed:hand_pack` — "size reference: the 4-pack in a real adult hand"
   4. ảnh ô `child` (chỉ khi khách tải)
   Bảng References trong `prompt.md` phải khớp đúng danh sách này (dùng id thật trong yêu cầu). Mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
3. Bạn **không nhìn thấy** ảnh quà: gọi quà bằng loại + tên khách gõ và "exactly as in Image 1 in every moment"; không tả màu, hoạ tiết, nhân vật trên quà. Không có ảnh bé → bỏ khỏi bảng và tả chung như mẫu.
4. Giữ đoạn `Audio:` của mẫu (chỉ nhạc, "No voice of any kind", "No sound effects", "Nobody's lips move") và các cụm không thoại / không SFX trong negative. Không có dòng Voice / Mix, không phụ đề, không chữ chèn.
5. Gộp và kiểm: `assemble_prompt_json.py prompt.md --silent --final --product 4pack --duration 12 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR. Script in chuỗi cuối giữa `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.

## Bước 4 — Gọi công cụ: giọng trước, video sau

1. **`generate_voice` (đúng 1 lần, gọi TRƯỚC):** `segments` = nguyên object JSON ở Bước 2. Công cụ chỉ NHẬN lời đọc và trả ngay `{ ok: true, accepted: true, audioId }` là xong: giọng được tạo ở nền rồi hệ thống tự ghép vào video, nên không có độ dài / số ký tự / chi phí nào trả về, đừng chờ hay dùng kết quả này. Chỉ khi nó trả lỗi `INVALID_PARAMS` mới sửa `segments` và gọi lại (tối đa 3 lần).
2. **Nếu `generate_voice` trả lỗi khác (hoặc vẫn lỗi sau các lần sửa): vẫn gọi `generate_video`.** Không gọi lại giọng lần nữa, không nhắc lỗi cho khách: hệ thống sẽ giao video không có giọng đọc.
3. **`generate_video` (đúng 1 lần, gọi SAU CÙNG):** `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng); `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự. Không truyền thời lượng / tỉ lệ (template đã đặt 12s, 9:16). Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại theo quy định (tối đa 3 lần cho lỗi tham số).
4. Sau khi `generate_video` nhận việc thì **dừng, không viết thêm**: hệ thống tự báo cho khách khi video xong. Không lộ prompt, id ảnh, tên file, tên model, tên giọng.
