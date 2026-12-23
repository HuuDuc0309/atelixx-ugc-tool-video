---
id: T-935
title: "Làm đẹp UI web khách (giữ tối giản) + responsive 320-1536"
phase: P2
track: web
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-933]
contracts: [13-ui-ux]
estimate: 6h
started: 2026-12-23
---

## Mục tiêu
- Giữ DNA tối giản (ít chữ, 1 nút chính/màn, không hiện thông tin kỹ thuật). Làm đẹp bằng chi tiết: nhịp spacing/typography, độ tương phản AA, trạng thái hover/focus/active/disabled/loading/empty/error, chuyển động nhỏ (180-260ms, tôn trọng `prefers-reduced-motion`), skeleton, ảnh/preview tỉ lệ ổn định.
- Responsive mobile-first, không cuộn ngang, vùng chạm >= 44px, bottom sheet trên điện thoại, an toàn `safe-area` + `dvh`, không phụ thuộc hover để xem preview.
- Không đổi logic nghiệp vụ, API, route, tên prop, chữ tiếng Việt (test hiện có giữ nguyên).

## Phạm vi
- `source/apps/web/**` (chỉ UI/CSS). Không sửa `contracts/`, api, admin, packages.

## Definition of Done
- [x] Token mới bổ sung nhất quán trong `globals.css` (không đổi bảng token contract 13 §3, không hex mới trong component).
- [x] Các màn: đăng nhập, thư viện mẫu, modal nhập, tiến trình/kết quả, lỗi/rỗng, user menu/credit, rail/thanh dưới.
- [x] Responsive 320/360/390/768/1024/1280/1536 đã tự đối chiếu CSS (checklist dưới).
- [x] a11y: focus ring, nhãn aria nút icon, focus-trap/ESC modal (giữ), reduced-motion, input 16px (chống zoom iOS).
- [x] `pnpm --filter @ugc/web typecheck` sạch; `test` 88/88 pass; `next build` thành công (1 lần).
- [ ] Rà bằng mắt trên máy thật/devtools (chưa chạy trình duyệt trong task này).

## Thay đổi chính theo màn (TRƯỚC → SAU)
- **Đăng nhập**: trước chữ + nút Google (chữ G đỏ trên nền cam, chữ trắng khó đọc) → tên lớn có quầng sáng cam mờ, nút full-width (max 320px), logo G trên nền tròn trắng, chữ nút màu tối đạt AA; lỗi có icon + khung nhẹ; chừa safe-area.
- **Thư viện mẫu (lưới)**: trước card phẳng, skeleton nhấp nháy → card có viền + bóng nhẹ, nhấc 2px + zoom poster 3% khi hover chuột, ảnh fade-in khi tải xong (lỗi ảnh -> nền gradient), badge `▶ 0:08` có lớp mờ dưới để dễ đọc (icon ▶ báo "có video" cho cảm ứng), skeleton shimmer đúng hình lưới (8 ô). Cảm ứng: chạm = mở modal (đã tự phát muted, theo contract), không autoplay trong lưới.
- **Modal nhập**: trước hộp full-màn hình trên mobile, video cố định 30dvh chiếm chỗ form → bottom sheet 94dvh (kéo tay cầm xuống / chạm nền / X / Esc để đóng), cả thân cuộn một khối, nút "Tạo video" dính đáy + chừa home-indicator; từ md: 2 cột, video rộng theo màn (không còn ép form chật ở iPad dọc), mũi tên ← → chỉ từ 1024px.
- **Form**: ô nhập 16px (iOS không zoom), select có mũi tên riêng, ô ảnh tự co (84-104px), nút xoá ảnh vùng chạm 48px, tick xanh góc dưới, ô bắt buộc nền cam rất nhạt; lỗi có icon.
- **Player mẫu (modal)**: trước thanh điều khiển tràn khi khung ~100px → điều khiển theo bề rộng khung (container query): khung hẹp = nút phát lớn giữa + nút tiếng 44px + vạch tiến độ mảnh; khung rộng = thanh đầy đủ, thanh trượt tuỳ biến.
- **Tiến trình/kết quả**: trạng thái đang tạo có vòng sáng nhịp thở + khung card; video đóng khung 9:16 ổn định, cao tối đa ~68dvh, nút "Tải về" và "Làm video mới" cùng bề rộng với video (cột <= 380px); "Làm video mới" vẫn là nút chính duy nhất; lỗi có khung card; nút "Thử lại" dùng `Button` (đủ 44px).
- **Video của tôi**: trước dòng gạch chân → dòng card có viền, hover, mũi tên; mobile chip trạng thái xuống dưới chữ (không bóp tên). Rỗng: icon + câu cũ + nút "Chọn mẫu" (link, thứ yếu).
- **Rail / thanh dưới**: thanh dưới cao 64px + safe-area, nền mờ; credit hiển thị icon + số cùng hàng trên điện thoại; menu người dùng mở sang trái (không tràn màn 320), đóng khi chạm ngoài, Esc trả focus về nút avatar.
- **Toast**: nằm trên thanh dưới (không bị che), nút đóng vùng chạm 44px.
- **Button**: chữ tối trên gradient cam (trắng chỉ 2.3-3.2:1), nhấn `scale(.98)`, disabled bớt bão hoà, loading `aria-busy`.

## Checklist responsive (tự đối chiếu CSS, chưa chạy trình duyệt)
- [x] 320: lưới 2 cột (card ~138px), thanh dưới 4 mục vừa (nhãn "Video của tôi" 12px ≈ 72px/90px), sheet video 180px cao + form cuộn, ô ảnh 3/hàng (85px), menu user rộng `min(14rem, 100vw-2rem)`, không có phần tử cố định rộng.
- [x] 360 / 390: như 320, dư chỗ; tiêu đề trang tự xuống dòng (`text-balance`, clamp 28-32px).
- [x] 768 (md): rail trái 80px, lưới 3 cột, modal 2 cột (video `min(34vw, 380px)` ≈ 261px, form còn ~410px), mũi tên ẩn.
- [x] 1024 (lg): lưới 4 cột, mũi tên chuyển mẫu hiện.
- [x] 1280 (xl) / 1536 (2xl): lưới 5 cột, khoảng cách cột 20px, container tối đa 1200px.
- [x] Không cuộn ngang: `body { overflow-x: clip }` + `min-w-0`/`truncate`/`break-words` ở chữ dài; ảnh/video `max-width: 100%`.
- [x] Vùng chạm >= 44px: nút, nav, avatar, X modal, nút tiếng/phát (container hẹp), xoá ảnh (pseudo 48px), đóng toast (pseudo 44px); thanh điều khiển rộng `pointer-coarse:` 44px.
- [x] Safe-area: `viewport-fit=cover`, thanh dưới, vùng nội dung, footer nút "Tạo video", trang đăng nhập.
- [x] `100dvh`: sheet 94dvh, khung login/min-h body, video kết quả 68dvh.
- [x] `hover: none`: Tailwind v4 chỉ áp `hover:` khi thiết bị có hover; preview xem bằng chạm = mở modal (tự phát muted) + badge ▶; không phụ thuộc hover.

## Token thiết kế đã thêm/đổi (bổ sung trong `globals.css`, không sửa contracts/)
- Màu (alias, không phải màu mới): `--on-primary` (= `--bg`, chữ trên nút cam, AA), `--primary-ink` (= `--primary-from`, chữ nhỏ cam trên `--primary-soft`, 5.2:1 thay vì 4.3:1).
- Bóng: `--elev-card`/`--shadow-card`, `--elev-pop`/`--shadow-pop`, `--glow-primary`.
- Bo góc: `--radius-sheet: 24px` (bottom sheet).
- Chữ: `--text-page-title` thành `clamp(28px..32px)` (trước 30px cố định, vẫn trong khoảng contract 28-32), tracking -0.015em.
- Layout: `--safe-top`, `--safe-bottom`, `--bar-h` (4rem, thanh dưới).
- Chuyển động: mặc định mọi transition 180ms ease-out mềm; keyframes `fade-in`, `sheet-in`, `pop-in`, `halo`, `shimmer`; class `.skeleton`, `.range`; khối reduced-motion tắt chuyển động (spinner giữ, chậm lại).
- `.field`: 16px, viền hover/focus ring mềm.

## Ghi chú
- Chữ tiếng Việt trên UI không đổi (test dựa vào text/role), chỉ thêm nút "Chọn mẫu" (link) ở màn "Video của tôi" rỗng.
- Chữ nút chính đổi sang màu tối: khác với bản trắng cũ để đạt WCAG AA; nếu Product Lead muốn giữ chữ trắng thì phải đổi màu gradient (cần contract-change).
- Logo Google giữ màu thương hiệu (`#EA4335`, `bg-white`): ngoại lệ có chủ đích, theo guideline thương hiệu.
- Nhãn rail 12px giữ nguyên như cũ (nhãn điều hướng 1-2 từ, thiếu chỗ cho 13px ở rail 80px).
- Không thêm thư viện; không thêm test FE.

## Log
- 2026-12-23: viết lại UI theo các mục trên; typecheck sạch, vitest 88/88, `next build` ok. Chưa rà bằng trình duyệt thật (không chạy docker/dev trong task này).
