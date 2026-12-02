# Kiến trúc hệ thống – Web_MDA_SGUET

## 1. Tech Stack

| Lớp | Công nghệ | Ghi chú |
|---|---|---|
| **Frontend** | React 19, Vite 8, TypeScript, Ant Design 5, TanStack Query 5, React Router 6, Axios, Dayjs | Giao diện responsive (desktop sidebar + mobile bottom nav & card list), nén ảnh phía client trước khi upload. |
| **Backend** | NestJS 11, TypeORM 0.3, PostgreSQL 16, Passport JWT, `bcryptjs`, `class-validator`, `helmet`, `@nestjs/throttler`, `exceljs` | Chạy **1 instance** duy nhất (do SSE dùng RxJS `Subject` trong bộ nhớ và khoá brute-force dùng `Map` trong bộ nhớ). |
| **Database** | PostgreSQL 16 (`pg` driver) | Dùng native SQL cho các phép trừ kho atomic (`UPDATE ... RETURNING`), truy vấn tổng hợp (`LATERAL`, `FILTER`, `AT TIME ZONE`), partial unique indexes và check constraints. |
| **Triển khai** | Docker Compose (`db`, `api`, `web` Nginx) hoặc tách (Vercel/Netlify + Render/Railway) | Nginx proxy `/api/` sang backend và tắt buffering cho `/api/events/` (SSE). |

---

## 2. Cấu trúc thư mục

```text
Web_MDA_SGUET/
├── DESIGN.md                        # Quy chuẩn thiết kế iOS-Native, 5 màu phân tầng, Light/Dark & đổi màu tại /sell
├── README.md                        # Hướng dẫn triển khai & tổng quan
├── docker-compose.yml               # Stack postgres:16-alpine + NestJS API + Nginx SPA
├── docs/                            # Tài liệu kỹ thuật, nghiệp vụ & roadmap
├── backend/
│   ├── scripts/
│   │   ├── local-db.mjs             # Khởi chạy PostgreSQL 16 cục bộ lưu tại backend/.pgdata/
│   │   └── simulate-event.mjs       # Script E2E mô phỏng tuần sự kiện & ngày trực bàn
│   └── src/
│       ├── main.ts                  # Bootstrap: helmet, trust proxy, static /api/files/public, CORS, ValidationPipe (/api)
│       ├── app.module.ts            # Global guards (UserThrottlerGuard, JwtAuthGuard, RolesGuard) + AllExceptionsFilter
│       ├── common/
│       │   ├── auth.ts              # Decorators (@Public, @AdminOnly, @CurrentUser), JwtAuthGuard, RolesGuard
│       │   ├── codes.ts             # Sinh mã MDAxxxxxx / MDQxxxxxx, vnToday() (+07:00), isUniqueViolation()
│       │   ├── events.ts            # EventsService & EventsController (SSE ticket + stream + heartbeat 25s)
│       │   ├── http.ts              # PaginationQueryDto, AllExceptionsFilter, vnDayBound()
│       │   ├── notifications.ts     # NotificationsService & NotificationsController (chuông thông báo)
│       │   ├── storage.ts           # StorageService: magic-bytes check (JPG/PNG/WEBP <= 6MB), public/ & private/
│       │   └── throttle.ts          # UserThrottlerGuard (limit 600 req/phút theo user sub hoặc IP)
│       ├── database/
│       │   ├── data-source.ts       # TypeORM DataSource config (synchronize: false)
│       │   ├── seed.ts              # Seed admin, 4 kho mặc định (GD4, G3, XT, HL), 5 sản phẩm mẫu
│       │   ├── entities/            # enums, user, catalog, inventory, shift, sales, roster
│       │   └── migrations/          # 7 migrations từ InitSchema -> UserProfile
│       └── modules/
│           ├── auth/                # Login (lock 8 lần/10p), JwtStrategy (check tokenVersion), profile, change-password
│           ├── users/               # CRUD nhân sự, tạo hàng loạt (/bulk), suy luận zone từ cohort
│           ├── catalog/             # Warehouses (kho/điểm bán), Products (mặt hàng, danh mục, ảnh)
│           ├── inventory/           # StockLedgerService, tồn kho, nhập hàng, chuyển kho 2 bước, điều chỉnh, sổ cái
│           ├── shifts/              # Mở/nhận ca, vào ca 1 chạm, set thành viên, kết ca, handover, summary
│           ├── orders/              # Bán hàng, xác nhận CK, huỷ đơn, webhook SePay
│           ├── donations/           # Quyên góp tiền mặt/CK, xác nhận, huỷ
│           ├── bills/               # Upload bill (private), xem ảnh bill có auth, cây bill Ngày->Ca->Bill, xuất Excel
│           ├── reports/             # Dashboard, báo cáo theo ngày/ca, xuất Excel 6 sheet
│           ├── schedules/           # Lịch trực (ShiftSchedule), LocationsService (/locations/overview), khung giờ SLOTS
│           ├── roster/              # Đợt báo lịch rảnh, thống kê heatmap, bảng xếp ca nháp/công bố, đổi ca (swap)
│           └── settings/            # Cấu hình 2 quỹ (SALES, DONATION) & quy trình bắt buộc bill
└── frontend/
    └── src/
        ├── main.tsx                 # Ant Design ConfigProvider (LOC_ANTD theo điểm tại /sell, Light mặc định + Dark Mode, Barlow/IBM Plex Sans/JetBrains Mono, viVN)
        ├── App.tsx                  # Routes & RequireAuth (member vs admin)
        ├── styles.css               # 3-layer CSS tokens (--menu-* màu sữa, [data-loc='ocean'|'g3'|'hola'], [data-theme='dark']), POS, mobile card, board-table, bottom-nav
        ├── api/
        │   ├── client.ts            # Axios instance, Bearer tokenStore, auto redirect 401, errorMessage()
        │   └── types.ts             # TypeScript interfaces đồng bộ với backend
        ├── hooks/
        │   ├── auth.tsx             # AuthProvider & useAuth()
        │   ├── live.ts              # useLiveEvents() – SSE tự reconnect & invalidate TanStack Query
        │   ├── queries.ts           # Shared React Query hooks (warehouses, products, stocks, shifts, roster...)
        │   └── theme.tsx            # ThemeProvider, useTheme() (Light mặc định/Dark), useSyncLocTheme() riêng cho /sell
        ├── utils/
        │   ├── files.ts             # compressImage() (max 1600px JPEG 75%), uploadImage(), useAuthedImage(), downloadFile()
        │   └── format.ts            # money(), dateTime(), time(), vnToday(), vnNowHm(), locDisplayCode() (HL→HOLA), locDisplayName(), locThemeOf(), status maps, initials()
        ├── components/              # AppLayout (sider màu sữa & bottom-nav), Snowflake, PaymentModal, MyShiftsBell, LocationBlocks, ResponsiveTable, ReceiptsTab...
        └── pages/
            ├── ...                  # LoginPage, SellPage, OrdersPage, ShiftsPage, ShiftDetailPage, InventoryPage, DonationsPage, MyShiftsPage, AvailabilityPage, ProfilePage
            └── admin/               # DashboardPage, RosterPage, ReportsPage, BillsPage, ProductsPage, WarehousesPage, UsersPage, SettingsPage
```

---

## 3. Lược đồ Cơ sở dữ liệu (PostgreSQL)

### Bảng & Quan hệ cốt lõi

| Nhóm | Bảng | Vai trò chính & Ràng buộc đặc biệt |
|---|---|---|
| **Nhân sự & Thông báo** | `users` | `username` (unique), `role` (`ADMIN`/`MEMBER`), `cohort` (`S13`, `S14`...), `zone` (`CITY`/`HOA_LAC`/null), `token_version` (vô hiệu hóa JWT khi đổi mật khẩu/khóa), `is_active`. |
| | `notifications` | Lưu thông báo trong app theo `user_id`, `type`, `title`, `body`, `link`, `read_at`. Partial index cho `read_at IS NULL`. |
| **Danh mục & Kho** | `warehouses` | `code` (unique), `is_sales_point` (chỉ điểm bán mới mở ca được), `zone` (`CITY`/`HOA_LAC`), `is_active`. |
| | `products` | `sku` (unique), `category` (indexed), `price`, `cost_price`, `low_stock_threshold`, `image_url`, `sort_order`. Check: `price >= 0 AND cost_price >= 0`. |
| | `stocks` | Khoá chính `(warehouse_id, product_id)`, `quantity`. Check: **`chk_stock_non_negative` (`quantity >= 0`)**. |
| | `stock_movements` | Sổ cái bất biến mọi biến động (`RECEIPT`, `TRANSFER_OUT`, `TRANSFER_IN`, `TRANSFER_CANCEL`, `SALE`, `SALE_CANCEL`, `ADJUSTMENT`), lưu `quantity` (+/-), `balance_after`, `reference_type/id`. |
| | `stock_receipts`, `stock_receipt_items` | Phiếu nhập hàng, `supplier`, `total_cost`, `unit_cost`. Check: `quantity > 0`. |
| | `stock_transfers`, `stock_transfer_items` | Phiếu chuyển kho 2 bước (`IN_TRANSIT` -> `RECEIVED` / `CANCELLED`), lưu `received_quantity` để ghi hao hụt. Check: `from_warehouse_id <> to_warehouse_id`, `quantity > 0`. |
| **Ca trực & Xếp lịch** | `availability_rounds` | Đợt báo lịch rảnh: `dates` (`date[]`, 1–31 ngày), `deadline`, `zone`, `status` (`OPEN`/`CLOSED`), `published_at`. |
| | `availability_entries` | Khoá chính `(round_id, user_id, date, slot)` – mỗi ô rảnh 1 dòng. |
| | `availability_submissions` | Ghi nhận ai đã nộp form lịch rảnh (kể cả chọn 0 ca) + `note`. |
| | `shift_schedules`, `shift_schedule_members` | Bảng chia bàn (`date`, `warehouse_id`, `start_time` unique), `slot`, `kind` (`SHIFT`/`SUPPORT`), `published_at` (`NULL` = nháp), `round_id`, `lead_id`. Check: `end_time > start_time`. |
| | `shift_swap_requests` | Yêu cầu đổi ca (`PENDING`, `ACCEPTED`, `DECLINED`, `CANCELLED`). Partial unique index `uq_swap_pending` trên `(schedule_id, from_user_id)` khi `PENDING`; check `to_user_id <> from_user_id`. |
| | `shifts`, `shift_members` | Ca trực thực tế, có thể gắn `schedule_id` (unique). Partial unique index **`uq_shift_open_per_warehouse`** đảm bảo tối đa 1 ca `OPEN`/điểm bán. Lưu `opening_cash`, `closing_cash_expected`, `closing_cash_counted`, `closing_transfer_counted`. |
| | `shift_stock_checks` | Kiểm đếm hàng `OPENING`/`CLOSING` theo `(shift_id, phase, product_id)` (unique). Chỉ ghi nhận lệch, không tự sửa `stocks`. |
| **Bán hàng & Quỹ** | `orders`, `order_items` | `code` (`MDA...` unique), `client_request_id` (`uuid` unique chống trùng), `payment_method` (`CASH`/`TRANSFER`), `status` (`PENDING_PAYMENT`/`PAID`/`CANCELLED`), snapshot `unit_price` & `unit_cost`. |
| | `donations` | `code` (`MDQ...` unique), `client_request_id` (`uuid` unique), `amount`, `payment_method`, `status` (`PENDING_PAYMENT`/`CONFIRMED`/`CANCELLED`). |
| | `payment_bills` | Tối đa 1 bill trên mỗi `order_id` hoặc `donation_id` (partial unique index). Lưu `file_key` trong thư mục `private/`. |
| | `payment_transactions` | Nhật ký webhook SePay, unique `(provider, external_id)` chống xử lý trùng. |
| | `settings` | Key-value JSON: `fund.SALES`, `fund.DONATION`, `general`. |

### Lịch sử Migrations
1. `1795792748095-InitSchema` – Tạo toàn bộ bảng nền tảng.
2. `1795792748096-Constraints` – Check constraints (`quantity >= 0`, `price >= 0`...), partial unique index `uq_shift_open_per_warehouse`, index tìm kiếm tên người mua.
3. `1795793817133-ShiftClosingCashExpected` – Thêm `closing_cash_expected` để chốt số tiền dự kiến khi kết ca.
4. `1795803959870-V2Features` – Thêm `payment_bills`, `products.category`, `orders.client_request_id`, chuyển đổi `donations` sang quy trình mới, đổi `VNU` -> `G3`.
5. `1795855988009-ShiftSchedules` – Thêm `shift_schedules`, `shift_schedule_members`, `shifts.schedule_id`.
6. `1795884462966-Roster` – Thêm `availability_*`, `notifications`, `shift_swap_requests`, `zone` & `cohort`, `published_at`.
7. `1795975695100-UserProfile` – Thêm `users.department` và `users.email`.

---

## 4. Danh sách API chính (`/api`)

Tất cả endpoint đều yêu cầu Bearer JWT qua `JwtAuthGuard` trừ các route đánh dấu `@Public()`. Các endpoint `@AdminOnly()` yêu cầu `role === 'ADMIN'`.

| Nhóm | Method & Path | Quyền | Chức năng |
|---|---|---|---|
| **Health & Events** | `GET /health` | Public | Kiểm tra trạng thái API |
| | `POST /events/ticket` | Đăng nhập | Cấp vé dùng 1 lần (60s) để mở SSE |
| | `GET /events/stream?ticket=` | Public (dùng ticket) | Luồng SSE real-time + ping mỗi 25s |
| **Auth & Profile** | `POST /auth/login` | Public | Đăng nhập (throttle 120/phút/IP + khoá tài khoản 8 lần/10p) |
| | `GET /auth/me` · `GET /auth/profile` | Đăng nhập | Thông tin session & hồ sơ + thống kê cá nhân |
| | `POST /auth/change-password` | Đăng nhập | Đổi mật khẩu & tăng `tokenVersion` |
| **Users** | `GET /users/options` | Đăng nhập | Danh sách user active rút gọn để chọn vào ca |
| | `GET /users` · `POST /users` · `POST /users/bulk` · `PATCH /users/:id` · `POST /users/:id/reset-password` | Admin | Quản lý nhân sự & import từ Google Sheet |
| **Catalog** | `GET /warehouses` · `GET /products` · `GET /products/categories` | Đăng nhập | Danh sách kho, sản phẩm, danh mục |
| | `POST/PATCH /warehouses` · `POST/PATCH /products` · `POST /products/:id/image` | Admin | Tạo/sửa kho, mặt hàng & upload ảnh public |
| **Inventory** | `GET /inventory/stocks` · `movements` · `receipts` · `receipts/summary` · `transfers` | Đăng nhập | Tồn kho ma trận, sổ cái, lịch sử nhập & chuyển |
| | `POST /inventory/transfers` · `/:id/receive` · `/:id/cancel` | Đăng nhập | Chuyển kho 2 bước (huỷ: người tạo hoặc admin) |
| | `POST /inventory/receipts` · `POST /inventory/adjustments` | Admin | Nhập hàng & điều chỉnh kiểm kê |
| **Shifts & Locations** | `GET /locations/overview?date=` | Đăng nhập | Tổng hợp theo điểm bán trong ngày |
| | `GET /shifts` · `/current` · `/handover` · `/:id` | Đăng nhập | Danh sách, ca đang mở, gợi ý bàn giao, chi tiết & đối soát |
| | `POST /shifts` · `POST /shifts/:id/join` | Đăng nhập | Mở/nhận ca (theo lịch với Member) & vào ca 1 chạm |
| | `PUT /shifts/:id/members` · `POST /shifts/:id/close` | Trưởng ca / Admin | Cập nhật thành viên & kết ca |
| **Orders & Webhook** | `GET /orders` · `GET /orders/:id` · `POST /orders` | Đăng nhập | Danh sách, chi tiết (kèm QR & bill), tạo đơn |
| | `POST /orders/:id/confirm-payment` · `POST /orders/:id/cancel` | Đăng nhập (huỷ theo quyền) | Xác nhận tiền CK & huỷ đơn hoàn kho |
| | `POST /payments/sepay/webhook` | Public (API Key) | Tự động khớp mã `MDA...` / `MDQ...` từ SePay |
| **Donations** | `GET /donations` · `/:id` · `POST /donations` · `/:id/confirm` · `/:id/cancel` | Đăng nhập | Quyên góp tiền mặt / chuyển khoản & xác nhận |
| **Bills** | `POST /orders/:id/bill` · `POST /donations/:id/bill` | Trong ca / Người tạo / Admin | Upload ảnh bill (lưu `private/`) |
| | `GET /bills/:id/image` | Đăng nhập | Stream ảnh bill có auth |
| | `GET /bills` · `GET /bills/tree` · `GET /bills/export.xlsx` | Admin | Danh sách, cây Ngày->Ca->Bill & xuất Excel |
| **Schedules & Roster** | `GET /schedules` · `GET /schedules/me` | Đăng nhập | Lịch trực đã công bố |
| | `POST /schedules` · `/defaults` · `PATCH/DELETE /schedules/:id` | Admin | Tạo/sửa/xoá ô lịch trực |
| | `GET /roster/rounds` · `GET/PUT /roster/rounds/:id/me` | Đăng nhập | Xem đợt & khai báo lịch rảnh cá nhân |
| | `POST/PATCH/DELETE /roster/rounds` · `summary` · `export.xlsx` · `remind` · `board` · `publish` | Admin | Quản lý đợt, tổng hợp, xếp ca nháp & công bố |
| | `GET /roster/my-shifts` · `swaps` · `swap-candidates` · `POST /roster/swaps` · `accept/decline/cancel` | Đăng nhập | Xem ca của mình & quy trình đổi ca |
| **Notifications & Settings** | `GET /notifications` · `POST /notifications/read-all` · `/:id/read` | Đăng nhập | Chuông thông báo |
| | `GET /settings` | Đăng nhập | Đọc cấu hình 2 quỹ & quy trình |
| | `PUT /settings/funds/:fund` · `POST /settings/funds/:fund/qr-image` · `PUT /settings/general` | Admin | Cấu hình VietQR / QR tĩnh & bật/tắt bắt buộc bill |
| **Reports** | `GET /reports/dashboard` · `daily` · `shifts` · `export.xlsx` | Admin | Dashboard tổng quan, báo cáo & xuất Excel 6 sheet |

---

## 5. Luồng Real-time (SSE) & Lưu trữ File

### Real-time SSE (`EventsService` & `useLiveEvents`)
- Tránh gửi JWT trên query string của `EventSource`: Client gọi `POST /api/events/ticket` lấy vé ngẫu nhiên dùng 1 lần (TTL 60s), rồi mở `GET /api/events/stream?ticket=...`.
- Các loại sự kiện phát: `stock`, `order`, `donation`, `shift`, `catalog`, `schedule`, `availability`, `notification` (lọc riêng theo `userIds`).
- Khi client mất mạng và kết nối lại (`es.onopen`), frontend tự `qc.invalidateQueries()` toàn bộ để bù sự kiện bị lỡ.

### Lưu trữ & nén ảnh (`StorageService` & `compressImage`)
- **Phía client:** Ảnh chụp từ điện thoại được resize tối đa cạnh dài `1600px` và nén JPEG `75%` (từ 4–8MB xuống ~150–400KB).
- **Phía server:** Kiểm tra magic bytes (chỉ nhận JPG, PNG, WEBP, tối đa 6MB), chặn path traversal, lưu theo tháng:
  - `uploads/public/` -> phục vụ qua static `/api/files/public/...` (ảnh sản phẩm, ảnh QR quỹ).
  - `uploads/private/` -> chỉ đọc qua `GET /api/bills/:id/image` có JWT (`Cache-Control: private`, `X-Content-Type-Options: nosniff`).

---

## 6. Biến môi trường chính

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DATABASE_URL` | — | Chuỗi kết nối PostgreSQL |
| `DATABASE_SSL` | `false` | Bật `true` khi deploy DB cloud yêu cầu SSL |
| `RUN_MIGRATIONS` | `false` | `true` để API tự chạy migration khi khởi động |
| `JWT_SECRET` | — | Khoá ký JWT (production nên >= 32 ký tự) |
| `JWT_EXPIRES_IN` | `12h` | Thời hạn phiên đăng nhập |
| `CORS_ORIGINS` | `http://localhost:5173` | Danh sách origin frontend (phân cách dấu phẩy) |
| `UPLOAD_DIR` | `./uploads` | Thư mục bền vững chứa ảnh |
| `SEPAY_WEBHOOK_KEY` | `""` | API key xác thực webhook SePay (`Apikey <key>`) |
| `HOA_LAC_FROM_COHORT` | `15` | Mốc thế hệ trở đi tự gán khu vực `HOA_LAC` |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` | `admin` / `Admin@123` | Tài khoản admin khởi tạo khi chạy `seed` |
