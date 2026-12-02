# Kế hoạch tiếp theo: UI/UX & Audit hệ thống

Tài liệu ghi nhận hiện trạng trực tiếp từ mã nguồn để phục vụ 2 mục tiêu sắp tới.

---

## MỤC TIÊU 1: Cải thiện UI/UX (Đã triển khai trọng tâm trên `ui-improvement`)

**Bài toán:** Giúp tình nguyện viên mới (chỉ đứng bàn 1–2 ca) và ban điều hành nắm bắt ngay mình cần làm gì, thao tác nhanh bằng 1 tay trên điện thoại dưới trời nắng/đông khách, đồng thời nâng tầm thẩm mỹ và tính nhất quán giao diện (theo [DESIGN.md](../DESIGN.md) với Light Mode mặc định + Dark Mode, 5 màu phân tầng ưu tiên & menu màu sữa cố định).

### Các hạng mục đã hoàn thiện trong đợt UI/UX vừa qua

1. **Điều hướng & Chọn điểm bán (`AppLayout.tsx`, `SellPage.tsx`, `LocationBlocks.tsx`):**
   - Nâng cấp chọn vị trí bán hàng thành **nút bấm / segmented pill** hiển thị rõ `GD4`, `G3`, `HOLA`, trạng thái ca, kèm **lưu lựa chọn điểm bán cuối** vào `localStorage` (`mda_sell_warehouse`) và đổi bảng màu riêng trên `/sell` (`G3` Cam dịu / `GD4` Xanh nước biển / `HOLA` Vàng).
   - Cố định **menu màu sữa** (`--menu-bg: #fbf8f1`) trên sidebar desktop, Drawer và `.bottom-nav` mobile; tiêu đề trên cùng mobile hiển thị thẳng tên trang hiện tại; thêm nút **`QUYÊN GÓP →`** ngay trong danh sách sản phẩm tại `/sell`.

2. **Màn hình Bán hàng (`SellPage.tsx`) & Hệ thống Design Tokens (`styles.css`):**
   - Loại bỏ ô tìm kiếm dư thừa trên `/sell` để đưa trọn danh sách mặt hàng lên nếp gấp, thêm nút **`+ THÊM`** 1 chạm và stepper tăng/giảm trực tiếp trên card sản phẩm kèm ảnh sản phẩm.
   - Chuyển toàn bộ màu cứng rải rác (`#c41d7f`, `#faad14`, `#cf1322`, `#b5203a`...) về hệ thống CSS variables 3 tầng (`DESIGN.md`) hỗ trợ cả Light Mode và Dark Mode; chuẩn hoá helper giờ Việt Nam `vnToday()` / `vnNowHm()` trong `utils/format.ts` cho `SellPage.tsx` và `ShiftsPage.tsx`.
   - Áp dụng `ResponsiveTable` dạng thẻ trên các màn vận hành (`OrdersPage`, `DonationsPage`, `ShiftsPage`, `ShiftDetailPage`, `InventoryPage`, `ReceiptsTab`, `RosterPage`).

### Hạng mục UI/UX còn mở (có thể nâng cấp tiếp)
- Thêm nút **"Nhận ca"** / **"Vào ca"** trực tiếp ngay trên thẻ ca hôm nay ở `/my-shifts`.
- Tối ưu bố cục rút gọn theo bước trong `PaymentModal.tsx` và đổi `StockCheckTable.tsx` sang danh sách thẻ stepper thân thiện mobile hơn.
- Chuyển nốt bảng của các trang Admin ít mở trên mobile (`UsersPage.tsx`, `ProductsPage.tsx`, `WarehousesPage.tsx`, `ReportsPage.tsx`) sang `ResponsiveTable`.

---

## MỤC TIÊU 2 (Phụ – sẽ làm sau): Audit hệ thống trước khi phát hành public

Danh sách các điểm rủi ro kỹ thuật, concurrency, logic nghiệp vụ và bảo mật cần kiểm tra kỹ & xử lý trước khi đưa website lên môi trường public:

### A. Lỗi tiềm năng & Concurrency (Dùng đồng thời)
1. **`SchedulesService.pendingFlush` (`backend/src/modules/schedules/schedules.module.ts`):**
   - `private readonly pendingFlush: number[] = []` là state trên singleton service. Nếu nhiều admin thao tác `create`/`update` lịch song song, `this.pendingFlush.splice(0)` có thể lấy nhầm hoặc làm rớt danh sách cần flush thông báo của transaction khác. Cần trả về danh sách `flushIds` trực tiếp từ `ds.transaction(...)` giống `RosterService`.
2. **`InventoryService.createAdjustment` (`backend/src/modules/inventory/inventory.module.ts`):**
   - Khác với `createReceipt`, `createTransfer`, `OrdersService.create`, hàm `createAdjustment` chưa gọi `normalizeLines` để gộp các dòng trùng `productId` (và kiểm tra trường hợp cộng dồn thành `0`).
3. **Đồng bộ múi giờ Client vs Server:**
   - `SellPage.tsx` (`new Date().toLocaleDateString('en-CA')`, `toTimeString()`) và `ShiftsPage.tsx` dùng giờ máy client thay vì ép múi giờ `+07:00` như backend (`vnToday()`), dễ lệch nếu thiết bị đặt sai múi giờ.
4. **Hành vi sau khi kết ca (`ShiftsService.summary` vs `OrdersService.cancel`):**
   - Khi `ADMIN` huỷ 1 đơn `PAID` thuộc ca đã `CLOSED`, `closingCashExpected` giữ nguyên số chốt lúc kết ca, nhưng `summary.cashSales`, `summary.transferSales`, `summary.items` vẫn tính động theo các đơn `PAID` hiện tại. Cần rà soát lại xem báo cáo ca và báo cáo ngày có bị hiểu nhầm số liệu khi xảy ra hoàn tiền sau ca hay không.
5. **Tác vụ đồng thời mở/đóng & single-instance:**
   - `EventsService` (SSE) và `AuthService.fails` lưu trong bộ nhớ tiến trình; cần xác nhận kiến trúc deploy chạy đúng 1 replica hoặc bổ sung note/adapter nếu scale.

### B. Bảo mật & Quyền riêng tư (Khi phát hành website public)
1. **`UserThrottlerGuard` (`backend/src/common/throttle.ts`):**
   - Hiện giải mã payload JWT (`sub`) **không kiểm tra chữ ký** để làm key rate-limit (`u:${payload.sub}`). Kẻ tấn công chưa đăng nhập có thể gửi header `Authorization: Bearer x.<fake_sub>.y` với `sub` giả thay đổi liên tục để né rate-limit theo IP, hoặc gửi `sub: 1` liên tục để kích hoạt 429 cho tài khoản thật của admin/member. Cần verify chữ ký JWT (hoặc chỉ dùng `u:sub` sau khi verify thành công, còn lại fallback về IP).
2. **Kiểm soát truy cập ảnh bill (`GET /api/bills/:id/image`):**
   - Endpoint này hiện cho phép **bất kỳ user đã đăng nhập nào** tải bất kỳ ảnh bill nào bằng cách dò ID tuần tự (`1, 2, 3...`), không kiểm tra bill đó có thuộc ca/đơn user được xem hay user là `ADMIN`. Cần kiểm tra xem nghiệp vụ có cho phép mọi member xem bill các điểm khác không, hay nên giới hạn quyền xem.
3. **Phạm vi dữ liệu PII trả cho `MEMBER`:**
   - Cần rà soát xem `GET /orders` (có `buyerPhone`), `GET /donations` (có `donorPhone`), `GET /users/options`, `GET /shifts` có cần giới hạn trường hoặc phạm vi theo role khi public ra Internet hay không.
4. **Excel Formula Injection (`reports.excel.ts`, `roster.excel.ts`):**
   - Tên người mua, người quyên góp, ghi chú bắt đầu bằng `=`, `+`, `-`, `@` được ghi thẳng vào ô Excel; khi admin mở file xuất ra có nguy cơ kích hoạt công thức ngoài ý muốn. Cần escape/prefix `'` nếu chuỗi bắt đầu bằng ký tự kích hoạt công thức.
5. **Hardening HTTP & Production Config:**
   - Bắt buộc fail-fast khi `JWT_SECRET` yếu/ngắn trong `NODE_ENV=production` (hiện `main.ts` mới chỉ `Logger.warn`).
   - Bổ sung Security Headers trong `frontend/nginx.conf` (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) và xem xét chính sách lưu JWT (`localStorage` vs cookie `HttpOnly`) nếu triển khai public lâu dài.
   - Xác thực webhook SePay (`OrdersController`) khi bật ở môi trường thật + kiểm tra log/giới hạn payload `PaymentTransaction.raw`.
