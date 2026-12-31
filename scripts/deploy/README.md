# Đưa lên VPS dev (POC)

Giữ nguyên cấu hình, không mang theo tài khoản và video.

- **Theo git:** template, ảnh tham chiếu, skill, rule, model agent (`source/apps/agent-service/work_space`).
- **Theo file riêng:** `env/*.env` và cài đặt 9router. Có API key, **không commit**.

## 1. Máy đang cấu hình (Git Bash, lúc không có video đang chạy)

```bash
bash scripts/deploy/export-secrets.sh
scp ../abbott-secrets.tgz user@IP_VPS:~/
```

## 2. VPS (Ubuntu đã cài Docker Engine + Compose v2)

```bash
git clone <repo> abbott && cd abbott
bash scripts/deploy/seed.sh ~/abbott-secrets.tgz
rm ~/abbott-secrets.tgz
```

## 3. Mở trên máy mình

Web và admin đang gắn địa chỉ `localhost`, đăng nhập Google không nhận IP trần. Vào qua SSH tunnel thì không phải sửa gì:

```bash
ssh -L 3000:localhost:3000 -L 3001:localhost:3001 -L 4000:localhost:4000 user@IP_VPS
```

Tắt các container trên máy mình trước (trùng cổng), rồi mở `http://localhost:3000` và `http://localhost:3001`.

## Lưu ý

- Các cổng Redis, Mongo, MinIO, 9router đang mở ra mọi địa chỉ. Chỉ chấp nhận cho POC; nên chặn ở firewall của nhà cung cấp VPS, chỉ mở SSH.
- Sửa template bằng Admin trên VPS không tự lên git. Trước khi `git pull`, commit hoặc chép `work_space` về.
- Cập nhật code: `git pull` rồi `docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d --build`.

## Chạy bằng tên miền HTTPS (mở được trên điện thoại)

1. Thêm vào `env/infra.env` (thay IP bằng IP VPS, hoặc dùng tên miền riêng đã trỏ về VPS):
   ```bash
   WEB_DOMAIN=app.1-2-3-4.sslip.io
   ADMIN_DOMAIN=admin.1-2-3-4.sslip.io
   API_DOMAIN=api.1-2-3-4.sslip.io
   ```
2. Google Cloud Console, OAuth client, thêm Authorized redirect URI: `https://<API_DOMAIN>/api/auth/google/callback`.
3. Mở cổng 80, 443 (và 22).
4. Chạy, luôn kèm cả hai file compose (cả khi cập nhật code):
   ```bash
   docker compose -f docker/docker-compose.yml -f docker/docker-compose.vps.yml --env-file env/infra.env up -d --build
   ```
