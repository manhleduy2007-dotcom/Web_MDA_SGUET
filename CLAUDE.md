# Web_MDA_SGUET — Tài liệu bàn giao cho AI (cập nhật 14/12/2026, code bản v85)

> Đọc file này trước khi sửa bất cứ thứ gì. **Web đang chạy thật trong sự kiện**: dữ liệu bán hàng, tồn kho và tiền là thật.
> `README.md` và `DESIGN.md` trong repo đã **cũ một phần** (ví dụ quy tắc "chỉ người trong ca đang mở mới bán được" không còn đúng). Khi hai tài liệu khác nhau, tin file này và code.

## 0. Quy tắc làm việc với chủ web (bắt buộc)

- Chủ web là người Việt, **không rành kỹ thuật**. Trả lời bằng tiếng Việt, câu ngắn, dễ hiểu.
- **Không tự sửa dữ liệu production.** Câu lệnh nào ghi vào DB thật (UPDATE/DELETE/ALTER…) đều phải nói rõ làm gì, ảnh hưởng gì, rồi **chờ chủ web đồng ý**. Xoá dữ liệu thì hỏi lại từng nhóm.
- Đọc DB để điều tra thì thoải mái (SELECT).
- AI thường **chỉ có quyền đọc GitHub**. Muốn sửa code thì gửi file `.patch` (`git diff` dựa trên `origin/main` mới nhất). Trước khi gửi, kiểm tra patch ráp được trên `origin/main` sạch (`git worktree add /tmp/x origin/main && git apply`). Chủ web áp patch trên Mac bằng:
  ```bash
  git apply ~/Downloads/<ten>.patch && git add -A && git commit -m "vXX: ..." && git push
  ```
  Đặt tên commit theo số phiên bản tăng dần (bản kế tiếp: **v90**). Push lên `main` là Vercel tự build và deploy.
- Trước khi gửi patch: chạy `npx tsc --noEmit` (backend), `npx tsc -b && npm run build` (frontend), và nên chạy thử trên bản sao local (mục 7).
- Không bao giờ in hay xin secret. Secret nằm trong Vercel env.

## 1. Web dùng để làm gì

Web bán hàng gây quỹ **"Mùa Đông Ấm"** của CLB SGUET: nhân sự trực bàn bán đồ ăn hay quà (Crinkle, Su kem, Bỏng ngô, Teago, Lego giáng sinh, Cây thông Noel, Donut, Custard), ghi quyên góp, xếp lịch trực, kiểm hàng theo ca.

- Điểm bán (bảng `warehouses`): **GD4** (id 1, khu CITY), **G3** (id 2, CITY), **HL** (id 3, HOA_LAC).
- Tuần 14–19/12: GD4 và G3 cùng bán. Tuần 21–26/12: nội thành chỉ bán **G3** (chủ web hay gọi nhầm là "E3", giữ nguyên tên G3), có thể thêm Hoà Lạc. GD4 chưa khoá (ai khu CITY vẫn bán được ở GD4 dù không có ca) – việc khoá GD4 để tính sau.
- Khoảng 53 tài khoản. Vai trò `ADMIN` / `MEMBER`. Mỗi user có `zone` CITY hoặc HOA_LAC và chỉ bán, ghi hàng được ở điểm cùng khu.

## 2. Hạ tầng

| Thứ | Giá trị |
|---|---|
| GitHub | `manhleduy2007-dotcom/Web_MDA_SGUET`, nhánh `main` |
| Vercel team | `tungtungsahur` (id `team_1Qr3jJ5YzAY1ZdCq6jlmnAIk`) |
| Frontend | project `web-mda-sguet-frontend` (`prj_AiDswpWsdco4PgWxqjK06f5rALK5`), tên miền người dùng mở: **mda-sguet.vercel.app** |
| Backend | project `backend-web-mda-sguet` (`prj_77kFpRKUUSShrrPznwIVH35LYiYw`), tên miền **web-mda-sguet.vercel.app**, API ở `/api`, region `sin1` |
| Định tuyến | `frontend/vercel.json` rewrite `/api/*` sang backend, còn lại về `index.html` (SPA) |
| DB | Supabase project `auhhaqqjkzermnnxsevj` (Postgres 17, ap-southeast-1). Backend kết nối bằng user `postgres` (bypass RLS). **RLS bật trên mọi bảng public**, không có policy, nên client Supabase trực tiếp không đọc được. Cố ý như vậy. |
| Ảnh bill/hướng dẫn | Supabase Storage (`SUPABASE_BUCKET`) khi chạy trên Vercel; `UPLOAD_DIR` khi chạy local |

Biến môi trường backend (chỉ tên): `DATABASE_URL, DATABASE_SSL, JWT_SECRET, CORS_ORIGINS, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET, GPMPAY_WEBHOOK_SECRET, BANK_ACCOUNT_NO, RUN_MIGRATIONS, LIVE_MODE, DISABLE_INTERNAL_CRON, HOA_LAC_FROM_COHORT, *_CACHE_MS, DB_POOL_MAX…`. Frontend: `VITE_API_URL, VITE_LIVE_MODE, VITE_POLL_MS`.

**Job tự chạy trong DB (pg_cron):**
- `mda-auto-close`: chạy mỗi phút, gọi `auto_close_shifts(15)` để tự đóng ca quá giờ 15 phút.
- `mda-cron-log-purge`: dọn log cron.
- `mda-live-prune`: dọn bảng phiên bản realtime (live_versions, trigger `live_bump_row`).
- Job cũ `mda-purge-pending` (tự huỷ đơn chờ quá 15 phút) **đã bị bỏ** (migration DropPurgeStalePending). Đơn chuyển khoản chờ **không** tự huỷ nữa.

Trên Vercel không có timer nội bộ (`duty.ts` bỏ setInterval khi `VERCEL`), nên mọi việc theo giờ đều do pg_cron làm.

## 3. Cấu trúc code

```
backend/  NestJS 11 + TypeORM
  src/database/entities, migrations (23 migration, mới nhất 1798100000000-SettingsTextValue), seed.ts
  src/modules/
    auth        JWT login, tự đăng ký (pending, admin duyệt)
    users       tài khoản, zone.ts (khu)
    catalog     mặt hàng (soft delete), danh mục
    orders      bán hàng, xác nhận chuyển khoản, webhook ngân hàng (orders.service.ts là file lớn nhất)
    bills       ảnh bill chuyển khoản
    donations   quyên góp
    inventory   stock-ledger.service.ts (sổ cái tồn), daily-sheet.ts (Đầu ngày, Thống kê hàng hoá),
                day-check.ts (trang Kiểm hàng: đầu ca / fill / cuối ca)
    schedules   ca trong lịch (shift_schedules), slots.ts (Setup 7–8, Ca1 8–10 … Ca5 16–18, Thu dọn 18–18:30)
    roster      vòng đăng ký lịch rảnh, xếp lịch, Công bố
    shifts      shift-access.ts (sellingTarget: đơn thuộc ca nào), duty.ts (Vào ca, tự mở/đóng ca),
                shift-window.ts (giờ mở của ca đầu ngày, xem mục 4)
    settings    cài đặt chung, 2 quỹ, guide.ts (nội dung trang Hướng dẫn)
    reports     báo cáo, xuất Excel
frontend/ React 19 + Vite + Ant Design 5 + TanStack Query
  src/pages/  SellPage (/sell), StockCheckPage (/stock-check = Kiểm hàng), OrdersPage, DonationsPage,
              MyShiftsPage, AvailabilityPage (đăng ký lịch rảnh), GuidePage (/huong-dan), ShiftsPage…
  src/pages/admin/  Dashboard, Products, StockSheet, Roster (xếp lịch), Users, Bank, Settings, AdminOrders
  src/components/   PaymentModal (thanh toán), RosterSheet (bảng lịch trực), GuideEditor…
  src/styles.css    một file CSS lớn cho toàn app
```

Realtime: SSE, thêm poll `VITE_POLL_MS` dự phòng.

## 4. Quy trình nghiệp vụ hiện tại (quan trọng nhất)

### 4.1 Lịch trực
- Admin tạo các ô ca theo ngày và điểm (`shift_schedules`, kind `SHIFT` hoặc `SUPPORT` cho Setup/Thu dọn), xếp người (`shift_schedule_members`, `lead_id` = trưởng ca/TC).
- Nút **Công bố** chỉ đặt `published_at` cho những ô **đang có người**. Ô đã công khai rồi bị gỡ hết người thì **vẫn công khai** (không tự gỡ). Hôm 14/12 từng có một ô trống như vậy (G3 Ca 4) hiện ra ở Kiểm hàng; đã chuyển về chưa công khai theo yêu cầu.
- Chỉ ô **đã công khai** mới hiện ở Lịch trực, Kiểm hàng và tính ca bán hàng.

### 4.2 Bán hàng và ca
- **Ai cùng khu cũng bán được** ở điểm đó, không cần có tên trong ca hay bấm "Vào ca". Đơn được gán vào ca theo **giờ bán** (`sellingTarget`): ca SHIFT đã công khai gần nhất của điểm trong hôm nay.
- **Ca đầu tiên trong ngày mở từ giờ bắt đầu Setup** (v83, `shift-window.ts`). Ví dụ GD4 Setup 7:00 thì từ 7:00 đã bán được, đơn tính vào **Ca 1**, ghi Đầu ca/Fill được và "Vào ca" được. Điểm không có Setup thì ca đầu mở sớm 60 phút. Các ca sau mở đúng giờ ca. Trang Kiểm hàng hiện "(bán từ 07:00)".
- "Vào ca" (`duty.ts`) chỉ dành cho người có tên trong ca, chỉ để ghi công. Chủ web nói **không cần ghi công**, người trực thay cứ bán.
- Hằng số: `EARLY_MIN=10` (vào ca sớm 10 phút), `GRACE_MIN=15` (tự đóng ca sau giờ kết thúc 15 phút).
- Tồn kho trừ bằng `UPDATE … WHERE quantity >= n` (không âm, chống bán trùng). Mỗi đơn có `clientRequestId` chống tạo trùng.
- Nhân sự **không bán được nếu trên bàn không đủ hàng** (lỗi `TABLE_SHORT` 409, hiện TableShortModal). Admin thì bán được.

### 4.3 Kiểm hàng (trang /stock-check, `day-check.ts`)
- **① Đầu ngày**: số hàng mang tới điểm hôm nay. Lưu = **ghi đè** (tạo phiếu nhập RECEIPT phần chênh lệch, ghi chú "Nhập/Sửa hàng ngày"). Sửa về 0 được (v84). Không hạ được xuống dưới số đã bán hay đã bày (sổ cái chặn âm).
- **① Đầu ca**: chỉ ca đầu tiên trong ngày. Số hàng bày lên bàn, ghi đè (`table_fills` kind `START`). Không được lớn hơn tổng hàng của điểm.
- **② Fill thêm**: mỗi lần ghi là một dòng (`table_fills` kind `FILL`), web cộng dồn. Ô nhập luôn về 0 sau khi lưu (là ô "lần này mang thêm"); tổng đã fill hiện ở dòng nhỏ "đã fill X" và danh sách "Đã ghi fill N lần". Fill bị giới hạn bởi **trong thùng**. Ghi fill được từ 15 phút trước giờ mở ca. Chỉ người ghi (hoặc admin) xoá được dòng fill, trong ngày.
- **③ Cuối ca**: web tự tính = đầu ca + fill − bán. Số còn trên bàn chuyển sang đầu ca sau.
- Các công thức:
  - **Trên bàn** = đầu ca + fill − đã bán (trong ca).
  - **Trong thùng** = tồn điểm − trên bàn (hàng mang tới mà chưa lấy ra bàn).
  - **Cuối ngày** = trên bàn + trong thùng = Đầu ngày (+ tồn hôm qua) − đã bán. Tối dọn đếm thực tế, so với số này.
- Mọi người cùng khu ghi được Đầu ngày, Đầu ca, Fill (để bán hộ). Nhân sự chỉ ghi cho **hôm nay**; ngày cũ chỉ admin sửa.

### 4.4 Thanh toán chuyển khoản (GPM Pay)
- Webhook: `POST /api/orders/gpmpay/webhook`, xác thực HMAC header `x-gpmpay-signature` bằng `GPMPAY_WEBHOOK_SECRET`. Còn một route cũ `sepay/webhook`.
- Cài đặt chung (`settings` key `general`) hiện tại là `{"requireBillForTransfer": false, "bankAutoConfirm": true}`: tiền vào khớp đơn thì đơn tự thành PAID.
- Nếu tiền chưa về, nhân sự "Chụp bill để giao hàng" (xác nhận bằng bill). Sau đó tiền về thì giao dịch được đánh dấu `MATCHED_LATE`. Xác nhận là **idempotent** (bấm nhiều lần hay webhook trùng không cộng đôi).
- Trang admin **Ngân hàng** (BankPage) có thẻ "Đã giao theo bill – chưa thấy tiền về" để đối soát, **chỉ gồm đơn bán hàng** (v87).
- Quỹ quyên góp là **QR tĩnh MoMo riêng**, không đi qua GPM Pay → quyên góp chuyển khoản không bao giờ tự khớp; chủ web tự kiểm tay.
- Quyên góp: chuyển khoản **bắt buộc chụp bill**, tiền mặt bắt buộc nhập số tiền.

### 4.5 Trang Hướng dẫn (/huong-dan)
Nội dung lưu trong `settings` key `guide.content` (JSON, có `rev`; cột `settings.value` đã đổi sang `text`). Mặc định nằm trong `frontend/src/utils/guideContent.ts`. Admin sửa trong app (GuideEditor), ảnh upload qua `POST /settings/guide/image`. Mỗi user tự thấy hướng dẫn lần đầu cho mỗi `rev`.

## 5. Lịch sử thay đổi gần đây

| Bản | Nội dung |
|---|---|
| v73–v74 | Xác nhận chuyển khoản idempotent, chụp bill dự phòng, MATCHED_LATE, bỏ tự huỷ đơn chờ; quyên góp bắt buộc bill / nhập tiền |
| v76–v81 | Trang Hướng dẫn có trình sửa cho admin, mục lục, ảnh |
| v82 | Lịch trực hiện đủ tên (mỗi tên một dòng) |
| v83 | Ca đầu ngày mở từ giờ Setup, đơn 7–8h tính vào Ca 1 |
| v84 | Đầu ngày / Đầu ca sửa về 0 được (trước nút Lưu bị mờ) |
| v85 | Trang Bán hàng trên điện thoại: món cuối không còn bị thanh giỏ hàng che (`.pos-mobile-spacer`) |
| v86 | Thêm CLAUDE.md (tài liệu cho AI) |
| v87 | Trang Ngân hàng: thẻ "chưa thấy tiền về" bỏ quyên góp, chỉ còn đơn bán hàng |
| v88 | Trang Lịch trực của nhân sự: mỗi tuần chỉ hiện điểm có người được xếp (tuần 21–26/12 chỉ bán G3 → chỉ hiện G3). Bảng Xếp lịch của admin vẫn đủ điểm |
| v89 | Món ngừng bán (VD Su kem cũ 20k, thay bằng "Su kem (mới)" 25k/15k từ 28/12): Thống kê hàng hoá & Kiểm hàng vẫn hiện món cũ ở những ngày nó có nhập/bán/bày; không cho nhập thêm vào món ngừng bán |

Các patch v75 (giữ vòng đăng ký lịch mở sau Công bố, hạn chót mặc định Chủ nhật 20:00; nới giới hạn đăng ký 10 lên 100/IP) **chưa được đẩy**, chủ web bảo bỏ qua.

Dữ liệu: trước 13/12 là dữ liệu test và **đã được dọn** (đơn, bill, giao dịch, quyên góp, phiếu nhập test; tồn về 0; xoá 3 tài khoản test). Giữ lại lịch rảnh, lịch trực và tài khoản thật. Từ 14/12 là dữ liệu thật, không được xoá.

## 6. Cách điều tra khi có bug

1. Hỏi chủ web: ảnh chụp màn hình, điểm nào, giờ nào, tài khoản nào.
2. Xem deploy: Vercel `list_deployments` của 2 project. Commit mới nhất đã READY chưa?
3. Lỗi server: Vercel `get_runtime_errors` hoặc `get_runtime_logs` của project backend.
4. Dữ liệu: SELECT trên Supabase. Các bảng hay dùng: `orders`, `order_items`, `shifts`, `shift_members`, `shift_schedules`, `shift_schedule_members`, `table_fills`, `stock_movements`, `stock_receipts`, `stocks`, `payment_transactions` (giao dịch ngân hàng), `payment_bills` (ảnh bill), `donations`, `settings`, `users`, `warehouses`, `products`, `availability_*` (lịch rảnh). `table_fills` không có entity, truy vấn bằng SQL thuần. Ngày giờ đổi sang `Asia/Ho_Chi_Minh`.
5. Hiểu sai giao diện là chuyện thường gặp (ví dụ ô Fill luôn về 0, "trong thùng" khác "cuối ngày"). Kiểm tra số liệu có khớp công thức ở mục 4.3 trước khi kết luận là bug.
6. Sửa: code trước, gửi patch. Nếu buộc phải sửa dữ liệu, viết câu SQL có điều kiện chặt (`WHERE id = … AND …`), dùng `RETURNING`, và **xin phép trước**.
7. Migration mới: viết file trong `backend/src/database/migrations`. Trên production thường phải chạy tay (SQL qua Supabase sau khi chủ web đồng ý) và thêm một dòng vào bảng `migrations`. Đã từng làm vậy với SettingsTextValue. Câu lệnh dính `cron.*` bọc trong `EXECUTE` hoặc `DO $$ … $$` để chạy được cả nơi không có pg_cron.

## 7. Chạy thử local

```bash
# Postgres local, ví dụ cổng 5433
cd backend && cp .env.example .env   # DATABASE_URL local, JWT_SECRET bất kỳ, UPLOAD_DIR
npm install && npm run migration:run && npm run seed   # admin / mật khẩu theo SEED_ADMIN_PASSWORD
npm run demo:week                                       # dữ liệu giả một tuần, user giả mật khẩu 123456
npm run build && node dist/main                         # http://localhost:3000/api
cd ../frontend && npm install && npx vite --port 5173   # proxy /api sang :3000
```
Kiểm tra giao diện điện thoại bằng Playwright, viewport 390×844. Không bao giờ trỏ bản local vào DB production.
