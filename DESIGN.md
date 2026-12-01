# Hệ thống thiết kế – Mùa Đông Ấm

Tài liệu gốc cho mọi thay đổi giao diện. Được đối chiếu bằng skill **UI UX Pro Max**
(`.claude/skills/ui-ux-pro-max`, MIT). Khi dùng Claude Code trong repo này, skill tự được nạp khi làm việc với UI.

## Định hướng

- **Sản phẩm:** công cụ nội bộ bán hàng + quản lý kho cho sự kiện gây quỹ. Người dùng là sinh viên tình nguyện,
  chủ yếu trên **điện thoại**, đứng bàn ngoài trời, thao tác nhanh khi đông khách.
- **Phong cách:** *Flat Design* + *Accessible & Ethical* (kết quả `--design-system` của skill, chỉ giữ phần phù hợp):
  phẳng, ít bóng đổ, chữ rõ, tương phản cao, vùng bấm lớn.
- **Không lấy từ skill** (đã kiểm tra và loại): bố cục landing page, bảng màu xanh/cam và nền tối, font Playfair Display –
  không hợp công cụ làm việc và làm mất nhận diện màu đỏ của chương trình.

## Màu (biến CSS trong `frontend/src/styles.css`)

| Biến | Giá trị | Dùng cho | Tương phản trên trắng |
| --- | --- | --- | --- |
| `--brand` | `#b5203a` | Nút chính, mục đang chọn, số tiền | chữ trắng trên nền: 6.7:1 |
| `--brand-dark` | `#7a1427` | Menu trái, đầu trang cá nhân | — |
| `--brand-soft` | `#fff1f3` | Nền nhấn nhẹ | — |
| `--ember` | `#1a0806` | Nền tối lấy từ poster (menu, đầu trang) | chữ trắng 19:1 |
| `--glow` | `#f0b44c` | Ánh nến – điểm nhấn trên nền tối | trên `--ember`: 9.9:1 |
| `--text-muted` | `#5f5f66` | Chữ phụ | 6.4:1 |
| `--text-faint` | `#767676` | Chữ phụ nhỏ nhất được phép | 4.5:1 |
| `--ok` / `--warn` / `--danger` | `#237804` / `#8a5300` / `#c41d1d` | Trạng thái (luôn kèm chữ hoặc icon) | ≥ 4.5:1 |

Quy tắc: **không gõ mã màu trực tiếp trong component** – dùng `var(--…)` hoặc token của Ant Design
(`frontend/src/main.tsx`). Không dùng xám nhạt hơn `--text-faint` cho chữ.

## Ảnh poster "Thắp – Mùa Đông Ấm"

Ảnh gốc của chương trình, đặt ở `frontend/public/img/` (WebP nhiều cỡ + JPEG dự phòng):

| File | Dùng ở | Ghi chú |
| --- | --- | --- |
| `poster-640.webp`, `poster-1200.webp`, `poster-1200.jpg` | Màn đăng nhập | Poster trọn vẹn, có `alt`, kích thước khai báo sẵn để trang không nhảy |
| `poster-blur.webp` (3 KB) | Nền đăng nhập, menu trái, ngăn kéo menu | Ảnh nhỏ làm mờ, phủ nâu than 78–95% |
| `candle-720.webp`, `candle-1200.webp` | Khối đầu trang Tổng quan (`.hero-ember`) | Vùng ngọn nến bên phải; chữ bên trái trên lớp phủ ≥ 80% |
| `cover-800.webp`, `cover-1600.webp` | Ảnh bìa Trang cá nhân | Ảnh bìa ngang (banner chương trình), avatar đè lên mép |
| `kids-640.webp`, `kids-1200.webp` | Đầu trang Ca của tôi (`.member-hero`), dải Lịch rảnh (`.kids-banner`), | Phần các em nhỏ của banner. Điện thoại: ảnh trên, chữ dưới (không đè mặt các em); laptop: ảnh phải, chữ trái |

Thanh trên cùng trên điện thoại cũng dùng nền nâu than (`.app-header.dark`).

Quy tắc: ảnh chỉ làm nền ở nơi ít chữ. Màn làm việc (bán hàng, đơn hàng, kho, ca trực) giữ nền sáng để đọc nhanh.
Chữ trên ảnh luôn trắng, trên lớp phủ tối; vàng nến `--glow` chỉ dùng trên nền tối. Thay poster mùa sau: thay ảnh gốc
rồi tạo lại các file trên cùng tên.

## Chữ

- Font **Be Vietnam Pro** (Google Fonts, thiết kế cho tiếng Việt), dự phòng `system-ui`.
- Cỡ chữ 14px trên laptop; **16px trong ô nhập trên điện thoại** (để iOS không tự phóng to – thay cho việc chặn zoom).
- Tên/số quan trọng 600–700; số tiền luôn có dấu chấm ngăn cách hàng nghìn (`money()`).

## Chạm & bố cục

- Nút cao ≥ 38px, nút lớn 46px; vùng chạm chính trên điện thoại ≥ 44px; khoảng cách giữa các nút ≥ 8px.
- Điện thoại: **thanh điều hướng dưới** tối đa 5 mục; bảng chuyển thành **thẻ** (`ResponsiveTable`).
- Thanh cố định (giỏ hàng, nút gửi) không che nội dung: trang có đệm đáy bằng chiều cao thanh.
- Không chặn phóng to trang (`maximum-scale`).

## Trợ năng

- Không dùng emoji/ký tự làm icon – dùng `@ant-design/icons` hoặc SVG (`Snowflake`).
- Trạng thái không chỉ bằng màu: luôn kèm chữ (Khớp / Lệch / Hết hàng) hoặc icon.
- Mọi ô nhập có **nhãn hiện rõ**, placeholder chỉ là ví dụ; ô số có `inputMode="numeric"`.
- Phần tử tự làm có thể bấm (`role="button"`) phải có `tabIndex`, xử lý Enter và viền focus (`--focus-ring`).
- Tôn trọng `prefers-reduced-motion`.

## Dùng skill khi sửa giao diện

```bash
cd .claude/skills/ui-ux-pro-max
python3 scripts/search.py "touch target spacing" --domain ux        # một vấn đề cụ thể
python3 scripts/search.py "form error inline" --domain ux
python3 scripts/search.py "table mobile cards" --stack react         # cách làm trên React
```

Trước khi bàn giao giao diện mới: chạy qua *Pre-Delivery Checklist* trong
`.claude/skills/ui-ux-pro-max/references/pro-rules.md`, thử ở khung 375px và trên laptop.

## Áp dụng taste-skill (leonxlnx/taste-skill, MIT) – chọn lọc

Skill viết cho trang giới thiệu công ty (landing page); web này là công cụ nội bộ, nên **chỉ lấy phần dùng được**:

| Lấy | Cụ thể |
|---|---|
| Lớp hover/nhấn | Nút nhích lên 1px khi rê chuột, nhấn lún 1px + scale .985; thẻ bấm được nhấc 2px. Chỉ với chuột (`hover: hover`), chỉ transform/opacity, 150/120/90ms |
| Hiệu ứng vào một lần | Khung chào "Ca của tôi" và trang đăng nhập: ảnh lắng xuống, tiêu đề → dòng ca → nút, ~1.1s rồi đứng yên. Chỉ chạy lần đầu trong phiên |
| Vùng bấm ≥ 44px | Màn cảm ứng: `controlHeight` 44 (chuột vẫn 38); bộ − n + 44×44 |
| Giảm chuyển động | `prefers-reduced-motion` tắt hết (đã có) |

| Không lấy | Lý do |
|---|---|
| "Mỗi section một màn hình", hero mọi trang, 12–20 ảnh, "moment" khi cuộn | Dành cho trang marketing; trang làm việc cần thông tin dày, thao tác nhanh |
| Hook `Stop` chạy `gate.mjs` | Gate kiểm trang landing tĩnh, sẽ báo lỗi sai trên app React |
| Luật chữ (copy-lint) | Viết cho tiếng Anh |

## Tương phản giữa các khối (v16)

Đo bằng tỉ lệ tương phản WCAG so với nền trắng – để khối vẫn tách rõ trên laptop rẻ, độ sáng cao, hoặc màn hình nghiêng.

| Lớp | Trước | Sau |
|---|---|---|
| Nền trang ↔ khối trắng | `#f6f3f1` 1.10:1 | `--page-bg #e9e2dd` 1.28:1 |
| Viền khối (Card, thẻ) | `#f0e6e6` 1.22:1 | `--border-soft #cfc3bd` 1.72:1 + bóng `--shadow-card` |
| Viền ô nhập / ô chọn | `#d9d9d9` 1.41:1 | `--border-control #958a85` ≥ 3:1 (WCAG 1.4.11) |
| Đầu bảng | trắng | `#f3ece8`, chữ đậm |
| Đầu Card | trắng | `#fbf8f6`, gạch dưới `--border-soft` |
