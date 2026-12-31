# Luật về LỜI VÀ GIỌNG (cột VO) · Retailer V2

Nơi duy nhất ghi luật về lời. Dùng khi viết lại câu trong `script.md`.

## 1. Câu được sửa, câu không được đổi
Dòng `META:` cuối output của compose ghi `role` của từng câu.
- **Câu mềm** (`hook`, `season`, `proof`, `cta`, `other`, `deal`): viết lại cho tự nhiên, ít lặp; giữ câu cũ nếu đã hay. Câu đứng yên ở các hàng cũ (hàng `↳` đi theo). Được bỏ (để trống ô VO), trừ `cta` và `deal` (câu `deal` giữ đúng chữ ưu đãi). Nhát đang không lời được thêm một câu mềm ngắn. Bỏ một câu thì bù chữ ở câu khác, giữ cả video trên sàn (mục 6).
- **Câu cứng** (`claim`, `claim2`; hai claim có thể đã gộp thành một câu): giữ nguyên từng chữ, không bỏ; chỉ được thêm / bỏ từ nối đứng **trước** câu, không chen chữ vào trong.
- **Câu đã duyệt** (META có `"keep":true`): giữ nguyên từng chữ, không bỏ, không đổi chỗ, không chen câu vào giữa cặp (câu mở và câu đi ngay sau nó). Chỉ đổi khi khách dặn cách xưng hô khác: thay đúng chữ xưng hô.
- **Câu ghi chú** (`note`, chỉ có khi compose với `--note-line`): chỗ trống `VO (ghi chú): "[GHI CHÚ KHÁCH …]"` sau khối claim, trước câu chốt, bắt buộc viết (mục 2).
- Giọng đọc **liền một mạch**: câu không cần khớp nhát, nhưng giữ **thứ tự câu** theo bảng. Câu trải nhiều nhát được (hàng `↳`); nhát không bắt buộc có lời. Không emoji. Cách viết thương hiệu, tên shop và ưu đãi khách gõ cũng giữ nguyên chữ.
- Người nói luôn ghi `VO:` (không "NV:", "Mẹ:").

## 2. Ghi chú thêm của khách
Là thông tin, không phải lời để dán. **Đọc và xếp loại trước khi compose:**

| Ghi chú | Gồm | Làm |
|---|---|---|
| **Có ý nghĩa** | khuyến mãi và thời hạn, sản phẩm / vị mới, sự kiện shop, khu vực, thông điệp cụ thể | compose thêm `--note-line`: kịch bản có **một câu riêng** cho ghi chú |
| **Vô nghĩa** | chào hỏi, đùa, lan man, hỏi bot, spam, chửi, không liên quan sản phẩm ("hello tôi đẹp trai") | compose như thường, bỏ im lặng |

- Lẫn lộn → chỉ giữ phần có ích.
- Không cần `--note-line`: ghi chú chỉ dặn cách xưng hô, hoặc chỉ lặp lại tên shop / ưu đãi đã gõ ở ô riêng.
- Vướng luật ("tốt nhất", claim sức khoẻ ngoài menu, tuổi, giá tiền, điều kiện quà) → nói lại cho đúng luật; không được thì bỏ, ghi `[CẦN DUYỆT: ...]` ("mua 2 tặng 1" là khuyến mãi: dùng).

**Viết câu riêng:**
- Thay đúng phần `[...]`; giữ nhãn `VO (ghi chú):`, dòng header `- Câu ghi chú:`, hàng `↳` và mốc giây.
- Viết lại cho hay, giọng shop; **đủ ý, đủ ngày và con số** ("27/12", không cắt thành "27"); không thêm điều khách không nói.
- Chỗ trống có `ƯU ĐÃI «…»`: câu này phải đọc **đúng chữ ưu đãi** đó cùng ý ghi chú (một câu; hai ý rời nhau thì 2 câu ngắn).
- **Viết sát số âm tiết lớn nhất** ghi ở chỗ trống và **không cắt chữ** các câu compose đã viết. Ghi chú nhiều ý được viết 2 câu trong cùng ô.
- Không vừa: bỏ chữ đệm của chính câu này, rồi bỏ từ nối / `proof` / `season` ở câu khác; được dài hơn chỗ trống một chút nếu cả video không quá trần. **Không bỏ, không nói lược ưu đãi, ngày, con số.** Chỉ khi đã bỏ hết phần phụ mà vẫn quá mới bỏ ý phụ của ghi chú (sự kiện shop, khu vực) và ghi `[CẦN DUYỆT]`.
- Compose in `GHI CHÚ: không chừa được…` → đưa ý vào câu mềm (bỏ `season` / `proof` trước; câu `deal` giữ nguyên), không truyền `--note-line` khi check.

Thêm vào header 1 dòng: `- Từ ghi chú khách: <đã dùng / đã bỏ>` (hoặc `không có`). `[CẦN DUYỆT]` chỉ ghi ở header, không vào lời hay prompt.

## 3. Thương hiệu, tên shop, ưu đãi
- Đọc sao viết vậy, chữ thường: **grow gold** / **Abbott grow gold**. Lần nhắc đầu có "sữa" ngay trước (**sữa grow gold**), nên đặt ở câu mở.
- Tên shop: chỉ tên khách gõ ở ô "Tên cửa hàng". Trống thì xưng "shop em" / "cửa hàng em". Không đoán, không bịa, không viết `[TÊN SHOP]`.
- Ưu đãi khách gõ: đọc **đúng chữ, một lần**, sau khối claim: trong câu ghi chú, hoặc (không có ghi chú) ở câu `deal` riêng ngay trước câu chốt. Không đưa vào câu mở. Thiếu = ERROR. Không gõ thì không có lời ưu đãi.

## 4. Claim, số, ngày
- Không bịa: giá, quà, voucher, phần trăm, điều kiện, số bán, ưu đãi, trend. Claim ngoài menu không đưa vào lời.
- Ít nhất **2 claim khác nhau**, mỗi claim một câu, một nhát (thường: canxi / chiều cao + trí não, hoặc đạm sau câu canxi). Vào dinh dưỡng sớm.
- Claim và ưu đãi chỉ lấy trong menu (`assets/products/`): lốc 4 không dùng "năm loại Canxi", "26 vitamin", voucher 200k (chỉ thùng); Canxi Citrat / D3 K2 đi kèm "bản mới / bản cải tiến"; vị vani, xuất xứ Hoa Kỳ, pha sẵn, hàng 3A không thay được claim; "đang có ưu đãi" chung chung không tính; giá sau ưu đãi chỉ khi là giá thật được duyệt; quà đúng món, đúng điều kiện khách đưa. Nói "hệ chất xơ kép Synergy 1", không "Synergy 1" một mình.
- Số liệu bán, giá, quà, voucher do khách đưa: liệt kê dưới bảng ở mục `Shop / khách xác nhận`.
- Số được nói về sữa: **20%** chỉ khi đủ cả ba ý (Canxi Citrat + tăng khả năng hấp thu Canxi + so với công thức trước / bản cũ); **292mg** Canxi mỗi hộp; "nạp trăm phần, chỉ hấp thu chừng sáu mươi"; "Abbott Hoa Kỳ hơn hai mươi lăm năm". Không số nào khác.
- Được nói: chiều cao, cao lớn, xương, não bộ, trí não, "giúp tăng", đề kháng (chỉ nhắc qua).
- Công thức: "bản mới / bản cải tiến"; không nói "nâng cấp công dụng". Biệt danh: chỉ "dòng Hươu quen thuộc" (không "hươu quốc dân").
- Không nói: "hoá đơn đầy đủ", số thùng đã bán, "hot trên TikTok", "không làm mom thất vọng".
- Chưa được duyệt: cân nặng / tăng cân, thần kinh, miễn dịch, tiêu hoá, ngủ ngon, nóng bón.
- Chữ số viết nguyên được ("27/12", "20%", "mua 2 lốc tặng 1 lốc").
- Ngày / thời hạn giữ **đủ ngày và tháng**, đặt ở câu ghi chú. Thiếu chỗ thì bỏ phần phụ ở câu khác, không bỏ ngày, không cắt cụt số.

## 5. Từ cấm (TikTok)
- Không "nhất / số 1 / top"; thay bằng "được tin dùng rộng rãi", "nhiều mẹ Việt lựa chọn", "bán chạy". Số liệu bán chỉ khi khách gõ.
- Không so sánh hơn ("tốt hơn" → "tốt").
- Không nêu tuổi → "bé đi mẫu giáo" / "cho bé đi học". Không "khai giảng", "chào cờ". Không "ngày đôi" → "sale lớn".
- Chỉ mua trong app (giỏ hàng, góc trái, nhắn shop): không Zalo, Facebook, Shopee, sàn khác, số điện thoại, địa chỉ, web, QR. Khách ghi địa chỉ thì chỉ nói khu vực.
- Không né luật bằng viết sai chính tả, emoji, viết tắt: nói nhẹ hơn, giữ ý.
- Chỉ nhắc dịp đang diễn ra hoặc sắp tới trong 21 ngày (dòng `NGÀY` của compose); dịp ngoài mùa chỉ nhắc như chuyện đã qua, trừ sự kiện riêng của shop do khách ghi.

## 6. Độ dài
Video nói nhiều, liền mạch như clip bán hàng: giọng đọc một hơi (không ngắt nghỉ giữa các câu) và được tua nhanh khi ghép.
- Chỉ tính **tổng cả video**: trong khoảng **sàn – trần** = `min_rate` / `max_rate` (`assets/types.json`) × tốc độ giọng × độ dài (dòng `NGÂN SÁCH LỜI`; 15s ở 1.3x: 67–85, **nhắm 76–85**). Trên trần = ERROR (lời bị cụt); dưới sàn hoặc dưới mức nhắm = WARN (video im cuối). Giữ độ dài compose, đừng rút câu khi không quá trần.
- Một câu (giữa hai dấu chấm) không quá `line_max` = 40 âm tiết (vừa claim dài nhất đã duyệt); câu tự viết nên ≤ 25.
- Đếm âm tiết theo cách đọc: tiếng Việt 1; Canxi, vani, D3, K2 = 2; DHA, Tryptophan = 3; "27/12" = 7; "20%" = 4.
- Thứ tự rút gọn khi quá trần: bỏ từ nối, rồi chữ đệm ở câu mềm, rồi một câu `proof` / `season`; không đụng claim, ưu đãi, ghi chú, ngày, số. Sửa vẫn lỗi thì trả lại câu compose.

## 7. Giọng điệu
- Ấm, vui, giọng người bán đang kể chuyện: xưng "em", gọi người nghe là "mom / các mom" (khách dặn khác trong ghi chú thì theo khách); "mẹ" chỉ dùng khi nói về người khác; cuối câu "nha / nè / đó / nhé"; mỗi câu một ý. Không "quý khách", "kính mời".
- Mạch: câu kéo chú ý → công dụng → lý do chọn → ưu đãi / ghi chú → lời mời mua.
- **Từ nối** để nghe như một người đang nói ("mà", "chuyện là", "chưa kể", "vậy nên", "sẵn đang có"): compose đã đặt sẵn, giữ lại. Cả video 2–3 chỗ (tính cả từ gộp 2 claim), không đặt ở câu mở hay câu `keep`, không dùng "nhất" hay chữ gợi kết quả / so sánh ("nhờ vậy", "hơn nữa là tốt hơn").
- Câu mở và cta không bắt đầu cùng một từ. "Pha sẵn" không làm câu mở.
- CTA giữ từ mua trong app (giỏ hàng, góc trái), kiểu "săn", "rinh", "giá hời"; không "đặt ngay".

## 8. Ví dụ
| Ghi chú | Câu riêng (`--note-line`) | Header |
|---|---|---|
| "Ưu đãi mùa noel đến hết 27/12" | "Ưu đãi mùa Noel tới hết 27/12 thôi nha các mom!" | dùng ưu đãi, thời hạn |
| "sữa mới có thêm vị vani, sale sập sàn đến hết thứ 3 tuần sau" | "Có thêm vị vani mới, sale sập sàn tới hết thứ 3 tuần sau nha!" | dùng vị mới, sale, thời hạn |
| "shop mình ở Gò Vấp, mua 2 lốc tặng 1 lốc, sữa tốt nhất cho bé" | "Shop em ở Gò Vấp đang mua 2 lốc tặng 1 lốc nha mom!" | dùng khu vực, ưu đãi. [CẦN DUYỆT: "tốt nhất"] |
| "hello, tôi đẹp trai" | (không dùng cờ) | không dùng |

## Thêm luật mới ở đây
Mỗi luật một dòng. Chỗ nào khác các mục trên thì theo luật ở đây.

-
