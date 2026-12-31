---
id: T-947
title: "RapidStory: adapter REST HappyWan cho main backend"
phase: P2
track: backend
type: feature
status: review
assignee: subagent (opus)
started: 2026-12-28
depends_on: []
contracts: [10-video-provider.md, 11-env-and-compose.md, 12-repo-layout.md]
---

## Phạm vi
- `source/packages/providers/src/rapidstory*.ts` (adapter, test và thông tin model riêng), `env/api.env.example` (tên biến trống). Không đăng ký vào union khi chưa duyệt T-948.
- User yêu cầu provider REST trên main backend, không MCP, không thay mặc định. Giữ nguyên các thay đổi đang dở. Không sửa contract, không đọc env thật, không gen thật, không commit, không Docker.

## DoD
- HappyWan thường `happywan/video`, Bearer qua API; POST videos một lần, GET trạng thái mỗi 5s, tải video theo chuẩn dự án. Giữ thứ tự ảnh, URL HTTPS, kiểm soát timeout, lỗi và giới hạn. Không lộ token hay URL ký.
- Test giả lập: payload, thành công, lỗi, retry, giới hạn ảnh/thời lượng; kiểm tra build và ghi kết quả. Ghi rõ phần cần T-948 để bật trên app.

## Log
- 28/12: đã ghép 4 file `rapidstory*.ts` từ worktree, thêm biến trống trong file mẫu. `pnpm --filter @ugc/providers` với `typecheck`, `build`, `test` ở cây chính đều đạt (12 suite, 159/159 test, 20 test mới). Giới hạn hiệu lực: 50 ảnh và 25.000 ký tự. Không tạo video trả phí.
- 28/12: khách cho phép một lần gọi trả phí HappyWan 4s, 480p để kiểm tra adapter trực tiếp; dùng ảnh tự tạo, không dùng tài liệu khách. Không gửi lại POST nếu đã có job. Chỉ sau khi thành công mới chuyển sang phần cấu hình Admin.
- 28/12 (thử thật, 1 lần): upload 201, estimate 5.967 token (gửi audio tắt; adapter gửi bật), tạo 202 trừ đúng 5.967, `queued` 3s, `processing` 31s, `succeeded` 418s, tải 1,94 MB, ffprobe 480×854 (9:16), video 4,017s, H.264 + AAC. Một POST duy nhất. Kết quả: `temp/rapidstory-4s-s1d0a1k3/`.
- Giới hạn: lần thử gọi lớp adapter trực tiếp, chưa qua `api`/worker. Chưa đăng ký enum, registry, `VIDEO_PRICING`; nếu không có giá nội bộ thì `generate_video` chặn và không mở worker (`workers/video-queues.ts`). Audio gốc của model (AAC) cần được bỏ khi trộn VO + nhạc; chưa kiểm trong pipeline.
- T-948 chờ duyệt: mở enum, chuẩn hóa `VideoProvider` và `VideoModelInfo`, export, đăng ký registry, nối cấu hình API và chạy test tích hợp. Chưa bật trên Admin.

- 2026-12-31: tăng thời gian chờ. `VIDEO_GENERATE_TIMEOUT_MS` 15 → 30 phút; RapidStory submit 60 → 180 giây (`SUBMIT_TIMEOUT_MS`, vẫn không retry để tránh trả tiền hai lần); `RUN_STALE_MS` = 3000000 (50 phút) ở `env/api.env` và example. Test providers 161 pass, đã rebuild `api`. Chờ Đức duyệt cập nhật contract 10 (đang ghi timeout 15 phút), 07 và 11 (`RUN_STALE_MS`).
