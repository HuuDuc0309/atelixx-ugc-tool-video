# Retailer V2 · Mở rộng độ đa dạng video: tài liệu cho anh Thiện duyệt

> Tài liệu này tổng hợp **mọi thứ vừa được mở rộng** ở template Retailer V2 (video 15 giây, voice-over ElevenLabs) để các video không bị lặp. Anh Thiện đọc phần tóm tắt, rồi chỉ cần **comment vào các cột "Ý kiến anh Thiện"** trong từng bảng ở các phần bên dưới.

> **Mới (24/12): đọc [Phần 5 · Sửa cảnh theo comment của nhóm](parts/05-sua-theo-comment-nhom.md) trước.** Một số cảnh, góc máy và động tác tay ở **Phần 1 đã được thay** (tính tiền, đưa túi, cảnh bé, kiểu tay); chỗ nào khác nhau thì theo Phần 5.

> **Từ 24/12: muốn sửa hay thêm luật về lời và giọng đọc, sửa đúng một file** [`vo.md`](../../source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/references/vo.md) (`source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/references/vo.md`). Cách thêm: kéo xuống mục **"Thêm luật mới ở đây"** cuối file, mỗi luật viết một dòng gạch đầu dòng bằng tiếng Việt, rồi lưu. Luật ở mục đó được ưu tiên nếu khác các mục trên. Lưu ý: máy kiểm (độ dài, từ cấm...) không tự đổi theo file này; luật mới trái với máy kiểm thì báo dev.

## Cách dùng tài liệu này
1. Đọc **"Tóm tắt thay đổi"** (1 phút).
2. Trả lời các câu ở **"Những điều cần anh Thiện quyết định"** (gom từ cả 4 phần).
3. Muốn xem chi tiết từng câu/cảnh thì mở phần tương ứng bên dưới; ô **☐ Duyệt** để tick, ô **Ý kiến anh Thiện** để ghi chú (sửa chữ, bỏ, đổi giọng...).

Mục lục: [Phần 1](#phan-1) · [Phần 2](#phan-2) · [Phần 3](#phan-3) · [Phần 4](#phan-4)

## Tóm tắt thay đổi

| Phần | Làm gì | Trước | Sau |
|---|---|---|---|
| 1. Thư viện nội dung | Thêm cảnh, góc máy, câu hook/proof/CTA, nhạc, cách xưng shop, đúng vibe kho cũ | 2-3 cảnh mỗi loại; 11 hook; 6 CTA; 3 nhạc | **7-8 cảnh mỗi loại**; 40 hook; 20 CTA; 17 proof; 11 nhạc; 6 cách xưng shop |
| 2. Cách chọn | Cân lại tỉ lệ chọn claim và cảnh; câu mùa vụ xuất hiện ở video 15s; "nhớ gần đây" theo khách | claim chính cao nhất 52%; câu mùa vụ 15s: 0% | claim chính cao nhất **24%**; cảnh cao nhất trong loại **18%**; câu mùa vụ 15s **37%** |
| 3. Viết lại lời thoại | AI viết lại phần "mềm" (hook, proof, CTA), giữ nguyên phần "cứng" (claim, thương hiệu, hình); tận dụng ghi chú hữu ích của khách | ghi chú khách bị bỏ qua | ghi chú hữu ích được đưa vào lời; ghi chú vô nghĩa bị bỏ |
| 4. Lịch sự kiện | Thêm sự kiện theo mùa (Tết, khai giảng, hè, mưa, Ngày của Mẹ...) | 20 sự kiện; 27 câu | **39 sự kiện; 291 câu** (275 câu dùng được) |

**Cách đọc thương hiệu trong lời VO** (lưu ý): hiện là dạng viết thường, không phiên âm: **"sữa grow gold"** hoặc **"sữa Abbott grow gold"** (lần nhắc đầu luôn có "sữa" ngay trước). Anh Thiện xác nhận giúp đây đúng là dạng mong muốn.

## Những điều cần anh Thiện quyết định (gom từ 4 phần)

### Phần 1 · Thư viện nội dung (cảnh, hook, proof, CTA, nhạc, cách xưng)

1. **Giọng miền Nam**: một số hook dùng 'nghen', 'hông' (ví dụ H31 'Ghé xem sữa grow gold một chút nghen chị!', H34 'Chị cần sữa cho bé hông?', H35 'Em có sữa grow gold đây, chị xem thử nghen!'). Hơi đậm so với kho cũ (chỉ 'nè, nha, đó'). Anh muốn giữ, hay đổi hết về 'nha'?
2. **Cách xưng 'tiệm em / tiệm nhà em'** (S05, S06): luật hiện tại chỉ nói 'shop em / cửa hàng em'. 'Tiệm' tự nhiên với khách miền Nam nhưng chưa ai duyệt. Giữ hay bỏ?
3. **CTA hàm ý có giá tốt / sắp hết**: C11 'Giá hời đang chờ trong giỏ hàng!' (giống câu cũ 'Giá hời trong giỏ hàng, săn liền nha!') và C14 'Săn liền kẻo hết nha chị!' ('kẻo hết' là cụm luật TikTok của khách gợi ý thay cho 'hết cơ hội'). Cả hai đều ngụ ý có ưu đãi / hàng có hạn mà shop chưa xác nhận. Giữ hay bỏ?
4. **Lời kể khách quen** H29 'Mẹ quen nhà em lấy sữa grow gold hoài đó!' (giống câu cũ 'Khách quen nhà em chốt…'). Là lời của người bán, nhưng cần shop thật sự có khách quen. OK không?
5. **Proof 'xã hội'** P15 'Nhiều mẹ Việt lựa chọn đó chị.' và P16 'Được tin dùng rộng rãi đó chị.': dùng đúng cụm đã duyệt trong luật TikTok; vẫn nên để shop tự xác nhận khi chạy thật.
6. **Proof mô tả bao bì** P11 'Hộp nhỏ gọn, bỏ balo là đi.' và P17 'Lốc bốn hộp gọn gàng, dễ xách.': lấy từ danh sách mô tả an toàn (nhỏ gọn, tiện mang theo, lốc bốn hộp). OK không?
7. **Cảnh thanh toán thẻ / tiền mặt / máy quét** (`pay_card`, `pay_cash`, `pay_scan`): không có số tiền hay chữ nào trên hình. Anh thấy phù hợp với mọi loại cửa hàng không?
8. **Cảnh bé ở ghế sau ô tô (`drink_car`)**: bé có thắt dây an toàn. Nếu khách bán hàng ở khu vực ít đi ô tô thì bỏ cảnh này.

### Đề xuất cần anh Thiện duyệt (KHÔNG đưa vào kho)

Những ý dưới đây dễ chạm claim / pháp lý nên chỉ nằm ở đây, chưa vào `pools.json`:

- Hook kiểu 'Bé nhà chị cao lớn là nhờ…' hoặc 'Cho bé nhổ giò nè!', 'phổng phao', 'lớn khỏe', 'bứt phá bề dọc' (cụm có trong danh sách cụm đã duyệt nhưng là lời hứa tăng trưởng; kho cũ chỉ có 1 câu 'nhổ giò' và 1 câu 'chiều cao, trí não').
- Hook kiểu 'Mẹ nào cũng khen / bán chạy lắm chị' (nói số đông, bán chạy) nếu không có số liệu thật từ shop.
- Hook theo mùa cứng ('Cuối năm rồi…', 'Sắp Tết…'): bản hiện tại để phần mùa vụ do `seasonal_calendar.json` lo.
- CTA có 'nhắn shop' mới: đã không thêm, vì yêu cầu hiện tại là 'chỉ nói giỏ hàng góc trái'; kho cũ vẫn còn 1 câu 'Nhắn {shop}…' (C04).
- Cảnh bé uống cạnh bóng, xe đạp, sân chơi nhiều bạn: dễ thêm 'đám đông / bạn bè' nên chưa đưa vào.

### Phần 2 · Cách máy chọn cảnh/claim, câu mùa vụ và "nhớ gần đây" theo khách

1. **Tỉ lệ từng claim muốn là bao nhiêu** (bảng ở trên). Đặc biệt: nhóm canxi nên chiếm bao nhiêu % (đang 55%); `citrat_20` có cần là "claim chủ lực" nổi bật hơn các claim khác không (đang đối xử như nhau).
2. **Cảnh chỉ vào khiên "20%" canxi mà claim lại là não/DHA có chấp nhận không?** Mọi cảnh `claim_point` đều chỉ ngón tay vào khiên 20% canxi, nhưng giờ khoảng 45% video có claim chính là nhóm não. Nếu không chấp nhận được, cần thêm cảnh claim_point "không chỉ khiên canxi" cho video claim não, hoặc đẩy `calcium_share` lên.
3. **Tỉ lệ câu mùa vụ mong muốn**: video 15s ___% (đang ≈ 37%), video 20s ___% (đang ≈ 53%), câu `proof` ở video 20s ___% (đang ≈ 35%). Lưu ý video 15s chỉ vừa giờ khi câu mùa vụ ngắn: trong lịch hiện tại phần lớn câu dài 9-10 âm tiết, chỉ 5 câu dài 7 âm tiết; có thêm câu mùa vụ ≤ 6 âm tiết thì tỉ lệ ở 15s dễ đạt cao hơn mà không phải rút gọn claim.
4. **Có muốn bật "nhớ gần đây" không** và nhớ mấy video gần nhất mỗi khách (đề xuất 3).
5. **Claim `calcium_amount` (câu dài)**: ở video 15s chật giờ máy đôi khi đổi sang claim ngắn, nên tỉ lệ thật thấp hơn danh nghĩa. Có cần câu ngắn hơn cho claim này không, hay chấp nhận?

### Phần 3 · AI viết lại lời thoại (phần mềm) và dùng ghi chú của khách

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

### Phần 4 · Lịch sự kiện theo mùa

1. **Hai kỳ nghỉ lễ quốc gia** (cuối tháng 4 và đầu tháng 9): câu chỉ nói "nghỉ lễ, cả nhà đi chơi", không nhắc tên ngày lễ hay lịch sử. Anh có muốn giữ hai sự kiện này không?
2. **Câu cũ có chữ "quà"**: "Sắp Quốc tế Thiếu nhi, mẹ sắm quà cho con nè." (đã có từ trước). Quy tắc mới là không nói quà; câu này quá dài nên hiện không được chọn. Đề xuất: bỏ hẳn. Anh duyệt?
3. **Mua sắm giữa tháng (ngày đôi) và Black Friday**: câu mới chỉ nói "ngày mua sắm lớn / mùa mua sắm", không nói sale, giảm giá, săn deal. Câu cũ "Sale lớn sắp tới, các mom săn deal sớm nè" vẫn còn: ám chỉ cửa hàng có khuyến mãi. Giữ hay bỏ?
4. **Noel, Halloween, Tết Dương lịch**: giữ giọng văn hoá, trường học, vui chơi; không nhắc tôn giáo. Câu mới đã theo hướng đó. Anh xem giúp có ổn không.
5. **Không thêm** các dịp mang tính tâm linh/tôn giáo hoặc ít liên quan (Rằm tháng Giêng/Thượng nguyên, Vu Lan, Giỗ Tổ, Valentine). Nếu anh muốn thêm, báo em.
6. **Vùng miền**: "Trời nồm ẩm", "Trời se lạnh / heo may", "Trời lạnh" là kiểu thời tiết miền Bắc; "Mùa mưa", "Nắng nóng" cả nước. Hiện chưa tách theo vùng cửa hàng. Có cần tách không?
7. **Câu nhắc anh chị ôn thi / sĩ tử** (Mùa thi, Cuối học kỳ 1): ngầm nói nhà có con lớn hơn. Có chấp nhận không, hay chỉ giữ "mùa thi, mẹ bận"?
8. **Tết Nguyên đán đổi cách tính**: trước đây "Sắm Tết" còn kéo sang 7 ngày sau Tết (sai ngữ cảnh). Nay "Sắm Tết" dừng đến hết giao thừa; sau đó là Mùng Tết (7 ngày) rồi Đi học lại sau Tết (3 tuần). Anh đồng ý?
9. **16 câu cũ quá dài** (hơn 10 âm tiết) không bao giờ được chọn. Em chưa động vào. Muốn em viết lại ngắn hơn hay để nguyên?


---

<a id="phan-1"></a>

# 01 · Thư viện nội dung Retailer V2 (mở rộng để video đa dạng hơn)

> Việc: T-929 · Người duyệt nội dung: anh Thiện · File dữ liệu đã sửa: `skill atelixx-growgold-retailer-v2 / assets / pools.json`

## Tóm tắt

- Kho cũ chỉ có 2-3 lựa chọn mỗi loại cảnh, 11 câu hook, 6 câu CTA, 3 bản nhạc, nên video ra hay giống nhau. Đã mở rộng mỗi loại cảnh lên 7-8 lựa chọn, hook lên 40, proof lên 17, CTA lên 20, nhạc lên 11, cách xưng shop lên 6.
- Mọi thứ mới viết theo đúng giọng kho cũ: xưng 'chị / em', giọng miền Nam nhẹ, nhanh gọn, chuyên nghiệp; không thêm claim sức khỏe mới (claim vẫn chỉ lấy từ menu đã duyệt).
- Mỗi cảnh (cả cảnh cũ) giờ có 3-4 vị trí đặt máy khác nhau; cảnh mới đều có bản 'không lộ mặt'.
- Đo trên 300 lần chạy thử: số câu lời đọc khác nhau tăng từ 63 lên 138 (video 15 giây), số hook dùng thực tế từ 11 lên 38, số CTA từ 7 lên 24; không cảnh nào chiếm quá 20% trong cùng loại (trước đây cảnh `cp_palm_20` chiếm 84% với compose.py cũ, 52% với bản mới).
- Có vài chỗ cần anh Thiện quyết định (mục cuối). Không có câu nào chạm claim bị đưa vào kho: những ý đó nằm ở mục 'Đề xuất cần duyệt'.

### Bảng TRƯỚC / SAU

| Hạng mục | TRƯỚC | SAU |
|---|---|---|
| Cảnh: Cảnh mở đầu | 3 | 8 |
| Cảnh: Cảnh tư vấn / bán | 3 | 8 |
| Cảnh: Cảnh thanh toán | 3 | 8 |
| Cảnh: Cảnh chỉ vào khiên Canxi 20% | 2 | 7 |
| Cảnh: Cảnh giới thiệu lốc | 2 | 7 |
| Cảnh: Cảnh packshot | 2 | 7 |
| Cảnh: Cảnh bé mẫu giáo uống sữa | 3 | 8 |
| Cảnh: Cảnh kết | 3 | 8 |
| Tổng số cảnh | 21 | 61 |
| Số vị trí đặt máy trung bình mỗi cảnh | 1.9 | 3.6 |
| Tổng số cặp (cảnh, góc máy) | 42 | 226 |
| Hook | 11 | 40 |
| Proof | 5 | 17 |
| CTA | 6 | 20 |
| Nhạc nền | 3 | 11 |
| Cách xưng shop | 2 | 6 |
| Câu lời đọc khác nhau (300 lần chạy, 15 giây) | 63 | 138 |
| Câu lời đọc khác nhau (300 lần chạy, 20 giây) | 114 | 174 |
| Hook thực sự xuất hiện (300 lần) | 11 | 38 |
| CTA thực sự xuất hiện (300 lần) | 7 | 24 |
| Bản nhạc thực sự xuất hiện (300 lần) | 3 | 11 |
| Số kịch bản khác nhau (chuỗi cảnh, 300 lần, 15 giây) | 287 | 300 |
| Cảnh chiếm nhiều nhất trong 1 loại (15 giây) | 52% (`cp_palm_20`, 84% với compose.py cũ) | dưới 20% |

Ghi chú: cả 'TRƯỚC' và 'SAU' đo bằng cùng một bản compose.py (bản mới nhất lúc đo). Với bản compose.py cũ, kho cũ cho 223 kịch bản khác nhau, 53 câu đọc, 11 hook, 7 CTA và `cp_palm_20` chiếm 84%; bản compose.py mới đã cân bằng hơn (`cp_palm_20` còn 52% vì kho cũ chỉ có 2 cảnh). Số kịch bản khác nhau gần chạm trần 300 nên không nói được nhiều; các con số câu đọc / hook / CTA / nhạc / tần suất cảnh mới phản ánh đúng sự khác biệt của kho.

## Cách đọc tài liệu

- Mỗi bảng là một nhóm. Dòng **Cũ** là hàng đã có sẵn (giữ nguyên chữ, trừ chỗ ghi chú); dòng **Mới** là hàng mới thêm, cần anh duyệt.
- Cột 'Nội dung' của câu đọc là nguyên văn. Với cảnh là mô tả dễ hiểu + các vị trí đặt máy; toàn văn mô tả cho model video nằm trong `pools.json`.
- Anh tick vào cột ☐ Duyệt và ghi ý kiến ở cột cuối. Phần `{SHOP}`, `{shop}`, `{DEAL}` là chỗ hệ thống tự điền tên shop / ưu đãi khách gõ.
- Thương hiệu trong lời đọc viết dạng mới: `sữa grow gold` hoặc `sữa Abbott grow gold`, lần nhắc đầu luôn có chữ 'sữa' ngay trước.

## 1. Hook (câu mở đầu, 4 giây đầu)

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| H01 | Chị ơi, sữa grow gold bản mới về rồi nè! | Câu gốc | Cũ | ☐ | |
| H02 | Bé hiếu động, chị thử sữa Abbott grow gold nha. | Câu gốc | Cũ | ☐ | |
| H03 | Bé đi mẫu giáo, chị chọn sữa grow gold nè. | Câu gốc | Cũ | ☐ | |
| H04 | Mẹ nào ghé cũng hỏi sữa grow gold đó chị. | Câu gốc | Cũ | ☐ | |
| H05 | Bé tuổi nhổ giò, chị thử sữa grow gold nha. | Câu gốc | Cũ | ☐ | |
| H06 | Chọn sữa cho bé hả chị? Sữa grow gold nè! | Câu gốc | Cũ | ☐ | |
| H07 | {DEAL} cho sữa grow gold nè chị! | Câu gốc | Cũ | ☐ | |
| H08 | {SHOP} có sữa grow gold bản mới nè chị! | Câu gốc | Cũ | ☐ | |
| H09 | Khách quen nhà em chốt sữa grow gold hoài! | Câu gốc | Cũ | ☐ | |
| H10 | Sữa grow gold lo cả chiều cao, trí não nè chị! | Câu gốc | Cũ | ☐ | |
| H11 | Mẹ ghé quầy là hỏi sữa grow gold trước! | Câu gốc | Cũ | ☐ | |
| H12 | Chị ơi, ghé xem sữa grow gold nè! | Mời ghé xem, ngắn, gần gũi (8 âm tiết) | Mới | ☐ | |
| H13 | Sữa grow gold đây nè chị! | Rất ngắn, đưa sản phẩm ra ngay (6 âm tiết) | Mới | ☐ | |
| H14 | Bé nhà chị uống sữa gì vậy? Thử sữa grow gold nha! | Hỏi để gợi chuyện rồi giới thiệu (12 âm tiết) | Mới | ☐ | |
| H15 | Sữa grow gold bản mới đang có nè chị! | Báo có bản mới, giọng tươi (9 âm tiết) | Mới | ☐ | |
| H16 | Chị ghé xem sữa Abbott grow gold nha! | Mời xem, nhắc đủ tên Abbott (9 âm tiết) | Mới | ☐ | |
| H17 | {SHOP} có sữa grow gold cho bé nè chị! | Xưng tên shop, chỉ dùng khi có tên shop / xưng 'shop em' (10 âm tiết) | Mới | ☐ | |
| H18 | Sữa grow gold lên kệ rồi nè chị! | Báo hàng lên kệ (8 âm tiết) | Mới | ☐ | |
| H19 | Chị ơi, thử sữa grow gold cho bé nha! | Gợi ý nhẹ nhàng (9 âm tiết) | Mới | ☐ | |
| H20 | Bé đi học rồi, chị tính sữa grow gold chưa? | Câu hỏi về chuyện bé đi học (10 âm tiết) | Mới | ☐ | |
| H21 | Sáng nào cũng sẵn sữa grow gold cho bé nha chị! | Gắn với thói quen buổi sáng (11 âm tiết) | Mới | ☐ | |
| H22 | Các mẹ ơi, sữa grow gold bản mới nè! | Gọi chung 'các mẹ', tươi (9 âm tiết) | Mới | ☐ | |
| H23 | Chị đứng lại xem sữa grow gold chút nha! | Mời dừng lại xem (9 âm tiết) | Mới | ☐ | |
| H24 | Em mới bày sữa grow gold bản mới nè chị! | Nhân viên mới bày hàng, tự nhiên (10 âm tiết) | Mới | ☐ | |
| H25 | Chị ơi, dòng sữa grow gold mới về nè! | Báo có dòng mới về (9 âm tiết) | Mới | ☐ | |
| H26 | Sữa grow gold bản mới, chị xem thử nha! | Mời xem thử (9 âm tiết) | Mới | ☐ | |
| H27 | {DEAL} nè chị, sữa grow gold đây! | Chỉ dùng khi khách gõ ưu đãi (ô 'Ưu đãi') (10 âm tiết) | Mới | ☐ | |
| H28 | Chị ơi, sữa grow gold {DEAL} nè! | Chỉ dùng khi khách gõ ưu đãi (ô 'Ưu đãi') (10 âm tiết) | Mới | ☐ | |
| H29 | Mẹ quen nhà em lấy sữa grow gold hoài đó! | Lời kể khách quen, giống câu cũ 'khách quen nhà em' (10 âm tiết) | Mới | ☐ | |
| H30 | Có sữa grow gold rồi nè, chị xem nha! | Câu đơn giản, thân thiện (9 âm tiết) | Mới | ☐ | |
| H31 | Ghé xem sữa grow gold một chút nghen chị! | Giọng miền Nam 'nghen', nhẹ nhàng (9 âm tiết) | Mới | ☐ | |
| H32 | Em giới thiệu chị sữa grow gold nha! | Nhân viên chủ động giới thiệu (8 âm tiết) | Mới | ☐ | |
| H33 | Sữa grow gold, em lấy cho chị xem nha! | Nhân viên chủ động lấy cho xem (9 âm tiết) | Mới | ☐ | |
| H34 | Chị cần sữa cho bé hông? Có sữa grow gold nè! | Hỏi nhu cầu bằng 'hông' (miền Nam) (11 âm tiết) | Mới | ☐ | |
| H35 | Em có sữa grow gold đây, chị xem thử nghen! | Giọng miền Nam, mời xem thử (10 âm tiết) | Mới | ☐ | |
| H36 | Sữa grow gold về hàng rồi nè chị! | Báo hàng về (8 âm tiết) | Mới | ☐ | |
| H37 | Ghé quầy em xem sữa grow gold bản mới nha! | Mời ghé quầy xem (10 âm tiết) | Mới | ☐ | |
| H38 | Chị ơi, sữa Abbott grow gold nè! | Rất ngắn, nhắc tên Abbott (8 âm tiết) | Mới | ☐ | |
| H39 | Nhà mình có sữa grow gold chưa chị? | Câu hỏi ngắn (8 âm tiết) | Mới | ☐ | |
| H40 | Chọn sữa cho bé đi học, em gợi ý sữa grow gold! | Câu 'em gợi ý' của người bán, không so sánh (12 âm tiết) | Mới | ☐ | |

## 2. Proof (câu phụ, chỉ dùng ở bản 20 giây)

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| P01 | Vị vani ngọt dịu, bé dễ uống. | Câu gốc | Cũ | ☐ | |
| P02 | Pha sẵn, bỏ balo mang đi học tiện. | Câu gốc | Cũ | ☐ | |
| P03 | Công thức đến từ Hoa Kỳ đó chị. | Câu gốc | Cũ | ☐ | |
| P04 | Mẹ nào mua thử cũng quay lại. | Câu gốc | Cũ | ☐ | |
| P05 | Abbott Hoa Kỳ, hơn hai mươi lăm năm cùng mẹ Việt. | Câu gốc | Cũ | ☐ | |
| P06 | Vị vani dịu nhẹ, không ngọt gắt. | Lấy từ menu 'vị' (không ngọt gắt) | Mới | ☐ | |
| P07 | Vani thơm sữa, ngọt dịu nè chị. | Lấy từ menu 'vị' | Mới | ☐ | |
| P08 | Pha sẵn, mang đi học gọn gàng. | Lấy từ menu 'pha sẵn' | Mới | ☐ | |
| P09 | Pha sẵn, bé tự uống tại lớp được. | Lấy từ menu 'pha sẵn' (đổi 'con' thành 'bé') | Mới | ☐ | |
| P10 | Pha sẵn, không cần thêm bước pha chế. | Lấy từ menu 'pha sẵn' | Mới | ☐ | |
| P11 | Hộp nhỏ gọn, bỏ balo là đi. | Mô tả bao bì (nhỏ gọn, tiện mang theo) | Mới | ☐ | |
| P12 | Sữa ngoại, công thức đến từ Hoa Kỳ. | Lấy từ menu 'xuất xứ' | Mới | ☐ | |
| P13 | Abbott Hoa Kỳ, quen thuộc với mẹ Việt. | Lấy từ menu 'xuất xứ' | Mới | ☐ | |
| P14 | Tem nhãn và hạn sử dụng rõ ràng nha chị. | Cụm đã duyệt: tem nhãn và hạn sử dụng rõ ràng | Mới | ☐ | |
| P15 | Nhiều mẹ Việt lựa chọn đó chị. | Cụm đã duyệt: nhiều mẹ Việt lựa chọn | Mới | ☐ | |
| P16 | Được tin dùng rộng rãi đó chị. | Cụm đã duyệt: được tin dùng rộng rãi | Mới | ☐ | |
| P17 | Lốc bốn hộp gọn gàng, dễ xách. | Mô tả bao bì (lốc bốn hộp) | Mới | ☐ | |

## 3. CTA (câu kêu gọi cuối, chỉ nói giỏ hàng góc trái trên TikTok)

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| C01 | Săn ngay trong giỏ hàng nha! | Câu gốc | Cũ | ☐ | |
| C02 | Bấm giỏ hàng góc trái nha các mẹ! | Câu gốc | Cũ | ☐ | |
| C03 | Rinh lốc này trong giỏ hàng nha! | Câu gốc | Cũ | ☐ | |
| C04 | Nhắn {shop} để được tư vấn nha! | Câu gốc | Cũ | ☐ | |
| C05 | Giá hời trong giỏ hàng, săn liền nha! | Câu gốc | Cũ | ☐ | |
| C06 | Săn ngay giá tốt trong giỏ hàng nha! | Câu gốc | Cũ | ☐ | |
| C07 | Bấm giỏ hàng, săn liền nha chị! | Ngắn, 'săn' theo luật khách | Mới | ☐ | |
| C08 | Giỏ hàng góc trái, săn ngay nha! | Nhắc đúng 'giỏ hàng góc trái' | Mới | ☐ | |
| C09 | Săn lốc này trong giỏ hàng nha! | Giống câu cũ 'Săn ngay…', đổi vế | Mới | ☐ | |
| C10 | Rinh về trong giỏ hàng nha chị! | Giống 'Rinh lốc này…' | Mới | ☐ | |
| C11 | Giá hời đang chờ trong giỏ hàng! | Giống câu cũ 'Giá hời trong giỏ hàng' | Mới | ☐ | |
| C12 | Chốt lốc này ở giỏ hàng nha! | Dùng 'chốt' (nằm trong danh sách CTA cho phép) | Mới | ☐ | |
| C13 | Giỏ hàng góc trái, bấm là có nha! | Nhắc 'góc trái' | Mới | ☐ | |
| C14 | Săn liền kẻo hết nha chị! | Dùng cụm 'kẻo hết' mà luật TikTok gợi ý | Mới | ☐ | |
| C15 | Bấm góc trái, săn lốc về nha! | Nhắc 'góc trái' | Mới | ☐ | |
| C16 | Vào giỏ hàng góc trái săn ngay nha! | Nhắc 'góc trái' | Mới | ☐ | |
| C17 | Chị ghé giỏ hàng góc trái nha! | Dùng 'ghé' (cho phép) | Mới | ☐ | |
| C18 | Giá tốt trong giỏ hàng, săn nghen chị! | Giống 'Săn ngay giá tốt…', giọng 'nghen' | Mới | ☐ | |
| C19 | Rinh sữa về nhà trong giỏ hàng nha! | Giống 'Rinh lốc này…' | Mới | ☐ | |
| C20 | Bấm giỏ hàng góc trái, săn ngay nha các mẹ! | Giống câu cũ 'Bấm giỏ hàng góc trái…' | Mới | ☐ | |

## 4. Nhạc nền (chỉ nhạc, không lời, không hiệu ứng âm thanh)

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| M01 | commercial pop năng lượng 124 BPM: kick chắc, clap sáng, synth nảy | Bản gốc | Cũ | ☐ | |
| M02 | commercial electro-pop năng lượng 124 BPM: bass gọn, clap, hook synth | Bản gốc | Cũ | ☐ | |
| M03 | commercial funk-pop năng lượng 120 BPM: guitar tươi, kèn ngắn, clap | Bản gốc | Cũ | ☐ | |
| M04 | commercial pop-rock sáng 126 BPM: guitar điện nảy, trống dày, clap | Tươi, sáng, trống dày; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M05 | commercial dance-pop năng lượng 122 BPM: bass nhún, hi-hat gọn, synth lấp lánh | Nhảy múa, bass nhún; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M06 | commercial indie-pop tươi sáng 120 BPM: guitar gảy ngắn, trống đều, clap | Sáng, nhẹ, guitar gảy; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M07 | commercial disco-pop sáng 120 BPM: bass nhún, guitar cắt ngắn, string ngắn | Disco vui, năng lượng; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M08 | commercial future-pop năng lượng 124 BPM: marimba, synth bật, kick chắc, clap sáng | Marimba + synth, tươi; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M09 | commercial tropical-pop sáng 122 BPM: guitar nylon, marimba, clap nhẹ | Nhiệt đới, sáng; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M10 | commercial brass-pop năng lượng 124 BPM: kèn dày, trống chắc, clap | Kèn dày, đầy năng lượng; giữ 120-126 BPM như bản cũ | Mới | ☐ | |
| M11 | commercial electro-funk sáng 122 BPM: bass synth, guitar cắt ngắn, clap | Funk điện tử, bắt tai; giữ 120-126 BPM như bản cũ | Mới | ☐ | |

## 5. Cách xưng khi không có tên shop

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| S01 | Shop em | Cách xưng gốc | Cũ | ☐ | |
| S02 | Cửa hàng em | Cách xưng gốc | Cũ | ☐ | |
| S03 | Shop nhà em | 'Shop em' nói đầy hơn, miền Nam | Mới | ☐ | |
| S04 | Cửa hàng nhà em | Cách 'cửa hàng em' nói đầy hơn | Mới | ☐ | |
| S05 | Tiệm em | 'Tiệm' là cách gọi miền Nam, gần gũi | Mới | ☐ | |
| S06 | Tiệm nhà em | 'Tiệm nhà em' tự nhiên | Mới | ☐ | |

## 6. Cảnh mở đầu (mở ca / mẹ khách vào)

Dùng cho câu hook, 2 giây đầu, chạy tua nhanh. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `open_rush` | Mở ca: nhân viên xếp gọn lốc giữa quầy rồi lau nhanh mặt kính (tua nhanh).<br>Máy: từ lối đi giữa kệ, dọc quầy, đầu trái, góc thấp ngang mặt quầy (+), dọc quầy, đầu phải (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `open_restock` | Nhân viên lấy lốc từ kệ sau lưng đặt lên quầy, lau mặt kính (tua nhanh).<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, từ lối đi giữa kệ (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `open_greet` | Mẹ khách bước tới quầy, nhân viên đã nâng sẵn lốc trên lòng bàn tay.<br>Máy: qua vai mẹ khách, dọc quầy, đầu phải, dọc quầy, đầu trái (+), từ lối đi giữa kệ (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `open_wipe` | Nhân viên lau nhanh mặt kính quầy bằng khăn mềm, lốc đứng giữa quầy, nắng sớm hắt lên kính.<br>Máy: từ lối đi giữa kệ, dọc quầy, đầu trái, góc thấp ngang mặt quầy, dọc quầy, đầu phải · có bản không lộ mặt · cỡ cảnh MS | Cùng kiểu "mở ca, tua nhanh" như open_rush, thêm chi tiết nắng sớm cho tươi sáng. | Mới | ☐ | |
| `open_shelf` | Nhân viên sắp lại kệ sau lưng cho thẳng, quay về quầy đặt tay cạnh lốc.<br>Máy: dọc quầy, đầu trái, từ lối đi giữa kệ, dọc quầy, đầu phải, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MS | Vẫn là động tác chuẩn bị trước giờ bán, gọn gàng, tay nhanh mà không vội. | Mới | ☐ | |
| `open_lift` | Nhân viên nhấc lốc lên lòng bàn tay, lau kính bên dưới rồi đặt lốc xuống lại.<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, góc thấp ngang mặt quầy, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MCU | Cùng tinh thần mở ca, cận hơn (MCU), lốc luôn có tay đỡ. | Mới | ☐ | |
| `open_enter` | Mẹ khách đi dọc lối đi giữa kệ về phía quầy (quay lưng về máy), nhân viên ngẩng lên, tay đặt cạnh lốc.<br>Máy: từ lối đi giữa kệ, qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải · có bản không lộ mặt · cỡ cảnh MS | Giống open_greet: có mẹ khách xuất hiện, không ai nhìn ống kính. | Mới | ☐ | |
| `open_register` | Nhân viên bật máy tính tiền, lau màn hình rồi đặt tay cạnh lốc giữa quầy (tua nhanh).<br>Máy: dọc quầy, đầu trái, dọc quầy, đầu phải, từ lối đi giữa kệ, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MS | Một việc mở ca quen thuộc khác, cùng nhịp tua nhanh. | Mới | ☐ | |

## 7. Cảnh tư vấn / bán (nhân viên 'nói' tua nhanh, không tiếng)

Ghép lên câu hook (tiếp) hoặc câu claim. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `sell_show` | Nhân viên đưa lốc trên lòng bàn tay về phía mẹ khách, tay kia mở giới thiệu (nói tua nhanh, không tiếng).<br>Máy: qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải (+), từ lối đi giữa kệ (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `sell_read` | Mẹ khách đỡ lốc trên lòng bàn tay, đọc mặt hộp; nhân viên chỉ dọc mặt hộp.<br>Máy: qua vai mẹ khách, dọc quầy, đầu phải, dọc quầy, đầu trái (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc. | Cũ | ☐ | |
| `sell_bag` | Nhân viên cho lốc vào túi giấy, bốn nắp cam lộ trên miệng túi.<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, qua vai mẹ khách (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `sell_listen` | Nhân viên nâng lốc trên lòng bàn tay trước mặt mẹ khách (nói tua nhanh, không tiếng); mẹ khách nghiêng người nghe.<br>Máy: qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Tư vấn kiểu cũ, thêm phản ứng lắng nghe của mẹ cho tự nhiên. | Mới | ☐ | |
| `sell_pick` | Nhân viên đặt lốc giữa quầy rồi mở lòng bàn tay mời; ngón tay mẹ khách chỉ về lốc và gật nhẹ.<br>Máy: qua vai mẹ khách, dọc quầy, đầu phải, dọc quầy, đầu trái, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MCU | Mẹ đang chọn: đúng tình huống bán hàng thật, vẫn nhẹ nhàng. | Mới | ☐ | |
| `sell_explain` | Nhân viên một tay đặt cạnh lốc, tay kia lướt nhẹ phía trên lốc như điểm qua từng ý (nói tua nhanh, không tiếng).<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, qua vai mẹ khách, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Cử chỉ tư vấn tự nhiên, không chạm vào hộp. | Mới | ☐ | |
| `sell_fetch` | Nhân viên quay lấy lốc từ kệ sau lưng, đặt lên lòng bàn tay đưa về phía mẹ khách.<br>Máy: dọc quầy, đầu trái, từ lối đi giữa kệ, dọc quầy, đầu phải, qua vai mẹ khách · có bản không lộ mặt · cỡ cảnh MS | Có hành động thật (lấy hàng), cùng nhịp tua nhanh. | Mới | ☐ | |
| `sell_touch` | Lốc đứng giữa quầy, tay mẹ khách đặt phẳng cạnh lốc; nhân viên chỉ dọc mép hộp (nói tua nhanh, không tiếng).<br>Máy: dọc quầy, đầu phải, qua vai mẹ khách, dọc quầy, đầu trái, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MCU | Mẹ khách quan tâm, lốc luôn có tay làm mốc tỉ lệ. | Mới | ☐ | |

## 8. Cảnh thanh toán

Tua nhanh; lốc luôn đứng nét. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `pay_qr` | Mẹ khách quét mã QR trên quầy, lốc đứng cạnh mã.<br>Máy: dọc quầy, đầu trái, qua vai mẹ khách, dọc quầy, đầu phải (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc. | Cũ | ☐ | |
| `pay_handbag` | Nhân viên trao túi giấy qua quầy, mẹ khách đón quai túi.<br>Máy: dọc quầy, đầu phải, qua vai mẹ khách, dọc quầy, đầu trái (+), từ lối đi giữa kệ (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `pay_register` | Nhân viên gõ máy tính tiền, xé hóa đơn, đặt tay cạnh lốc.<br>Máy: dọc quầy, đầu trái, dọc quầy, đầu phải, qua vai mẹ khách (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `pay_cash` | Mẹ khách đưa tờ tiền, nhân viên nhận, bỏ ngăn kéo và gửi lại tiền thối (không thấy số tiền).<br>Máy: dọc quầy, đầu phải, qua vai mẹ khách, dọc quầy, đầu trái, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MS | Một cách trả tiền quen thuộc khác, tua nhanh. | Mới | ☐ | |
| `pay_receipt` | Nhân viên xé hóa đơn đặt cạnh lốc, tay mẹ khách vươn vào nhận.<br>Máy: dọc quầy, đầu trái, dọc quầy, đầu phải, góc thấp ngang mặt quầy, qua vai mẹ khách · có bản không lộ mặt · cỡ cảnh MCU | Cận hơn (MCU), vẫn lốc đứng nét. | Mới | ☐ | |
| `pay_card` | Mẹ khách chạm thẻ lên máy quẹt trên quầy, màn hình sáng báo xong.<br>Máy: qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Cùng kiểu với quét QR. | Mới | ☐ | |
| `pay_scan` | Nhân viên lướt máy quét phía trên lốc (không chạm hộp).<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, góc thấp ngang mặt quầy, qua vai mẹ khách · có bản không lộ mặt · cỡ cảnh MCU | Thêm động tác thanh toán nhanh, gọn. | Mới | ☐ | |
| `pay_total` | Nhân viên xoay màn hình thanh toán cho mẹ khách xem, mẹ gật nhẹ.<br>Máy: dọc quầy, đầu trái, qua vai mẹ khách, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Không nêu con số nào trên hình. | Mới | ☐ | |

## 9. Cảnh chỉ vào khiên Canxi 20% (cảnh 'hero')

Tốc độ thật, nhịp chậm, đi cùng câu claim. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `cp_counter_20` | Lốc đứng trên quầy, ngón trỏ nhân viên đặt lên số 20% trên khiên canxi, giữ yên.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu phải, dọc quầy, đầu trái (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc (dòng 'đứng trên quầy'). | Cũ | ☐ | |
| `cp_palm_20` | Nhân viên đỡ lốc trên lòng bàn tay, ngón trỏ tay kia chạm số 20%.<br>Máy: qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc (đã thêm chữ "trước quầy", xem mục 'Ghi chú kỹ thuật'). | Cũ | ☐ | |
| `cp_mom_hold_20` | Mẹ khách đỡ lốc trên lòng bàn tay, ngón trỏ nhân viên chạm số 20% qua quầy.<br>Máy: qua vai mẹ khách, dọc quầy, đầu phải, dọc quầy, đầu trái · có bản không lộ mặt · cỡ cảnh MCU | Cùng cảnh chỉ 20%, đổi người đỡ lốc. | Mới | ☐ | |
| `cp_lean_20` | Lốc đứng trên quầy, ngón trỏ chạm 20%, mẹ khách nghiêng người nhìn theo ngón tay.<br>Máy: qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Cùng cảnh chỉ 20%, thêm phản ứng của mẹ. | Mới | ☐ | |
| `cp_slide_20` | Ngón trỏ lướt nhẹ từ mép hộp lên khiên canxi rồi dừng trên 20%.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu trái, dọc quầy, đầu phải · có bản không lộ mặt · cỡ cảnh MCU | Chậm, rõ, giữ nhịp 'chậm lại' của cảnh claim. | Mới | ☐ | |
| `cp_tap_20` | Ngón trỏ gõ nhẹ một lần lên số 20% rồi giữ yên, tay kia đặt cạnh lốc.<br>Máy: dọc quầy, đầu phải, qua vai mẹ khách, góc thấp ngang mặt quầy, dọc quầy, đầu trái · có bản không lộ mặt · cỡ cảnh MCU | Giống cách 'gõ' của cảnh pp_tap, vẫn tốc độ thật. | Mới | ☐ | |
| `cp_raise_20` | Nhân viên nâng lốc trên lòng bàn tay ngang ngực, ngón trỏ tay kia chạm 20%, mẹ khách nhìn theo.<br>Máy: dọc quầy, đầu trái, qua vai mẹ khách, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Biến thể của cp_palm_20. | Mới | ☐ | |

## 10. Cảnh giới thiệu lốc (cảnh 'hero')

Tốc độ thật, đi cùng câu claim thứ hai. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `pp_present` | Lốc đứng trên quầy, nhân viên mở lòng bàn tay như mời.<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, qua vai mẹ khách (+), góc thấp ngang mặt quầy (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `pp_tap` | Packshot: ngón trỏ gõ nhẹ lên giữa lốc rồi đặt tay cạnh lốc.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu trái, dọc quầy, đầu phải (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc. | Cũ | ☐ | |
| `pp_offer` | Nhân viên đặt lốc đứng xuống quầy rồi mở lòng bàn tay mời mẹ khách.<br>Máy: dọc quầy, đầu phải, qua vai mẹ khách, dọc quầy, đầu trái, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Cùng ý 'mời xem' như pp_present. | Mới | ☐ | |
| `pp_slide` | Nhân viên đẩy nhẹ lốc trượt trên mặt kính về phía mẹ khách rồi dừng.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu trái, dọc quầy, đầu phải · có bản không lộ mặt · cỡ cảnh MCU | Chậm, êm, lốc luôn đứng nét. | Mới | ☐ | |
| `pp_pat` | Nhân viên vỗ nhẹ lên mặt kính cạnh lốc như mời xem rồi đặt tay giữ yên.<br>Máy: dọc quầy, đầu trái, dọc quầy, đầu phải, qua vai mẹ khách, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Thân thiện, đúng kiểu cô bán hàng quen thuộc. | Mới | ☐ | |
| `pp_square` | Packshot: nhân viên chỉnh lốc đứng thẳng mép quầy rồi đặt tay cạnh lốc.<br>Máy: dọc quầy, đầu phải, góc thấp ngang mặt quầy, dọc quầy, đầu trái · có bản không lộ mặt · cỡ cảnh MCU | Động tác 'sắp gọn hàng' quen thuộc. | Mới | ☐ | |
| `pp_palm_open` | Lốc đứng trên quầy, nhân viên mở lòng bàn tay phía trước lốc như giới thiệu.<br>Máy: qua vai mẹ khách, dọc quầy, đầu trái, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Cùng ý với pp_present, đổi cách đặt tay. | Mới | ☐ | |

## 11. Cảnh packshot (lốc đứng thẳng, tay đặt cạnh)

Tối thiểu 2 giây, tốc độ thật. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `ps_counter_flat` | Packshot: lốc đứng trên mặt quầy, bóng mờ trên kính, tay đặt cạnh lốc.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu phải, dọc quầy, đầu trái (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc. | Cũ | ☐ | |
| `ps_counter_rush` | Packshot: lốc đứng nét, kệ sáng đèn mềm nhòe phía sau, không người.<br>Máy: dọc quầy, đầu trái, góc thấp ngang mặt quầy, dọc quầy, đầu phải (+) · có bản không lộ mặt · cỡ cảnh MCU | Cảnh gốc. | Cũ | ☐ | |
| `ps_glass_glow` | Packshot: ánh đèn mềm hắt lên mặt kính tạo bóng mờ dưới chân lốc.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu trái, dọc quầy, đầu phải · có bản không lộ mặt · cỡ cảnh MCU | Cùng packshot cũ, đổi ánh sáng. | Mới | ☐ | |
| `ps_shelf_soft` | Packshot: lốc và bàn tay nét, kệ phía sau xếp thẳng, nhòe đèn mềm.<br>Máy: dọc quầy, đầu phải, từ lối đi giữa kệ, dọc quầy, đầu trái, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MS | Gần như ps_counter_rush, cỡ cảnh rộng hơn (MS). | Mới | ☐ | |
| `ps_wide_counter` | Packshot: lốc ở giữa khung, mặt quầy chạy xiên, khoảng trống phía trên.<br>Máy: dọc quầy, đầu trái, từ lối đi giữa kệ, dọc quầy, đầu phải, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MS | Có chỗ để logo/chữ, giống packshot cũ. | Mới | ☐ | |
| `ps_hand_left` | Packshot: tay đặt phẳng bên trái lốc, kệ mờ nhẹ phía sau.<br>Máy: dọc quầy, đầu phải, góc thấp ngang mặt quầy, dọc quầy, đầu trái · có bản không lộ mặt · cỡ cảnh MCU | Cùng packshot, đổi bên đặt tay. | Mới | ☐ | |
| `ps_slow_push` | Packshot: tay đặt phẳng bên phải lốc, máy tiến rất chậm.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu phải, dọc quầy, đầu trái · có bản không lộ mặt · cỡ cảnh MCU | Cùng packshot, thêm chuyển động chậm như slider cũ. | Mới | ☐ | |

## 12. Cảnh bé mẫu giáo uống sữa (không có lốc)

Cảnh phụ xen giữa. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `drink_kitchen` | Bé mẫu giáo ngồi bàn bếp buổi sáng, ôm hộp sữa uống bằng ống hút.<br>Máy: ngang tầm bé, ngang tầm bé, chếch trái (+), ngang tầm bé, chếch phải (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `drink_schoolbag` | Ở cổng trường, bé rút hộp sữa từ balo, uống một hơi rồi chạy vào lớp.<br>Máy: ngang tầm bé, ngang tầm bé, chếch phải (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `drink_after_play` | Bé vừa chơi xong ở sân, ngồi nghỉ, ôm hộp sữa uống.<br>Máy: ngang tầm bé, ngang tầm bé, chếch trái (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `drink_sofa` | Bé ngồi co chân trên sofa phòng khách, ôm hộp sữa uống, nhìn ra cửa sổ.<br>Máy: ngang tầm bé, chếch trái, ngang tầm bé, ngang tầm bé, chếch phải · có bản không lộ mặt · cỡ cảnh MS | Cùng không khí ấm, tự nhiên của cảnh ở nhà. | Mới | ☐ | |
| `drink_park` | Bé ngồi ghế đá công viên nghỉ chân, uống sữa dưới nắng xuyên tán cây.<br>Máy: ngang tầm bé, ngang tầm bé, chếch phải · có bản không lộ mặt · cỡ cảnh MS | Cùng nắng tự nhiên như drink_after_play. | Mới | ☐ | |
| `drink_desk` | Bé ngồi bàn học, tạm nghỉ tay khỏi bút màu, uống sữa.<br>Máy: ngang tầm bé, chếch trái, ngang tầm bé · có bản không lộ mặt · cỡ cảnh MCU | Gắn với chuyện đi học, đúng bối cảnh mẫu giáo. | Mới | ☐ | |
| `drink_car` | Bé ngồi ghế sau ô tô, thắt dây an toàn, ôm hộp sữa uống.<br>Máy: ngang tầm bé, chếch phải, ngang tầm bé, ngang tầm bé, chếch trái · có bản không lộ mặt · cỡ cảnh MS | Cùng nhịp 'trên đường đi học'. | Mới | ☐ | |
| `drink_door` | Bé ngồi bậc cửa nhà xỏ giày đi học, uống một hơi, balo đã đeo.<br>Máy: ngang tầm bé, ngang tầm bé, chếch trái, ngang tầm bé, chếch phải · có bản không lộ mặt · cỡ cảnh MS | Gần với drink_schoolbag, ở nhà trước khi đi. | Mới | ☐ | |

## 13. Cảnh kết (trao lốc / mẹ khách rời quầy)

Đi cùng câu kêu gọi giỏ hàng, chừa 1/5 dưới khung. Cột 'Nội dung' gồm mô tả cảnh và các vị trí đặt máy. Dấu (+) là vị trí máy thêm mới; 'có bản không lộ mặt' nghĩa là cảnh có phiên bản chỉ thấy tay / thân.

| ID | Nội dung (nguyên văn) | Vì sao hợp mood / vibe | Mới hay Cũ | ☐ Duyệt | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `cta_handover` | Nhân viên trao lốc từ lòng bàn tay mình sang lòng bàn tay mẹ khách.<br>Máy: dọc quầy, đầu phải, qua vai mẹ khách, dọc quầy, đầu trái (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `cta_counter_nod` | Lốc đứng trên quầy, nhân viên gật nhẹ mời, tay mẹ khách vươn vào nhận.<br>Máy: dọc quầy, đầu trái, góc thấp ngang mặt quầy, dọc quầy, đầu phải (+), qua vai mẹ khách (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `cta_bag_out` | Mẹ khách xách túi giấy quay đi, nhân viên nhìn theo, xếp lại quầy.<br>Máy: từ lối đi giữa kệ, qua vai mẹ khách, dọc quầy, đầu phải (+), dọc quầy, đầu trái (+) · có bản không lộ mặt · cỡ cảnh MS | Cảnh gốc. | Cũ | ☐ | |
| `cta_slide_over` | Nhân viên đẩy nhẹ lốc trượt trên kính về phía mẹ khách, tay mẹ đặt chờ.<br>Máy: dọc quầy, đầu phải, dọc quầy, đầu trái, qua vai mẹ khách, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MS | Cùng ý 'trao hàng', êm và gọn. | Mới | ☐ | |
| `cta_bag_ready` | Túi giấy đứng trên quầy, bốn nắp cam lộ miệng túi, tay mẹ vươn vào cầm quai.<br>Máy: dọc quầy, đầu trái, qua vai mẹ khách, dọc quầy, đầu phải, từ lối đi giữa kệ · có bản không lộ mặt · cỡ cảnh MS | Cùng ý bag_out nhưng còn ở quầy. | Mới | ☐ | |
| `cta_palm_up` | Lòng bàn tay mẹ khách đỡ lốc vừa nhận, tay nhân viên còn đặt trên quầy.<br>Máy: qua vai mẹ khách, dọc quầy, đầu phải, dọc quầy, đầu trái, góc thấp ngang mặt quầy · có bản không lộ mặt · cỡ cảnh MCU | Khoảnh khắc nhận hàng, đúng tinh thần cta_handover. | Mới | ☐ | |
| `cta_stand_low` | Lốc đứng trên quầy, phía sau mẹ khách quay đi về lối đi, bóng mờ.<br>Máy: góc thấp ngang mặt quầy, dọc quầy, đầu phải, dọc quầy, đầu trái · có bản không lộ mặt · cỡ cảnh MS | Khung kết gọn, lốc vẫn là chính, chừa 1/5 dưới. | Mới | ☐ | |
| `cta_aisle_reach` | Nhìn từ lối đi giữa kệ: tay nhân viên cạnh lốc, tay mẹ khách đưa ra nhận.<br>Máy: từ lối đi giữa kệ, dọc quầy, đầu trái, qua vai mẹ khách, dọc quầy, đầu phải · có bản không lộ mặt · cỡ cảnh MS | Góc nhìn mới cho khoảnh khắc nhận hàng. | Mới | ☐ | |

## 14. Cần anh Thiện quyết định

1. **Giọng miền Nam**: một số hook dùng 'nghen', 'hông' (ví dụ H31 'Ghé xem sữa grow gold một chút nghen chị!', H34 'Chị cần sữa cho bé hông?', H35 'Em có sữa grow gold đây, chị xem thử nghen!'). Hơi đậm so với kho cũ (chỉ 'nè, nha, đó'). Anh muốn giữ, hay đổi hết về 'nha'?
2. **Cách xưng 'tiệm em / tiệm nhà em'** (S05, S06): luật hiện tại chỉ nói 'shop em / cửa hàng em'. 'Tiệm' tự nhiên với khách miền Nam nhưng chưa ai duyệt. Giữ hay bỏ?
3. **CTA hàm ý có giá tốt / sắp hết**: C11 'Giá hời đang chờ trong giỏ hàng!' (giống câu cũ 'Giá hời trong giỏ hàng, săn liền nha!') và C14 'Săn liền kẻo hết nha chị!' ('kẻo hết' là cụm luật TikTok của khách gợi ý thay cho 'hết cơ hội'). Cả hai đều ngụ ý có ưu đãi / hàng có hạn mà shop chưa xác nhận. Giữ hay bỏ?
4. **Lời kể khách quen** H29 'Mẹ quen nhà em lấy sữa grow gold hoài đó!' (giống câu cũ 'Khách quen nhà em chốt…'). Là lời của người bán, nhưng cần shop thật sự có khách quen. OK không?
5. **Proof 'xã hội'** P15 'Nhiều mẹ Việt lựa chọn đó chị.' và P16 'Được tin dùng rộng rãi đó chị.': dùng đúng cụm đã duyệt trong luật TikTok; vẫn nên để shop tự xác nhận khi chạy thật.
6. **Proof mô tả bao bì** P11 'Hộp nhỏ gọn, bỏ balo là đi.' và P17 'Lốc bốn hộp gọn gàng, dễ xách.': lấy từ danh sách mô tả an toàn (nhỏ gọn, tiện mang theo, lốc bốn hộp). OK không?
7. **Cảnh thanh toán thẻ / tiền mặt / máy quét** (`pay_card`, `pay_cash`, `pay_scan`): không có số tiền hay chữ nào trên hình. Anh thấy phù hợp với mọi loại cửa hàng không?
8. **Cảnh bé ở ghế sau ô tô (`drink_car`)**: bé có thắt dây an toàn. Nếu khách bán hàng ở khu vực ít đi ô tô thì bỏ cảnh này.

### Đề xuất cần anh Thiện duyệt (KHÔNG đưa vào kho)

Những ý dưới đây dễ chạm claim / pháp lý nên chỉ nằm ở đây, chưa vào `pools.json`:

- Hook kiểu 'Bé nhà chị cao lớn là nhờ…' hoặc 'Cho bé nhổ giò nè!', 'phổng phao', 'lớn khỏe', 'bứt phá bề dọc' (cụm có trong danh sách cụm đã duyệt nhưng là lời hứa tăng trưởng; kho cũ chỉ có 1 câu 'nhổ giò' và 1 câu 'chiều cao, trí não').
- Hook kiểu 'Mẹ nào cũng khen / bán chạy lắm chị' (nói số đông, bán chạy) nếu không có số liệu thật từ shop.
- Hook theo mùa cứng ('Cuối năm rồi…', 'Sắp Tết…'): bản hiện tại để phần mùa vụ do `seasonal_calendar.json` lo.
- CTA có 'nhắn shop' mới: đã không thêm, vì yêu cầu hiện tại là 'chỉ nói giỏ hàng góc trái'; kho cũ vẫn còn 1 câu 'Nhắn {shop}…' (C04).
- Cảnh bé uống cạnh bóng, xe đạp, sân chơi nhiều bạn: dễ thêm 'đám đông / bạn bè' nên chưa đưa vào.

## 15. Ghi chú kỹ thuật ngắn

- File đã sửa: `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/assets/pools.json` (chỉ file này; không sửa compose.py, check_script.py, facts.json, SKILL.md...). Thụt lề 4 khoảng trắng, LF, thứ tự khoá giữ nguyên.
- **Cách viết thương hiệu mới**: lời đọc viết nguyên chữ thường `grow gold` / `Abbott grow gold`, lần nhắc đầu có 'sữa' ngay trước (trong 3 từ). Mọi hook mới đều có 'sữa' ngay trước tên; hook, proof, CTA mới không dùng 'gờ râu gôn' / 'A bot'.
- **Vì sao `cp_palm_20` chiếm 84%**: lỗi nằm ở dữ liệu + cách code đoán 'địa điểm'. compose.py nhận ra cảnh ở quầy nhờ chữ 'quầy' / 'kệ' / 'máy tính tiền' / 'cửa hàng' trong mô tả hành động. Mô tả của `cp_palm_20` không có chữ nào trong số đó, nên code coi đây là 'một nơi khác' và cho qua bộ lọc chống nhảy cảnh (jump cut) luôn luôn, trong khi `cp_counter_20` (cùng cỡ cảnh MCU, có chữ 'quầy') hay bị loại. Cách đã làm: thêm đúng chữ 'quầy' vào mô tả `cp_palm_20` (bản thường và bản không lộ mặt) và vào bản không lộ mặt của `sell_show`, `sell_bag`, `cta_handover` (cùng lỗi, ví dụ `cta_handover` không lộ mặt chiếm 83% ở chế độ không lộ mặt); mọi cảnh mới đều có chữ 'quầy'. Đây là 5 chỗ duy nhất đã sửa chữ ở hàng cũ (ngoài việc thêm góc máy). Về lâu dài nên sửa `place()` trong compose.py (mặc định 'store' khi loại là retailer) — việc của người sửa compose.py.
- Cờ `hero` có sẵn ở mọi cảnh claim_point / point_pack / packshot (cũ và mới), nên luật 'có ít nhất một cảnh hero' luôn đạt; mọi cảnh point_pack / packshot mới đều có chữ 'đứng trên mặt quầy' hoặc 'Packshot:' để qua luật packshot của check_script.
- Luật cứng đã tuân (đã chạy check_script trên kết quả): chỉ 1 nhân viên + 1 mẹ khách, đúng 1 lốc, có tay trong cảnh sản phẩm, không ai nhìn ống kính, không chính diện, bé uống không có lốc, số viết bằng chữ, không 'nhất / số 1', không giá / quà / voucher.
- Cách đo: chạy compose.py 300 seed (mỗi cấu hình: 15 giây, 15 giây không lộ mặt, 15 giây có ưu đãi, 15 giây có tên shop, 20 giây, 20 giây không lộ mặt; ngày 2026-12-23) trên bản sao trong thư mục tạm, rồi check_script.py cho từng kết quả.
- Kết quả: 0 lỗi compose, 0 lần không vừa thời lượng. check_script: 15 giây 0 ERROR ở cả 4 cấu hình. Bản 20 giây thỉnh thoảng báo 1 lỗi 'claims need sign-off' do câu mùa vụ 'Cuối năm tăng ca, tan làm mẹ ghé shop.' trong `seasonal_calendar.json` (chữ 'tăng' bị coi là claim); lỗi này có cả với kho cũ, không phải do nội dung mới (xem báo cáo cho người sửa compose.py / calendar).

---

<a id="phan-2"></a>

# 02 · Cách máy chọn cảnh, claim và câu mùa vụ (Retailer V2)

> Dành cho anh Thiện. Đây là phần "máy chọn kịch bản" (`scripts/compose.py`) trong skill Retailer V2. Số liệu đo trên 300 lần chạy mỗi loại (video 15s và 20s, ngày 23/12/2026, dữ liệu cảnh/claim/mùa vụ hiện tại). Nội dung cảnh và câu do agent nội dung phụ trách; phần này chỉ nói về **cách chọn**.

## Tóm tắt

- Trước đây máy **chọn lệch**: claim `citrat_20` chiếm 52% số video, vài cảnh chiếm 34-42% trong loại của nó (ví dụ cảnh packshot `ps_shelf_soft` 42%). Giờ không claim nào quá 24% và **không cảnh nào quá 18%** trong cùng loại.
- Mọi lựa chọn giờ là "xúc xắc có trọng số" và anh chỉnh được bằng một file nhỏ `assets/selection.json`, **không cần deploy code**: tỉ lệ từng claim, tỉ lệ nhóm canxi, trọng số từng cảnh, tỉ lệ câu mùa vụ.
- Câu mùa vụ trước đây **video 15s không bao giờ có** (mẫu 15s không có chỗ cho nó), còn video 20s thì **lúc nào cũng có**. Giờ cả hai theo tỉ lệ anh đặt (đang là 15s ≈ 37%, 20s ≈ 53% khi hôm nay có sự kiện).
- Các luật cứng không đổi và không nằm trong file chỉnh: không lặp hành động, mỗi nhát đổi thiết lập (không "nhảy cắt"), packshot trước CTA, luật claim TikTok, vừa 15s/20s.
- Đã chuẩn bị sẵn tính năng **"nhớ gần đây theo khách"** (tránh lặp lại cảnh, claim, câu đã dùng cho cùng một khách). **Chưa bật ở hệ thống**, chỉ mới là phần chuẩn bị trong máy chọn.

## Trước / Sau

### Claim chính (câu claim dài ở giữa video)

Tỉ lệ mỗi claim là claim chính của video:

| Claim | 15s trước | 15s sau | 20s trước | 20s sau |
|---|---|---|---|---|
| `citrat_20` (Canxi Citrat dễ hấp thu) | **52%** | 24% | **44%** | 20% |
| `d3_k2` (D3, K2 dẫn đường cho canxi) | 9% | 18% | 13% | 14% |
| `calcium_amount` (292 mg canxi mỗi hộp) | 11% | 16% | 12% | 24% |
| `tryptophan_learning` (tiếp thu, ghi nhớ) | 14% | 16% | 8% | 11% |
| `dha_tryptophan` (DHA, Tryptophan) | 8% | 14% | 14% | 17% |
| `brain_four` (Cholin, Taurin) | 7% | 12% | 9% | 14% |

Ghi chú: `calcium_amount` là câu dài nên khi video bị chật giờ máy đôi khi đổi sang claim ngắn hơn; vì vậy tỉ lệ thật hơi lệch so với tỉ lệ danh nghĩa (nhóm canxi chia đều thì mỗi claim ≈ 18%). Mẫu 300 lần nên mỗi con số sai lệch khoảng ±2,5%.

Claim thứ hai (câu ngắn ở nhát giữa-cuối), 15s:

| Claim 2 | Trước | Sau |
|---|---|---|
| `dha_tryptophan` | 39% | 34% |
| `brain_four` | 27% | 17% |
| `citrat_20` | 15% | 17% |
| `d3_k2` | 7% | 15% |
| `calcium_amount` | 11% | 14% |
| `protein` | 2% | 3% |

`dha_tryptophan` vẫn cao nhất vì nó "hợp" với nhiều claim chính nhất (máy không cho claim 2 nói trùng thành phần với claim 1). Đã hạ trọng số của nó còn 0,6; anh có thể chỉnh tiếp.

### Cảnh theo loại (video 15s)

Mỗi dòng là tỉ lệ cảnh được chọn trong loại của nó. Loại có 7-8 cảnh, chia đều lý tưởng ≈ 13%.

| Loại | Cảnh | Trước | Sau |
|---|---|---|---|
| open | `open_rush` | 17% | 17% |
|  | `open_register` | 14% | 14% |
|  | `open_wipe` | 14% | 14% |
|  | `open_shelf` | 13% | 13% |
|  | `open_lift` | 12% | 12% |
|  | `open_greet` | 11% | 11% |
|  | `open_restock` | 11% | 11% |
|  | `open_enter` | 9% | 9% |
| sell | `sell_touch` | 19% | 13% |
|  | `sell_pick` | 17% | 12% |
|  | `sell_read` | 17% | 11% |
|  | `sell_show` | 12% | 18% |
|  | `sell_explain` | 10% | 13% |
|  | `sell_listen` | 9% | 11% |
|  | `sell_bag` | 9% | 13% |
|  | `sell_fetch` | 7% | 10% |
| claim_point | `cp_lean_20` | **34%** | 16% |
|  | `cp_raise_20` | **33%** | 13% |
|  | `cp_counter_20` | 7% | 14% |
|  | `cp_tap_20` | 7% | 13% |
|  | `cp_mom_hold_20` | 7% | 15% |
|  | `cp_slide_20` | 7% | 16% |
|  | `cp_palm_20` | 4% | 14% |
| drink | `drink_desk` | 16% | 17% |
|  | `drink_kitchen` | 14% | 12% |
|  | `drink_sofa` | 13% | 12% |
|  | `drink_after_play` | 13% | 13% |
|  | `drink_schoolbag` | 12% | 13% |
|  | `drink_car` | 11% | 10% |
|  | `drink_door` | 11% | 11% |
|  | `drink_park` | 10% | 12% |
| point_pack | `pp_tap` | 18% | 8% |
|  | `pp_square` | 17% | 13% |
|  | `pp_palm_open` | 15% | 16% |
|  | `pp_pat` | 14% | 17% |
|  | `pp_present` | 14% | 16% |
|  | `pp_slide` | 12% | 18% |
|  | `pp_offer` | 10% | 13% |
| pay | `pay_qr` | 26% | 15% |
|  | `pay_scan` | 23% | 14% |
|  | `pay_receipt` | 23% | 13% |
|  | `pay_cash` | 7% | 12% |
|  | `pay_card` | 7% | 12% |
|  | `pay_total` | 5% | 13% |
|  | `pay_handbag` | 5% | 12% |
|  | `pay_register` | 4% | 10% |
| packshot | `ps_shelf_soft` | **42%** | 17% |
|  | `ps_wide_counter` | **27%** | 15% |
|  | `ps_glass_glow` | 8% | 7% |
|  | `ps_counter_rush` | 7% | 16% |
|  | `ps_slow_push` | 6% | 18% |
|  | `ps_hand_left` | 6% | 14% |
|  | `ps_counter_flat` | 5% | 15% |
| cta | `cta_palm_up` | **34%** | 15% |
|  | `cta_slide_over` | 11% | 13% |
|  | `cta_aisle_reach` | 10% | 11% |
|  | `cta_handover` | 10% | 14% |
|  | `cta_bag_out` | 10% | 14% |
|  | `cta_counter_nod` | 9% | 11% |
|  | `cta_stand_low` | 8% | 13% |
|  | `cta_bag_ready` | 8% | 9% |

Cảnh cao nhất trong mỗi loại (đây là con số cần nhìn: mục tiêu không quá ~25%):

| Loại | Số cảnh | 15s trước | 15s sau | 20s trước | 20s sau |
|---|---|---|---|---|---|
| open | 8 | 17% | 17% | 17% | 17% |
| sell | 8 | 19% | 18% | 15% | 14% |
| claim_point | 7 | 34% | 16% | 19% | 17% |
| drink | 8 | 16% | 17% | 14% | 15% |
| point_pack | 7 | 18% | 18% | 25% | 18% |
| pay | 8 | 26% | 15% | 19% | 14% |
| packshot | 7 | 42% | 18% | 18% | 18% |
| cta | 8 | 34% | 15% | 26% | 15% |

### Mức đa dạng, câu mùa vụ, tốc độ

| Chỉ số | Trước | Sau |
|---|---|---|
| Số "chuỗi cảnh" khác nhau trong 300 lần (dữ liệu hiện tại) | 300 | 300 |
| Số chuỗi khác nhau trong 300 lần, **dữ liệu cũ** (chỉ 2-3 cảnh mỗi loại) | 223 | 288 |
| Video 15s có câu mùa vụ (hôm nay có sự kiện) | 0% | 37% |
| Video 20s có câu mùa vụ | 100% | 53% |
| Video 20s có câu "proof" (vani, Hoa Kỳ...) | 35% | 35% |
| Lần "không vừa 15s" (máy bỏ cuộc) | 0 / 300 | 0 / 300 |
| Thời gian chạy trung bình một lần | 0,21 giây | 0,26 giây |

Với dữ liệu cũ (chỉ 2 cảnh claim_point) thì chênh lệch còn rõ hơn: `cp_palm_20` 84% so với `cp_counter_20` 16%, giờ là 50% / 50%.

## Vì sao trước đây `cp_palm_20` ra 84%

Không phải do cờ `hero` trong `pools.json` (cả hai cảnh đều có cờ này nên luật hero không phân biệt được). Nguyên nhân nằm ở máy chọn:

- Máy có bộ lọc "mỗi nhát phải đổi thiết lập so với nhát trước" và **đoán địa điểm của cảnh bằng cách tìm chữ trong mô tả** (`quầy`, `kệ`, `cửa hàng`...).
- Mô tả `cp_counter_20` có chữ "quầy" nên bị coi là "ở quầy", cùng chỗ với các nhát quầy liền trước, nên **hay bị loại** (đo thực tế: còn lại sau bộ lọc chỉ còn khoảng 1 trong 5 lần, trong khi `cp_palm_20` lần nào cũng còn).
- Mô tả `cp_palm_20` không có chữ nào trong danh sách, nên bị coi là "ở nơi khác", **luôn lọt qua** bộ lọc.
- Kết quả: cảnh nào mô tả "may mắn" không có từ khoá địa điểm sẽ luôn thắng. Agent nội dung đã sửa mô tả cho các cảnh mới, nhưng lỗi gốc vẫn nằm ở máy chọn.

Đã sửa trong máy chọn:

1. Mỗi cảnh có thể ghi rõ trường `place` trong `pools.json`; nếu không ghi thì lấy theo chữ trong mô tả; nếu mô tả cũng không có thì lấy **địa điểm mặc định của loại video** (Retailer = quầy `store`). Không còn chuyện "không ghi địa điểm = luôn khác chỗ".
2. Cảnh chỉ "đổi vừa đủ" (không phải nhảy cắt, nhưng không đổi hẳn chỗ/cỡ/góc) trước đây bị loại hẳn; giờ vẫn được chọn với trọng số 0,8 (so với 1 của cảnh đổi hẳn).

Các loại video khác (UGC...) không bị ảnh hưởng: địa điểm mặc định chỉ áp cho loại có khai báo trong `selection.json`.

## Máy chọn kịch bản như thế nào

Hình dung một người dựng đang chọn cho một video 15s gồm 7 nhát:

1. **Xúc xắc có trọng số.** Mỗi lựa chọn (claim nào, cảnh nào, câu nào) giống một cuộc bốc thăm. Mỗi ứng viên có một số phiếu. Mặc định ai cũng 1 phiếu nên công bằng; anh đặt `2` thì ứng viên đó có gấp đôi cơ hội, đặt `0` thì bị loại khỏi bốc thăm.
2. **Bộ lọc luật.** Trước khi bốc thăm, ứng viên vi phạm luật bị gạt ra (không lặp hành động đã dùng, cảnh phải khác chỗ/cỡ/góc với nhát trước, claim phải đúng luật TikTok và đủ thời lượng, không dùng cảnh bị `--avoid`, nếu khách ép `--must` thì cảnh đó thắng). Anh chỉnh phiếu thế nào thì luật cứng vẫn đúng.
3. **Vừa giờ.** Sau khi chọn xong, máy tính xem lời đọc có vừa 15s/20s không. Nếu chật, nó rút gọn dần theo thứ tự cố định (claim ngắn hơn, CTA ngắn nhất...) và bỏ các câu "tuỳ chọn" (câu mùa vụ, câu proof). Phần này giờ có thêm yếu tố ngẫu nhiên: mỗi câu tuỳ chọn có một xác suất được "giữ chặt" (chỉ bỏ khi không còn cách nào khác), thay vì lúc nào cũng bị bỏ đầu tiên.
4. **Nhớ gần đây** (chưa bật, xem mục dưới). Nếu biết khách vừa xem những gì, các lựa chọn đó bị gạt xuống cuối hàng; hết lựa chọn mới cho dùng lại.
5. Cùng một `--seed` thì ra đúng cùng một kịch bản. Dùng khi cần tái hiện lỗi.

## Anh Thiện chỉnh được gì

Tất cả nằm ở `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/assets/selection.json`. Số lớn hơn = hay ra hơn; `0` = tắt; không ghi = 1. Thiếu cả file thì máy chạy y như trước đây.

| Núm chỉnh | Ý nghĩa | Mặc định | Tăng thì | Giảm thì | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `calcium_share` | Xác suất claim chính thuộc nhóm canxi (còn lại là nhóm dưỡng chất / não) | 0,55 | Nhiều video nói về canxi hơn | Nhiều video nói về não / dưỡng chất hơn |  |
| `claim_weights` | Trọng số từng claim **trong nhóm của nó** (bảng riêng bên dưới) | 1 cho mọi claim | Claim đó ra nhiều hơn trong nhóm | Ra ít hơn; 0 = không bao giờ ra (trừ khi khách chọn) |  |
| `hero_claim_prob` | Xác suất ép claim chính thành claim "hero" (id bắt đầu bằng `citrat`, tức `citrat_20`) | 0 (tắt) | `citrat_20` nổi hơn; trước đây là 0,5 và khiến nó chiếm 52% | Đều hơn |  |
| `claim2_weights` | Trọng số từng claim ở câu claim thứ hai | 1 (riêng `dha_tryptophan` là 0,6) | Claim đó hay làm "câu phụ" hơn | Ít hơn |  |
| `claim2_other_share` | Khi claim chính là canxi, xác suất claim thứ hai thuộc nhóm khác (não) | 0,8 | Claim 2 gần như luôn về não (đúng ý "chiều cao + não cùng nhau") | Claim 2 có thể lại là canxi |  |
| `shot_weights` | Trọng số từng cảnh theo id (21 cảnh đầu liệt kê sẵn; cảnh mới không ghi = `default_shot_weight`) | 1 cho mọi cảnh | Cảnh đó ra nhiều hơn trong loại của nó | Ít hơn; 0 = tắt cảnh |  |
| `default_shot_weight` | Trọng số cho cảnh không được liệt kê | 1 | | |  |
| `setup_soft_weight` | Cảnh chỉ "đổi vừa đủ" so với nhát trước (không nhảy cắt nhưng không đổi hẳn) được chọn với trọng số này | 0,8 | Các cảnh chia đều hơn | Ưu tiên cảnh đổi hẳn, nhưng dễ lệch về vài cảnh (0 = như cũ) |  |
| `default_place_by_type` | Cảnh không nêu địa điểm coi như ở đâu, theo loại video | `{"retailer": "store"}` | (kỹ thuật, ít khi cần chỉnh) | |  |
| `season_prob` | Xác suất **muốn** có câu mùa vụ khi hôm nay có sự kiện, theo độ dài video (`"15"`, `"20"`, `"default"`) | 15s: 0,55 · 20s: 0,5 | Câu mùa vụ xuất hiện nhiều hơn | Ít hơn; 0 = không bao giờ |  |
| `optional_keep` | Xác suất mỗi câu tuỳ chọn (`season`, `proof`) được "giữ chặt" khi video chật giờ | season 0,85 · proof 0,5 | Câu đó ít bị bỏ hơn (đổi lại các câu khác bị rút gọn hơn) | Câu đó bị bỏ sớm hơn |  |
| `recent_penalty` | Chỉ khi dùng "nhớ gần đây": 0 = bỏ hẳn cái vừa dùng nếu còn lựa chọn khác; 0,1 = vẫn có thể gặp lại nhưng chỉ còn 10% cơ hội | 0 | | |  |

Bảng tỉ lệ từng claim. **Anh điền cột cuối** là tỉ lệ anh muốn (tổng 100%); đội dev sẽ quy ra số phiếu:

| Claim | Nhóm | Phiếu hiện tại | Tỉ lệ hiện tại (15s) | Tỉ lệ anh Thiện muốn |
|---|---|---|---|---|
| `citrat_20` | canxi | 1 | 24% |  |
| `d3_k2` | canxi | 1 | 18% |  |
| `calcium_amount` | canxi | 1 | 16% |  |
| `tryptophan_learning` | dưỡng chất / não | 1 | 16% |  |
| `dha_tryptophan` | dưỡng chất / não | 1 | 14% |  |
| `brain_four` | dưỡng chất / não | 1 | 12% |  |

Cách quy đổi nhanh: tỉ lệ một claim ≈ `calcium_share` (hoặc 1 trừ nó, nếu claim thuộc nhóm não) chia theo phiếu trong nhóm. Ví dụ muốn `citrat_20` = 30% thì tăng phiếu `citrat_20` và/hoặc tăng `calcium_share`; đội dev sẽ đo lại sau mỗi lần chỉnh.

## Tính năng "nhớ gần đây" (đã chuẩn bị, chưa bật)

- Mục đích: cùng một khách làm nhiều video liên tiếp thì không thấy lặp lại cảnh, claim, câu đọc vừa dùng.
- Cách hoạt động: mỗi lần máy chọn xong, nó in thêm **một dòng cuối** `META: {...}` ghi lại video đó dùng những cảnh nào, claim nào, câu nào (mỗi câu có mã ngắn 8 ký tự). Nếu hệ thống lưu vài dòng META gần nhất của khách rồi đưa lại cho máy qua tuỳ chọn `--recent`, máy sẽ tránh những thứ đó khi còn lựa chọn khác. Nhóm nào đã dùng hết (ví dụ chỉ có 2 cảnh và cả 2 vừa dùng) thì tự cho dùng lại, không báo lỗi.
- Đo thử (30 khách giả, mỗi khách nhớ 3 video gần nhất, video 15s):

| Tỉ lệ lặp lại thứ đã xem | Không nhớ | Có nhớ |
|---|---|---|
| Cảnh | 28% | 0% |
| Câu đọc (hook, CTA, mùa vụ...) | 30% | 0% |
| Claim (chỉ có 6 claim nên 3 video đã "ăn" gần hết) | 68% | 27% |

- Hiện **hệ thống chưa lưu và chưa truyền** phần nhớ này; khách bình thường không bị ảnh hưởng gì. Việc nối vào hệ thống (lưu META theo khách, truyền `--recent`) làm ở một task riêng.

## Cần anh Thiện quyết định

1. **Tỉ lệ từng claim muốn là bao nhiêu** (bảng ở trên). Đặc biệt: nhóm canxi nên chiếm bao nhiêu % (đang 55%); `citrat_20` có cần là "claim chủ lực" nổi bật hơn các claim khác không (đang đối xử như nhau).
2. **Cảnh chỉ vào khiên "20%" canxi mà claim lại là não/DHA có chấp nhận không?** Mọi cảnh `claim_point` đều chỉ ngón tay vào khiên 20% canxi, nhưng giờ khoảng 45% video có claim chính là nhóm não. Nếu không chấp nhận được, cần thêm cảnh claim_point "không chỉ khiên canxi" cho video claim não, hoặc đẩy `calcium_share` lên.
3. **Tỉ lệ câu mùa vụ mong muốn**: video 15s ___% (đang ≈ 37%), video 20s ___% (đang ≈ 53%), câu `proof` ở video 20s ___% (đang ≈ 35%). Lưu ý video 15s chỉ vừa giờ khi câu mùa vụ ngắn: trong lịch hiện tại phần lớn câu dài 9-10 âm tiết, chỉ 5 câu dài 7 âm tiết; có thêm câu mùa vụ ≤ 6 âm tiết thì tỉ lệ ở 15s dễ đạt cao hơn mà không phải rút gọn claim.
4. **Có muốn bật "nhớ gần đây" không** và nhớ mấy video gần nhất mỗi khách (đề xuất 3).
5. **Claim `calcium_amount` (câu dài)**: ở video 15s chật giờ máy đôi khi đổi sang claim ngắn, nên tỉ lệ thật thấp hơn danh nghĩa. Có cần câu ngắn hơn cho claim này không, hay chấp nhận?

## Phụ lục kỹ thuật (cho dev)

- Code: `scripts/compose.py` (đọc `assets/selection.json`; thiếu file thì y như bản cũ, đã kiểm: 240 + 120 ca so với bản cũ cho kết quả y hệt).
- Chạy thử: `python -X utf8 -I scripts/compose.py --duration 15 --seed 7 --date 2026-12-23`; thêm `--recent '<json>'` (hoặc `@tên_file_trong_thư_mục_tạm_của_hệ_điều_hành`) để thử nhớ gần đây. Dòng cuối của mỗi biến thể là `META: {...}`; khi lưu bảng kịch bản ra file `script.md` nên bỏ dòng này (nhưng để nguyên cũng không làm hỏng `check_script.py` / `vo_segments.py`).
- Cách đo: script tạm ngoài repo chạy 300 seed, đếm claim và cảnh trong `chuỗi` / dòng `Claim:`, so bản cũ (bản sao `compose.py` gốc) với bản mới trên cùng dữ liệu. Xem task `tasks/T-930-retailer-v2-selection-weights-and-recent.md`.

## Nhớ gần đây theo khách (đã bật, T-934)

- **Nhớ gì:** với mỗi khách đăng nhập, hệ thống nhớ **video gần nhất** họ đã làm bằng template Retailer V2: dùng cảnh nào, claim nào, câu đọc nào. Chỉ nhớ **mã** (id cảnh, id claim, mã băm 8 ký tự của câu), **không lưu chữ lời thoại** hay thông tin khác. Mỗi khách nhớ riêng, không lẫn giữa người này với người kia.
- **Dùng để làm gì:** lần làm video kế tiếp của cùng khách, máy chọn (`compose.py`) được đưa danh sách đó qua `--recent` và tránh những thứ vừa dùng khi còn lựa chọn khác. Nhóm nào đã dùng hết (ví dụ chỉ có 7 claim mà khách đã làm 5 video, hay cả 8 cảnh mở đầu đều vừa dùng) thì tự cho dùng lại, không báo lỗi: đó là cách "hết vòng thì làm lại vòng mới".
- **Nhớ bao lâu / bao nhiêu:** mặc định nhớ **5 video gần nhất** của mỗi khách và **quên sau 7 ngày** (video cũ hơn 7 ngày không còn được tính). Dữ liệu nhớ tự xoá hẳn sau 90 ngày.
- **Khi nào mới nhớ:** chỉ khi video **thật sự được nhận** để tạo. Chạy thử của admin, video lỗi trước khi được nhận, hay khách chưa đăng nhập thì không nhớ gì.
- **Chỉnh / tắt (không cần sửa code, chỉ đổi biến môi trường của api rồi khởi động lại api):**

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SCRIPT_MEMORY_SIZE` | `5` | số video gần nhất được tránh lặp. `0` = **tắt hẳn** (không đọc, không ghi) |
| `SCRIPT_MEMORY_TTL_DAYS` | `7` | quên sau bao nhiêu ngày (1 đến 90) |

- **Lưu ý khi đọc kết quả:** câu mềm (hook, mùa vụ, proof, CTA) mà agent viết lại ở Bước 2b vẫn được tính theo **câu gốc máy chọn**, không phải câu agent viết lại; phần chắc chắn nhất là **cảnh** và **claim**. Claim chỉ có 7 nên với 5 video thì claim lặp lại sớm là bình thường; cảnh và câu thì gần như không lặp.
- Kỹ thuật cho dev: xem `tasks/T-934-per-customer-script-memory.md`.

---

<a id="phan-3"></a>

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

---

<a id="phan-4"></a>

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

---
