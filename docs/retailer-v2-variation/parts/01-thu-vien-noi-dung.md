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
