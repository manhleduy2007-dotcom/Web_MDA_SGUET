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
| `--brand` | `#c42a63` | Hồng khăn len 2026 – nút chính, mục đang chọn, số tiền | chữ trắng trên nền: 5.4:1 |
| `--brand-dark` | `#8f1a47` | Hồng đậm (chữ trên nền hồng nhạt, gradient) | — |
| `--brand-soft` | `#fff0f5` | Nền nhấn nhẹ | — |
| `--ember` | `#14331d` | Xanh rừng thông – nền tối (menu, thanh trên, khối đầu trang) | chữ trắng 13:1 |
| `--glow` | `#ffc1d3` | Hồng phấn – điểm nhấn chỉ trên nền tối | trên `--ember`: 9.1:1 |
| `--leaf` / `--leaf-strong` | `#b8ec8a` / `#3f8f2a` | Xanh ruộng: `--leaf` chỉ trên nền tối, `--leaf-strong` cho điểm nhấn trên nền sáng | 10:1 / — |
| `--page-bg` | `#f1e9e6` | Nền trang kem hồng (bầu trời poster) | khối trắng nổi rõ |
| `--text-muted` | `#5f5f66` | Chữ phụ | 6.4:1 |
| `--text-faint` | `#767676` | Chữ phụ nhỏ nhất được phép | 4.5:1 |
| `--ok` / `--warn` / `--danger` | `#2e7a1f` / `#8a5300` / `#c41d1d` | Trạng thái (luôn kèm chữ hoặc icon) | ≥ 4.5:1 |

Quy tắc: **không gõ mã màu trực tiếp trong component** – dùng `var(--…)` hoặc token của Ant Design
(`frontend/src/main.tsx`). Không dùng xám nhạt hơn `--text-faint` cho chữ.

## Ảnh bộ nhận diện "Mùa Đông Ấm 2026 – Chia sẻ yêu thương"

Tạo từ 2 ảnh gốc (avatar vuông 3000×3000, cover 3000×1111), đặt ở `frontend/public/img/` (WebP nhiều cỡ + JPEG dự phòng).
Tên file có tiền tố `mda26-` để trình duyệt không dùng lại ảnh cũ trong cache.

| File | Dùng ở | Ghi chú |
| --- | --- | --- |
| `mda26-poster-640.webp`, `-1200.webp`, `-1200.jpg` | Màn đăng nhập | Avatar vuông trọn vẹn, viền trắng, nền trang là trời hồng kem → ruộng xanh |
| `mda26-blur.webp` (2 KB) | Nền đăng nhập | Avatar thu nhỏ làm mờ, phủ dải hồng kem → xanh lá |
| `mda26-scene-720.webp`, `-1200.webp` | `.hero-ember` (Tổng quan, Trang cá nhân), `.member-hero` (Ca của tôi), `.kids-banner` (Lịch rảnh) | Phần ruộng bậc thang bên phải của cover, **không có chữ logo**; chữ đặt bên trái trên lớp phủ xanh rừng thông |
| `mda26-cover-800.webp`, `-1600.webp` | Ảnh bìa Trang cá nhân | Cover trọn vẹn 1600×593, avatar đè lên mép |

Menu trái và thanh trên cùng dùng gradient xanh rừng thông (không dùng ảnh) để chữ trắng luôn rõ.

Quy tắc: ảnh chỉ làm nền ở nơi ít chữ. Màn làm việc (bán hàng, đơn hàng, kho, ca trực) giữ nền sáng để đọc nhanh.
Chữ trên ảnh luôn trắng, trên lớp phủ tối; hồng phấn `--glow` chỉ dùng trên nền tối. Đổi bộ nhận diện mùa sau: tạo lại
các file trên từ ảnh gốc mới (đổi tiền tố năm) và chỉnh các biến màu ở `:root` + token trong `frontend/src/main.tsx`.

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
