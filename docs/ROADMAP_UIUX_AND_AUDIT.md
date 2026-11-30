# Kế hoạch tiếp theo: UI/UX & Audit hệ thống

Tài liệu ghi nhận hiện trạng trực tiếp từ mã nguồn để phục vụ 2 mục tiêu sắp tới.

---

## MỤC TIÊU 1 (Ưu tiên sắp tới): Cải thiện UI/UX

**Bài toán:** Giúp tình nguyện viên mới (chỉ đứng bàn 1–2 ca) và ban điều hành nắm bắt ngay mình cần làm gì, thao tác nhanh bằng 1 tay trên điện thoại dưới trời nắng/đông khách, đồng thời nâng tầm thẩm mỹ và tính nhất quán giao diện (giữ bản sắc đỏ Mùa Đông Ấm `#b5203a` theo [DESIGN.md](../DESIGN.md)).

### Hiện trạng đã quan sát trong code cần cải thiện

1. **Điều hướng & Trải nghiệm mở app lần đầu (`AppLayout.tsx`, `App.tsx`, `MyShiftsPage.tsx`):**
   - Thành viên mở web mặc định vào `/sell`, nếu chưa tới ca hoặc chưa mở ca sẽ thấy banner cảnh báo ở trên cùng thay vì một luồng dẫn tự nhiên ("Hôm nay bạn có ca X lúc HH:mm ở GD4 -> Bấm Nhận ca / Vào ca / Báo lịch rảnh").
   - Trên mobile, các tác vụ quan trọng như **Ca trực** (`/shifts`), **Quyên góp** (`/donations`), **Kho hàng** (`/inventory`) đều nằm trong drawer `Thêm`, chưa có lối tắt ngữ cảnh rõ ràng.
   - Trang `/my-shifts` hiện danh sách ca sắp tới nhưng chưa có nút **"Nhận ca"** / **"Vào ca"** trực tiếp trên thẻ ca hôm nay (phải chuyển sang `/shifts` hoặc `/sell`).

2. **Màn hình Bán hàng (`SellPage.tsx`) & Thanh toán (`PaymentModal.tsx`):**
   - Trên POS mobile, luồng thêm món hiện cần chạm vào nút `Thêm vào giỏ` riêng trên mỗi card; có thể cân nhắc thao tác chạm nhanh 1 chạm để thêm + stepper chỉnh ngay trên card khi đã có trong giỏ, đồng thời làm rõ phản hồi giỏ hàng.
   - `PaymentModal.tsx`: QR + số tiền + nội dung CK + 3 bước checklist đều đủ thông tin nhưng bố cục trên màn hình nhỏ (375px) dài, cần tối ưu khoảng cách, độ nổi bật của số tiền/nội dung CK và nút chụp bill / mở quỹ để thao tác nhanh hơn khi khách đang đứng đợi.

3. **Tính nhất quán Design System (`styles.css` & các page):**
   - Một số component đang dùng mã màu cứng thay vì CSS variables trong `DESIGN.md`: ví dụ `#c41d7f` cho số tiền ở `OrdersPage.tsx` và `DonationsPage.tsx`; các mã `#faad14`, `#cf1322`, `#389e0d`, `#d46b08` rải rác ở `ShiftsPage.tsx`, `ShiftDetailPage.tsx`, `InventoryPage.tsx`, `DashboardPage.tsx`, `RosterPage.tsx`, `BillsPage.tsx`.
   - Các trang Admin (`UsersPage.tsx`, `ProductsPage.tsx`, `WarehousesPage.tsx`, `ReportsPage.tsx`) đang dùng `Table` chuẩn của AntD (bị cuộn ngang trên mobile) thay vì `ResponsiveTable` dạng thẻ như bên `OrdersPage` / `InventoryPage`.
   - `StockCheckTable.tsx` (kiểm đếm đầu/cuối ca trong modal) đang dùng bảng 4 cột hẹp, trên điện thoại sẽ dễ bấm nhầm hơn so với danh sách từng món có stepper to.

4. **Hiển thị trực quan & Trợ giúp ngữ cảnh:**
   - Giao diện các trang Admin (`DashboardPage`, `RosterPage`, `BillsPage`, `ReportsPage`) đã đầy đủ số liệu nhưng cần tinh chỉnh visual hierarchy (khoảng cách, typography, thẻ trạng thái, empty state, hướng dẫn ngắn gọn cho từng vai trò) để nhìn hiện đại, sạch và ít cảm giác "bảng tính thô" hơn.
   - Chú thích đồng bộ giờ Việt Nam: hiện một số trang client (`SellPage.tsx`, `ShiftsPage.tsx`, `MyShiftsPage.tsx`) dùng `dayjs()` / `new Date()` theo múi giờ trình duyệt; nên chuẩn hoá helper hiển thị theo `Asia/Ho_Chi_Minh`.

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
