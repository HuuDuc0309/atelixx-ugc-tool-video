# 13 — UI/UX convention (web)

Áp dụng cho `source/apps/web` (màn khách). Màn khách theo đủ mọi quy tắc; Admin là app riêng `source/apps/admin`, xem mục 6.
Nguồn tham khảo: ảnh trong `temp/other_atelixx_repo/` (màu, font Atelixx) và `temp/other_platform_style/` (bố cục).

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
- Thông số kỹ thuật: độ phân giải, fps, tỉ lệ khung, số giây, chất lượng. Template đã quyết định hết các thông số này.
- Thống kê kiểu dashboard (số dự án, số đang chạy…).

### Quy tắc viết chữ
- Tiếng Việt đời thường, không thuật ngữ (`prompt`, `render`, `generate`, `template` → "mẫu", "tạo video").
- Nhãn ≤ 4 từ. Nút = động từ: "Tạo video", "Tải ảnh", "Tải về", "Làm video mới".
- Gợi ý nhập chỉ đặt trong `placeholder` hoặc `hint` ngắn (≤ 1 dòng), không thêm đoạn mô tả.
- Lỗi: 1 câu dễ hiểu + 1 hành động. Ví dụ: "Chưa tạo được video. **Thử lại**". Không đổ lỗi cho khách.

## 2. Luồng & bố cục màn khách

**Trang chủ `/`**
- Lời chào ngắn + câu hỏi lớn ("Hôm nay tạo video gì?").
- Lưới **card mẫu** dọc 9:16: cover/preview, tối đa 1 tag, tên mẫu. Có badge thời lượng nếu template có video mẫu.
- Không hiện mô tả dài trên card. Không hiện slug hay độ phân giải (đây là lỗi của màn Thư viện Atelixx Studio, không lặp lại).
- Chỉ thêm chip lọc khi có > 6 mẫu.
- Lịch sử video: hàng thumbnail nhỏ bên dưới, không phải bảng.

**Trang project `/project/[id]`**: các bước đánh số, mỗi bước 1 card.
1. **Ảnh**: ô vuông theo `imageSlots` (icon + label ngắn). Ô có ảnh thì hiện ảnh + tick xanh. Ô bắt buộc chưa có ảnh thì viền nét đứt màu primary.
2. **Thông tin**: chỉ các `textFields` của template. Hiện field bắt buộc trước.
3. **Ghi chú** (không bắt buộc): 1 textarea, có bộ đếm ký tự.
- Nút **"Tạo video"** dính đáy màn, gradient primary. Dòng phụ nhỏ ghi số lượt còn lại. Nút disable cho tới khi đủ input bắt buộc.
- **Đang tạo:** chỉ hiện 1 trạng thái gồm animation, "Đang tạo video…" và thời gian ước tính. Không log, không %.
- **Xong:** video to ở giữa, 2 nút "Tải về" + "Làm video mới". Form khoá, ẩn đi hoặc thu gọn.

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
- Layout desktop-first, container ≤ 1200px. Màn project ≤ 640px, căn giữa. Không vỡ layout ở 375px.

## 5. Component dùng lại (đặt ở `components/ui/`)

`Button` (primary gradient / secondary / ghost) · `Card` · `StepCard` (số + tiêu đề) · `ImageSlot` · `Chip` · `TemplateCard` · `VideoPlayer` · `StatusView` (đang tạo / lỗi / xong) · `Toast`.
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
