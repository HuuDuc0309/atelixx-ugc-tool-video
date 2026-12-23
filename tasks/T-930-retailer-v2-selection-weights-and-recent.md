---
id: T-930
title: "Retailer V2 composer: chọn có trọng số (claim/cảnh/mùa vụ), sửa lệch cảnh, chuẩn bị 'nhớ gần đây' + dòng META"
phase: P2
track: content
type: feature
status: review
assignee: subagent (sonnet)
depends_on: []
contracts: []
estimate: 6h
started: 2026-12-23
---

## Bối cảnh
Đo 300 lần chạy composer Retailer V2: `citrat_20` chiếm 43-52% claim chính; `cp_palm_20` 84% so với `cp_counter_20` 16%; sau khi nội dung thêm cảnh, vài cảnh vẫn chiếm 34-42% trong loại (`ps_shelf_soft`, `cp_lean_20`, `cta_palm_up`). Câu mùa vụ: video 15s không bao giờ có, video 20s luôn có. Không có chỗ để "nhớ" khách đã xem gì.

## Phạm vi
`source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/scripts/compose.py`, file mới `.../assets/selection.json`, `docs/retailer-v2-variation/parts/02-cach-chon-canh-va-claim.md`, file task này. KHÔNG sửa `pools.json`, `facts.json`, `seasonal_calendar.json`, `check_script.py`, `vo_segments.py`, SKILL/instructions/rules.

## Nguyên nhân lệch cảnh (đã điều tra bằng bản sao + log)
- Không phải cờ `hero` (mọi cảnh `claim_point` đều `hero: true` nên `hero_ok` luôn đúng).
- Nằm ở `place()` + bộ lọc "moved": địa điểm cảnh đoán bằng regex trên mô tả (`quầy|kệ|...`). `cp_counter_20` có chữ "quầy" => `store`, hay bị loại vì cùng chỗ + cùng cỡ MCU với nhát liền trước (còn lại sau lọc ~1/5 lần); `cp_palm_20` không có từ khoá => `""` => luôn "khác chỗ" => luôn lọt. Bộ lọc là "chỉ lấy cảnh moved, nếu rỗng mới lấy cảnh new" nên cảnh nào "may" thắng áp đảo.

## Thay đổi
- `compose.py`:
  - `pick()` có trọng số (`weight=`) + `recent=`; `wchoice()` trả về `rnd.choice` khi mọi trọng số bằng nhau => **thiếu `selection.json` thì output y hệt bản cũ** (kiểm 360 ca).
  - `assets/selection.json` (đọc 1 lần; khoá lạ bỏ qua; JSON hỏng => cảnh báo stderr + dùng mặc định): `claim_weights`, `calcium_share`, `hero_claim_prob/prefix`, `claim2_weights`, `claim2_other_share`, `shot_weights`, `setup_soft_weight`, `default_place_by_type`, `season_prob`, `optional_keep`, `recent_penalty`.
  - `shot_place()`: trường `place` của cảnh > regex mô tả > địa điểm mặc định theo type (retailer = store). Dùng cho cả `new` (chống jump cut) và `moved`. Cảnh "chỉ new, chưa moved" vẫn được chọn với trọng số `setup_soft_weight` (thay vì bị loại hẳn).
  - Câu tuỳ chọn trong `fit()`: thứ tự bỏ có ngẫu nhiên (`optional_keep`: mỗi câu được "giữ chặt" với xác suất p, chỉ bỏ sau các bước rút gọn); thêm bước rút gọn câu mùa vụ; bước "shortest" chọn ngẫu nhiên trong nhóm gần ngắn nhất (chỉ khi có `selection.json`).
  - `season_prob` theo độ dài video: mẫu không có slot `season` (15s) thì câu mùa vụ được chèn vào nhát nối ngay sau hook; chỉ chọn sự kiện có câu ≤10 âm tiết.
  - `--recent '<json>'` hoặc `@tên_file` (file nằm trực tiếp trong thư mục tạm của hệ điều hành): nhận danh sách META (object hoặc chuỗi `META: {...}`) hoặc 1 object `{chain|shots, claims, lines, template}`. Tránh mềm: ưu tiên cái ít xuất hiện gần đây nhất, hết lựa chọn thì tự reset (không lỗi); `recent_penalty>0` = hạ trọng số thay vì loại. JSON/file hỏng = cảnh báo stderr, bỏ qua.
  - Dòng cuối mỗi biến thể: `META: {"seed":N,"template":"A","chain":[...],"claims":[...],"lines":[{"role","cuts","id","text"}]}` (JSON một dòng, `ensure_ascii=False`, role ∈ hook|season|proof|claim|claim2|cta|other, id = sha1(text)[:8]). Phần output cũ không đổi (chỉ bỏ dòng trống cuối).
- `assets/selection.json` mặc định cân bằng: `calcium_share` 0,55, `hero_claim_prob` 0, `setup_soft_weight` 0,8, `season_prob` {15: 0,55; 20: 0,5}, `optional_keep` {season 0,85; proof 0,5}, `claim2_weights.dha_tryptophan` 0,6, còn lại 1.

## Số liệu (300 seed mỗi loại, ngày 2026-12-23, dữ liệu pools hiện tại; chi tiết trong tài liệu 02)
| | Trước | Sau |
|---|---|---|
| Claim chính cao nhất (15s) | `citrat_20` 52% | `citrat_20` 24% |
| Cảnh cao nhất trong loại (15s) | 42% (`ps_shelf_soft`) | 18% |
| Cảnh cao nhất trong loại (20s) | 26% | 18% |
| `claim_point` (dữ liệu cũ, 2 cảnh) | 84% / 16% | 50% / 50% |
| Chuỗi khác nhau / 300 (dữ liệu cũ; hiện tại) | 223; 300 | 288; 300 |
| Câu mùa vụ 15s / 20s | 0% / 100% | 37% / 53% |
| Lần "không vừa" | 0 | 0 |
| Thời gian một lần chạy | 213 ms | 260 ms |
| `--recent` (30 khách, nhớ 3 video, 15s): cảnh / câu / claim lặp | 28% / 30% / 68% | 0% / 0% / 27% |

## Cách kiểm
Script đo tạm ở thư mục tạm của OS (đã xoá, không để trong repo): chạy `compose.py --seed 1..300 --date 2026-12-23 [--duration 20]` trên bản sao dữ liệu cố định, parse dòng `chuỗi:` và `Claim:`; bản "trước" = bản sao `compose.py` gốc. Các kiểm khác:
- Tương thích ngược: bản mới KHÔNG có `selection.json` so với bản cũ trên 6 kiểu tham số x 40 seed + 30 seed x 4 kiểu: không khác (bỏ dòng META và dòng trống).
- Tái lập: cùng `--seed` (kể cả `--variants 3`, `--recent`) ra cùng output.
- `check_script.py` + `vo_segments.py` trên 90 kịch bản (15s, 20s, `--faceless`): 90/90 pass, cả khi để nguyên dòng META trong file.
- `--claim`, `--must`, `--avoid` (0/40 vi phạm), `--faceless`, `--duration 20`, `--variants 3` (3 dòng META, dòng cuối là META).
- `--recent`: toàn bộ cảnh/claim/câu đều "gần đây" => 20/20 chạy bình thường (reset); nhóm `claim_point` cạn => vẫn chọn được; JSON hỏng / `@file` không tồn tại / `@../x` => cảnh báo, exit 0; `recent_penalty=0.1` => 0/210 cảnh lặp.

## Definition of Done
- [x] Trọng số cấu hình được trong `selection.json`, thiếu file = hành vi cũ.
- [x] Không claim nào >~24% (15s) / cảnh nào >18% trong loại (mục tiêu <25%).
- [x] `--recent` + dòng `META:` đúng định dạng; output cũ không vỡ `check_script.py` / `vo_segments.py`.
- [x] Tái lập theo `--seed`; `--claim/--must/--avoid/--faceless/--variants/--duration 20` giữ nguyên.
- [x] Câu mùa vụ có tỉ lệ cấu hình được ở cả 15s và 20s.
- [x] Tài liệu cho anh Thiện: `docs/retailer-v2-variation/parts/02-cach-chon-canh-va-claim.md`.
- [ ] Anh Thiện chốt tỉ lệ mong muốn (xem mục "Cần anh Thiện quyết định" trong tài liệu).
- [ ] Task riêng: nối "nhớ gần đây" vào hệ thống (lưu META theo khách, truyền `--recent`).

## Ghi chú
- Rủi ro: mọi cảnh `claim_point` đều chỉ vào khiên 20% canxi, nhưng với `calcium_share` 0,55 khoảng 45% video có claim chính là nhóm não (trước đây ~34%); cần anh Thiện/agent nội dung quyết định.
- `calcium_amount` (câu dài) bị đổi sang claim ngắn khi 15s chật giờ nên tỉ lệ thật (14-16%) thấp hơn danh nghĩa (~18%).
- Câu mùa vụ ở 15s chỉ vừa giờ khi câu ngắn; lịch hiện tại phần lớn 9-10 âm tiết (5 câu 7 âm tiết).
- Không sửa `pools.json`; không dùng `git add/commit/stash`. Chạy Python luôn `python -X utf8 -I`.

## Log
- 2026-12-23: điều tra nguyên nhân lệch cảnh; thêm trọng số, `--recent`, `META`, `shot_place`, `season_prob`, `optional_keep`; đo trước/sau; viết tài liệu 02. Chuyển `review`.
