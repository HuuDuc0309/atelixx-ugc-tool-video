# Phần 04 — Lịch sự kiện theo mùa (câu mùa vụ trong VO)

> Task: T-932 · Skill: Retailer V2 · File dữ liệu: `assets/seasonal_calendar.json` · Trạng thái: **chờ anh Thiện duyệt**

## Tóm tắt

- Lịch cũ chỉ có **20 sự kiện / 27 câu**, và chỉ **10 câu** dùng được (hệ thống chỉ lấy câu ≤ 10 âm tiết; 17 câu cũ quá dài nên không bao giờ được chọn, trong đó 1 câu bị trùng). Có **133 ngày** (trong 14 tháng tới) không có câu mùa vụ nào để dùng, trong đó có những khoảng dài như gần hết tháng 3–4 và cuối tháng 2.
- Lịch mới có **39 sự kiện / 291 câu**, trong đó **275 câu dùng được**; mỗi sự kiện có ít nhất 6 câu dùng được. Phủ đủ **mọi ngày** từ hôm nay (23/12/2026) đến hết tháng 2/2028, và các năm sau (Tết/Trung thu/Ngày của Mẹ/Cha đã có ngày cụ thể đến 2029–2030).
- Câu cũ **giữ nguyên**, không xoá (trừ 1 câu trùng y hệt, xem ghi chú). Câu mới viết cùng giọng: nhân viên/cửa hàng nói với mẹ, nhẹ nhàng, không số, không giá/quà/khuyến mãi, không nói công dụng.

| | Trước | Sau |
|---|---|---|
| Số sự kiện | 20 | 39 |
| Tổng số câu mùa vụ | 27 | 291 |
| Câu dùng được (≤ 10 âm tiết) | 10 | 275 |
| Số ngày không có sự kiện nào (14 tháng tới) | 15 (16/4 → 30/4/2027) | 0 |
| Số ngày không có câu mùa vụ dùng được (14 tháng tới) | 133 | 0 |
| Trung bình mỗi ngày có bao nhiêu sự kiện đang diễn ra | 2.5 | 4.3 |
| Trung bình mỗi ngày có bao nhiêu câu để chọn | 1 | 32 |

## Cách đọc

- Mỗi dòng là **một câu nói nguyên văn** mà hệ thống có thể chèn vào lời đọc (VO). Mỗi ngày hệ thống xem hôm nay thuộc sự kiện nào (cột "Thời gian kích hoạt"), chọn **một** sự kiện, rồi chọn **một** câu của sự kiện đó.
- Câu mùa vụ là câu **tuỳ chọn**: video 15 giây chật nên nhiều lần hệ thống bỏ câu này; video dài hơn thì hay dùng hơn.
- Cột "Mới hay Cũ": **Mới** = vừa thêm; **Cũ** = đã có sẵn. Anh tick ☐ nếu duyệt, ghi ý kiến vào cột cuối (câu nào muốn sửa/bỏ cứ viết).


## Theo tháng — Tháng 1

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Đầu năm mới dương lịch** *(sự kiện mới)* | 2/1 → 15/1 hằng năm | Năm mới rồi, mẹ chăm con chu đáo hơn. | Mới | ☐ | |
|  |  | Đầu năm mới, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
|  |  | Năm mới đi học lại, con háo hức lắm. | Mới | ☐ | |
|  |  | Năm mới, mẹ đặt kế hoạch chăm con đều. | Mới | ☐ | |
|  |  | Con vào năm mới, vẫn đi học đều nè. | Mới | ☐ | |
|  |  | Năm mới bắt đầu, cữ sữa của con vẫn đều. | Mới | ☐ | |
|  |  | Mới sang năm, mẹ đã bận rộn nè. | Mới | ☐ | |
| **Tết Nguyên đán** | từ 7/1 đến 5/2 (tính cho năm 2027; mỗi năm một ngày khác) | Sắm Tết sớm, sữa cho con cũng phải đủ nè. | Cũ | ☐ | |
|  |  | Về quê ăn Tết, mang sữa theo cho con tiện lắm. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Sắm Tết rồi, đừng quên sữa cho con nha. | Mới | ☐ | |
|  |  | Tết đến nơi rồi, nhà mình sắm sửa chưa? | Mới | ☐ | |
|  |  | Chợ Tết đông vui, mẹ nhớ sắm sữa cho con. | Mới | ☐ | |
|  |  | Về quê ăn Tết, nhớ mang sữa cho con. | Mới | ☐ | |
|  |  | Tết này đông đủ, sữa cho con phải sẵn. | Mới | ☐ | |
|  |  | Gần Tết rồi, mẹ gom sữa cho con sớm nha. | Mới | ☐ | |
|  |  | Đi chợ Tết, mẹ ghé shop lấy sữa cho con. | Mới | ☐ | |
| **Sát Tết (những ngày cuối)** *(sự kiện mới)* | từ 28/1 đến 5/2 (tính cho năm 2027; mỗi năm một ngày khác) | Còn mấy hôm nữa là Tết rồi. | Mới | ☐ | |
|  |  | Sát Tết rồi, mẹ sắm nốt đồ cho con. | Mới | ☐ | |
|  |  | Tết gần kề, nhà nào cũng tất bật. | Mới | ☐ | |
|  |  | Cận Tết bận rộn, mẹ nhớ sữa cho con nha. | Mới | ☐ | |
|  |  | Dọn nhà đón Tết, sữa cho con đừng quên. | Mới | ☐ | |
|  |  | Giáp Tết rồi, mẹ ghé shop sắm nốt nè. | Mới | ☐ | |

## Theo tháng — Tháng 2

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Mùng Tết** *(sự kiện mới)* | từ 6/2 đến 12/2 (tính cho năm 2027; mỗi năm một ngày khác) | Mùng Tết, con diện áo mới đi chúc Tết. | Mới | ☐ | |
|  |  | Đầu năm đi chơi, sữa cho con nhớ mang. | Mới | ☐ | |
|  |  | Tết này nhà mình đi thăm ông bà. | Mới | ☐ | |
|  |  | Năm mới vui vẻ, nhà mình bình an. | Mới | ☐ | |
|  |  | Ngày Tết đi chơi nhiều, mang sữa theo nha. | Mới | ☐ | |
|  |  | Đầu năm mẹ ghé shop sắm sữa cho con. | Mới | ☐ | |
|  |  | Tết đi chơi xa, sữa cho con cứ mang theo. | Mới | ☐ | |
| **Đi học lại sau Tết** *(sự kiện mới)* | từ 13/2 đến 27/2 (tính cho năm 2027; mỗi năm một ngày khác) | Hết Tết, con đi học lại rồi nè. | Mới | ☐ | |
|  |  | Con đi học lại sau Tết, mẹ lo đủ sữa. | Mới | ☐ | |
|  |  | Sau Tết con vào lớp lại, nhớ mang sữa. | Mới | ☐ | |
|  |  | Hết Tết rồi, nếp học của con quay lại nè. | Mới | ☐ | |
|  |  | Đầu năm đi học, mẹ chuẩn bị sữa sẵn nha. | Mới | ☐ | |
|  |  | Con nhớ cô nhớ bạn, hôm nay đi học lại. | Mới | ☐ | |
|  |  | Nghỉ Tết xong, nhà mình vào guồng lại nè. | Mới | ☐ | |
| **Học kỳ hai** *(sự kiện mới)* | 15/2 → 15/4 hằng năm | Học kỳ hai rồi, con đi học đều nè. | Mới | ☐ | |
|  |  | Vào học kỳ hai, con quen lớp quen cô. | Mới | ☐ | |
|  |  | Học kỳ hai bắt đầu, mẹ sắp xếp lại nè. | Mới | ☐ | |
|  |  | Con quen nếp đi học, mẹ cũng nhẹ lòng. | Mới | ☐ | |
|  |  | Học kỳ hai, sáng nào mẹ cũng đưa con đi. | Mới | ☐ | |
|  |  | Đầu học kỳ hai, mẹ chuẩn bị sữa cho con. | Mới | ☐ | |
|  |  | Con kể chuyện lớp suốt, học kỳ hai vui lắm. | Mới | ☐ | |
| **Trời nồm ẩm (miền Bắc)** *(sự kiện mới)* | 20/2 → 31/3 hằng năm | Trời nồm ẩm, mẹ chăm con kỹ hơn nha. | Mới | ☐ | |
|  |  | Nồm ẩm cả tuần, mẹ giặt phơi mệt ghê. | Mới | ☐ | |
|  |  | Nồm ẩm quá, đồ của con khó khô lắm. | Mới | ☐ | |
|  |  | Trời nồm, mẹ ghé shop sắm sữa nhanh nha. | Mới | ☐ | |
|  |  | Nồm ẩm kéo dài, mẹ lo cho con nhiều. | Mới | ☐ | |
|  |  | Mùa nồm ẩm, nhà nào cũng ngại ra ngoài. | Mới | ☐ | |
| **Quốc tế Phụ nữ 8/3** | 25/2 → 8/3 hằng năm | Mùng tám tháng ba, con tặng mẹ bông hoa nhỏ xíu. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Mùng tám tháng ba, mẹ cũng cần nghỉ ngơi. | Mới | ☐ | |
|  |  | Ngày Quốc tế Phụ nữ, con ôm mẹ thật chặt. | Mới | ☐ | |
|  |  | Tám tháng ba, con vẽ tranh tặng mẹ nè. | Mới | ☐ | |
|  |  | Mẹ bận cả năm, hôm nay mẹ được thương. | Mới | ☐ | |
|  |  | Sắp tám tháng ba, con hái hoa tặng mẹ. | Mới | ☐ | |
|  |  | Tám tháng ba, mẹ ghé shop sắm sữa cho con. | Mới | ☐ | |

## Theo tháng — Tháng 3

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Giao mùa xuân–hè** | 1/3 → 15/4 hằng năm | Giao mùa xuân hè, trời nóng lạnh thất thường. | Mới | ☐ | |
|  |  | Chuyển nắng chuyển mưa, mẹ chăm con kỹ nha. | Mới | ☐ | |
|  |  | Xuân sang hè tới, mẹ chuẩn bị cho con. | Mới | ☐ | |
|  |  | Nắng lên rồi, mẹ nhớ mang nón cho con. | Mới | ☐ | |
|  |  | Trời mới nóng, mẹ chăm con kỹ hơn nha. | Mới | ☐ | |
|  |  | Chuyển mùa rồi, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
|  |  | Giao mùa trở trời, mẹ chăm con kỹ nè. | Mới | ☐ | |

## Theo tháng — Tháng 4

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Trời nắng nóng** *(sự kiện mới)* | 15/4 → 31/8 hằng năm | Trời nắng nóng, mẹ đón con cẩn thận nha. | Mới | ☐ | |
|  |  | Nắng nóng thế này, mẹ nhớ mang nón cho con. | Mới | ☐ | |
|  |  | Trưa nắng gắt, con ở nhà chơi với mẹ. | Mới | ☐ | |
|  |  | Nắng nóng rồi, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
|  |  | Nóng bức cả tuần, mẹ chuẩn bị cho con kỹ. | Mới | ☐ | |
|  |  | Trời nắng như đổ lửa, mẹ đón con sớm. | Mới | ☐ | |
|  |  | Hè nắng nóng, đi đâu mẹ cũng mang sữa. | Mới | ☐ | |
| **Nghỉ lễ cuối tháng tư** *(sự kiện mới)* | 20/4 → 3/5 hằng năm | Nghỉ lễ dài ngày, cả nhà đi chơi xa. | Mới | ☐ | |
|  |  | Đi chơi dịp lễ, sữa cho con mang theo. | Mới | ☐ | |
|  |  | Kỳ nghỉ lễ, con được ba mẹ chở đi chơi. | Mới | ☐ | |
|  |  | Nghỉ lễ về quê, mẹ gom sữa cho con. | Mới | ☐ | |
|  |  | Lễ này nhà mình đi biển, nhớ sữa cho con. | Mới | ☐ | |
|  |  | Nghỉ lễ đường đông, mẹ nhớ mang sữa theo. | Mới | ☐ | |
|  |  | Trước kỳ nghỉ lễ, mẹ ghé shop lấy sữa nha. | Mới | ☐ | |
| **Ngày của Mẹ** *(sự kiện mới)* | từ 29/4 đến 9/5 (tính cho năm 2027; mỗi năm một ngày khác) | Sắp Ngày của Mẹ, con vẽ tranh tặng mẹ. | Mới | ☐ | |
|  |  | Ngày của Mẹ, con ôm mẹ thật chặt. | Mới | ☐ | |
|  |  | Mẹ chăm con cả năm, hôm nay con thương mẹ. | Mới | ☐ | |
|  |  | Ngày của Mẹ, nhà mình đi ăn bữa ngon. | Mới | ☐ | |
|  |  | Con thì thầm cảm ơn mẹ, mẹ cười hoài. | Mới | ☐ | |
|  |  | Ngày của Mẹ sắp tới, con tập làm thiệp. | Mới | ☐ | |
|  |  | Ngày của Mẹ, mẹ cũng cần được thương. | Mới | ☐ | |

## Theo tháng — Tháng 5

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Tổng kết năm học** | 1/5 → 31/5 hằng năm | Cuối năm học con được lên lớp, mẹ vui lắm. | Cũ | ☐ | |
|  |  | Cuối năm học, cô nhắn nhủ mẹ nhiều điều. | Mới | ☐ | |
|  |  | Con tập văn nghệ tổng kết, mẹ xúc động. | Mới | ☐ | |
|  |  | Bế giảng sắp tới, con khoe áo mới nè. | Mới | ☐ | |
|  |  | Sắp nghỉ hè rồi, con háo hức lắm. | Mới | ☐ | |
|  |  | Một năm học trôi qua nhanh quá. | Mới | ☐ | |
|  |  | Cuối năm học rồi, con luyến tiếc cô lắm. | Mới | ☐ | |
|  |  | Tổng kết năm học, mẹ ghé shop sắm sữa. | Mới | ☐ | |
| **Mùa thi cuối năm học** *(sự kiện mới)* | 10/5 → 10/6 hằng năm | Mùa thi rồi, nhà có anh chị càng bận. | Mới | ☐ | |
|  |  | Mùa thi cuối năm, mẹ tất bật đưa đón. | Mới | ☐ | |
|  |  | Anh chị ôn thi, mẹ lo cơm lo sữa. | Mới | ☐ | |
|  |  | Mùa thi đến rồi, cả nhà đều bận. | Mới | ☐ | |
|  |  | Mùa thi cuối năm, mẹ nhớ chuẩn bị đủ sữa. | Mới | ☐ | |
|  |  | Nhà có sĩ tử, mẹ bận rộn lắm. | Mới | ☐ | |
|  |  | Mùa thi nóng bức, mẹ lo cho cả nhà. | Mới | ☐ | |
| **Quốc tế Thiếu nhi 1/6** | 20/5 → 1/6 hằng năm | Sắp Quốc tế Thiếu nhi, mẹ sắm quà cho con nè. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Sắp Quốc tế Thiếu nhi, con háo hức lắm. | Mới | ☐ | |
|  |  | Mùng một tháng sáu, con vui chơi cả ngày. | Mới | ☐ | |
|  |  | Ngày của con sắp tới, mẹ cưng con lắm. | Mới | ☐ | |
|  |  | Thiếu nhi này mẹ đưa con đi chơi nha. | Mới | ☐ | |
|  |  | Sắp tới ngày của con, mẹ chuẩn bị sẵn. | Mới | ☐ | |
|  |  | Ngày Thiếu nhi, nhà mình đi công viên. | Mới | ☐ | |
|  |  | Ngày Thiếu nhi sắp tới, mẹ ghé shop nha. | Mới | ☐ | |
| **Mùa mưa** *(sự kiện mới)* | 20/5 → 31/10 hằng năm | Trời mưa, mẹ đón con cẩn thận nha. | Mới | ☐ | |
|  |  | Mưa cả ngày, mẹ ghé shop sắm sữa nhanh. | Mới | ☐ | |
|  |  | Mưa dầm rồi, con ở nhà với mẹ nè. | Mới | ☐ | |
|  |  | Mưa sớm đưa con đi học, mẹ che ô kỹ. | Mới | ☐ | |
|  |  | Mùa mưa đường trơn, mẹ đi đón con chậm. | Mới | ☐ | |
|  |  | Mưa rào bất chợt, mẹ nhớ mang áo mưa. | Mới | ☐ | |
|  |  | Mưa to, mẹ mua sữa gần nhà cho tiện. | Mới | ☐ | |

## Theo tháng — Tháng 6

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Nghỉ hè** | 1/6 → 10/8 hằng năm | Hè này cả nhà đi biển, sữa phải mang theo. | Cũ | ☐ | |
|  |  | Nghỉ hè con ở nhà chơi cả ngày, cữ sữa phải đều. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Hè này cả nhà đi chơi, sữa mang theo. | Mới | ☐ | |
|  |  | Nghỉ hè rồi, con ở nhà với mẹ cả ngày. | Mới | ☐ | |
|  |  | Hè nắng nóng, mẹ nhớ chuẩn bị sữa cho con. | Mới | ☐ | |
|  |  | Con nghỉ hè, mẹ đỡ chạy đưa đón. | Mới | ☐ | |
|  |  | Hè này mẹ đưa con về quê chơi. | Mới | ☐ | |
|  |  | Đi biển hè này, nhớ cho sữa vào túi. | Mới | ☐ | |
|  |  | Nghỉ hè dài, cữ sữa của con vẫn đều nha. | Mới | ☐ | |
| **Trại hè / lớp hè** *(sự kiện mới)* | 5/6 → 31/7 hằng năm | Con đi trại hè, balo nhớ có sữa. | Mới | ☐ | |
|  |  | Lớp hè của con vui lắm, mẹ nhớ sữa. | Mới | ☐ | |
|  |  | Hè này con đi lớp mới, mẹ chuẩn bị sữa. | Mới | ☐ | |
|  |  | Con đi chơi hè với bạn, mẹ nhớ sữa. | Mới | ☐ | |
|  |  | Trại hè cuối tuần, mẹ nhớ cho sữa vào túi. | Mới | ☐ | |
|  |  | Lớp kỹ năng hè, con háo hức mỗi sáng. | Mới | ☐ | |
|  |  | Con đi lớp hè về, kể chuyện suốt. | Mới | ☐ | |
| **Ngày của Cha** *(sự kiện mới)* | từ 10/6 đến 20/6 (tính cho năm 2027; mỗi năm một ngày khác) | Sắp Ngày của Cha, con vẽ tranh tặng ba. | Mới | ☐ | |
|  |  | Ngày của Cha, ba chở con đi chơi nè. | Mới | ☐ | |
|  |  | Ngày của Cha, nhà mình có bữa cơm vui. | Mới | ☐ | |
|  |  | Con ôm ba thật chặt, ba cười toe. | Mới | ☐ | |
|  |  | Ba cũng mê con lắm, nhà mình vui ghê. | Mới | ☐ | |
|  |  | Ngày của Cha, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
| **Ngày Gia đình Việt Nam** *(sự kiện mới)* | 18/6 → 28/6 hằng năm | Ngày Gia đình Việt Nam, cả nhà quây quần. | Mới | ☐ | |
|  |  | Bữa cơm gia đình, ai cũng cười vui. | Mới | ☐ | |
|  |  | Gia đình đi chơi, sữa cho con phải sẵn. | Mới | ☐ | |
|  |  | Cả nhà ngồi cùng nhau, con kể chuyện lớp. | Mới | ☐ | |
|  |  | Ngày Gia đình, mẹ nấu bữa cơm ngon. | Mới | ☐ | |
|  |  | Cuối tuần gia đình, nhớ mang sữa cho con. | Mới | ☐ | |
|  |  | Bên nhau là vui, nhà mình đi dạo nha. | Mới | ☐ | |

## Theo tháng — Tháng 7

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Sắm đồ chuẩn bị năm học mới** *(sự kiện mới)* | 20/7 → 9/8 hằng năm | Sắm đồ đi học, mẹ nhớ sắm cả sữa. | Mới | ☐ | |
|  |  | Sắp vào năm học mới, mẹ bận rộn nè. | Mới | ☐ | |
|  |  | Mua vở mua cặp, mẹ nhớ ghé shop nha. | Mới | ☐ | |
|  |  | Sắp tới năm học mới, mẹ lo nhiều thứ. | Mới | ☐ | |
|  |  | Đồ dùng học tập sắm xong, còn sữa nữa. | Mới | ☐ | |
|  |  | Chuẩn bị đi học, mẹ ghé shop lấy sữa nha. | Mới | ☐ | |
|  |  | Con háo hức đi học, mẹ chuẩn bị sẵn nè. | Mới | ☐ | |

## Theo tháng — Tháng 8

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Khai giảng / đầu năm học** | 10/8 → 10/9 hằng năm | Sắp khai giảng, mẹ lo đồ cho con đi học nè. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Năm học mới, mẹ chuẩn bị sữa cho con mang tới lớp. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Sắp khai giảng, mẹ sắm sữa cho con nha. | Mới | ☐ | |
|  |  | Khai giảng rồi, con vào lớp mới nè. | Mới | ☐ | |
|  |  | Năm học mới, balo của con có sữa chưa? | Mới | ☐ | |
|  |  | Ngày đầu đi học, mẹ hồi hộp hơn con. | Mới | ☐ | |
|  |  | Con mặc đồng phục mới, vui lắm nè. | Mới | ☐ | |
|  |  | Vào năm học mới, nhớ chuẩn bị sữa cho con. | Mới | ☐ | |
|  |  | Đi học lại rồi, cữ sữa của con phải đều. | Mới | ☐ | |
| **Trung thu** | từ 25/8 đến 15/9 (tính cho năm 2027; mỗi năm một ngày khác) | Trung thu này con rước đèn, nhớ mang sữa theo nha. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Mùa trung thu ở trường con vui chơi cả buổi. | Cũ | ☐ | |
|  |  | Sắp Trung thu, con háo hức rước đèn. | Mới | ☐ | |
|  |  | Trung thu ở trường, con múa hát cả buổi. | Mới | ☐ | |
|  |  | Con xách đèn ông sao, vui lắm nè. | Mới | ☐ | |
|  |  | Trung thu sắp đến, mẹ nhớ sữa cho con. | Mới | ☐ | |
|  |  | Đêm Trung thu đi chơi, mang sữa theo nha. | Mới | ☐ | |
|  |  | Mùa Trung thu, nhà nào cũng rộn ràng. | Mới | ☐ | |
| **Nghỉ lễ đầu tháng chín** *(sự kiện mới)* | 25/8 → 3/9 hằng năm | Dịp nghỉ lễ, cả nhà đi chơi xa nha. | Mới | ☐ | |
|  |  | Nghỉ lễ ngắn, ba mẹ đưa con đi dạo. | Mới | ☐ | |
|  |  | Đường đi chơi đông, sữa cho con mang sẵn. | Mới | ☐ | |
|  |  | Lễ này nhà mình về quê thăm ông bà. | Mới | ☐ | |
|  |  | Nghỉ lễ rồi, con ở nhà vui chơi cả ngày. | Mới | ☐ | |
|  |  | Nghỉ lễ ghé shop, mẹ nhớ lấy sữa cho con. | Mới | ☐ | |
|  |  | Trước kỳ nghỉ lễ, mẹ gom sữa cho con. | Mới | ☐ | |

## Theo tháng — Tháng 9

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Tuần đầu đi học** *(sự kiện mới)* | 1/9 → 20/9 hằng năm | Tuần đầu đi học, con còn bỡ ngỡ lắm. | Mới | ☐ | |
|  |  | Con vào lớp mới, mẹ hồi hộp lắm nè. | Mới | ☐ | |
|  |  | Mới đi học lại, mẹ chuẩn bị sữa cho con. | Mới | ☐ | |
|  |  | Tuần đầu đến lớp, con kể chuyện suốt. | Mới | ☐ | |
|  |  | Sáng nào mẹ cũng bỏ sữa vào balo. | Mới | ☐ | |
|  |  | Đi học đều rồi, sữa cho con cũng đều nha. | Mới | ☐ | |
|  |  | Chiều đón con, con khoe bạn mới liền. | Mới | ☐ | |
| **Giao mùa thu–đông** | 15/9 → 30/11 hằng năm | Giao mùa trở trời, mẹ nào cũng chăm con kỹ hơn. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Giao mùa rồi, mẹ nào cũng chăm con kỹ. | Mới | ☐ | |
|  |  | Trời trở gió, mẹ chuẩn bị cho con kỹ hơn. | Mới | ☐ | |
|  |  | Sáng se lạnh, trưa nắng, mẹ lo cho con. | Mới | ☐ | |
|  |  | Thời tiết thất thường, mẹ chăm con kỹ nha. | Mới | ☐ | |
|  |  | Giao mùa thu đông, mẹ nhớ sữa cho con. | Mới | ☐ | |
|  |  | Giao mùa rồi, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
|  |  | Chiều gió se, đón con mẹ nhớ mang áo. | Mới | ☐ | |

## Theo tháng — Tháng 10

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Mùa cuối năm (Q4)** | 1/10 → 31/1 hằng năm | Cuối năm rồi, mẹ nào cũng tính chuyện chăm con kỹ hơn. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Cuối năm rồi, mẹ bận rộn hơn hẳn. | Mới | ☐ | |
|  |  | Năm cũ sắp hết, mẹ lo trọn cho con. | Mới | ☐ | |
|  |  | Những tháng cuối năm, mẹ càng chăm con kỹ. | Mới | ☐ | |
|  |  | Cuối năm nhìn lại, mẹ thương con nhiều. | Mới | ☐ | |
|  |  | Cuối năm bận rộn, tan làm mẹ ghé shop. | Mới | ☐ | |
|  |  | Cuối năm bao việc, sữa cho con vẫn đều. | Mới | ☐ | |
| **Phụ nữ Việt Nam 20/10** | 10/10 → 20/10 hằng năm | Hai mươi tháng mười, con vẽ thiệp tặng mẹ nè. | Cũ | ☐ | |
|  |  | Sắp hai mươi tháng mười, con tập hát tặng mẹ. | Mới | ☐ | |
|  |  | Hai mươi tháng mười, con ôm mẹ thật chặt. | Mới | ☐ | |
|  |  | Ngày Phụ nữ Việt Nam, mẹ được con thương. | Mới | ☐ | |
|  |  | Ngày của mẹ và cô, con tập văn nghệ nè. | Mới | ☐ | |
|  |  | Hai mươi tháng mười, con hái hoa cho mẹ. | Mới | ☐ | |
|  |  | Con tự tay làm thiệp tặng mẹ nè. | Mới | ☐ | |
| **Halloween ở trường** | 15/10 → 31/10 hằng năm | Halloween ở trường, con hóa trang vui lắm. | Cũ | ☐ | |
|  |  | Halloween sắp tới, con tập hóa trang nè. | Mới | ☐ | |
|  |  | Mùa hóa trang ở trường, con mê lắm. | Mới | ☐ | |
|  |  | Hóa trang ở lớp, con khoe mẹ cả buổi. | Mới | ☐ | |
|  |  | Con hóa trang đi chơi, mẹ chụp ảnh nè. | Mới | ☐ | |
|  |  | Con háo hức hóa trang, về là kể liền. | Mới | ☐ | |
|  |  | Mùa Halloween, trường con rộn ràng nè. | Mới | ☐ | |
| **Trời se lạnh đầu đông** *(sự kiện mới)* | 20/10 → 30/11 hằng năm | Trời se lạnh, mẹ chuẩn bị cho con kỹ. | Mới | ☐ | |
|  |  | Sáng sớm se lạnh, con chui trong chăn. | Mới | ☐ | |
|  |  | Gió heo may về, mẹ nhớ mang áo cho con. | Mới | ☐ | |
|  |  | Se lạnh rồi, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
|  |  | Mùa đông gần tới, mẹ chuẩn bị sẵn cho con. | Mới | ☐ | |
|  |  | Trời trở lạnh sớm, cả nhà mặc ấm nha. | Mới | ☐ | |
|  |  | Heo may sang, con thích ở nhà với mẹ. | Mới | ☐ | |

## Theo tháng — Tháng 11

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Ngày Nhà giáo 20/11** | 5/11 → 20/11 hằng năm | Sắp Ngày Nhà giáo, con tập văn nghệ tặng cô mỗi chiều. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Tuần này con tập hát tặng cô, về là đòi sữa liền. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Sắp Ngày Nhà giáo, con tập hát tặng cô. | Mới | ☐ | |
|  |  | Hai mươi tháng mười một, con vẽ thiệp cho cô. | Mới | ☐ | |
|  |  | Con làm thiệp cho cô, tự tay luôn nè. | Mới | ☐ | |
|  |  | Ngày Nhà giáo sắp tới, con háo hức lắm. | Mới | ☐ | |
|  |  | Con tập văn nghệ cho cô, về là đòi sữa. | Mới | ☐ | |
|  |  | Tri ân thầy cô, con ngoan lắm tuần này. | Mới | ☐ | |
|  |  | Con thuộc bài hát tặng cô rồi nè. | Mới | ☐ | |
|  |  | Tuần Nhà giáo, mẹ ghé shop sắm sữa nha. | Mới | ☐ | |
| **Black Friday** | 20/11 → 30/11 hằng năm | Black Friday tới rồi, các mom gom sữa sớm nè. | Cũ | ☐ | |
|  |  | Black Friday tới, mẹ gom sữa nha. | Mới | ☐ | |
|  |  | Mua sắm cuối tháng, mẹ nhớ sữa cho con. | Mới | ☐ | |
|  |  | Black Friday rồi, mẹ ghé shop nha. | Mới | ☐ | |
|  |  | Mùa mua sắm rồi, mẹ gom sữa cho con. | Mới | ☐ | |
|  |  | Black Friday, mẹ sắm đồ nhớ sắm sữa. | Mới | ☐ | |
|  |  | Sắp hết tháng, mẹ gom sữa cho con nha. | Mới | ☐ | |
|  |  | Cuối tháng mua sắm, mẹ nhớ cả sữa cho con. | Mới | ☐ | |
| **Mùa mua sắm cuối năm** *(sự kiện mới)* | 20/11 → 31/12 hằng năm | Mùa mua sắm cuối năm, mẹ nhớ cả sữa. | Mới | ☐ | |
|  |  | Mua sắm cuối năm, mẹ gom sữa cho con. | Mới | ☐ | |
|  |  | Cuối năm đi chợ nhiều, mẹ ghé shop nha. | Mới | ☐ | |
|  |  | Mẹ sắm đồ cuối năm, đừng quên sữa nha. | Mới | ☐ | |
|  |  | Lên danh sách mua sắm, nhớ ghi sữa cho con. | Mới | ☐ | |
|  |  | Phố đông người mua sắm, mẹ ghé shop em nè. | Mới | ☐ | |
|  |  | Mua sắm cả tháng, sữa cho con mẹ lo trước. | Mới | ☐ | |
| **Cuối năm, tất niên** | 25/11 → 31/1 hằng năm | Cuối năm tiệc tùng dồn dập, mẹ chuẩn bị sữa sẵn cho con. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Tất niên rồi, nhà nào cũng bận rộn. | Mới | ☐ | |
|  |  | Tiệc tất niên đông vui, sữa cho con vẫn đều. | Mới | ☐ | |
|  |  | Cuối năm họp mặt, mẹ vẫn nhớ cữ sữa. | Mới | ☐ | |
|  |  | Cuối năm tiệc tùng, mẹ nhớ chuẩn bị sữa. | Mới | ☐ | |
|  |  | Tan tiệc tất niên, mẹ ghé shop lấy sữa. | Mới | ☐ | |
|  |  | Họp mặt cuối năm, cả nhà ai cũng rộn ràng. | Mới | ☐ | |
|  |  | Tiệc cuối năm dồn dập, sữa cho con phải sẵn. | Mới | ☐ | |

## Theo tháng — Tháng 12

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Noel ở trường** | 1/12 → 25/12 hằng năm | Sắp Noel, trường con tập văn nghệ rộn ràng lắm. | Cũ | ☐ | |
|  |  | Noel này đưa con đi chơi, nhớ mang sữa theo. | Cũ | ☐ | |
|  |  | Noel đến rồi, con háo hức lắm nè. | Mới | ☐ | |
|  |  | Trường con trang trí Noel, đẹp lắm nè. | Mới | ☐ | |
|  |  | Con tập hát Noel, về nhà hát suốt. | Mới | ☐ | |
|  |  | Đêm Noel đi chơi, nhớ mang sữa cho con. | Mới | ☐ | |
|  |  | Noel này nhà mình đi dạo phố nha. | Mới | ☐ | |
|  |  | Cây thông Noel ở trường, con khoe mẹ liền. | Mới | ☐ | |
|  |  | Mùa Noel rộn ràng, mẹ nhớ sữa cho con. | Mới | ☐ | |
| **Cuối học kỳ 1** | 1/12 → 15/1 hằng năm | Cuối kỳ cô gửi nhận xét, mẹ càng muốn chăm con kỹ. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Cuối kỳ cô khen con, mẹ càng muốn chăm kỹ hơn. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Cuối kỳ rồi, con đi học đều nè. | Mới | ☐ | |
|  |  | Cuối kỳ cô nhận xét, mẹ nghe mà vui. | Mới | ☐ | |
|  |  | Học kỳ một sắp xong, con cố gắng lắm. | Mới | ☐ | |
|  |  | Cuối học kỳ, lịch của mẹ kín mít. | Mới | ☐ | |
|  |  | Cô khen con tuần này, mẹ vui cả ngày. | Mới | ☐ | |
|  |  | Nhà có anh chị ôn thi, mẹ càng bận. | Mới | ☐ | |
|  |  | Học kỳ một sắp qua, mẹ chuẩn bị sữa sẵn. | Mới | ☐ | |
| **Trời lạnh (miền Bắc)** | 1/12 → 28/2 hằng năm | Trời trở lạnh, con ở nhà nhiều hơn, cữ sữa phải đều. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Trời trở lạnh, mẹ nhớ chuẩn bị sữa cho con. | Mới | ☐ | |
|  |  | Gió mùa về rồi, mẹ nhớ giữ ấm cho con. | Mới | ☐ | |
|  |  | Rét đậm rồi, mẹ đón con cẩn thận nha. | Mới | ☐ | |
|  |  | Sáng lạnh đưa con đi học, mẹ vất vả ghê. | Mới | ☐ | |
|  |  | Trời rét, mẹ ghé shop mua sữa cho tiện. | Mới | ☐ | |
|  |  | Mùa lạnh, nhà mình ở trong nhà nhiều hơn. | Mới | ☐ | |
|  |  | Đường lạnh đưa đón con, mẹ nhớ mặc ấm nha. | Mới | ☐ | |
| **Tết Dương lịch** | 20/12 → 1/1 hằng năm | Tết dương lịch nhà đi chơi, sữa cho con phải sẵn. | Cũ (quá dài, hệ thống bỏ qua) | ☐ | |
|  |  | Sắp Tết dương lịch, nhà mình đi chơi nha. | Mới | ☐ | |
|  |  | Tết dương lịch, cả nhà nghỉ ngơi đi chơi. | Mới | ☐ | |
|  |  | Nghỉ Tết dương lịch, sữa cho con phải sẵn. | Mới | ☐ | |
|  |  | Năm mới sắp đến, mẹ sắm sửa cho con. | Mới | ☐ | |
|  |  | Đếm ngược năm mới, nhà mình đi chơi nha. | Mới | ☐ | |
|  |  | Tết dương lịch, mẹ nhớ mang sữa theo nha. | Mới | ☐ | |
|  |  | Cuối năm đi chơi xa, sữa cho con cứ mang. | Mới | ☐ | |

## Mua sắm giữa tháng (mọi tháng)

| Sự kiện | Thời gian kích hoạt | Các câu nói (nguyên văn) | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| **Sale lớn giữa tháng (9.9, 10.10, 11.11, 12.12)** | ngày 1 đến ngày mùng-bằng-số-tháng, mỗi tháng (ví dụ 1–9 tháng 9, 1–11 tháng 11) | Sale lớn sắp tới, các mom săn deal sớm nè. | Cũ | ☐ | |
|  |  | Ngày mua sắm lớn, mẹ nhớ gom sữa nha. | Mới | ☐ | |
|  |  | Sắp tới ngày mua sắm, mẹ gom sữa chưa? | Mới | ☐ | |
|  |  | Tới ngày mua sắm, mẹ ghé shop nhé. | Mới | ☐ | |
|  |  | Ngày mua sắm lớn, mẹ sắm sữa cho con. | Mới | ☐ | |
|  |  | Giữa tháng mua sắm rộn ràng, mẹ nhớ sữa. | Mới | ☐ | |
|  |  | Mua sắm giữa tháng, đừng quên sữa cho con. | Mới | ☐ | |

## Cần anh Thiện quyết định

1. **Hai kỳ nghỉ lễ quốc gia** (cuối tháng 4 và đầu tháng 9): câu chỉ nói "nghỉ lễ, cả nhà đi chơi", không nhắc tên ngày lễ hay lịch sử. Anh có muốn giữ hai sự kiện này không?
2. **Câu cũ có chữ "quà"**: "Sắp Quốc tế Thiếu nhi, mẹ sắm quà cho con nè." (đã có từ trước). Quy tắc mới là không nói quà; câu này quá dài nên hiện không được chọn. Đề xuất: bỏ hẳn. Anh duyệt?
3. **Mua sắm giữa tháng (ngày đôi) và Black Friday**: câu mới chỉ nói "ngày mua sắm lớn / mùa mua sắm", không nói sale, giảm giá, săn deal. Câu cũ "Sale lớn sắp tới, các mom săn deal sớm nè" vẫn còn: ám chỉ cửa hàng có khuyến mãi. Giữ hay bỏ?
4. **Noel, Halloween, Tết Dương lịch**: giữ giọng văn hoá, trường học, vui chơi; không nhắc tôn giáo. Câu mới đã theo hướng đó. Anh xem giúp có ổn không.
5. **Không thêm** các dịp mang tính tâm linh/tôn giáo hoặc ít liên quan (Rằm tháng Giêng/Thượng nguyên, Vu Lan, Giỗ Tổ, Valentine). Nếu anh muốn thêm, báo em.
6. **Vùng miền**: "Trời nồm ẩm", "Trời se lạnh / heo may", "Trời lạnh" là kiểu thời tiết miền Bắc; "Mùa mưa", "Nắng nóng" cả nước. Hiện chưa tách theo vùng cửa hàng. Có cần tách không?
7. **Câu nhắc anh chị ôn thi / sĩ tử** (Mùa thi, Cuối học kỳ 1): ngầm nói nhà có con lớn hơn. Có chấp nhận không, hay chỉ giữ "mùa thi, mẹ bận"?
8. **Tết Nguyên đán đổi cách tính**: trước đây "Sắm Tết" còn kéo sang 7 ngày sau Tết (sai ngữ cảnh). Nay "Sắm Tết" dừng đến hết giao thừa; sau đó là Mùng Tết (7 ngày) rồi Đi học lại sau Tết (3 tuần). Anh đồng ý?
9. **16 câu cũ quá dài** (hơn 10 âm tiết) không bao giờ được chọn. Em chưa động vào. Muốn em viết lại ngắn hơn hay để nguyên?

## Ghi chú kỹ thuật ngắn

- Chỉ sửa `assets/seasonal_calendar.json`; **không sửa** `season.py`/`compose.py`. Không thêm trường mới; dùng đúng cấu trúc cũ (`window`, `lunar_by_year` + `window_days`, `words`, `short`, `context_lines`).
- Ngày Tết/Trung thu giữ nguyên bảng cũ (đến 2030). Ngày của Mẹ (Chủ nhật thứ hai tháng 5) và Ngày của Cha (Chủ nhật thứ ba tháng 6) ghi ngày cụ thể 2026–2030 trong `lunar_by_year`. `window_days` có số âm (ví dụ `[-7, 21]`) nghĩa là cửa sổ bắt đầu SAU ngày mốc; `season.py` đã chạy đúng.
- Mọi câu mới ≤ 10 âm tiết theo `pace.py` (compose chỉ lấy câu ≤ 10), không chữ số, không trùng câu. Câu có "Black Friday", "Halloween", "Noel" đã viết ngắn hơn một chút vì đọc thật dài hơn số đếm của máy.
- Đã xoá 1 câu trùng y hệt ở "Giao mùa xuân–hè" (câu cũ của "Giao mùa thu–đông" lặp lại; quá dài nên chưa từng được dùng).
- Trường `words` dùng cho cảnh báo "nhắc sự kiện ngoài mùa" của `check_script.py`: từ mới chọn cụ thể để ít báo nhầm. Một số từ chung ("mưa") không đưa vào.
