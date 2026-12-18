---
id: T-910
title: "Contract-change: refactor bố cục UI khách — sidebar dọc, lưới video mẫu hover-play, modal nhập thông tin"
phase: P1
track: web
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-909]
contracts: [01-template, 05-rest-api-admin, 13-ui-ux]
estimate: 8h
started: 2026-12-18
---

## Mục tiêu
Refactor **toàn bộ bố cục** màn khách theo kiểu thư viện mẫu video (ảnh tham khảo `temp/other_platform_style/image copy.png` và `image copy 5.png`). Màu/font/vibe dark Atelixx giữ nguyên (`contracts/13-ui-ux.md`, tokens CSS). Vẫn **tối giản, ít chữ, khách non-tech dùng được**.

## Bố cục mới
1. **Navbar dọc bên trái** (rail hẹp ~72–88px, icon + nhãn 1 từ, kiểu "Home / Create / Library" trong ảnh): "Mẫu" (trang chủ lưới), "Video của tôi" (lịch sử), số lượt còn lại (nếu hiện có). Bỏ header ngang trên cùng. Mobile: rail chuyển thành thanh dưới đáy.
2. **Trang chủ `/`** = lưới card video mẫu dọc 9:16 (masonry/cột như ảnh 1) — mỗi card: poster (cover) + tên mẫu ngắn, badge thời lượng. **Hover chuột vào card → phát video preview** (muted, loop; dừng + về poster khi rời chuột; chỉ phát 1 card một lúc; tải video lười khi hover, không preload cả lưới; trên thiết bị cảm ứng: tap mở modal, không autoplay hàng loạt). Không mô tả dài trên card.
3. **Click card → modal** (bố cục như ảnh 2: trái = player video mẫu có play/pause/mute/tiến độ; phải = panel thông tin). **Khác ảnh mẫu:** panel phải **không** hiện mô tả/ngành/use case, mà hiện **các thông tin khách cần nhập do admin cấu hình trong template**: tên mẫu, các `imageSlots` (ô tải ảnh), các `textFields`, ghi chú tuỳ chọn; nút chính **"Tạo video"** dính đáy panel, disable tới khi đủ input bắt buộc (logic và validate dùng lại từ `project-input.ts`/`project-form.tsx` hiện có). Nút đóng (X), phím Esc, mũi tên trái/phải chuyển mẫu trước/sau (tuỳ chọn, rẻ thì làm).
4. Luồng sau bấm "Tạo video": tạo project + upload ảnh + submit (API hiện có) rồi điều hướng `/project/[id]` để xem tiến độ/kết quả (giữ màn trạng thái hiện có, chỉ bọc vào layout mới có rail). Form nhập không còn nằm ở trang project nữa (project chỉ còn trạng thái/kết quả; vào project cũ chưa submit vẫn nên hiển thị được hoặc chuyển về modal — subagent chọn cách đơn giản, không vỡ project đang có).
5. **Video preview của template**: cần nguồn. Thêm vào template field tuỳ chọn `preview` (tên file video trong thư mục template, vd `preview.mp4`) bên cạnh `cover`; `PublicTemplateDto.previewUrl`; route công khai `GET /api/templates/:slug/preview` stream file có hỗ trợ HTTP Range (+ `Content-Type` video/mp4|webm); admin tải/đổi file preview (kiểm tra `/admin/files` và cách `cover.jpg` đang được đưa vào; nếu admin chưa upload được file nhị phân thì thêm endpoint upload preview/cover trong admin API + nút trong editor template của admin app). Template không có preview → card chỉ hiện poster/cover, modal hiện poster.
6. Cập nhật `contracts/13-ui-ux.md` (mục 2 bố cục màn khách thay bằng bố cục mới, giữ mục 1 "tối giản"), contract 01 (field `preview`), contract 05 (route preview + upload), changelog + `CONTRACT_VERSION` nếu đổi schema.

## Phạm vi
`contracts/01-template.md`, `contracts/05-rest-api-admin.md` (hoặc contract REST public tương ứng), `contracts/13-ui-ux.md`, `contracts/README.md`, `source/packages/core/src/{template,dto,constants}.ts` (+ test), `source/apps/api/src/routes/**` (public template routes, admin upload) + `services/**` (+ test), `source/apps/web/**` (toàn bộ màn khách), `source/apps/admin/**` chỉ phần upload preview/cover trong editor template, `source/apps/agent-service/work_space/templates/**` **không đụng** (user đang sửa; không bắt buộc có preview thật để chạy).

## Definition of Done
- [x] Rail dọc bên trái thay header ngang; mobile dùng thanh dưới.
- [x] `/` hiện lưới card; hover phát preview, rời thì dừng; 1 card phát một lúc; không preload cả lưới.
- [x] Click card mở modal: video trái, form nhập (ảnh/text/ghi chú) phải, nút "Tạo video"; Esc/X đóng; disable đúng khi thiếu input bắt buộc.
- [x] Submit trong modal tạo được video qua luồng thật (api mock hoặc api thật) và điều hướng tới trạng thái/kết quả.
- [x] `previewUrl` + route preview có Range; template không có preview vẫn hiển thị tốt (poster).
- [x] Chữ tiếng Việt ngắn, không lộ thông tin kỹ thuật (model, thông số, ID…) theo contract 13.
- [x] build + typecheck + test pass (core, api, web; admin nếu đụng). Không viết thêm test frontend trừ khi thật cần; test hiện có phải chạy được hoặc cập nhật theo UI mới.
- [ ] Đức duyệt contract-change.

## Log
- 18/12/2026 (subagent): core — `template.preview?`, `PublicTemplateDto.previewUrl`/`previewDurationSec` (default null), `ApiPaths.templatePreview`, `MAX_PREVIEW_BYTES` (50 MB), `ALLOWED_PREVIEW_MIME`, work_space cho phép `.mp4`/`.webm`, `CONTRACT_VERSION` 3 → 4 (+ test). api — `GET /api/templates/:slug/preview` (Range 200/206/416), `sendWorkspaceFile` hỗ trợ Range (dùng chung cho admin `GET /files`), admin `PUT /files` multipart nhận video preview (limit multipart nâng lên 50 MB riêng route này, ảnh vẫn ≤ 10 MB kiểm lại trong service), xoá/backup preview như cover (+ test). web — rail trái / thanh dưới (`AppRail`, bỏ `AppHeader`), lưới card hover-preview (`TemplateGrid`: 1 card phát một lúc, trễ 150ms, `<video>` chỉ mount khi phát, chuột mới tính hover, tôn trọng reduced-motion), `TemplateModal` (video trái `PreviewPlayer`, form phải `ProjectForm`, Esc/X/nền/←→), `/videos` (lịch sử, ẩn draft), `/project/[id]` chỉ còn trạng thái/kết quả; project draft cũ → `/?mau=<slug>` mở modal. admin — editor template thêm card "Video xem trước" (tải `preview.mp4|webm`, "Bỏ video"), `template.json` giữ `preview`. Contracts 01/03/04/05/13 + README changelog cập nhật.
- Test: core 64+ pass · api 208 pass · web 88 pass · admin 41 pass; `pnpm -r typecheck` sạch; `next build` web + admin ok.

## Ghi chú
- Cách xử lý project cũ chưa submit: `/project/[id]` thấy `draft` → `router.replace('/?mau=<slug>')`; trang chủ mở modal mẫu đó rồi xoá param. Modal chỉ tạo project khi bấm "Tạo video" (không sinh draft rác khi chỉ xem mẫu), lỗi giữa chừng thì bấm lại dùng lại project vừa tạo.
- `apps/agent-service/scripts/validate-workspace.ts` chưa kiểm `preview` (ngoài phạm vi); api không bắt buộc file preview tồn tại khi lưu template (giống `cover`), thiếu file → route 404 → web quay về poster.
- Badge thời lượng trên card = `previewDurationSec` (= `video.params.durationSec`, dạng `0:08`), chỉ khi có preview; là ngoại lệ duy nhất cho quy tắc "không hiện số giây" (đã ghi ở contract 13).
- Chưa có chip lọc/tag (schema không có tag; contract 13 chỉ yêu cầu khi > 6 mẫu).
- Phụ thuộc T-909: làm sau khi `apps/web` đã chỉ còn màn khách.
- Chỉ 1 subagent một lúc; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`.
- Ảnh tham khảo ở `temp/other_platform_style/` (6 ảnh; chỉ cần bố cục, không sao chép màu/chữ của họ — nền sáng của họ KHÔNG áp dụng, giữ dark theme).
