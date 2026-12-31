---
id: T-958
title: Script đưa cấu hình lên VPS dev
status: review
assignee: Claude Code
started: 2026-12-31
depends_on: []
---

## Mục tiêu
Clone repo trên VPS POC, chạy một script, giữ nguyên cấu hình hiện tại (không cần tài khoản/video).

## Phạm vi
`scripts/deploy/`, `.gitattributes`.

## Definition of Done
- [x] Export gói `env/*.env` + dữ liệu 9router, không đưa vào git.
- [x] Seed khôi phục env, 9router, quyền ghi work_space, rồi build và chạy.
- [ ] Chạy thử export và bước khôi phục 9router.

## Ghi chú
- 2026-12-31: `bash -n` pass. Đã thử trên compose tạm (`-p abbott-seedtest`): khôi phục 9router và `compose cp` từ container đã dừng, sqlite giống hệt; đã xoá project tạm.
- Chưa chạy trọn `export-secrets.sh` (đang có video chạy) và `seed.sh` trên VPS Linux.
- 2026-12-31: thêm `docker/docker-compose.vps.yml` + `docker/Caddyfile` (HTTPS, chỉ mở 80/443, chặn `/internal`, địa chỉ API theo tên miền). Đã kiểm `compose config` và `caddy validate`; chưa chạy trên VPS. Contract 11 cần ghi overlay này (chờ Đức duyệt).
- 2026-12-31: VPS đã có nginx giữ 80/443: thêm `docker/docker-compose.nginx.yml` (bỏ Caddy, web/admin/api chỉ nghe localhost 3100/3101/4100) và `docker/nginx-abbott.conf`. Đã kiểm `compose config` và `nginx -t`; chưa chạy trên VPS.
