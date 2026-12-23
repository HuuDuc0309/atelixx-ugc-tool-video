# 03 · AI viết lại lời thoại (phần mềm) và dùng ghi chú của khách

Dành cho anh Thiện. Áp dụng cho template **Retailer V2 · Tư vấn tại quầy** (15 giây, 1 clip, lốc 4).

## Tóm tắt

- Trước đây: bộ soạn kịch bản (không dùng AI) ghép sẵn lời thoại từ thư viện câu. Ghi chú của khách bị bỏ qua gần hết, nên khách phàn nàn "tôi viết mà video không nhắc".
- Bây giờ: bộ soạn vẫn ra kịch bản như cũ, rồi **AI được viết lại phần "mềm"** của lời thoại cho tự nhiên, ít lặp giữa các video, và **đưa ý hữu ích trong ghi chú của khách vào**. Phần "cứng" (claim, cách đọc thương hiệu, tên shop, ưu đãi khách gõ ở ô riêng, hình, mốc giây, mọi luật) **giữ nguyên chữ**.
- Sau khi viết lại, hệ thống chạy lại bộ kiểm tra (check_script, tối đa 3 vòng). Còn lỗi thì không chuyển bước: câu nào hỏng thì trả về câu gốc của thư viện.
- AI không bao giờ hỏi lại khách và không nói cho khách biết phần nào đã bỏ.
- Ghi chú không còn bị chép nguyên đoạn làm lời thoại: AI lấy **ý chính** rồi nói lại bằng lời tự nhiên, vừa nhát cắt.

## AI được sửa gì / không được sửa gì

| PHẦN MỀM: AI được viết lại | PHẦN CỨNG: AI không được đổi |
|---|---|
| Câu mở đầu (hook). Ví dụ: "Bé tuổi nhổ giò, chị thử sữa gờ râu gôn nha." có thể thành "Bé đang tuổi ăn tuổi lớn, chị chọn sữa gờ râu gôn nha." | Hai câu claim (Canxi Citrat, D3 K2, DHA, Tryptophan, 292mg...): nguyên chữ, không thêm bớt |
| Câu mùa vụ (season) và câu bằng chứng (proof), nếu có trong kịch bản | Cách đọc thương hiệu: "gờ râu gôn" / "A bot gờ râu gôn", lần nhắc đầu luôn có chữ "sữa" ngay trước |
| Câu kêu gọi (CTA). Ví dụ: "Săn ngay trong giỏ hàng nha!" có thể thành "Bấm giỏ hàng là rinh lốc này!" (vẫn phải nhắc giỏ hàng) | Tên shop và ưu đãi khách gõ ở **ô riêng** (Tên cửa hàng, Ưu đãi muốn nhắc): nguyên chữ |
| Câu nối giữa các ý, giọng điệu, xưng hô ("em" là nhân viên, "chị" là mẹ) | Toàn bộ phần hình: cỡ cảnh, cú máy, hành động, mốc tỉ lệ; mốc giây; số nhát cắt |
| Ý lấy từ ghi chú khách (khuyến mãi, thời hạn, vị mới, khu vực...) | Mọi luật cũ: không chữ số trong lời (số viết bằng chữ); không "nhất / số 1"; không nêu tuổi; mua hàng chỉ qua giỏ hàng; không bịa giá, quà, voucher, số liệu, claim; claim ngoài menu chỉ ghi `[CẦN DUYỆT]` |

Ngân sách thời gian: mỗi câu viết lại **không dài hơn** nhát cắt nó chạy qua (khoảng 3,5 âm tiết mỗi giây; nhát cuối chừa 0,5 giây im). Quá dài thì bộ kiểm tra báo lỗi và AI phải rút gọn.

## Ghi chú khách được xử lý ra sao

| Loại ghi chú | Cách xử lý | Ví dụ thật |
|---|---|---|
| **Có giá trị** (phải đưa vào lời): khuyến mãi và thời hạn, sản phẩm / vị mới, sự kiện của shop, tên khu vực hay nét riêng của shop, cách xưng hô, thông điệp cụ thể | Dùng, nói lại cho tự nhiên và vừa nhát; ưu tiên hơn câu season / proof. Không bịa thêm chi tiết hay con số | "sale sập sàn đến hết thứ ba tuần sau" thành "Sữa gờ râu gôn sale sập sàn tới hết thứ ba tuần sau!" |
| **Không giá trị**: chào hỏi, đùa, lan man, vô nghĩa, nói chuyện với bot, spam, xúc phạm, không liên quan sản phẩm | Bỏ qua im lặng, không nhắc cho khách | "hello, tôi đẹp trai, bạn tên gì" |
| **Hữu ích nhưng vướng luật**: "tốt nhất", claim sức khoẻ ngoài menu, nêu tuổi, giá tuyệt đối không rõ, tuyên bố y tế, quà / điều kiện chưa xác nhận, chữ "hai / đôi" trong video lốc 4 | Nếu nói lại đúng luật được thì nói lại; không được thì bỏ phần đó và ghi `[CẦN DUYỆT: ...]` ở đầu kịch bản (không vào video, không vào giọng) | "mua hai lốc tặng một hộp" và "sữa tốt nhất cho bé" |
| **Vừa hữu ích vừa lan man** | Chỉ lấy phần hữu ích | "chào chị em, shop mình ở Gò Vấp" lấy "ở Gò Vấp" |
| **Khách dán sẵn cả đoạn lời thoại** | Lấy ý chính, không chép nguyên cả đoạn làm lời; riêng tên shop và ưu đãi ở ô riêng thì giữ nguyên chữ | Đoạn quảng cáo dài dán vào ô ghi chú |
| **Ghi chú trống** | Chỉ làm tự nhiên câu hook và CTA | |

Mỗi kịch bản có thêm 1 dòng ở đầu để anh Thiện đọc lại: `- Từ ghi chú khách: <đã dùng / đã bỏ>`. Dòng này **không** đi vào video hay giọng đọc.

## 4 ví dụ trước / sau

Cả 4 ví dụ đã chạy qua bộ kiểm tra (0 lỗi) trên kịch bản 15 giây thật do bộ soạn ra. Hai câu claim giữ nguyên chữ nên không ghi lại ở bảng.

### Ví dụ 1 · Ghi chú hay: "sale sập sàn đến hết thứ ba tuần sau, sữa mới có thêm vị vani"
- Đã dùng: sale và thời hạn (vào hook), vị vani mới (vào CTA). Đã bỏ: không có.
- Dòng đầu kịch bản: `Từ ghi chú khách: dùng "sale sập sàn đến hết thứ ba tuần sau" (hook), "mới có vị vani" (cta); không bỏ gì`

| | Trước | Sau |
|---|---|---|
| Hook | Bé tuổi nhổ giò, chị thử sữa gờ râu gôn nha. | Sữa gờ râu gôn sale sập sàn tới hết thứ ba tuần sau! |
| CTA | Săn ngay trong giỏ hàng nha! | Có vị vani mới, săn giỏ hàng! |

### Ví dụ 2 · Ghi chú vô nghĩa: "hello, tôi đẹp trai, bạn tên gì"
- Đã dùng: không. Đã bỏ: toàn bộ, im lặng, không trả lời "bạn tên gì". Lời thoại vẫn được làm tự nhiên hơn một chút.
- Dòng đầu kịch bản: `Từ ghi chú khách: không dùng (chào hỏi, đùa, hỏi bot, không liên quan sản phẩm)`

| | Trước | Sau |
|---|---|---|
| Hook | Bé tuổi nhổ giò, chị thử sữa gờ râu gôn nha. | Bé đang tuổi ăn tuổi lớn, chị chọn sữa gờ râu gôn nha. |
| CTA | Rinh lốc này trong giỏ hàng nha! | Bấm giỏ hàng là rinh lốc này! |

### Ví dụ 3 · Ghi chú lẫn lộn, có phần vướng luật: "chào chị em, shop mình ở Gò Vấp, mua hai lốc tặng một hộp, sữa tốt nhất cho bé"
- Đã dùng: "ở Gò Vấp" (vào hook). Đã bỏ: lời chào.
- Không nói được, ghi `[CẦN DUYỆT]`: "mua hai lốc tặng một hộp" (quà gõ ở ghi chú chứ không phải ô Ưu đãi, điều kiện chưa xác nhận, chữ "hai / một hộp" sai với video lốc 4); "tốt nhất" (cấm "nhất"). Không có câu nào trong menu nói đúng ý này nên bỏ hẳn.
- Dòng đầu kịch bản: `Từ ghi chú khách: dùng "shop ở Gò Vấp" (hook); bỏ chào hỏi. [CẦN DUYỆT: ... "mua hai lốc tặng một hộp" ...] [CẦN DUYỆT: "sữa tốt nhất cho bé" dùng "nhất": đã bỏ]`

| | Trước | Sau |
|---|---|---|
| Hook | Bé hiếu động, chị thử sữa A bot gờ râu gôn nha. | Shop em ở Gò Vấp có sữa gờ râu gôn nè chị! |
| CTA | Rinh lốc này trong giỏ hàng nha! | Giữ nguyên (đã tự nhiên) |

### Ví dụ 4 · Ghi chú trống
- Đã dùng: không có gì để dùng. Chỉ làm tự nhiên hook và CTA.
- Dòng đầu kịch bản: `Từ ghi chú khách: không có`

| | Trước | Sau |
|---|---|---|
| Hook | Shop em có sữa gờ râu gôn bản mới nè chị! (hơi dài, bộ kiểm tra cảnh báo) | Shop em có sữa gờ râu gôn bản mới đó! |
| CTA | Săn ngay giá tốt trong giỏ hàng nha! | Giá tốt trong giỏ hàng, chị săn nha! |

## Rào chắn an toàn

- **Bộ kiểm tra (check_script)** chạy sau khi viết lại, tối đa 3 vòng: bắt chữ số trong lời, "nhất", câu quá dài so với nhát cắt, thiếu chữ "sữa" trước thương hiệu, tên shop bịa, từ chỉ số lượng sai định dạng ("hai", "một hộp"), thiếu CTA giỏ hàng, thiếu claim.
- **`[CẦN DUYỆT]`**: phần khách muốn mà luật không cho nói được sẽ ghi ở đầu kịch bản để người duyệt thấy (anh Thiện hoặc Product Lead); không bao giờ lọt vào prompt video hay lời đọc.
- **Không bịa**: AI chỉ được dùng ý khách đã viết; không thêm giá, phần trăm, quà, voucher, ngày tháng khách không nêu. Số và ngày đọc bằng chữ ("thứ ba tuần sau").
- **Câu nào hỏng thì quay về câu gốc** của thư viện (đã được duyệt), nên tệ nhất là lời giống bản cũ.
- Phần hình và mốc giây không đổi, nên không ảnh hưởng độ ổn định của video.
- Khách không thấy thông tin kỹ thuật nào; mọi thứ nói với khách vẫn bằng tiếng Việt đơn giản.

## Cần anh Thiện quyết định

Điền vào cột cuối. Cột "Gợi ý" là đề xuất của nhóm kỹ thuật, không bắt buộc.

| # | Câu hỏi | Gợi ý | Ý kiến anh Thiện |
|---|---|---|---|
| 1 | AI có được đổi hook thành câu **hoàn toàn mới** (không dựa câu thư viện) không, hay chỉ sửa nhẹ câu thư viện? | Cho đổi mới, nhưng giữ cùng "việc" của câu (mở đầu, nhắc thương hiệu) và đúng độ dài | |
| 2 | Mức chủ động khi khách không ghi chú gì: viết lại nhẹ (như ví dụ 4), hay giữ nguyên 100% câu thư viện? | Viết lại nhẹ để bớt lặp giữa các video | |
| 3 | Ưu đãi khách gõ ở **ghi chú** (không phải ô Ưu đãi), ví dụ "mua hai lốc tặng một hộp": hiện **không nói**, chỉ ghi `[CẦN DUYỆT]` và gợi ý nhập vào ô Ưu đãi. Có muốn nới không? | Giữ như hiện tại cho an toàn; khách cần nhắc ưu đãi thì nhập ở ô Ưu đãi | |
| 4 | Khuyến mãi chung chung trong ghi chú ("sale sập sàn đến hết thứ ba") nói được, nhưng không có con số. Có chấp nhận không? | Chấp nhận, vì khách tự nêu và không có số liệu nào bịa | |
| 5 | Từ cấm bổ sung cho phần AI tự viết (ngoài "nhất / số 1", chữ số, tuổi): ví dụ "đảm bảo", "cam kết", "chữa", "khỏi", "đặc trị", "rẻ nhất", "duy nhất" | Anh cho danh sách, nhóm kỹ thuật đưa vào bộ kiểm tra | |
| 6 | Cách nói "sập sàn", "đã đời", "mê ly"... có phù hợp giọng Abbott Grow không? Có từ lóng nào nên tránh? | | |
| 7 | Khu vực / địa danh của shop ("ở Gò Vấp") được nói trong hook. Có chấp nhận không, hay chỉ nói tên shop? | Chấp nhận, không nêu số nhà hay số điện thoại | |
| 8 | Khi ghi chú có nhiều ý mà hết chỗ trong 15 giây, thứ tự ưu tiên hiện tại: khuyến mãi và thời hạn, sản phẩm / vị mới, sự kiện shop, khu vực, cách xưng hô. Đúng ý anh chưa? | Giữ thứ tự này | |
