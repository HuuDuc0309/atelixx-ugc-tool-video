---
id: T-943
title: "Retailer V2: đưa các mục đã duyệt từ video mẫu vào (xưng 'mom', câu mới, cảnh mới, bé đi cùng mẹ, lối đi, tỉ lệ cảnh)"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-938, T-940, T-941, T-942]
contracts: []
estimate: 6h
started: 2026-12-25
---

## Nguồn
- `temp/resources/sample_videos/reports/phan-tich-mau-retailer.md` + `ket-qua-duyet.json`.
- Mục không làm: `docs/retailer-v2-variation/backlog-round-sau.md`.

## Phạm vi (file đã sửa)
- `atelixx-growgold-retailer-v2/`: `scripts/compose.py`, `scripts/check_script.py`, `scripts/lines.py` (mới), `assets/pools.json`, `assets/selection.json`, `assets/types.json`, `assets/products/..._facts.json`, `assets/reference_guide.md`, script mẫu, `references/{core-rules,format,vo}.md`, `SKILL.md`.
- `atelixx-growgold-nhac-nen/`: `assets/nhac-nen_retailer.md`, `references/{core-rules,format_retailer}.md`, `SKILL.md`.
- `templates/retailer-tu-van-quay-v2/instructions.md`. Không sửa `template.json`, code ứng dụng, preset.
- Tài liệu: `docs/retailer-v2-variation/parts/05-sua-theo-comment-nhom.md` (mục 10).

## Mục duyệt → đã làm ở đâu
| Mục | Đã làm | Ở đâu |
|---|---|---|
| Câu 1, Việc 1 | Câu mở / chốt viết lại, gọi "mom / các mom". Câu nối / proof chỉ đổi chữ "chị" → "mom" | `pools.json › lines, lines_fill`; `vo.md` §7 |
| Việc 2, H1–H6, P1–P6, C1–C5 | Thêm nguyên văn, kèm điều kiện do compose thực thi | `pools.json` (câu dạng `{text, ...}`, giải thích ở `_luat_cau`); `compose.py`; `check_script.py` kiểm lại sau khi agent viết lại |
| A2 (có bé), B1 | Nhát mở khung K | `shots.kid_open` |
| B2, B3, B4 | Nhát bé trong tiệm khung K; B4 chỉ khi `--aisle` | `shots.kid_moment` (`needs_aisle`) |
| A5, A8, A9, A10 | Cảnh mới | `cp_tilt_20`, `cta_over_shoulder`, `drink_give_mom`, `drink_hug` |
| M1, M2 | "slider tiến chậm" (nhát sản phẩm), "slider lùi chậm, mở rộng dần" (nhát chốt) | `cams` trong `pools.json`; regex góc máy ở compose + checker |
| Ghi chú Việc 5 (tỉ lệ cảnh) | `weight` từng cảnh; chuyển hết khỏi `selection.json` | `pools.json › _huong_dan_ti_le` |
| Câu 2, Việc 9 | Khung K + nới luật "đúng một bé đi cùng mẹ" | `templates`, `template_weights`; core-rules, format, checker, mẫu prompt, instructions |
| Câu 3 | Bé uống ở ngoài còn khoảng 20% video | `pools.json › drink_share` |
| Câu 5 | Chính diện chỉ cho nhát sản phẩm + tay | cam "chính diện ngang mặt quầy ... chỉ thấy tay"; checker |
| Claim 7, 17 | "bản mới / cải tiến", cấm "nâng cấp công dụng"; "dòng Hươu quen thuộc" | `vo.md`, `facts.json` |
| Claim 2,3,4,14,15,19,20 | Giữ cụm / luật hiện có | (không đổi) |
| Claim 1,5,6,8–13,16,18 | Không đưa vào kho | (không đổi) |

## Diễn giải (cần người dùng xác nhận)
- Câu nối / proof cũ cũng đổi "chị" → "mom" để một bài không vừa "mom" vừa "chị".
- H5 ("Bán sữa cho bao mẹ rồi") chỉ ra khi compose có `--veteran` (ghi chú khách nói shop bán lâu).
- H1, H6 chỉ đi với claim hấp thu (Canxi Citrat, D3 K2), không đi với 292mg.
- H3: theo lịch mùa vụ có dịp "cuối năm" (01/10–31/01).
- H1–H6 không ra khi khách gõ ưu đãi hoặc khi có câu ghi chú (câu mở phải đọc ưu đãi / ghi chú đứng ngay sau câu mở).
- C5 chỉ khi ô ưu đãi bắt đầu bằng "voucher".
- H1, H3, H4, H5 không có tên thương hiệu nên compose chèn thêm một câu ngắn "... sữa grow gold ..." (`lines_fill.brand`, câu mới do dev viết).
- Câu "chính diện" chỉ áp cho nhát có "chỉ thấy tay" và không có mẹ / bé.

## Definition of Done
- [x] 900 kịch bản 15s, 1.3x (9 tổ hợp `--note-line` / `--deal` / voucher / `--shop` / `--aisle` / `--veteran`): 0 lỗi compose, 0 ERROR, `vo_segments` chạy được, 70–78 âm tiết (100% trong khoảng 67–80).
- [x] `--faceless`, 20s, tốc độ 1.0 / 1.5, ép khung K: 30 seed mỗi loại, 0 ERROR.
- [x] Không có `--aisle`: 0% cảnh lối đi. Bé trong tiệm chỉ ở khung K.
- [x] Prompt mẫu Retailer 14.275 / 15.000 ký tự, 0 ERROR; mẫu UGC / Promo không đổi.
- [x] `npx vitest run src/script-meta.test.ts`: 16/16, không sửa test.
- [ ] Gen video thật (nhất là cảnh 3 người, cảnh rộng, lối đi).
- [ ] Người dùng thêm ô ảnh tuỳ chọn mã `aisle` trên admin.
- [ ] Anh Thiện duyệt câu và cảnh.

## Số đo
| Chỉ số | Kết quả |
|---|---|
| Bé uống ở ngoài tiệm | 19–20% (400 seed độc lập: 18,8%) |
| Khung bé đi cùng mẹ (K) | 22–30% |
| Cảnh mới (không ảnh lối đi) | cp_tilt 18%, cta_over_shoulder 10%, drink_give_mom 0–1%, drink_hug 2%, kid_wide 9%, kid_turn_pack 15%, kid_hand_carton 16%, kid_hold_leg 8% |
| Cảnh lối đi (có `--aisle`) | 15% (12% khi có câu ghi chú) |
| Câu mở mới (không ưu đãi / ghi chú, 400 seed) | H1 5%, H2 5%, H3 6%, H4 7%, H6 9%, cộng 32%; H5 0% (khoảng 5% khi `--veteran`) |
| Câu chốt mới | C1 5%, C2 11%, C3 13%; C4 10–12% khi có ưu đãi; C5 31–33% khi gõ voucher |
| Câu nối / proof mới | P1 9%, P2 9%, P3 5%, P4 10%, P5 8%, P6 6% |
| Máy | chính diện 31%, tiến chậm 59%, lùi chậm 30% số video |

## Ghi chú / rủi ro
- Model video với cảnh 3 người (mẹ, bé, nhân viên) và cảnh rộng: chưa gen thử; rủi ro sai số hộp, thêm người, lẫn mặt.
- B2: hộp lẻ của bé xuất hiện trong tiệm, khối "PRODUCT" của prompt nói chỉ có một lốc: model có thể vẽ cả hai trong một khung.
- A9 / A10 ít ra (bé uống chỉ 20% và chia cho 12 cảnh); muốn nhiều hơn thì tăng `weight`.
- Video có câu ghi chú hoặc ưu đãi không có câu mở H1–H6.
- Có sẵn, chưa sửa: WARN tên shop giả ở câu "Nhắn {shop} ..." khi tên shop có chữ "Baby"; câu mùa vụ "Nhà có anh chị ôn thi" bị WARN ngoài mùa.
- `preset 4pack-drink › drink_shot_lock` không sửa (không nằm trong chuỗi prompt gửi đi).

## Log
- 2026-12-25 (subagent, opus): soạn ở thư mục tạm, kiểm xong mới thay từng file (`os.replace`), script trước, dữ liệu rồi chỉ dẫn. Chưa commit, chưa build.
