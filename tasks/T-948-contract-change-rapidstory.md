---
id: T-948
title: "Đăng ký provider rapidstory và model happywan/video trong backend"
phase: P2
track: backend
type: contract-change
status: review
assignee: subagent (opus)
started: 2026-12-29
depends_on: []
contracts: [00-glossary.md, 01-template.md, 02-data-model.md, 05-rest-api-admin.md, 06-internal-api.md, 07-queue-jobs.md, 09-agent-mcp-tools.md, 10-video-provider.md, 11-env-and-compose.md, 12-repo-layout.md, README.md]
---

## Đề xuất chờ Đức duyệt
- Contract hiện giới hạn `gemini | higgsfield | tein`. Thêm `rapidstory` để nhận `rapidstory:happywan/video` trên luồng tạo video thường. Không dùng MCP, không đổi provider mặc định, không tự chuyển template nào, không đổi model Happy Wan của Higgsfield.
- Token tùy chọn `RAPIDSTORY_API_TOKEN` chỉ ở API. Gửi ảnh theo thứ tự, cấu hình model theo danh mục, không mở kho lưu trữ công khai. Tôn trọng trần chung của app. Không tự quy đổi token nhà cung cấp sang tiền hay credit khách.
- Ảnh hưởng: T-947, T-944, các luồng chọn model trên Admin, kiểm template và job, hàng đợi, worker và báo lỗi. Không đổi payload ngoài giá trị enum mới.

## Phạm vi sau duyệt
- `contracts/` theo danh sách trên (chỉ nơi liên quan), `source/packages/{core,providers,shared}/src/`, `source/apps/api/src/`, test liên quan, `source/apps/admin/` nếu có danh sách provider cố định. Tăng CONTRACT_VERSION và changelog. Không sửa template, agent, video-service hay env thật.

## DoD
- [ ] Đức duyệt; contract, schema và phiên bản nhất quán.
- [ ] API đăng ký adapter T-947, catalog hiện riêng HappyWan RapidStory và trạng thái có khóa; nhận ảnh từ luồng có sẵn, polling và lưu video, không vô tình gửi trùng job thu phí.
- [ ] Test build + Vitest, không tạo thêm video trả phí, không chạy QA pha 3. Kiểm tra Admin nhận model qua danh mục API, chọn và lưu được template thử nghiệm với thời lượng 4s, 480p, 9:16 và bộ ảnh trong giới hạn 50. Không ghi vào template thật hoặc tự đổi giá credit.

## Ghi chú
- `source/apps/api/src/workers/video-queues.ts:75`: không có `VIDEO_PRICING` cho `rapidstory:happywan/video` thì không mở worker, kể cả khi đã có khóa. Không áp giá USD của Higgsfield hoặc token làm giá credit của khách. Cần chủ dự án xác định giá internal để bật tạo job thật.
- 28/12: khách chốt giá nội bộ: 1 credit = 1 VND; giá provider phải ghi/quy đổi sang USD trong catalog/cost metadata (không hiển thị tỷ giá cho khách). Mức API niêm yết quy đổi theo ~25.920 VND/USD: 480p ≈ $0,0677/s ≈ $1,02/video 15s; 720p ≈ $0,1354/s ≈ $2,03; 1080p ≈ $0,2708/s ≈ $4,06; lần thử 4s 480p = 5.967 token ≈ $0,23. Wallet hiện vẫn là credit/VND; không đổi đơn vị wallet sang USD nếu chưa có contract riêng.
- 29/12: giữ `generate_audio=true`, giống cấu hình Happy Wan Higgsfield hiện tại; audio pipeline xử lý theo cấu hình hiện hành.
- 28/12: chờ duyệt mở rộng enum. GET models và POST videos/estimate đã xác minh; API uploads nhận raw bytes (201). Không có token trong task.
- 29/12: user duyệt provider, giá USD metadata, `generate_audio=true`. Đã tích hợp enum `rapidstory`, CONTRACT_VERSION 17, adapter registry/export, catalog provider USD rates + internal VIDEO_PRICING, fake model list, contracts/changelog; core/provider/api/admin typecheck và core/provider tests pass. Chưa rebuild Docker hoặc chạy qua API/worker thực tế.
