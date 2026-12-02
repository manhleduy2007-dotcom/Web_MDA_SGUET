# Quy trình & Logic Nghiệp vụ – Web_MDA_SGUET

Tài liệu mô tả chính xác các quy tắc nghiệp vụ đang vận hành trong hệ thống.

---

## 1. Phân quyền, Khu vực & Tài khoản

- **2 vai trò:**
  - `MEMBER`: Nhân sự trực bàn. Chỉ bán được hàng khi thuộc ca đang mở tại điểm bán; chỉ nhận/vào được ca có tên mình trong lịch trực đã công bố; chỉ huỷ được đơn/quyên góp *chờ thanh toán* do chính mình tạo (hoặc trưởng ca đối với đơn trong ca).
  - `ADMIN`: Quản trị & điều hành. Được bán ngoài ca (không gắn ca), mở ca ngoài lịch, huỷ cả đơn/quyên góp đã thanh toán, nhập/điều chỉnh kho, quản lý danh mục, nhân sự, xếp lịch, xem báo cáo và cấu hình quỹ.
- **Khu vực (`Zone`):** `CITY` (nội thành: GD4, G3, Kho Xuân Thuỷ) và `HOA_LAC` (Hoà Lạc — mã DB `HL`, hiển thị chuẩn hoá trên giao diện là **`HOLA`**).
  - Khi tạo nhân sự có `cohort` (ví dụ `S14`, `S15`): từ `S15` trở lên (cấu hình qua `HOA_LAC_FROM_COHORT`) tự động gán `HOA_LAC`, nhỏ hơn gán `CITY`.
  - `user.zone = null` có thể trực mọi nơi.
- **Bảo mật đăng nhập & Thu hồi phiên:**
  - Nhập sai mật khẩu **8 lần liên tiếp** trong cửa sổ 10 phút -> khoá đăng nhập tài khoản đó 10 phút (đếm theo `username`, không theo IP để cả CLB dùng chung Wi-Fi không khoá lẫn nhau).
  - So sánh bcrypt luôn chạy kể cả khi `username` không tồn tại (dùng `DUMMY_HASH`) để chống dò tài khoản theo thời gian phản hồi.
  - Khi đổi mật khẩu, đặt lại mật khẩu, khoá tài khoản (`isActive = false`) hoặc đổi vai trò -> tăng `token_version` để vô hiệu hoá toàn bộ JWT cũ ngay ở request kế tiếp.

---

## 2. Quy trình Lịch trực hằng tuần (Lịch rảnh → Xếp ca → Đổi ca)

Hệ thống chuẩn hoá 1 ngày sự kiện thành **7 khung giờ cố định** (`slots.ts`):
- `SETUP` (`07:00–08:00`, loại `SUPPORT` – không mở ca bán)
- `CA1` (`08:00–10:00`), `CA2` (`10:00–12:00`), `CA3` (`12:00–14:00`), `CA4` (`14:00–16:00`), `CA5` (`16:00–18:00`) (loại `SHIFT` – mở ca bán được)
- `CLEANUP` (`18:00–18:30`, loại `SUPPORT` – không mở ca bán)

### Luồng vận hành:
1. **Mở đợt báo lịch rảnh (Thứ 7):**
   - Admin chọn danh sách ngày (`1..31` ngày), hạn chót (mặc định 23:59 Thứ 7) và phạm vi khu vực (`null` = tất cả, hoặc riêng `CITY`/`HOA_LAC`).
   - Hệ thống gửi thông báo chuông tới các `MEMBER` thuộc phạm vi đó.
2. **Nhân sự tick lịch rảnh:**
   - Chọn các ô `(date, slot)` mình rảnh và ghi chú (VD đến muộn). Có thể gửi kể cả khi không rảnh ca nào (lưu vào `availability_submissions` để phân biệt "đã báo không rảnh" và "chưa báo").
   - Được phép sửa tới trước hạn chót và khi đợt còn `OPEN`. Admin có thể bấm **Nhắc người chưa báo** hoặc **Khoá / Mở lại**.
3. **Xếp ca chia bàn (Chủ nhật):**
   - Admin bấm **Tạo bảng xếp ca** -> hệ thống sinh sẵn các ô `ShiftSchedule` trạng thái **bản nháp** (`published_at = NULL`) cho từng `ngày × điểm bán đúng khu vực × 7 khung giờ`.
   - Khi bấm vào 1 ô để xếp: lọc nhân sự đúng khu vực, hiển thị trạng thái rảnh/không rảnh và số ca đã xếp trong đợt, **chặn cứng trùng giờ** nếu người đó đã nằm trong ca khác giao thời gian trong cùng ngày. Cho phép gắn 1 trưởng ca (`lead_id`, ký hiệu ★).
   - Trong lúc là bản nháp, `MEMBER` chưa thấy lịch. Khi bấm **Công bố lịch**, các ô đã có người chuyển sang `published_at = now()`, đóng đợt báo lịch (`CLOSED`), và gửi thông báo riêng cho từng người kèm danh sách ca của họ.
4. **Đổi ca trực tiếp (không cần Admin duyệt):**
   - Chỉ đổi được khi **chưa đến giờ bắt đầu ca** và **ca chưa được nhận/mở** (`shifts.schedule_id` chưa tồn tại).
   - 2 chế độ: **Nhờ đích danh 1 người** (từ danh sách `swap-candidates` đúng khu vực, không trùng giờ, ưu tiên người đã tick rảnh) hoặc **Nhờ chung** ("Ai rảnh cũng được", chỉ hiện trong mục chờ nhận của những người đủ điều kiện).
   - Người được nhờ bấm **Nhận ca** -> hệ thống kiểm tra lại trùng giờ/khu vực trong transaction khoá dòng, hoán đổi ngay lập tức. Nếu **trưởng ca** đổi ca -> người nhận trở thành **trưởng ca mới**.

---

## 3. Quy trình Ca trực (Mở ca → Bán hàng → Kết ca & Bàn giao)

1. **Quy tắc mở ca / nhận ca:**
   - Mỗi điểm bán (`is_sales_point = true`) chỉ có **tối đa 1 ca `OPEN`** tại một thời điểm (ép buộc cả ở logic và unique index DB).
   - `MEMBER` chỉ được nhận ca theo lịch (`scheduleId`) của **ngày hôm nay (giờ VN)**, thuộc loại `SHIFT` (không phải `SUPPORT`), chưa có ai nhận, và bản thân phải có tên trong lịch (làm trưởng ca hoặc thành viên). Kể cả khi thành viên bấm mở hộ, `lead_id` của ca vẫn là trưởng ca đã xếp trên lịch.
   - Mở ca ngoài lịch (`scheduleId = null`) chỉ `ADMIN` làm được.
   - Khi mở ca: gợi ý `openingCash` bằng `closingCashCounted` của ca đã đóng gần nhất tại điểm đó; ghi nhận kiểm đếm hàng đầu ca (`OPENING` trong `shift_stock_checks`).
2. **Vào ca 1 chạm (`POST /shifts/:id/join`):**
   - Nếu `MEMBER` đến sau hoặc bị thiếu lúc mở ca nhưng có tên trong lịch của ca đang mở -> bấm **Vào ca** 1 chạm để được phép bán hàng. Người không có tên trong lịch bị chặn (phải nhờ trưởng ca/admin thêm qua `PUT /shifts/:id/members`).
3. **Kết ca (`POST /shifts/:id/close`):**
   - Chỉ **trưởng ca** hoặc **admin** được kết ca.
   - **Điều kiện chặn:** Không thể kết ca nếu trong ca vẫn còn đơn hàng hoặc khoản quyên góp ở trạng thái `PENDING_PAYMENT` (phải xác nhận đã nhận tiền hoặc huỷ hết trước).
   - Nhập tiền mặt đếm thực tế (`closingCashCounted`), kiểm đếm hàng cuối ca (`CLOSING`), tuỳ chọn nhập tổng chuyển khoản thấy trên quỹ (`closingTransferCounted`) để đối chiếu.
   - **Công thức chốt tiền mặt dự kiến:**
     $$\text{expectedCash} = \text{openingCash} + \text{cashSales (PAID)} + \text{cashDonations (CONFIRMED)}$$
   - Giá trị này được đóng băng vào `closing_cash_expected` tại thời điểm kết ca. Nếu sau đó `ADMIN` huỷ 1 đơn trong ca đã đóng, hệ thống giữ nguyên `closingCashExpected` để đối soát bàn giao và hiển thị cảnh báo chênh lệch trên màn Chi tiết ca.

---

## 4. Bán hàng (POS), Thanh toán 2 Quỹ & Xác nhận Chuyển khoản

### Trải nghiệm chọn điểm bán & thao tác nhanh (`/sell`)
- **Lưu điểm bán cuối:** Điểm bán người dùng vừa chọn được lưu ngay vào `localStorage` (`mda_sell_warehouse`), nên khi chuyển sang trang khác (`/orders`, `/donations`, `/shifts`...) rồi quay lại `/sell` vẫn giữ nguyên vị trí đã chọn (chỉ tự gợi ý điểm theo ca đang mở/được xếp khi chưa có lựa chọn hợp lệ).
- **Màu sắc theo điểm trực (`/sell`) & Menu cố định:** Đổi điểm bán trên `/sell` tự động chuyển bảng màu màn bán hàng (**G3** Cam dịu, **GD4** Xanh nước biển, **HOLA** Vàng); các trang khác giữ nền Xanh nước biển, và thanh menu (sidebar/Drawer/bottom-nav) giữ cố định **màu sữa** trên mọi điểm.
- **Lối tắt Quyên góp:** Cuối danh sách mặt hàng tại `/sell` luôn có nút **`QUYÊN GÓP →`** dẫn thẳng sang `/donations`.

### Quy tắc tạo đơn & chống trùng / chống bán âm
- **Giá & Giá vốn:** Luôn đọc từ bảng `products` trong DB tại thời điểm tạo đơn (`unit_price`, `unit_cost`), không tin giá từ client.
- **Giữ hàng ngay khi tạo đơn:** Cả đơn `CASH` và `TRANSFER` đều gọi `StockLedgerService.applyMany` trừ kho ngay lúc tạo đơn (`MovementType.SALE`). Nếu huỷ đơn -> hoàn lại kho (`MovementType.SALE_CANCEL`).
- **Chống tạo đơn trùng:** Client sinh UUID `clientRequestId` cho mỗi giỏ hàng/lần thanh toán (giữ nguyên nếu mạng lag bấm lại, chỉ đổi khi giỏ/thông tin đơn thay đổi). Nếu request trùng tới song song hoặc tuần tự -> trả về đúng đơn đã tạo.
- **Bán đồng thời nhiều máy:** Các dòng hàng được gộp và sort theo `productId` trước khi trừ kho bằng `UPDATE stocks SET quantity = quantity + delta WHERE warehouse_id = $1 AND product_id = $2 AND quantity >= $4`, kết hợp constraint `quantity >= 0` -> đảm bảo 0% bán vượt tồn kho.

### Thanh toán 2 quỹ & Checklist "Khớp cả ba mới giao hàng"
- Hệ thống cấu hình riêng 2 quỹ: **`SALES` (Quỹ bán hàng)** và **`DONATION` (Quỹ quyên góp)**.
- Mỗi quỹ hỗ trợ 3 chế độ: `VIETQR` (tự sinh URL VietQR kèm sẵn số tiền và nội dung `MDAxxxxxx` / `MDQxxxxxx`), `STATIC_QR` (ảnh QR tĩnh tải lên như QR góp quỹ MoMo), hoặc `NONE`.
- **Tiền mặt (`CASH`):** Đơn hàng thành `PAID` (quyên góp thành `CONFIRMED`) ngay lập tức.
- **Chuyển khoản (`TRANSFER`):**
  - Đơn hàng ở trạng thái `PENDING_PAYMENT`.
  - Xác nhận thủ công:
    1. Đơn đã ghi vào hệ thống (mã `MDA...` / `MDQ...` dùng làm nội dung CK, bỏ các ký tự dễ nhầm `0/O, 1/I/L`).
    2. Chụp ảnh bill chuyển khoản (`payment_bills`) — bắt buộc nếu `general.requireBillForTransfer = true` (mặc định bật, admin tắt được khi quầy quá đông).
    3. Nhân sự mở link quỹ kiểm tra và tích *"Đã thấy tiền vào quỹ"* (`fundChecked = true`).
  - Xác nhận tự động (tuỳ chọn qua **SePay Webhook**): Khi cấu hình `SEPAY_WEBHOOK_KEY`, webhook nhận giao dịch `transferType === 'in'`, tìm mã `MD[AQ]...` trong nội dung, kiểm tra `amount >= totalAmount` và ghi log idempotent vào `payment_transactions`, tự chuyển trạng thái `PAID`/`CONFIRMED` và bắn SSE cập nhật ngay màn hình đang mở modal QR.

---

## 5. Quản lý Kho & Sổ cái (`StockLedgerService`)

- **Nguyên tắc bất biến:** Không có API hay module nào được sửa trực tiếp `stocks.quantity` ngoài `StockLedgerService.apply()`. Mọi thay đổi đều sinh 1 dòng trong `stock_movements` kèm `balance_after`.
- **Nhập hàng (`RECEIPT`):** Chỉ `ADMIN` thực hiện, hỗ trợ giao diện nhập nhanh theo từng kho/điểm bán, ghi nhận nguồn hàng & giá vốn nhập (`total_cost`).
- **Chuyển kho 2 bước (`TRANSFER`):**
  1. Tạo phiếu (`MEMBER` hoặc `ADMIN`): Trừ kho nguồn ngay (`TRANSFER_OUT`), phiếu ở trạng thái `IN_TRANSIT`.
  2. Nhận hàng tại kho đích: Ghi nhận số lượng thực nhận (`receivedQuantity <= quantity`). Cộng kho đích đúng bằng số thực nhận (`TRANSFER_IN`); nếu nhận thiếu so với gửi, hệ thống tự nối ghi chú hao hụt.
  3. Huỷ phiếu (chỉ khi `IN_TRANSIT`, bởi người tạo hoặc `ADMIN`): Hoàn nguyên số lượng về kho nguồn (`TRANSFER_CANCEL`).
- **Kiểm kê & Điều chỉnh (`ADJUSTMENT`):** Kiểm đếm đầu/cuối ca chỉ ghi nhận chênh lệch vào `shift_stock_checks`. Sau khi xác minh, `ADMIN` lập phiếu điều chỉnh (+/-) có lý do để cập nhật tồn thực tế.

---

## 6. Báo cáo & Xuất Excel

- Mọi gom nhóm theo ngày và giờ đều quy đổi về múi giờ **`Asia/Ho_Chi_Minh` (+07:00)**.
- **Công thức gây quỹ trên Dashboard:**
  $$\text{Tổng tiền gây quỹ} = \text{Lãi gộp bán hàng } \sum (\text{line\_total} - \text{unit\_cost} \times \text{quantity}) + \text{Tổng quyên góp đã xác nhận}$$
- **Xuất Excel báo cáo (`GET /api/reports/export.xlsx`)** tạo workbook 6 sheet:
  1. *Theo ngày* (đơn, tiền mặt, chuyển khoản, doanh thu, lãi, quyên góp)
  2. *SL từng món theo ngày* (bảng pivot mặt hàng × ngày)
  3. *Theo ca* (doanh thu, tiền mặt bàn giao/dự kiến/đếm thực/lệch, lệch CK, thiếu bill)
  4. *Chi tiết đơn* (từng dòng món bán)
  5. *Quyên góp*
  6. *Bill chuyển khoản*
- **Xuất Excel Bill riêng (`GET /api/bills/export.xlsx`):** Tổ chức theo thứ tự Ngày -> Ca -> Bill kèm tóm tắt thiếu bill của từng ca.
