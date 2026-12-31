---
id: T-949
title: "Retailer V2: rule_v2 cấu hình được theo từng loại cảnh, bật bằng cờ using_rule_v2"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: []
contracts: []
estimate: 4h
started: 2026-12-29
---

## Mục tiêu
- Người dùng tự kiểm soát mọi shot: khai loại cảnh + rule + danh sách shot id trong `pools.json`.
- `using_rule_v2: false` (mặc định) → gen y hệt hiện tại (v1 = `rules_15` của T-946 + sửa 28/12). `true` → dùng rule_v2 cho 15s. Không xoá v1, không xoá khung cũ.

## Phạm vi
- `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/`: `scripts/compose.py`, `scripts/check_script.py`, `assets/pools.json`, `SKILL.md`.
- `source/apps/agent-service/src/script-meta.test.ts` (thêm test v2).
- Không sửa: `types.json`, `facts.json`, VO/lines, skill khác, `backup-*`, `contracts/`, code app khác.

## Cấu hình thêm vào `pools.json`
```json
"using_rule_v2": false,
"rule_v2": {
  "total_cuts": [6, 8],
  "not_together": [],
  "kinds": {
    "<kind>": {
      "min": 0, "max": 1,
      "chance": null,
      "position": null,
      "requires": null,
      "excludes": null,
      "before": null,
      "not_with_shots": null,
      "shots": ["<shot id>"]
    }
  }
}
```
- `chance`: xác suất thêm mỗi cảnh vượt `min` (claim_point 0.3 = 30% ra 2 cảnh); `null` = không ép tỷ lệ, dùng để lấp đủ số cảnh.
- `position`: `"first"` | `"last"` | `null`.
- `requires` / `excludes` / `before`: danh sách tên kind. `before` = nếu cả hai cùng có thì kind này đứng trước.
- `not_with_shots`: nếu video có shot của kind này thì không được có các shot id liệt kê (và ngược lại).
- `not_together`: nhóm shot id, mỗi video tối đa 1 shot trong mỗi nhóm.
- `null` = không có rule. Thêm kind mới = thêm một mục, không sửa code.
- Shot id tra trong toàn bộ `pools.json > shots`; một id được nằm ở nhiều kind (không lặp trong 1 video). `weight: 0` = tắt. Shot mới chỉ cho v2: bỏ vào nhóm `shots.v2_only` (v1 không bốc).

### Điền sẵn (người dùng sửa sau)
| kind | min–max | chance | position | rule khác | shots |
|---|---|---|---|---|---|
| open | 1–1 | | first | | `open_*`, `kid_turn_pack`, `kid_wide_counter` |
| claim_point | 1–2 | 0.3 | | | `cp_*` |
| ending | 1–1 | | last | | `cta_*`, `ps_*` |
| sell | 0–1 | | | | `sell_*` |
| point_pack | 0–1 | | | | `pp_*` |
| packshot | 0–1 | | | | `ps_*` |
| pay | 0–1 | 0.5 | | | `pay_*` |
| drink | 0–1 | 0.2 | | `not_with_shots` = mọi shot `kid_*` | `drink_*` |
| kid_moment | 0–1 | | | | `kid_hand_carton`, `kid_hold_leg`, `kid_aisle` |

## Rule chung của v2
- Bắt buộc: mở đầu, kết thúc, 1–2 claim_point (đến từ `min` trong cấu hình, không hard-code).
- Không còn: "phải có cảnh khoe lốc", "cta phải có pay trước", "không cta thì kết bằng lốc trên quầy", trần gộp sell+point_pack+packshot.
- Giữ: không 2 claim_point sát nhau (không 2 cảnh cùng kind sát nhau); không 2 cận sản phẩm (MCU) sát nhau; mỗi cụm `shot_clusters` 1 lần (trừ `bag`); `mom_touch_ids` ≤ `max_mom_touch`, cảnh `ending` được miễn; chống nhảy cắt, `needs_aisle`, `--faceless`, `--must`, `--avoid`, `--recent` hạ ưu tiên shot.
- `check_script.py` cho kịch bản v2: kiểm rule trên; bỏ 2 chuẩn "lốc đứng trên quầy ≥ 2s" và "cảnh cuối có sản phẩm"; giữ "cảnh đầu thấy sản phẩm" và "sản phẩm ≥ 50%".

## Kỹ thuật
- Cờ CLI `--rule-v2` ép v2 để test mà không bật cờ live. `--legacy-frames` / `--template` thắng v2. 20s không đổi.
- Header `- Kiểu cảnh v2: ...` để `check_script.py` biết dùng rule nào (không phụ thuộc cờ).
- `META.template` = `R2.<mã>` (≤ 32 ký tự, `[A-Za-z0-9_.:-]`).
- VO: claim 1 ở claim_point đầu; claim 2 ở một cảnh sau đó (không cần là cảnh khoe lốc), trước cảnh note/deal; VO cta ở cảnh cuối.
- Header video (`header_kid` / `header` / `header_nodrink`) chọn theo shot thật, không theo tên kind.
- Cấu hình sai (id không tồn tại, min > max, không thể đủ 6 cảnh, rule mâu thuẫn) → thoát với thông báo rõ nêu kind/id.
- Thư mục skill được mount live: giữ `compose.py` chạy được sau mỗi lần lưu.

## DoD
- [x] `using_rule_v2: false`: stdout của compose và kết quả check_script giống hệt trước patch (30 seed, có/không note, deal, recent, legacy, 20s).
- [x] `--rule-v2`: 200 seed (note / deal / faceless / aisle / recent) 0 vi phạm rule, 0 ERROR check_script.
- [x] Đổi cấu hình thử (thêm kind, `not_with_shots`, `not_together`, `before`, `requires`) có hiệu lực không cần sửa code; cấu hình sai báo lỗi rõ.
- [x] `script-meta` test pass.

## Log
- 2026-12-29 (PM): tạo task theo phản hồi người dùng.
- 2026-12-29 (subagent + PM hoàn tất sau lỗi 503 API): thêm `using_rule_v2: false` + `rule_v2` vào `pools.json`, bộ sinh tổng quát `rule_frames_v2` trong `compose.py`, `check_frame_v2` trong `check_script.py`, cập nhật `SKILL.md` và test `script-meta.test.ts`.
  - `--rule-v2` 200 seed (đủ note / deal / recent / faceless / aisle, giọng 1,3×): **200/200 đạt**, **0 ERROR** `check_script.py`, **183 mạch `R2.*` khác nhau** (nhiều nhất 4/200 = 2%), **200 chuỗi id khác nhau**; phân bố 6/7/8 nhát = 73/90/37; kết bằng `ps_*` 22/200.
  - Cờ tắt (`using_rule_v2: false`): 30/30 seed v1 / note / deal / legacy / 20s chạy sạch, 0 ERROR.
  - Kiểm thử cấu hình động (thêm kind mới, `requires`, `before`, `not_with_shots`, `not_together`) 30/30 seed đạt; 6 ca cấu hình sai (id lạ, `min > max`, key lạ, link lạ, không đủ số nhát tối thiểu, xung đột `requires`/`excludes`) đều báo lỗi `rule_v2: ...` rõ ràng.
  - `agent-service`: `pnpm test src/script-meta.test.ts` **18/18 pass**, `pnpm typecheck` pass. Chưa bật `using_rule_v2: true`, chưa gen video thật.
