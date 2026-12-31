---
id: T-951
title: "Admin cấu hình số shot / số shot claim; nâng trần tua audio hậu kỳ 1.1 → 1.5"
phase: P2
track: backend
type: contract-change
status: review
assignee: subagent (opus)
depends_on: []
contracts: [00-glossary.md, 01-template.md, 06-internal-api.md, 14-voice-and-video-service.md, README.md]
started: 2026-12-30
---

User yêu cầu trực tiếp ngày 30/12 (coi là đã duyệt đổi contract).

## A. Cấu hình shot theo template
- `template.shotConfig?: { minShots, maxShots, minClaimShots, maxClaimShots }` (int; 4 ≤ min ≤ max ≤ 15; 1 ≤ claimMin ≤ claimMax ≤ 5, claimMax ≤ maxShots). Thiếu = giữ hành vi cũ.
- `ProjectContextDto.shotConfig?` ; agent-service ghi file scratch `shot_config.json` = đúng object đó (cùng cách `voice.json`), chỉ khi có.
- Admin template editor: 4 ô số (tiếng Việt, tối giản), để trống cả 4 = không đặt.
- Script skill đọc file này là việc của T-952 (giao diện: tên file + 4 khóa ở trên).

## B. Trần tua hậu kỳ
- `video-service` fit-audio: `atempo` tối đa 1.1 → **1.5** (chỉ tua mức cần để vừa video; vẫn cắt im lặng trước, cắt đuôi là bước cuối).
- Sửa contract 14 + test tương ứng; kiểm mọi nơi khác hard-code 1.1.

## Phạm vi
`contracts/` (file nêu trên), `source/packages/core`, `source/apps/{api,agent-service,admin,video-service}/src` + test liên quan. Tăng CONTRACT_VERSION + changelog.
Không sửa: `work_space/` (skill, template), env, docker.

## DoD
- [x] Lưu/đọc template có và không có shotConfig; giá trị sai bị từ chối.
- [x] agent-service ghi `shot_config.json` đúng; không có cấu hình thì không ghi.
- [x] fit-audio dùng tới 1.5; test cập nhật.
- [x] typecheck + test core, api, agent-service, video-service, admin pass. Ghi service cần rebuild.

## Log

- 30/12: xong. CONTRACT_VERSION 18; contract 00/01/06/09/14 + changelog. Typecheck pass: core, db, providers, api, agent-service, video-service, admin. Test pass: core 175, providers 159, api 517 (1 skip), agent-service 318, video-service 49, admin 101.
- Rebuild: api, agent-service, video-service, admin (cùng đợt).

## Ghi chú
- Trần 1.5 là của bước fit, nhân chồng lên `voiceTempo`: xấu nhất 1.5 × 1.5 = 2.25x (mặc định 1.3 × 1.5 = 1.95x). Muốn chặn tốc độ tổng thì đổi thành `maxTempo / voiceTempo`.
- Editor admin chưa chạy thử trên trình duyệt.
