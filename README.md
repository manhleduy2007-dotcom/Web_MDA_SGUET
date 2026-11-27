# Web_MDA_SGUET – Quản lý bán hàng & kho Mùa Đông Ấm

Hệ thống thay cho Google Sheet trong sự kiện **Mùa Đông Ấm**: nhân sự trực bàn bán hàng, quản lý kho nhiều điểm, đối soát tiền theo ca và ghi nhận quyên góp. Toàn bộ dữ liệu lưu trong PostgreSQL.

| Thành phần | Công nghệ |
|---|---|
| Frontend | React 19 + Vite + TypeScript + Ant Design 5 + TanStack Query |
| Backend | NestJS 11 + TypeORM + PostgreSQL 16, JWT |
| Thanh toán | QR VietQR (điền sẵn số tiền + nội dung), tuỳ chọn tự xác nhận qua webhook SePay |

## Chức năng

**Thành viên (MEMBER)**
- **Bán hàng** (tối ưu cho điện thoại): chạm chọn mặt hàng → nhập tên người mua → chọn *Tiền mặt* (tính tiền thừa) hoặc *Chuyển khoản* (hiện QR đúng số tiền, nội dung = mã đơn). Không bán quá tồn kho, kể cả khi nhiều người bán cùng lúc.
- **Ca trực**: mở ca (nhận bàn giao tiền mặt từ ca trước, chọn thành viên, kiểm đếm hàng thực tế so với hệ thống), kết ca (đếm tiền mặt, đối chiếu với số dự kiến, kiểm đếm hàng cuối ca). Mọi chênh lệch được ghi lại và cảnh báo.
- **Kho**: xem tồn theo từng kho, tạo / nhận phiếu **chuyển kho** (VD: Xuân Thuỷ → Hoà Lạc) có ghi hao hụt, xem lịch sử biến động.
- **Quyên góp**: ghi nhận tiền (tiền mặt/CK) hoặc đồ vật, gắn vào ca để tính tiền bàn giao.
- **Đơn hàng**: tra cứu, mở lại QR, xác nhận đã nhận tiền, huỷ đơn chưa thanh toán (hàng tự hoàn kho).

**Quản trị (ADMIN)**
- Tổng quan: quỹ quyên góp (lãi bán hàng + tiền góp), doanh thu theo ngày / điểm bán, hàng bán chạy, cảnh báo sắp hết hàng.
- Nhập hàng (có giá vốn), điều chỉnh tồn kho (kiểm kê, hư hỏng), huỷ đơn đã thanh toán.
- Quản lý mặt hàng, kho / điểm bán, nhân sự (thêm hàng loạt bằng cách dán từ Google Sheet), cấu hình tài khoản nhận tiền.

### Quy tắc nghiệp vụ chính
- Mỗi điểm bán chỉ có **1 ca đang mở**. Thành viên chỉ bán được khi thuộc ca đang mở ở điểm đó (admin bán được ngoài ca).
- Đơn **tiền mặt** → "Đã thanh toán" ngay. Đơn **chuyển khoản** → "Chờ thanh toán" (đã giữ hàng) cho tới khi xác nhận; huỷ thì hoàn hàng.
- Không kết ca được nếu còn đơn chờ thanh toán.
- Tiền mặt dự kiến = bàn giao đầu ca + bán tiền mặt + quyên góp tiền mặt. Số này được **chốt lúc kết ca**.
- Mọi thay đổi tồn kho đi qua một sổ cái (`stock_movements`) – truy vết được ai làm gì, lúc nào, tồn sau bao nhiêu.

## Chạy local (dev)

Yêu cầu: Node 20+, PostgreSQL 14+.

```bash
# 1. Backend
cd backend
cp .env.example .env          # sửa DATABASE_URL, JWT_SECRET
npm install
npm run migration:run          # tạo bảng
npm run seed                   # admin + kho mặc định + mặt hàng mẫu
npm run start:dev              # http://localhost:3000/api

# 2. Frontend (terminal khác)
cd frontend
npm install
npm run dev                    # http://localhost:5173 (tự proxy /api sang :3000)
```

Đăng nhập lần đầu: `admin` / `Admin@123` (đặt bằng `SEED_ADMIN_PASSWORD`) – **đổi mật khẩu ngay**.

## Triển khai bằng Docker

```bash
cp .env.example .env           # đặt DB_PASSWORD, JWT_SECRET, SEED_ADMIN_PASSWORD
docker compose up -d --build
docker compose exec api node dist/database/seed.js   # chạy 1 lần
# Web: http://<server>:8080
```

API tự chạy migration khi khởi động. Frontend (nginx) phục vụ SPA và chuyển `/api` sang backend.

Có thể deploy tách: backend lên Render/Railway (biến `DATABASE_URL`, `DATABASE_SSL=true` nếu DB yêu cầu SSL, `RUN_MIGRATIONS=true`), frontend lên Vercel/Netlify với `VITE_API_URL=https://api-cua-ban` và thêm domain frontend vào `CORS_ORIGINS`.

## Thanh toán chuyển khoản

1. Admin vào **Cài đặt** → chọn ngân hàng, số tài khoản, tên chủ TK. Màn bán hàng sẽ hiện QR VietQR (quét bằng mọi app ngân hàng / ví hỗ trợ VietQR).
2. **Xác nhận thủ công** (mặc định): nhân sự kiểm tra app ngân hàng / lịch sử giao dịch quỹ rồi bấm *Đã nhận tiền*.
3. **Tự động** (tuỳ chọn): đăng ký [SePay](https://sepay.vn), liên kết tài khoản, tạo webhook:
   - URL: `https://<domain>/api/payments/sepay/webhook`
   - Kiểu xác thực: API Key → đặt cùng giá trị với `SEPAY_WEBHOOK_KEY` của backend.
   Khi tiền về có nội dung chứa mã đơn (VD `MDA7K3P9Q`) và đủ số tiền, đơn tự chuyển *Đã thanh toán*, màn QR tự báo "Đã nhận tiền". Webhook chống xử lý trùng và lưu nhật ký ở bảng `payment_transactions`.

## Cấu trúc

```
backend/src
  common/            auth guard, phân quyền, xử lý lỗi, phân trang
  database/          entities, migrations, data-source, seed
  modules/
    auth  users  catalog (kho, mặt hàng)
    inventory        sổ cái tồn kho, nhập, chuyển, điều chỉnh
    shifts           ca trực, bàn giao, kiểm đếm, đối soát
    orders           bán hàng, QR, xác nhận, huỷ, webhook SePay
    donations  reports  settings
frontend/src
  api/  hooks/  components/  pages/  pages/admin/
```

## API chính

| Method | Endpoint | Quyền |
|---|---|---|
| POST | `/api/auth/login` | public |
| GET | `/api/inventory/stocks?warehouseId=` | member |
| POST | `/api/inventory/transfers` · `/:id/receive` · `/:id/cancel` | member |
| POST | `/api/inventory/receipts` · `/api/inventory/adjustments` | admin |
| GET/POST | `/api/shifts` · `/api/shifts/current` · `/api/shifts/:id/close` | member (kết ca: trưởng ca/admin) |
| POST | `/api/orders` · `/:id/confirm-payment` · `/:id/cancel` | member |
| POST | `/api/donations` | member |
| GET | `/api/reports/dashboard?from=&to=` | admin |
| POST | `/api/payments/sepay/webhook` | API key |
