# Luật về LỜI VÀ GIỌNG (cột VO) · Retailer V2

Nơi duy nhất ghi luật về lời. Dùng khi viết lại câu trong `script.md`.

## 1. Câu được sửa, câu không được đổi
Dòng `META:` cuối output của compose ghi `role` của từng câu.
- **Câu mềm** (`hook`, `season`, `proof`, `cta`, `other`): viết lại cho tự nhiên, ít lặp; giữ câu cũ nếu đã hay. Câu đứng yên ở các hàng cũ (hàng `↳` đi theo). Được bỏ (để trống ô VO), trừ `cta`. Nhát đang không lời được thêm một câu mềm ngắn. Bỏ một câu thì bù chữ ở câu khác, giữ cả video trên sàn (mục 6).
- **Câu cứng** (`claim`, `claim2`): giữ nguyên từng chữ, không bỏ.
- **Câu ghi chú** (`note`, chỉ có khi compose với `--note-line`): chỗ trống `VO (ghi chú): "[GHI CHÚ KHÁCH: …]"`, bắt buộc viết (mục 2).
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
- Dài trong khoảng âm tiết ghi ở chỗ trống; ghi chú nhiều ý được viết 2 câu trong cùng ô. Không vừa: bỏ chữ đệm, rồi ý phụ (ưu tiên khuyến mãi và thời hạn > sản phẩm / vị mới > sự kiện shop > khu vực). Vẫn không vừa mà là ý chính: được dài hơn chút, rút câu mềm khác sao cho cả video không quá trần.
- Compose in `GHI CHÚ: không chừa được…` → đưa ý vào câu mềm (bỏ `season` / `proof` trước), không truyền `--note-line` khi check.

Thêm vào header 1 dòng: `- Từ ghi chú khách: <đã dùng / đã bỏ>` (hoặc `không có`). `[CẦN DUYỆT]` chỉ ghi ở header, không vào lời hay prompt.

## 3. Thương hiệu, tên shop, ưu đãi
- Đọc sao viết vậy, chữ thường: **grow gold** / **Abbott grow gold**. Lần nhắc đầu có "sữa" ngay trước (**sữa grow gold**), nên đặt ở câu mở.
- Tên shop: chỉ tên khách gõ ở ô "Tên cửa hàng". Trống thì xưng "shop em" / "cửa hàng em". Không đoán, không bịa, không viết `[TÊN SHOP]`.
- Ưu đãi khách gõ: phải có ít nhất một câu đọc đúng chữ đó. Không gõ thì không có lời ưu đãi.

## 4. Claim, số, ngày
- Không bịa: giá, quà, voucher, phần trăm, điều kiện, số bán, ưu đãi, trend. Claim ngoài menu không đưa vào lời.
- Ít nhất **2 claim khác nhau**, mỗi claim một câu, một nhát (thường: canxi / chiều cao + trí não, hoặc đạm sau câu canxi). Vào dinh dưỡng sớm.
- Claim và ưu đãi chỉ lấy trong menu (`assets/products/`): lốc 4 không dùng "năm loại Canxi", "26 vitamin", voucher 200k (chỉ thùng); Canxi Citrat / D3 K2 đi kèm "bản mới / bản cải tiến"; vị vani, xuất xứ Hoa Kỳ, pha sẵn, hàng 3A không thay được claim; "đang có ưu đãi" chung chung không tính; giá sau ưu đãi chỉ khi là giá thật được duyệt; quà đúng món, đúng điều kiện khách đưa. Nói "hệ chất xơ kép Synergy 1", không "Synergy 1" một mình.
- Số liệu bán, giá, quà, voucher do khách đưa: liệt kê dưới bảng ở mục `Shop / khách xác nhận`.
- Số được nói về sữa: **20%** chỉ khi đủ cả ba ý (Canxi Citrat + tăng khả năng hấp thu Canxi + so với công thức trước / bản cũ); **292mg** Canxi mỗi hộp; "nạp trăm phần, chỉ hấp thu chừng sáu mươi"; "Abbott Hoa Kỳ hơn hai mươi lăm năm". Không số nào khác.
- Được nói: chiều cao, cao lớn, xương, não bộ, trí não, "giúp tăng", đề kháng (chỉ nhắc qua).
- Chưa được duyệt: cân nặng / tăng cân, thần kinh, miễn dịch, tiêu hoá, ngủ ngon, nóng bón.
- Chữ số viết nguyên được ("27/12", "20%", "mua 2 lốc tặng 1 lốc").
- Ngày / thời hạn giữ **đủ ngày và tháng**, đặt ở câu ghi chú (hoặc câu mở cùng ưu đãi). Không vừa thì bỏ cả ý và ghi `[CẦN DUYỆT]`, không cắt cụt số.

## 5. Từ cấm (TikTok)
- Không "nhất / số 1 / top"; thay bằng "được tin dùng rộng rãi", "nhiều mẹ Việt lựa chọn", "bán chạy". Số liệu bán chỉ khi khách gõ.
- Không so sánh hơn ("tốt hơn" → "tốt").
- Không nêu tuổi → "bé đi mẫu giáo" / "cho bé đi học". Không "khai giảng", "chào cờ". Không "ngày đôi" → "sale lớn".
- Chỉ mua trong app (giỏ hàng, góc trái, nhắn shop): không Zalo, Facebook, Shopee, sàn khác, số điện thoại, địa chỉ, web, QR. Khách ghi địa chỉ thì chỉ nói khu vực.
- Không né luật bằng viết sai chính tả, emoji, viết tắt: nói nhẹ hơn, giữ ý.
- Chỉ nhắc dịp đang diễn ra hoặc sắp tới trong 21 ngày (dòng `NGÀY` của compose); dịp ngoài mùa chỉ nhắc như chuyện đã qua, trừ sự kiện riêng của shop do khách ghi.

## 6. Độ dài
Video nói nhiều, liền mạch như clip bán hàng: giọng đọc một hơi (không ngắt nghỉ giữa các câu) và được tua nhanh khi ghép.
- Chỉ tính **tổng cả video**: trong khoảng **sàn – trần** = `min_rate` / `max_rate` (`assets/types.json`) × tốc độ giọng × độ dài (dòng `NGÂN SÁCH LỜI`; 15s ở 1.3x: 67–80). Trên trần = ERROR (lời bị cụt); dưới sàn = WARN (video im cuối). Giữ gần độ dài compose.
- Một câu (giữa hai dấu chấm) không quá `line_max` = 40 âm tiết (vừa claim dài nhất đã duyệt); câu tự viết nên ≤ 25.
- Đếm âm tiết theo cách đọc: tiếng Việt 1; Canxi, vani, D3, K2 = 2; DHA, Tryptophan = 3; "27/12" = 7; "20%" = 4.
- Thứ tự rút gọn khi quá trần: bỏ chữ đệm ở câu mềm, rồi bỏ bớt một câu `proof`; không đụng claim, ngày, số. Sửa vẫn lỗi thì trả lại câu compose.

## 7. Giọng điệu
- Ấm, vui, câu gọn: xưng "em", gọi mẹ là "chị" (khách dặn khác thì theo); cuối câu "nha / nè / đó / nhé"; mỗi câu một ý. Không "quý khách", "kính mời".
- Câu mở và cta không bắt đầu cùng một từ. "Pha sẵn" không làm câu mở.
- CTA giữ từ mua trong app (giỏ hàng, góc trái), kiểu "săn", "rinh", "giá hời"; không "đặt ngay".

## 8. Ví dụ
| Ghi chú | Câu riêng (`--note-line`) | Header |
|---|---|---|
| "Ưu đãi mùa noel đến hết 27/12" | "Ưu đãi mùa Noel tới hết 27/12 thôi chị nha!" | dùng ưu đãi, thời hạn |
| "sữa mới có thêm vị vani, sale sập sàn đến hết thứ 3 tuần sau" | "Có thêm vị vani mới, sale sập sàn tới hết thứ 3 tuần sau nha!" | dùng vị mới, sale, thời hạn |
| "shop mình ở Gò Vấp, mua 2 lốc tặng 1 lốc, sữa tốt nhất cho bé" | "Shop em ở Gò Vấp đang mua 2 lốc tặng 1 lốc nha chị!" | dùng khu vực, ưu đãi. [CẦN DUYỆT: "tốt nhất"] |
| "hello, tôi đẹp trai" | (không dùng cờ) | không dùng |

## Thêm luật mới ở đây
Mỗi luật một dòng. Chỗ nào khác các mục trên thì theo luật ở đây.

-
