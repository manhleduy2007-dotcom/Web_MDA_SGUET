# Hệ thống thiết kế – Mùa Đông Ấm (Framed Concrete Sheet)

Tài liệu chuẩn cho giao diện **Mùa Đông Ấm**, áp dụng hướng dẫn chống mẫu template từ `design-taste-frontend` (`framed-sheet` + `app-screens.md`) cùng bảng màu cam – xám bê tông – xanh băng.

## 1. Kiến trúc & Phong cách (`Framed Sheet`)

- **Khung L xám `#EBEBEB` · Tờ giấy trắng `#ffffff`:** Sidebar và thanh trên dùng chung nền `#EBEBEB` phẳng, không đường kẻ ngăn cách; các nhóm điều hướng (`Trực bàn` cam `#EF7722`, `Lịch & Ca` xanh băng `#0BA6DF`, `Quản trị` vàng `#FAA533`) dùng dấu nhận diện và vạch chọn riêng để dễ định hướng; vùng thao tác nằm trên tấm giấy trắng `#ffffff` bo góc `14px`, viền mảnh `1px solid #d8d8d8` và **không đổ bóng trên thẻ tĩnh**.
- **Nhận diện thương hiệu:** Biểu tượng **cây thông Noel cách điệu (`#EF7722` / `#FAA533`) kèm các bông tuyết nhỏ (`#0BA6DF`) xung quanh**, nền trong suốt dùng chung cho tab trình duyệt ([favicon.svg](file:///d:/SGUET/Web_MDA_SGUET/frontend/public/favicon.svg)) và logo trong ứng dụng ([Snowflake.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/Snowflake.tsx)).
- **Tiêu đề, lựa chọn & tránh dấu hiệu web AI (`app-screens.md` §14):**
  - Không hộp icon trang trí trên KPI, không dải gradient trang trí, không đổ bóng mờ cho card.
  - Đầu bảng và nhãn mục viết **chữ thường chuẩn câu (sentence-case)** dịu mắt, không tô nền đầu bảng và không kẻ sọc ngựa vằn; tiêu đề `<h1>` trong sheet dùng vạch đôi cam/xanh ở mép trái.
  - Bộ chọn điểm bán (`/sell`), danh mục sản phẩm, phương thức thanh toán (`Chuyển khoản` xanh `#0BA6DF` · `Tiền mặt` cam `#EF7722`) và thẻ chỉ số dùng vạch/viền phân sắc để nhận diện nhanh và tránh thao tác nhầm.
  - Thao tác thường dùng nút than đậm `#171717`; cam `#EF7722` (chữ đậm `#171717`, tương phản `6.26:1`) dành cho **nút chốt đơn / nhận ca trọng tâm** và biểu đồ chính.
  - Thẻ trạng thái dùng nền nhạt + chữ đậm cùng tông (`#fff1e8`/`#8f3800`, `#e6f7fc`/`#065e82`, `#fff5e0`/`#7d4800`), tránh tag đặc chữ trắng.

## 2. Hệ màu (`frontend/src/styles.css`)

| Biến | Giá trị | Vai trò | Tương phản |
| --- | --- | --- | --- |
| `--ground` | `#EBEBEB` | Khung nền ngoài, sidebar, header desktop | — |
| `--surface` | `#ffffff` | Tờ giấy làm việc, thẻ phẳng, bảng | — |
| `--surface-subtle` | `#f5f5f5` | Hover nhẹ, ô trung tính, nền fallback phụ | — |
| `--text` | `#171717` | Chữ chính, nút thao tác chuẩn, chữ trên `#EF7722` / `#FAA533` / `#0BA6DF` | ≥ 6.2:1 trên màu nhấn, 18:1 trên trắng |
| `--text-muted` | `#525252` | Nhãn cột bảng, mô tả phụ | 7.7:1 trên `#fff` |
| `--text-faint` | `#6b6b6b` | Ghi chú nhỏ nhất | 4.5:1 trên `#EBEBEB` |
| `--border-subtle` | `#e4e4e4` | Viền mảnh 1px cho khung & card | — |
| `--border-control` | `#d0d0d0` | Viền ô nhập liệu và nút mặc định | — |
| `--border-rule` | `#eeeeee` | Đường chia dòng 1px trong bảng, ledger, giỏ hàng | — |
| `--brand` | `#EF7722` | CTA trọng tâm (chữ `#171717`), biểu đồ chính, vạch chọn | 6.26:1 với `#171717` |
| `--amber` | `#FAA533` | Nhấn ấm, phụ kiện biểu đồ, cảnh báo ấm | 8.6:1 với `#171717` |
| `--cyan` | `#0BA6DF` | Xanh băng phụ trợ: tiền mặt, trực tuyến, ca hỗ trợ | 6.7:1 với `#171717` |

## 3. Chữ (Typography)

- **Font chính (nội dung, bảng, form, nút — `--font-sans`):** `'Segoe UI', 'Lucida Grande', 'Archivo', system-ui, sans-serif` (`14px`, line-height `1.55`, input mobile `16px`).
- **Font phụ (tiêu đề trang, tên thương hiệu, chỉ số KPI & tiền — `--font-display`):** `'Archivo', 'Segoe UI', 'Lucida Grande', sans-serif` (`<h1>` `24px`, KPI `24–28px` `tabular-nums`, tiêu đề thẻ `15–16px`).
