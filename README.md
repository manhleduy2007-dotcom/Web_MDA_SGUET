# Web_MDA_SGUET – Quản lý bán hàng & kho Mùa Đông Ấm

Hệ thống thay cho Google Sheet trong sự kiện **Mùa Đông Ấm**: nhân sự trực bàn bán hàng, quản lý kho nhiều điểm, đối soát tiền theo ca và ghi nhận quyên góp. Toàn bộ dữ liệu lưu trong PostgreSQL.

| Thành phần | Công nghệ |
|---|---|
| Frontend | React 19 + Vite + TypeScript + Ant Design 5 + TanStack Query |
| Backend | NestJS 11 + TypeORM + PostgreSQL 16, JWT |
| Thanh toán | 2 quỹ (bán hàng / quyên góp): QR VietQR có sẵn số tiền, hoặc ảnh QR tĩnh MoMo |
| Real-time | Server-Sent Events – tồn kho, đơn, ca tự cập nhật giữa các máy |
| Báo cáo | Theo ngày / theo ca, xuất Excel 6 sheet (exceljs) |

## Chức năng

**Thành viên (MEMBER)** – tối ưu cho điện thoại, ít thao tác nhất
- **Bán hàng kiểu Shopee**: lọc theo danh mục, chọn số lượng bằng nút − / +, bấm **Thêm vào giỏ** → giỏ hàng (icon có số lượng) → nhập tên người mua → *Chuyển khoản* hoặc *Tiền mặt* (tính sẵn tiền thừa).
- **Xác nhận chuyển khoản “khớp cả ba mới giao hàng”**: (1) đơn đã ghi tự động, (2) **chụp bill** bằng camera điện thoại, (3) mở link quỹ và tích *Đã thấy tiền vào quỹ*. Nút *Xác nhận & giao hàng* khoá cho tới khi đủ.
- **Vào ca 1 chạm**: trưởng ca mở ca (nhận tiền bàn giao, đếm hàng), thành viên bấm *Vào ca* là bán được.
- **Kết ca**: đếm tiền mặt so với dự kiến, đối chiếu tổng chuyển khoản với quỹ, kiểm đếm hàng; cảnh báo đơn thiếu bill.
- **Quyên góp tiền**: tiền mặt hoặc QR của *quỹ quyên góp*, cùng quy trình xác nhận + chụp bill.
- **Kho**: tồn theo kho, chuyển kho 2 bước (có ghi hao hụt), lịch sử biến động.

**Quản trị (ADMIN)**
- **Báo cáo** theo ngày và theo ca: từng món đã bán, tiền mặt / chuyển khoản, lãi, quyên góp, chênh lệch. **Xuất Excel** gồm: Theo ngày · SL từng món theo ngày · Theo ca · Chi tiết đơn · Quyên góp · Bill chuyển khoản.
- **Bill chuyển khoản**: xem toàn bộ ảnh bill kèm người bán, khách, các món, số tiền, giờ chụp; lọc theo ngày / người bán.
- Tổng quan, nhập hàng, điều chỉnh tồn, mặt hàng (danh mục + ảnh), kho / điểm bán, nhân sự (thêm hàng loạt), **cài đặt 2 quỹ** và bật/tắt bắt buộc chụp bill.

### Quy tắc nghiệp vụ chính
- Mỗi điểm bán chỉ có **1 ca đang mở**. Thành viên chỉ bán được khi thuộc ca đang mở ở điểm đó (admin bán được ngoài ca).
- Đơn **tiền mặt** → "Đã thanh toán" ngay. Đơn **chuyển khoản** → "Chờ thanh toán" (đã giữ hàng) cho tới khi xác nhận; huỷ thì hoàn hàng.
- Không kết ca được nếu còn đơn hoặc khoản quyên góp chờ thanh toán.
- **Chống tạo đơn trùng**: mỗi lần bấm thanh toán gửi kèm một mã (`clientRequestId`). Mạng chập chờn, bấm lại hay gửi trùng → server trả về đúng đơn cũ.
- **Không bán quá tồn kho** kể cả nhiều máy bán cùng lúc (trừ kho bằng 1 câu SQL có điều kiện + ràng buộc `quantity >= 0`).
- Tiền mặt dự kiến = bàn giao đầu ca + bán tiền mặt + quyên góp tiền mặt. Số này được **chốt lúc kết ca**.
- Mọi thay đổi tồn kho đi qua một sổ cái (`stock_movements`) – truy vết được ai làm gì, lúc nào, tồn sau bao nhiêu.

## Nâng cấp từ bản trước

```bash
git pull
cd backend && npm install && npm run migration:run   # thêm bảng bill, danh mục, quyên góp mới...
cd ../frontend && npm install
```
Dữ liệu cũ được giữ nguyên: quyên góp cũ được đánh dấu *đã xác nhận*, quyên góp hiện vật cũ được đánh dấu *đã huỷ*, điểm `VNU` đổi thành `G3`.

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

**Miễn phí trên Vercel + Supabase: xem [DEPLOY_VERCEL_SUPABASE.md](DEPLOY_VERCEL_SUPABASE.md).**

Có thể deploy tách: backend lên Render/Railway (biến `DATABASE_URL`, `DATABASE_SSL=true` nếu DB yêu cầu SSL, `RUN_MIGRATIONS=true`), frontend lên Vercel/Netlify với `VITE_API_URL=https://api-cua-ban` và thêm domain frontend vào `CORS_ORIGINS`.

## Thanh toán chuyển khoản (2 quỹ MoMo)

Admin vào **Cài đặt**, cấu hình riêng *Quỹ bán hàng* và *Quỹ quyên góp*:
- **Ảnh QR tĩnh**: tải ảnh “QR góp quỹ” trong MoMo. Màn thanh toán hiện ảnh này + số tiền + mã đơn để khách tự nhập.
- **VietQR (có số tiền)**: nhập ngân hàng + số tài khoản → QR đã điền sẵn số tiền và nội dung. Ví MoMo có số TK tương ứng tại BVBank (xem trong “QR nhận tiền” của MoMo). Chuyển thử 1.000đ trước khi dùng.
- **Link xem quỹ**: nút *Mở quỹ* trên màn xác nhận để nhân sự kiểm tra biến động số dư.

MoMo không có API báo tiền về, nên nhân sự xác nhận theo checklist (bill + kiểm tra quỹ). Nếu sau này dùng tài khoản ngân hàng, có thể bật xác nhận **tự động**: đăng ký [SePay](https://sepay.vn), liên kết tài khoản, tạo webhook:
   - URL: `https://<domain>/api/payments/sepay/webhook`
   - Kiểu xác thực: API Key → đặt cùng giá trị với `SEPAY_WEBHOOK_KEY` của backend.
   Khi tiền về có nội dung chứa mã đơn (`MDA…`) hoặc mã quyên góp (`MDQ…`) và đủ số tiền, tự chuyển *Đã thanh toán*. Webhook chống xử lý trùng và lưu nhật ký ở bảng `payment_transactions`.

## Ảnh (bill, sản phẩm, QR quỹ)

- Lưu trên ổ đĩa server, thư mục `UPLOAD_DIR` (mặc định `backend/uploads`). Ảnh được **nén trên điện thoại** trước khi gửi (~200–400KB/ảnh).
- `uploads/public/` (ảnh sản phẩm, QR quỹ) phục vụ công khai tại `/api/files/public/...`; `uploads/private/` (bill) **chỉ xem được khi đăng nhập**.
- Server kiểm tra định dạng thật của file (JPG/PNG/WEBP), giới hạn 6MB.
- Khi deploy: thư mục này phải nằm trên ổ đĩa bền vững (Docker đã cấu hình volume `uploads`). Một số host miễn phí xoá ổ đĩa khi khởi động lại – khi đó cần gắn persistent disk.
- Real-time dùng bộ nhớ trong của 1 tiến trình API: chạy **1 instance** backend (đủ cho quy mô CLB).

## Cấu trúc

```
backend/src
  common/            auth guard, phân quyền, xử lý lỗi, phân trang
  database/          entities, migrations, data-source, seed
  common/            + storage (lưu ảnh), events (real-time SSE), codes
  modules/
    auth  users  catalog (kho, mặt hàng, danh mục, ảnh)
    bills            ảnh bill chuyển khoản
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
| POST | `/api/orders/:id/bill` · `/api/donations/:id/bill` (multipart `file`) | member trong ca |
| POST | `/api/shifts/:id/join` | member |
| POST | `/api/donations` · `/:id/confirm` · `/:id/cancel` | member |
| GET | `/api/bills` · `/api/bills/:id/image` | admin · đăng nhập |
| GET | `/api/reports/daily` · `/shifts` · `/export.xlsx` | admin |
| GET/PUT | `/api/settings` · `/settings/funds/:fund` · `/settings/general` | đăng nhập · admin |
| POST + SSE | `/api/events/ticket` → `/api/events/stream?ticket=` | đăng nhập |
| GET | `/api/reports/dashboard?from=&to=` | admin |
| POST | `/api/payments/sepay/webhook` | API key |

## Quy trình lịch trực hằng tuần

1. **Thứ 7 – Admin mở đợt báo lịch rảnh** (Quản trị → *Lịch rảnh & xếp ca* → *Mở đợt báo lịch*): chọn các ngày có sự kiện, hạn chót (mặc định 23:59 thứ 7), khu vực.
   Nhân sự nhận thông báo ở chuông và popup khi mở web.
2. **Nhân sự tick lịch rảnh** (menu *Lịch rảnh*): mỗi ngày 7 ô – Setup (7h–8h), Ca 1 → Ca 5, Thu dọn (18h–18h30). Sửa được tới hạn chót.
   Admin xem tiến độ, bảng số người rảnh từng ca, nhắc người chưa báo, xuất Excel giống sheet khảo sát.
3. **Chủ nhật – Admin xếp ca** (tab *Xếp ca*): *Tạo bảng xếp ca* → bấm từng ô, chỉ hiện người đã tick rảnh, đúng khu vực, không trùng giờ; ☆ chọn trưởng ca.
   Bảng là **bản nháp** – nhân sự chưa thấy cho tới khi bấm **Công bố lịch**. Công bố xong mỗi người nhận thông báo các ca của mình.
4. **Đổi ca** (menu *Ca của tôi*): nhờ 1 người cụ thể hoặc "ai rảnh cũng được"; người kia bấm **Nhận ca** là xong, không cần admin duyệt.
   Trưởng ca đổi ca → người nhận thành trưởng ca. Không đổi được khi ca đã bắt đầu hoặc đã được nhận.

**Khu vực:** nhân sự có *Khoá* (S13, S14, S15…). Khoá S15 trở đi tự xếp trực **Hoà Lạc**, còn lại trực **nội thành** (G3, GD4).
Đổi mốc bằng biến môi trường `HOA_LAC_FROM_COHORT` (mặc định 15). Admin sửa được khu vực từng người ở trang *Nhân sự*, khu vực từng kho ở *Kho / điểm bán*.

**Khoá ca:** nhân sự chỉ *Nhận ca* / *Vào ca* được ca có tên mình trong lịch. *Mở ca ngoài lịch* chỉ admin làm được.

**Đăng nhập:** sai mật khẩu 8 lần liền → tài khoản đó tạm khoá 10 phút (tính theo từng tài khoản, nên cả CLB dùng chung Wi-Fi trường vẫn đăng nhập bình thường).

## Test tự động: mô phỏng cả sự kiện

Không đủ người để test thì cho máy đóng vai ~35 nhân sự (tên theo sheet chia bàn) + admin:

```bash
cd backend
npm run simulate            # backend phải đang chạy
npm run simulate -- --force # nếu G3/GD4 đang có ca mở, để kịch bản tự kết ca cũ
```

Kịch bản chạy ~10 giây, in ✔/✘ từng bước:
1. Tạo tài khoản nhân sự (mật khẩu `123456`, username = tên không dấu, VD `nguyenducmanh`, `trinhduyloc`)
2. Mở đợt báo lịch 29/12 – 05/01, nhân sự tick lịch rảnh, 2 người cố tình chưa báo
3. Admin xếp ca **đúng như ảnh chia bàn** (29/12 GD4, 30/12 và 31/12 G3 + GD4), công bố
4. Đổi ca: nhờ 1 người, nhờ chung, từ chối, nhờ người Hoà Lạc (bị chặn)
5. Một ngày trực bàn hôm nay: nhận ca, người ngoài lịch bị chặn, 2 máy bán cùng lúc giành món sắp hết,
   bấm thanh toán 3 lần, chuyển khoản phải có bill + tích quỹ, quyên góp, huỷ đơn, kết ca lệch tiền, bàn giao ca sau
6. Đối chiếu doanh thu, quyên góp, tồn kho, bill

Xong thì đăng nhập web bằng các tài khoản đó để xem từng góc nhìn.

### Đưa lên tên miền thật (VPS + HTTPS)

Chạy 24/7 trên một VPS, có HTTPS tự động (Caddy + Let's Encrypt), sao lưu mỗi tối.

**Chuẩn bị**
1. **Tên miền** – vd `muadongam.id.vn` (.id.vn miễn phí/rẻ cho công dân 18–23 tuổi, đăng ký bằng CCCD + eKYC tại nhà đăng ký .vn).
2. **VPS** Ubuntu 22.04/24.04, ≥ 1 vCPU, 1–2 GB RAM, ~20 GB SSD (VPS Việt Nam ~50–150k/tháng, thuê theo tháng).
3. Trong trang quản lý tên miền: bản ghi **A** `@` → **IP của VPS**.

**Cài (1 lần, trên VPS)**
```bash
git clone https://github.com/manhleduy2007-dotcom/Web_MDA_SGUET.git
cd Web_MDA_SGUET && sudo bash deploy/setup.sh   # hỏi tên miền + mật khẩu admin
```
Script tự: cài Docker, thêm swap nếu RAM nhỏ, tạo `.env` (mật khẩu DB/JWT ngẫu nhiên), build & chạy
(`db` · `api` · `web` · `caddy`), tạo admin + 3 kho + mặt hàng, hẹn sao lưu 23:30 mỗi tối (giữ 14 bản tại `/var/backups/mda`).

**Hằng ngày**
| Việc | Lệnh (trên VPS, trong thư mục Web_MDA_SGUET) |
|---|---|
| Cập nhật code mới (sau khi `git push`) | `sudo bash deploy/update.sh` (tự sao lưu trước) |
| Sao lưu ngay | `sudo bash deploy/backup.sh` |
| Xem log backend | `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f api` |
| Khôi phục DB | `gunzip -c /var/backups/mda/db-…sql.gz \| docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T db psql -U postgres mda_sguet` |

`TRUST_PROXY=2` (Caddy → nginx → API) để giới hạn đăng nhập tính theo IP thật của từng người, không gộp cả CLB.

### Thống kê hàng hoá (nhập hàng theo ngày, giống sheet năm trước)

Admin → **Thống kê hàng hoá**: 30 ngày trải sẵn từ *Ngày bắt đầu sự kiện* (chọn ở góc trên). Mỗi ngày 3 dòng:
**Hàng nhập** (gõ số, rời ô là tự lưu) · **Hàng bán** (tự lấy từ đơn) · **Hàng tồn** (cuối ngày, tự tính); cột **Tiền nhập** = số lượng × giá vốn
(khai giá vốn ở *Mặt hàng*), cột **Ghi chú**. Chọn G3 / GD4 / Hoà Lạc để nhập; *Tổng các điểm* chỉ xem.
Sửa số đã nhập → web tạo phiếu nhập phần chênh lệch (Lịch sử kho vẫn đầy đủ). Không nhập được ngày tương lai,
không giảm được dưới số đã bán.

### Dữ liệu demo 1 tuần (để trình bày)

```bash
cd backend
npm run demo:data          # backend phải đang chạy; đã đổi mật khẩu admin thì thêm: -- --password <mật khẩu>
```

Tạo qua API thật rồi lùi ngày giờ: ~38 nhân sự (mật khẩu `123456`), 7 ngày bán ở G3/GD4 (Hoà Lạc 4 ngày) – mỗi ngày 5 ca, ~560 đơn
(chuyển khoản có ảnh "BILL DEMO", tiền mặt, vài đơn huỷ), quyên góp, nhập hàng từng điểm + chuyển kho G3 ↔ GD4 khi sắp hết, vài ca lệch tiền/hàng,
lịch 2 ngày tới đã công bố, 2 yêu cầu đổi ca đang chờ, 1 đợt báo lịch rảnh tuần sau. Tự tạo `nhansu` / `nhansu123` nếu chưa có, xếp vào vài ca và **mở sẵn "Ca demo" ở G3** để bán thử ngay.
Chỉ chạy trên DB chưa có đơn hàng. Nếu Cài đặt chưa có số tài khoản, lệnh điền số tài khoản THỬ – nhớ thay trước khi dùng thật.
**Dùng thật: `npm run db:reset` để xoá sạch.**

### Chạy thử 1 tuần trên web thật (để cả CLB vào kiểm tra)

```bash
cd backend
# backend/.env: DATABASE_URL=<chuỗi Session pooler Supabase, cổng 5432>
npm run demo:week -- --api https://<domain>/api --activate-products --out ../tai-khoan-demo.csv
```

Máy đóng vai 60 nhân sự (tên bịa, mật khẩu `123456`) + admin, đi đúng thứ tự thật qua API: mở đợt báo lịch rảnh (thông báo tới từng người) →
nhân sự tick lịch rảnh, admin nhắc người chưa báo → xếp ca + công bố → đổi ca → 6 ngày bán (sáng nhập hàng ở *Thống kê hàng hoá*,
Vào ca, bày hàng / fill, bán tiền mặt + chuyển khoản có bill, quyên góp, ca tự kết thúc) → hôm nay các ca đã qua giờ.
Ngày mai để trống cho mọi người tự vào ca bán thử; đợt báo lịch tuần sau đang mở. File `--out` là danh sách tài khoản + ca hôm nay / ngày mai.

- Không cần mật khẩu admin: script đặt mật khẩu tạm ~1 giây để đăng nhập rồi trả lại đúng mật khẩu cũ (tài khoản nhân sự thật cũng vậy, và được xếp vài ca).
- `--activate-products`: bật các món đã có giá nhưng đang *Ngừng*. Chạy trong 01:00 – 23:00, chỉ trên DB chưa có đơn.
- Dùng thật: `npm run reset:data -- --keep admin,<tài khoản thật>`, xoá thư mục `private` trong Supabase Storage, tắt lại các món chưa bán.

### Mở cho người khác xem tạm qua internet (demo, chưa có tên miền)

Web vẫn chạy trên laptop; ngrok cấp một đường link `https://….ngrok-free.dev` cố định cho tài khoản.

```bash
# Lần đầu: cài ngrok + gắn tài khoản (đăng ký miễn phí ở dashboard.ngrok.com, lấy authtoken)
brew install ngrok
ngrok config add-authtoken <AUTHTOKEN>

# Mỗi lần demo – 3 terminal (+ 1 lệnh giữ máy không ngủ)
cd backend && npm run start:dev        # 1. backend :3000
cd frontend && npm run demo            # 2. bản build gọn :4173 (proxy /api → :3000)
ngrok http 4173                        # 3. copy dòng "Forwarding https://….ngrok-free.dev"
caffeinate -dis                        # giữ Mac không ngủ (Ctrl+C khi xong)
```

- Không dùng `cloudflared tunnel --url` (Quick Tunnel): không hỗ trợ SSE nên tồn kho/đơn/thông báo sẽ không tự cập nhật.
- Lần đầu mở link, ngrok (gói miễn phí) hiện trang cảnh báo – bấm **Visit Site** một lần.
- Gói miễn phí: 1 GB/tháng – đủ cho demo vài chục người (mỗi lượt tải lần đầu ~0.6 MB).
- **Đổi mật khẩu `admin` trước khi gửi link** – link là công khai.

### Xoá sạch dữ liệu (trước khi dùng thật)

```bash
cd backend
npm run db:reset
```

Xoá **toàn bộ** tài khoản, ca, đơn, bill, quyên góp, tồn kho và ảnh đã tải lên; tạo lại admin (`SEED_ADMIN_PASSWORD`), 4 kho và danh sách mặt hàng 2026. **Không hoàn tác được** – chỉ chạy khi chắc chắn.

Mặt hàng chưa có giá (Mỳ trẻ em, Vòng tay, Charm giáng sinh) được tạo ở trạng thái *Ngừng*: vào **Quản trị → Mặt hàng → Sửa**, nhập giá và bật *Đang bán*.
Mỗi điểm bán chỉ hiện những món đã **nhập kho / chuyển kho** về điểm đó, nên Hoà Lạc tự chỉ có các món của Hoà Lạc.
(**xoá toàn bộ database** rồi tạo lại – chỉ dùng trên máy test).

## Giao diện

Quy tắc màu, chữ, vùng bấm, trợ năng: xem [DESIGN.md](DESIGN.md).
Skill **UI UX Pro Max** (MIT) nằm sẵn ở `.claude/skills/ui-ux-pro-max` – Claude Code trong repo này tự dùng khi sửa giao diện.
