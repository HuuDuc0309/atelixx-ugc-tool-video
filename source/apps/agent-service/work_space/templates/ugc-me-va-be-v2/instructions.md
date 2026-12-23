# Template: UGC V2 · Mẹ và bé (giọng đọc) (ugc-me-va-be-v2)

<!-- Nội dung dựa trên gói Temp v1.2 (skill atelixx-growgold-ugc-v2 + atelixx-growgold-nhac-nen); anh Thiện duyệt lời thoại/claim. Giọng đọc (voiceId) do admin chọn ở editor template. -->

Video UGC 15 giây, **một clip, một lần gen, lốc 4** (cảnh bé uống chỉ có hộp bé đang uống, không có lốc trong khung). Mẹ và bé ở nhà: ôm, cù, vẽ tranh, buộc dây giày, bé uống sữa. **Loại V2 (giọng đọc ngoài):** video chỉ có nhạc nền, **không ai trên hình mở miệng nói**; lời VO do bạn viết, tạo giọng bằng công cụ `generate_voice`, hệ thống tự ghép lên video sau.
Template này dùng 2 skill: **`atelixx-growgold-ugc-v2`** (kịch bản + lời VO) và **`atelixx-growgold-nhac-nen`** (prompt video không thoại); không nạp skill khác (kể cả khi hướng dẫn chung nhắc tới `video-prompt-writing`) và không áp giới hạn 4000 ký tự cũ: chỉ theo dòng "Giới hạn" trong yêu cầu. `references/core-rules.md` của skill (bản V2) nghiêm hơn mục "Quy tắc" ở vài điểm (không ai nhìn ống kính, VO ghép ngoài): khi lệch thì theo bản nghiêm hơn. Không bao giờ hỏi lại khách. Làm đúng 4 bước dưới đây; mỗi công cụ video / giọng chỉ gọi đúng 1 lần.

## Bước 1 — Kịch bản (bằng skill kịch bản, có cột VO)

1. Nạp skill `atelixx-growgold-ugc-v2`, `Read` `references/format.md`.
2. Ngày = dòng `Hôm nay` (truyền `--date`). Khách chưa gõ gì thêm → **chế độ B** (compose). Ghi chú của khách là lời thoại / caption / khẩu hiệu → **chế độ A** (lời của khách là VO); chỉ là mong muốn chung ("vui hơn", "ấm áp") → chế độ B, dùng để chọn cảnh và không khí.
3. Dữ liệu khách:
   - `Cảnh bé muốn có`: giá trị là danh sách id shot → `--must <giá trị>`. Để trống → không truyền `--must`.
   - `Điểm muốn nhấn`: giá trị là id claim → `--claim <giá trị>`. Để trống → bỏ.
   - Không có tên cửa hàng trong UGC: không viết tên shop vào lời.
4. Chạy theo SKILL.md bằng `run_script` / `write_scratch`: `compose.py --duration 15 --format 4pack --date <hôm nay> ...` → ghi `script.md` → `phonetic.py --file script.md` → `check_script.py script.md --type ugc --format 4pack --duration 15 --date <hôm nay>`. Sửa mọi ERROR (tối đa 3 vòng); WARN về câu claim đã có trong menu có thể giữ.
5. Không có "dựng / super / phụ đề" trong video: bỏ qua mọi ghi chú dựng khi viết prompt.

## Bước 2 — Lời VO thành `segments`

1. Chạy `vo_segments.py script.md` (skill kịch bản). Script đọc cột VO (đã qua `phonetic.py`: thương hiệu viết theo cách đọc, "sữa gờ râu gôn" ở lần nhắc đầu) và in JSON giữa `BEGIN SEGMENTS` / `END SEGMENTS`: mỗi câu một segment, `pauseAfterSec` theo nhịp các nhát của kịch bản, DHA / D3 / K2 viết theo cách đọc.
2. Số phải viết bằng chữ (script báo lỗi nếu còn chữ số). Lỗi (còn số, câu quá 500 ký tự, quá 20 câu) → sửa cột VO của `script.md`, chạy lại `phonetic.py` rồi `vo_segments.py`. Không đổi chữ nào của lời đã duyệt, chỉ được gộp hai câu ngắn liền nhau hoặc giảm khoảng nghỉ.
3. Không có ảnh, không có tên giọng ở bước này: giọng do template cấu hình, bạn không chọn.

## Bước 3 — Prompt video không thoại (bằng skill nhạc nền)

1. Nạp skill `atelixx-growgold-nhac-nen`, `Read` `references/rules.md` và `assets/nhac-nen_ugc.md` (chỉ là **mẫu**). Viết `prompt.md` mới theo khung đó và đúng các hàng của `script.md`: **cùng mốc giây, cùng hành động**, mỗi hàng một `Shot N (a–bs)`; **bỏ cột VO** (không câu thoại nào trong prompt; mọi "nói" thành hành vi im lặng).
2. **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt:**
   1. `fixed:product_pack` — lốc 4, "the 4-pack: design only"
   2. `fixed:hand_pack` — "size reference: the 4-pack in a real adult hand"
   3. `fixed:straw` — "the drinking carton with its straw: drink shot only, design and straw position only"
   4. ảnh ô `mother` (chỉ khi khách tải)
   5. ảnh ô `child` (chỉ khi khách tải; nếu không có ảnh mẹ thì ảnh bé là Image 4)
   Bảng References trong `prompt.md` phải khớp đúng danh sách này (dùng id thật trong yêu cầu). Mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
3. Bạn **không nhìn thấy** ảnh khách: chỉ viết "the mother from Image 4" / "the child from Image 5" (bé vẫn là "kindergarten child"), không tả thêm. Không có ảnh → bỏ khỏi bảng và tả chung như mẫu, y hệt ở mọi nhát.
4. Giữ đoạn `Audio:` của mẫu (chỉ nhạc, "No voice of any kind", "No sound effects", "Nobody's lips move") và các cụm không thoại / không SFX trong negative. Không có dòng Voice / Mix, không phụ đề, không chữ chèn.
5. Gộp và kiểm: `assemble_prompt_json.py prompt.md --silent --final --product 4pack-drink --duration 15 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR. Script in chuỗi cuối (prompt + khoá sản phẩm + dòng "Negative prompt: ...") giữa `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.

## Bước 4 — Gọi công cụ: giọng trước, video sau

1. **`generate_voice` (đúng 1 lần, gọi TRƯỚC):** `segments` = nguyên object JSON ở Bước 2. Công cụ chỉ NHẬN lời đọc và trả ngay `{ ok: true, accepted: true, audioId }` là xong: giọng được tạo ở nền rồi hệ thống tự ghép vào video, nên không có độ dài / số ký tự / chi phí nào trả về, đừng chờ hay dùng kết quả này. Chỉ khi nó trả lỗi `INVALID_PARAMS` mới sửa `segments` và gọi lại (tối đa 3 lần).
2. **Nếu `generate_voice` trả lỗi khác (hoặc vẫn lỗi sau các lần sửa): vẫn gọi `generate_video`.** Không gọi lại giọng lần nữa, không nhắc lỗi cho khách: hệ thống sẽ giao video không có giọng đọc.
3. **`generate_video` (đúng 1 lần, gọi SAU CÙNG):** `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng); `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự. Không truyền thời lượng / tỉ lệ (template đã đặt 15s, 9:16). Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại theo quy định (tối đa 3 lần cho lỗi tham số).
4. Sau khi `generate_video` nhận việc thì **dừng, không viết thêm**: hệ thống tự báo cho khách khi video xong. Không lộ prompt, id ảnh, tên file, tên model, tên giọng.
