# 13 — UI/UX convention (web)

Áp dụng cho `source/apps/web` (màn khách). Màn khách theo đủ mọi quy tắc; Admin là app riêng `source/apps/admin`, xem mục 6.
Nguồn tham khảo: ảnh trong `temp/other_atelixx_repo/` (màu, font Atelixx) và `temp/other_platform_style/` (chỉ lấy bố cục: rail trái, lưới card, modal video + panel; không lấy nền sáng/màu/chữ của họ).

## 1. Nguyên tắc số 1 — Tối giản, ít chữ

Người dùng là chủ cửa hàng sữa, **không rành công nghệ**. Mỗi màn phải dùng được mà không cần đọc hướng dẫn.

- **Bớt chữ:** chữ nào bỏ đi mà khách vẫn hiểu → bỏ. Không đoạn giải thích, không câu dẫn dắt.
- **Chỉ hiện thứ khách cần để làm bước tiếp theo.** Còn lại ẩn.
- **1 màn = 1 việc, 1 nút chính.** Nút chính to, nổi, luôn nhìn thấy.
- **Ảnh/icon thay chữ** khi có thể (cover template, icon ô ảnh, tick xanh khi xong).
- **Mặc định thông minh:** khách không phải chọn gì nếu admin đã cấu hình được.

### Không bao giờ hiện cho khách
- Tên model video/LLM, provider, master prompt, slug, version template, ID, job id.
- Các bước nội bộ của agent (tool call, log, "đang đọc template…").
- Mã lỗi kỹ thuật, stack trace, JSON.
- Thông số kỹ thuật: độ phân giải, fps, tỉ lệ khung, số giây, chất lượng. Template đã quyết định hết các thông số này. (Ngoại lệ duy nhất: badge thời lượng `0:08` của video mẫu trên card/modal, mục 2.)
- Thống kê kiểu dashboard (số dự án, số đang chạy…).

### Quy tắc viết chữ
- Tiếng Việt đời thường, không thuật ngữ (`prompt`, `render`, `generate`, `template` → "mẫu", "tạo video").
- Nhãn ≤ 4 từ. Nút = động từ: "Tạo video", "Tải ảnh", "Tải về", "Làm video mới".
- Gợi ý nhập chỉ đặt trong `placeholder` hoặc `hint` ngắn (≤ 1 dòng), không thêm đoạn mô tả.
- Lỗi: 1 câu dễ hiểu + 1 hành động. Ví dụ: "Chưa tạo được video. **Thử lại**". Không đổ lỗi cho khách.

## 2. Luồng & bố cục màn khách (v4, T-910)

Bố cục kiểu thư viện mẫu video (tham khảo `temp/other_platform_style/`): chỉ lấy **bố cục**, giữ dark theme + token mục 3.

**Khung chung**
- **Rail dọc bên trái** (desktop, ~80px, cố định): logo nhỏ, "Mẫu" (`/`), "Video của tôi" (`/videos`), dưới đáy là số lượt còn lại (chỉ số + chữ "lượt", ẩn nếu chưa lấy được). Icon + nhãn 1–2 từ, mục đang mở tô màu primary. **Không có header ngang.**
- **Mobile (< 768px)**: rail thành **thanh dưới đáy** cùng các mục; nội dung chừa chỗ phía dưới.

**Trang chủ `/` — lưới mẫu**
- 1 tiêu đề ngắn ("Hôm nay tạo video gì?") + lưới **card dọc 9:16** (2 cột mobile → 3 → 4 → 5 theo bề rộng).
- Mỗi card: poster (`coverUrl`; không có thì nền gradient + icon phim) + **tên mẫu** ngắn bên dưới + badge thời lượng video mẫu dạng `0:08` nếu có `previewUrl` (đây là thông tin thời lượng duy nhất được hiện; không ghi "giây"). Không mô tả, không slug, không độ phân giải, không tag nội bộ.
- **Hover chuột → phát `previewUrl`** (muted, loop, trên poster); rời chuột → dừng và về poster. Chỉ **1 card phát một lúc**; video chỉ tải khi hover (có trễ ~150ms, không preload cả lưới, gỡ `<video>` khi dừng). Thiết bị cảm ứng/bút: không autoplay, tap = mở modal. `prefers-reduced-motion: reduce` → không autoplay khi hover.
- Chip lọc chỉ thêm khi có > 6 mẫu (hiện chưa có tag trong schema nên chưa làm).

**Modal chọn mẫu (click card)** — bố cục 2 cột: trái video mẫu, phải form
- **Trái**: player video mẫu (play/pause, tắt/bật tiếng, thanh tiến độ, thời gian). Không có `previewUrl` → hiện poster (hoặc nền gradient). Mobile: xếp dọc, video thu nhỏ phía trên.
- **Phải** (khác ảnh mẫu: **không** mô tả/ngành/use case): tên mẫu + **chỉ các thứ khách cần nhập do Admin cấu hình**: `imageSlots` (ô vuông, icon + label ngắn; ô bắt buộc chưa có ảnh viền nét đứt primary; có ảnh thì tick xanh), `textFields` (bắt buộc trước; ô `type: 'select'` hiện `<select>` đơn giản, dòng đầu "Chọn…" hoặc `placeholder`, chỉ hiện `label` của option), ghi chú tuỳ chọn có bộ đếm ký tự. **Ảnh cố định của template không bao giờ hiện cho khách.**
- Nút chính **"Tạo video"** dính đáy panel, gradient primary, **disable** tới khi đủ input bắt buộc (cùng luật `validateSubmission` với api); dòng "Còn thiếu: …" ngắn ngay trên nút.
- Đóng bằng nút X, phím **Esc** hoặc bấm nền tối; mũi tên **← →** (nút bên cạnh + phím) chuyển mẫu trước/sau. Đang gửi thì không đóng được.
- Bấm "Tạo video" → tạo project (chỉ lúc này, không tạo project khi mới mở modal) → upload ảnh + submit → chuyển sang `/project/[id]`. Lỗi: 1 câu tiếng Việt ngay trên nút + bấm lại để thử (dùng lại project vừa tạo, không tạo trùng).

**Trang `/videos` — Video của tôi**: danh sách thumbnail nhỏ (không phải bảng), tên + ngày + trạng thái thân thiện, "Xem thêm" khi còn trang. Không hiện project `draft`.

**Trang project `/project/[id]`**: **chỉ còn trạng thái/kết quả**, nằm trong khung có rail (không còn form nhập).
- **Đang tạo:** chỉ hiện 1 trạng thái gồm animation, "Đang tạo video…" và thời gian ước tính. Không log, không %.
- **Xong:** video to ở giữa, 2 nút "Tải về" + "Làm video mới".
- **Lỗi:** 1 câu + "Làm video mới".
- Project cũ còn `draft` (chưa submit): chuyển thẳng về `/?mau=<slug>` → trang chủ tự mở modal của mẫu đó (không mất gì vì draft chưa có ảnh/nội dung).

### Đăng nhập (v12, T-933)
- Màn khách cần đăng nhập Google. Trang **`/login`** (không có rail): tên "VideoGrow" + **1 nút** "Đăng nhập bằng Google". Không form, không mô tả. Lỗi (`?error=`) chỉ hiện **1 câu tiếng Việt chung** ("Không đăng nhập được, vui lòng thử lại."), không mã lỗi.
- Chưa đăng nhập vào trang khác → tự chuyển `/login?returnTo=<trang đang xem>`; sau khi đăng nhập quay lại đúng trang. Đang kiểm tra phiên: 1 spinner; không kết nối được: 1 câu + nút "Thử lại".
- Rail dưới cùng: ảnh/chữ cái đầu của người dùng (bấm mở menu nhỏ: tên + **"Đăng xuất"**) và số lượt còn lại của **chính họ**. Không hiện email, ID.
- Admin: `/login` tương tự ("Quản trị Video Grow" + 1 nút); Google account không thuộc `ADMIN_EMAILS` → "Tài khoản này không có quyền vào trang quản trị." + nút "Đăng xuất"; header admin có tên + "Đăng xuất".

## 3. Màu (dark theme, theo Atelixx)

Khai báo bằng CSS variables trong `globals.css` và map vào Tailwind. **Không hard-code hex trong component.**

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--bg` | `#0f1015` | nền trang |
| `--surface` | `#171922` | card, input, ô ảnh |
| `--surface-2` | `#1f222c` | hover, input trong card |
| `--border` | `#272a37` | viền card/input |
| `--text` | `#f5f5f7` | chữ chính |
| `--text-muted` | `#9a9ca6` | chữ phụ, placeholder |
| `--primary` | `#ff711d` | màu nhấn, chip đang chọn, viền ô thiếu ảnh |
| `--primary-from` → `--primary-to` | `#ff8f29` → `#ff572e` | gradient nút chính |
| `--primary-soft` | `#50301f` | nền số bước, nền chip phụ |
| `--success` | `#3ddc97` | tick đã xong |
| `--danger` | `#ff5a5f` | lỗi |

- Chỉ 1 màu nhấn (cam). Không thêm màu thứ hai cạnh tranh.
- Gradient chỉ dùng cho nút chính và có thể cho 1 dải nền header. Không dùng gradient tràn lan.

## 4. Typography & kích thước

- Font **Be Vietnam Pro** (`next/font/google`, subset `vietnamese`). Weight: 400 / 500 / 700 / 800.
- Tiêu đề trang 28–32px, weight 800. Tiêu đề card 18px, weight 700. Body **≥ 15px**. Chữ phụ ≥ 13px.
- Bo góc: card 16px · ô ảnh/input 12px · nút và chip dạng pill (`rounded-full`).
- Vùng bấm ≥ 44px. Khoảng cách theo bội số 4 (Tailwind mặc định).
- Icon: `lucide-react`, nét 1.75–2, size 20–24.
- Layout desktop-first, container ≤ 1200px (cạnh rail trái 80px). Màn project ≤ 640px, căn giữa. Modal ≤ 960px. Không vỡ layout ở 375px.

## 5. Component dùng lại (đặt ở `components/ui/`)

`Button` (primary gradient / secondary / ghost) · `Card` · `StepCard` · `ImageSlot` · `Chip` · `TemplateCard` (poster + hover-preview) · `PreviewPlayer` (player video mẫu trong modal) · `VideoPlayer` (video kết quả) · `StatusView` (đang tạo / lỗi / xong) · `Toast`. Khung: `AppRail` (rail trái / thanh dưới) và `TemplateModal`.
Màn mới phải dùng các component này, không tự style lại.

## 6. Admin (`source/apps/admin`, service riêng — T-909)

- Admin là app Next riêng (port/URL riêng, mặc định `http://localhost:3001`; trang `/`, `/templates`, `/agent`, `/files`, `/generations`, `/credit`). Màn khách **không** có link sang admin và ngược lại.
- Cho phép hiện thông tin kỹ thuật (model, prompt, log, chi phí), vì đây là chỗ anh Thiện làm việc.
- Dùng cùng token màu/font (admin có bản sao `globals.css` + `components/ui` riêng; đổi token thì sửa cả 2 app). Thông tin dày hơn màn khách nhưng vẫn gọn: bảng + panel chi tiết, ẩn bớt vào drawer hoặc tab, không nhồi mọi thứ lên 1 màn.
- Thông tin kỹ thuật của admin **không được lọt ra màn khách**.

## 7. Checklist trước khi chuyển `review` (task web)

- [ ] Bỏ thử từng dòng chữ trên màn: còn dòng nào bỏ được mà vẫn hiểu không?
- [ ] Không còn thông tin nào trong danh sách "Không bao giờ hiện cho khách".
- [ ] Mỗi màn chỉ có 1 nút chính.
- [ ] Màu/radius lấy từ token, không có hex lạ.
- [ ] Người không rành máy tính làm hết luồng mà không phải hỏi.
