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
| `--text-muted` | `#5f5f66` | Chữ phụ | 6.4:1 |
| `--text-faint` | `#767676` | Chữ phụ nhỏ nhất được phép | 4.5:1 |
| `--ok` / `--warn` / `--danger` | `#237804` / `#8a5300` / `#c41d1d` | Trạng thái (luôn kèm chữ hoặc icon) | ≥ 4.5:1 |

Quy tắc: **không gõ mã màu trực tiếp trong component** – dùng `var(--…)` hoặc token của Ant Design
(`frontend/src/main.tsx`). Không dùng xám nhạt hơn `--text-faint` cho chữ.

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
