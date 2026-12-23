# Template: Retailer V2 · Tư vấn tại quầy (giọng đọc) (retailer-tu-van-quay-v2)

<!-- Nội dung dựa trên gói Temp v1.2 (skill atelixx-growgold-retailer-v2 + atelixx-growgold-nhac-nen); anh Thiện duyệt lời thoại/claim. Giọng đọc (voiceId) do admin chọn ở editor template. -->

Video Retailer 15 giây, **một clip, một lần gen, lốc 4**, nhịp cắt nhanh: nhân viên đứng sau quầy bán hàng, tư vấn cho **một** mẹ khách (không có khách khác trong tiệm), ngón tay chỉ khiên Canxi 20%, packshot, tính tiền, trao lốc; xen một cảnh phụ bé uống sữa ở nhà (chỉ có hộp bé uống, không có lốc). **Loại V2 (giọng đọc ngoài):** video chỉ có nhạc nền, **không ai trên hình nói ra tiếng** (nhân viên tư vấn chỉ "nói" tua nhanh, không tiếng); lời VO do bạn viết, tạo giọng bằng công cụ `generate_voice`, hệ thống tự ghép lên video sau.
Template này dùng 2 skill: **`atelixx-growgold-retailer-v2`** (kịch bản + lời VO) và **`atelixx-growgold-nhac-nen`** (prompt video không thoại); không nạp skill khác (kể cả khi hướng dẫn chung nhắc tới `video-prompt-writing`) và không áp giới hạn 4000 ký tự cũ: chỉ theo dòng "Giới hạn" trong yêu cầu. `references/core-rules.md` của skill (bản V2) nghiêm hơn mục "Quy tắc" ở vài điểm (không ai nhìn ống kính, không khách khác, mỗi nhát đổi góc máy): khi lệch thì theo bản nghiêm hơn. Không bao giờ hỏi lại khách. Làm đúng 4 bước dưới đây; mỗi công cụ video / giọng chỉ gọi đúng 1 lần.

## Bước 1 — Kịch bản (bằng skill kịch bản, có cột VO)

1. Nạp skill `atelixx-growgold-retailer-v2`, `Read` `references/format.md`.
2. Ngày = dòng `Hôm nay` (truyền `--date`). Khách chưa gõ lời thoại → **chế độ B** (compose). Ghi chú của khách là lời thoại / caption / khẩu hiệu → **chế độ A** (lời của khách là VO); chỉ là mong muốn chung → chế độ B.
3. Dữ liệu khách:
   - `Tên cửa hàng`: có → `--shop "<tên>"` và lời VO gọi đúng tên đó; để trống → không có tên, xưng "shop em". Không đoán tên từ ảnh.
   - `Ưu đãi muốn nhắc`: có → `--deal "<đúng chữ khách gõ>"` (số viết bằng chữ trong lời); để trống → không có lời ưu đãi. Không tự bịa ưu đãi, giá, quà.
   - `Điểm muốn nhấn`: giá trị là id claim → `--claim <giá trị>`; để trống → bỏ.
4. Chạy theo SKILL.md bằng `run_script` / `write_scratch`: `compose.py --duration 15 --format 4pack --date <hôm nay> ...` → ghi `script.md` → `phonetic.py --file script.md` → `check_script.py script.md --type retailer --format 4pack --duration 15 --date <hôm nay> [--shop ...] [--deal ...]`. Sửa mọi ERROR (tối đa 3 vòng); WARN về câu claim đã có trong menu có thể giữ. Khách có gõ ưu đãi mà không câu VO nào nhắc → chạy lại `compose.py` với `--seed` khác (tối đa 3 lần) hoặc sửa một câu cho nhắc đúng chữ khách gõ.
5. Không có "dựng / super / phụ đề" trong video: bỏ qua mọi ghi chú dựng khi viết prompt.

## Bước 2 — Lời VO thành `segments`

1. Chạy `vo_segments.py script.md` (skill kịch bản). Script đọc cột VO (đã qua `phonetic.py`: thương hiệu viết theo cách đọc, "sữa gờ râu gôn" ở lần nhắc đầu) và in JSON giữa `BEGIN SEGMENTS` / `END SEGMENTS`: mỗi câu một segment, `pauseAfterSec` theo nhịp các nhát của kịch bản, DHA / D3 / K2 viết theo cách đọc.
2. Số phải viết bằng chữ (script báo lỗi nếu còn chữ số). Lỗi (còn số, câu quá 500 ký tự, quá 20 câu) → sửa cột VO của `script.md`, chạy lại `phonetic.py` rồi `vo_segments.py`. Không đổi chữ nào của lời đã duyệt, chỉ được gộp hai câu ngắn liền nhau hoặc giảm khoảng nghỉ.
3. Giọng do template cấu hình, bạn không chọn.

## Bước 3 — Prompt video không thoại (bằng skill nhạc nền)

1. Nạp skill `atelixx-growgold-nhac-nen`, `Read` `references/rules.md` và `assets/nhac-nen_retailer.md` (chỉ là **mẫu**). Viết `prompt.md` mới theo khung đó và đúng các hàng của `script.md`: **cùng mốc giây, cùng hành động**, mỗi hàng một `Shot N (a–bs)`; **bỏ cột VO** (không câu thoại nào trong prompt; "tư vấn / giới thiệu" thành hành vi: nhìn, chạm, gật nhẹ; riêng nhân viên tư vấn được "nói" tua nhanh không tiếng như mẫu).
2. **Thứ tự ảnh = thứ tự `referenceImageIds` = số "Image N" trong prompt:**
   1. ảnh ô `store` (quầy cửa hàng): "store counter plate: the background of every store shot, reproduced exactly"
   2. ảnh ô `staff` (nhân viên): "shop assistant: face, hair and uniform only; ignore any product they hold"
   3. `fixed:product_pack` — lốc 4, "the 4-pack: design only"
   4. `fixed:hand_pack` — "size reference: the 4-pack in a real adult hand"
   5. `fixed:straw` — "the drinking carton with its straw: drink shot only, design and straw position only"
   6. ảnh ô `mother` (chỉ khi khách tải)
   7. ảnh ô `child` (chỉ khi khách tải; thiếu ảnh mẹ thì ảnh bé là Image 6)
   Bảng References trong `prompt.md` phải khớp đúng danh sách này (dùng id thật trong yêu cầu). Mỗi ảnh có một câu trong prompt nói nó dùng làm gì.
3. Bạn **không nhìn thấy** ảnh khách: không tả biển hiệu, màu, đồng phục; chỉ viết "exactly as in Image N". Không có ảnh mẹ / bé → bỏ khỏi bảng và tả chung như mẫu (y hệt ở mọi nhát). Trong tiệm chỉ có nhân viên và một mẹ khách.
4. Giữ đoạn `Audio:` của mẫu (chỉ nhạc, "No voice of any kind", "No sound effects", "Nobody's lips move") và các cụm không thoại / không SFX trong negative. Không có dòng Voice / Mix, không phụ đề, không chữ chèn. Cảnh bé uống: không có lốc.
5. Gộp và kiểm: `assemble_prompt_json.py prompt.md --silent --final --product 4pack-drink --duration 15 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR (mẫu Retailer dài, gần sát giới hạn 15000: nếu vượt, rút gọn các đoạn Acting / Camera style / lời tả nhát trước, không bỏ khối sản phẩm, kích thước, Audio). Script in chuỗi cuối giữa `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.

## Bước 4 — Gọi công cụ: giọng trước, video sau

1. **`generate_voice` (đúng 1 lần, gọi TRƯỚC):** `segments` = nguyên object JSON ở Bước 2. Công cụ chỉ NHẬN lời đọc và trả ngay `{ ok: true, accepted: true, audioId }` là xong: giọng được tạo ở nền rồi hệ thống tự ghép vào video, nên không có độ dài / số ký tự / chi phí nào trả về, đừng chờ hay dùng kết quả này. Chỉ khi nó trả lỗi `INVALID_PARAMS` mới sửa `segments` và gọi lại (tối đa 3 lần).
2. **Nếu `generate_voice` trả lỗi khác (hoặc vẫn lỗi sau các lần sửa): vẫn gọi `generate_video`.** Không gọi lại giọng lần nữa, không nhắc lỗi cho khách: hệ thống sẽ giao video không có giọng đọc.
3. **`generate_video` (đúng 1 lần, gọi SAU CÙNG):** `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng); `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự. Không truyền thời lượng / tỉ lệ (template đã đặt 15s, 9:16). Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại theo quy định (tối đa 3 lần cho lỗi tham số).
4. Sau khi `generate_video` nhận việc thì **dừng, không viết thêm**: hệ thống tự báo cho khách khi video xong. Không lộ prompt, id ảnh, tên file, tên model, tên giọng.
