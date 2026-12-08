# Deploy miễn phí: Vercel (frontend + backend) + Supabase (database, ảnh, hẹn giờ)

```
Điện thoại ──► Vercel "mda-web"  (frontend, build từ thư mục frontend/)
                  │  /api/*  (vercel.json chuyển tiếp, cùng domain → không lo CORS)
                  ▼
               Vercel "mda-api"  (NestJS, thư mục backend/, chạy serverless)
                  │
                  ▼
               Supabase: Postgres  +  Storage (bucket "uploads")  +  Cron (tự đóng ca mỗi phút)
```

Khác với chạy trên VPS:

| Việc | VPS / máy local | Vercel + Supabase |
|---|---|---|
| Ảnh bill, ảnh sản phẩm, QR quỹ | ổ đĩa `UPLOAD_DIR` | Supabase Storage (bucket private, đọc qua API) |
| Tự kết thúc ca sau giờ + 15 phút | bộ hẹn giờ trong backend | Supabase Cron gọi hàm SQL `auto_close_shifts(15)` |
| Màn hình tự cập nhật | tức thì (SSE) | tự làm mới mỗi 10 giây (`VITE_LIVE_MODE=poll`) |

Cần sẵn: tài khoản GitHub (repo đã push), tài khoản Vercel và Supabase (đăng nhập bằng GitHub), máy có Node 20+.

---

## Bước 1 – Tạo Supabase

1. supabase.com → **New project**
   - Region: **Southeast Asia (Singapore)** (gần VN, cùng chỗ với backend ở Vercel `sin1`)
   - Database password: đặt mật khẩu mạnh **chỉ gồm chữ và số** (tránh ký tự `@ # / ?` làm hỏng chuỗi kết nối), lưu lại.
2. Bấm nút **Connect** ở đầu trang project, copy 2 chuỗi:
   - **Transaction pooler** (cổng **6543**) → dùng cho Vercel
   - **Session pooler** (cổng **5432**) → dùng để chạy migration từ máy bạn
   Thay `[YOUR-PASSWORD]` trong chuỗi bằng mật khẩu ở trên.
3. **Storage** → **New bucket** → tên `uploads`, **để Private** (không bật Public) → Create.
4. **Project Settings → API Keys**: copy **Project URL** (`https://xxxx.supabase.co`) và một **Secret key** (`sb_secret_...`).
   Khoá này có toàn quyền – chỉ dán vào biến môi trường của Vercel, không đưa lên GitHub, không gửi qua chat.

## Bước 2 – Tạo bảng + tài khoản admin (chạy 1 lần trên máy bạn)

```bash
cd ~/Downloads/Web_MDA_SGUET/backend
npm ci && npm run build

export DATABASE_URL="<chuỗi Session pooler, cổng 5432>"
export DATABASE_SSL=true
export SEED_ADMIN_USERNAME=admin
export SEED_ADMIN_PASSWORD="<mật khẩu admin mới, đừng dùng Admin@123>"

npm run migration:run:prod     # tạo bảng
npm run seed:prod              # tạo admin, điểm bán, mặt hàng
```

> Database trên Supabase là database THẬT: tuyệt đối không chạy `db:reset`, `demo:data`, `demo:today`, `check:shift-sales` với chuỗi kết nối này.

## Bước 3 – Bật tự kết thúc ca (Supabase Cron)

Supabase → **Integrations → Cron** → bật (Enable). Sau đó **SQL Editor** → chạy:

```sql
select cron.schedule(
  'mda-auto-close',
  '* * * * *',
  $$select count(*) from auto_close_shifts(15)$$
);
```

Kiểm tra: Integrations → Cron → `mda-auto-close` → tab History thấy chạy mỗi phút, trạng thái *succeeded*.

## Bước 4 – Backend lên Vercel

1. vercel.com → **Add New → Project** → chọn repo `Web_MDA_SGUET`.
2. **Root Directory**: `backend` (Vercel tự nhận ra NestJS).
3. **Environment Variables**:

| Tên | Giá trị |
|---|---|
| `DATABASE_URL` | chuỗi **Transaction pooler** (cổng **6543**) |
| `DATABASE_SSL` | `true` |
| `DB_POOL_MAX` | `3` |
| `JWT_SECRET` | chuỗi ngẫu nhiên ≥ 32 ký tự (`openssl rand -base64 48`) |
| `JWT_EXPIRES_IN` | `12h` |
| `SUPABASE_URL` | Project URL ở bước 1.4 |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key ở bước 1.4 |
| `SUPABASE_BUCKET` | `uploads` |
| `SEPAY_WEBHOOK_KEY` | như đang dùng (để trống nếu chưa dùng) |
| `CORS_ORIGINS` | `https://<tên-frontend>.vercel.app` (điền sau bước 5 cũng được) |

4. **Deploy**. Xong copy domain, ví dụ `https://mda-api.vercel.app`, mở thử `https://mda-api.vercel.app/api/health` → thấy `ok`.

## Bước 5 – Frontend lên Vercel

1. Sửa file `frontend/vercel.json`: thay `THAY-BANG-DOMAIN-BACKEND.vercel.app` bằng domain backend ở bước 4, commit + push.
2. Vercel → **Add New → Project** → cùng repo → **Root Directory**: `frontend`.
3. **Environment Variables**: `VITE_LIVE_MODE` = `poll`  (không đặt `VITE_API_URL` – để trống cho frontend gọi `/api` cùng domain).
4. **Deploy** → mở domain frontend, đăng nhập admin.
5. Quay lại project backend → điền/sửa `CORS_ORIGINS` = domain frontend → **Redeploy**.
6. Nếu dùng SePay: đổi URL webhook sang domain **backend** mới (đường dẫn giữ nguyên).

## Bước 6 – Sao lưu (gói free của Supabase không tự sao lưu)

Mỗi tối sau ca cuối, chạy trên máy bạn (cần `pg_dump` cùng bản Postgres với Supabase, xem ở Settings → Infrastructure):

```bash
pg_dump "<chuỗi Session pooler, cổng 5432>" -Fc -f mda_$(date +%F).dump
```

Khôi phục khi cần: `pg_restore --clean --no-owner -d "<chuỗi kết nối>" mda_YYYY-MM-DD.dump`.

## Cập nhật bản mới sau này

1. `git push` như bình thường → Vercel tự build lại cả 2 project.
2. Nếu bản mới có migration: chạy lại Bước 2 (chỉ `npm run build` + `npm run migration:run:prod`, **không** chạy seed lần nữa).

## Chạy thử xong → xoá dữ liệu để bán thật

Xoá đơn, ca, lịch, quyên góp, bill, tồn kho và mọi tài khoản trừ những tài khoản giữ lại; giữ mặt hàng, điểm bán, cài đặt:

```bash
cd backend
DATABASE_URL="<chuỗi Session pooler, cổng 5432>" DATABASE_SSL=true npm run reset:data -- --keep admin,manh123
```

Lệnh hỏi lại, gõ `XOA` mới xoá. Sau đó Supabase → Storage → bucket `uploads` → xoá thư mục `private` (ảnh bill thử).

## Lưu ý

- Gói free của Supabase **tạm dừng project sau 1 tuần không ai dùng** – trước/sau đợt bán vào dashboard 1 lần/tuần, hoặc bấm *Restore* khi nhận email cảnh báo.
- Lần mở đầu sau lúc vắng, backend Vercel khởi động mất 1–3 giây.
- Vercel giới hạn mỗi request tải lên ~4,5 MB; web đã tự nén ảnh bill còn ~150–400 KB nên không vướng.
- Chạy lại kiểu cũ (VPS / ngrok): không đặt `SUPABASE_*` và `VITE_LIVE_MODE` → mọi thứ như trước.
