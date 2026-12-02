# Hệ thống thiết kế – Mùa Đông Ấm (iOS-Native × 5-Color Hierarchy)

Tài liệu chuẩn cho giao diện **Mùa Đông Ấm**, áp dụng hướng dẫn **iOS-Native (`unslop-anything/style/ios-native`)**, **Token Architecture (`design-system`)** 3 tầng (*Primitive → Semantic → Component*), và **Banner/Visual Art Direction (`banner-design`)**. **Mặc định hệ thống chạy ở Light Mode** (có công tắc chuyển Dark Mode).

## 1. Kiến trúc & Phối màu 3 tầng (Đa sắc · Trong suốt · Phân tầng ưu tiên)

- **Light Mode mặc định ([`theme.tsx`](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/hooks/theme.tsx)):** Khởi chạy luôn ở **Light Mode** (`'light'`), giữ nền trắng `#FFFFFF` tinh khiết ở phần thao tác chính và dùng các **lớp phủ xanh nước biển trong suốt (`#33658a` / `#86bbd8`)** thay cho nền cam/vàng nhạt để phân tầng sạch sẽ.
- **Tầng nền phụ xanh nước biển trong suốt (`#86bbd8 @ 16%` · `#33658a @ 8%`):** Khối phụ dưới trang (`.bottom-cream-band`), chân giỏ hàng (`.cart-summary-band`), `.sticky-action`, nút `+ THÊM`, dải ca mở và thanh đáy bán hàng (`.pos-mobile-bar`) dùng sắc xanh biển nhạt trong suốt (tự động chuyển cam/vàng theo vị trí tại `/sell`) kết hợp viền `--sky-border`; còn thanh menu đáy (`.bottom-nav`) cùng sidebar/Drawer giữ cố định **màu sữa `--menu-bg: #fbf8f1`** với pill active **Baltic Blue `#33658a`** (chữ trắng `6.23:1`) trên mọi điểm bán.
- **Thanh trên cùng Mobile & `/sell`:** Header mobile `< 992px` hiển thị trực tiếp **tên trang hiện tại viết hoa** (không icon, ẩn `.page-title` trùng bên dưới); `/sell` bỏ ô tìm kiếm để hiện trọn danh sách mặt hàng ngay trên nếp gấp.
- **Nhận diện thương hiệu:** Biểu tượng **cây thông Noel cách điệu không nền** mang đủ cả 5 màu (tán **Palm Leaf `#758e4f`**, ngôi sao **Honey Bronze `#f6ae2d`**, viền sao & quả châu **Blaze Orange dịu `#dd6d31`**, bông tuyết **Sky Reflection `#86bbd8`**, gốc cây **Baltic Blue `#33658a`**) tại [favicon.svg](file:///d:/SGUET/Web_MDA_SGUET/frontend/public/favicon.svg) và [Snowflake.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/Snowflake.tsx).
- **Chuyển màu chỉ riêng trang `/sell` (`useSyncLocTheme` + `[data-loc]` + `LOC_ANTD`) & lưu vị trí cuối:** Việc đổi bảng màu theo điểm bán chỉ áp dụng trên màn hình bán hàng (`/sell`) và tự trả về Xanh nước biển (`ocean`) khi chuyển sang các trang khác; vị trí bán hàng cuối cùng người dùng chọn được giữ nguyên trong `localStorage` (`mda_sell_warehouse`) để khi quay lại `/sell` không bị đặt lại về `GD4`. Trên danh sách sản phẩm (`/sell`) có sẵn ô bấm nhanh **`QUYÊN GÓP →`** dẫn thẳng sang `/donations`.
- **Menu màu sữa cố định trên mọi vị trí (`--menu-bg: #fbf8f1`):** Cả sidebar desktop (`.app-sider`), Drawer menu và thanh tab đáy mobile (`.bottom-nav`) giữ nền màu sữa ấm `#fbf8f1` (`#131d27` ở Dark Mode) cùng bảng màu mục/pill mặc định không đổi khi chuyển giữa `GD4`, `G3` và `HOLA`.
- **3 bảng màu tại `/sell`:**
  - **GD4 / Mặc định (`[data-loc='ocean']`):** Xanh nước biển chủ đạo (`#33658a` / `#86bbd8`) như hiện tại.
  - **G3 (`[data-loc='g3']`):** Cam dịu chủ đạo (`#dd6d31` / `#b84d18`, nền khung `#fffaf7`, thanh giỏ & đáy trang cam nhạt).
  - **HOLA (`[data-loc='hola']`):** Vàng chủ đạo (`#f6ae2d` / `#855600`, viết tắt `HOLA` cho Hoà Lạc, nền khung `#fffcf2`, thanh giỏ & đáy trang vàng nhạt).

## 2. Bảng 5 màu CSS gốc & Vai trò theo độ ưu tiên

| Token / Tên màu | Mã Hex | Lớp trong suốt & chữ tương phản | Vai trò & Mức độ ưu tiên (WCAG ≥ 4.5:1) |
| :--- | :--- | :--- | :--- |
| `--blaze-orange` | `#dd6d31` | `rgba(221,109,49,0.11)` · chữ `#0f1821` (`5.38:1`) / chữ cam đậm `#b84d18` (`5.11:1` trên trắng) | **Ưu tiên CAO NHẤT (đã giảm bão hoà 72%):** CTA trọng tâm (`THANH TOÁN`, `VÀO CA`, `NHẬN CA`), Tiền mặt, điểm `G3` (`[data-loc='g3']`), cột đỉnh biểu đồ, nhóm `Trực bàn` |
| `--baltic-blue` | `#33658a` | `rgba(51,101,138,0.08–0.14)` · chữ trắng `#ffffff` (`6.23:1`) | **Ưu tiên TRUNG–CAO & Ô nền phụ (`GD4`):** Tiêu đề chính `<h1>`, tiêu đề header/card/bảng, nút hệ thống, nút `+ THÊM`, pill active đáy & `Segmented`, nhóm `Quản trị` |
| `--sky-reflection` | `#86bbd8` | `rgba(134,187,216,0.16–0.22)` · chữ `#0f1821` (`9.45:1`) / chữ trên nhạt `#1f536e` (`8.1:1`) | **Nền phụ chủ đạo (`GD4`) & Điều phối:** Lớp đáy/thanh dưới trong suốt (`.bottom-cream-band`, `.pos-mobile-bar`, `.cart-summary-band`), dải ca mở, nhóm `Lịch & Ca`, `Chuyển khoản`, Quỹ quyên góp |
| `--honey-bronze` | `#f6ae2d` | `rgba(246,174,45,0.16)` · chữ `#181203` (`9.77:1`) / chữ vàng đậm `#855600` (`6.31:1` trên trắng) | **Nhấn nổi & Vị trí `HOLA` (`[data-loc='hola']`):** Vị trí Hoà Lạc (`HOLA`), tag `gold`, cảnh báo nhẹ, hạng #3, hover cột biểu đồ & ngôi sao logo |
| `--palm-leaf` | `#758e4f` | `rgba(117,142,79,0.14)` · chữ `#0b131a` (`5.11:1`) / chữ trên nhạt `#47592d` | **Lãi, Đạt chuẩn & Sinh thái:** Ô Tiền lãi KPI, trạng thái `Đã nhận / Đang mở / Còn hàng`, viền card xếp hạng, tán cây thông |

## 3. Bộ 3 Font chuẩn tiếng Việt phân vai rõ & Uppercase có kiểm soát

- **Display (`--font-display`):** `'Barlow'` (`600; 700; 800`, `subset=vietnamese`) — Viết hoa toàn bộ (`--tracking-caps: 0.03em`, `--leading-caps: 1.24`) cho tiêu đề trang, header mobile, card/modal, tên điểm bán, nút danh mục, tên sản phẩm và nút CTA.
- **UI/Body (`--font-sans`):** `'IBM Plex Sans'` (`400–700`, `subset=vietnamese`) — Đọc mượt ở kích thước nhỏ cho form, menu, chú thích và bảng.
- **Mono (`--font-mono`, `.num`):** `'JetBrains Mono'` (`500–700`, `subset=vietnamese`) — Số liệu, đơn giá, tồn kho, mã ca `#ID` và phần trăm.
