# Tài liệu kỹ thuật & nghiệp vụ – Web_MDA_SGUET

Hệ thống quản lý bán hàng gây quỹ, tồn kho nhiều điểm, ca trực, đối soát tiền và điều phối lịch trực cho sự kiện **Mùa Đông Ấm** (CLB sinh viên SGUET).

---

## Bản đồ tài liệu

| Tài liệu | Nội dung |
|---|---|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Kiến trúc hệ thống, cấu trúc thư mục, schema PostgreSQL & ràng buộc, toàn bộ API endpoints, Real-time SSE, lưu trữ file và biến môi trường. |
| [BUSINESS_LOGIC.md](./BUSINESS_LOGIC.md) | Quy trình nghiệp vụ chi tiết, máy trạng thái (order, shift, donation, transfer, roster/swap), công thức đối soát, quy tắc khoá ca & phân quyền. |
| [ROADMAP_UIUX_AND_AUDIT.md](./ROADMAP_UIUX_AND_AUDIT.md) | Định hướng cho 2 giai đoạn tiếp theo: **(1) Cải thiện UI/UX** (ưu tiên) và **(2) Audit hệ thống** về logic, đồng thời & bảo mật (làm sau trước khi phát hành public). |
| [../DESIGN.md](../DESIGN.md) | Quy chuẩn màu sắc 3 tầng (`iOS-Native`), menu màu sữa, đổi màu theo vị trí tại `/sell`, bộ 3 font & trợ năng giao diện. |
| [../README.md](../README.md) | Hướng dẫn tổng quan, cài đặt và triển khai Docker / tách server. |

---

## Tổng quan nhanh mục đích & đối tượng sử dụng

- **Vấn đề giải quyết:** Thay thế chuỗi Google Sheet rời rạc (chia bàn, khảo sát lịch rảnh, theo dõi tồn kho, ghi đơn bán, đối soát tiền mặt/chuyển khoản theo ca, tổng hợp báo cáo cuối sự kiện).
- **Đối tượng chính:**
  - **Thành viên trực bàn (`MEMBER`):** Sinh viên tình nguyện đứng quầy ngoài trời (`GD4`, `G3`, Hoà Lạc `HOLA`...), thao tác chủ yếu bằng **điện thoại**, cần tốc độ nhanh, ít nhầm lẫn khi đông khách.
  - **Ban điều hành / Tài chính / Hậu cần (`ADMIN`):** Quản lý danh mục, nhập/điều chỉnh kho, mở đợt khảo sát lịch rảnh, xếp ca chia bàn, theo dõi bill chuyển khoản, đối soát lệch tiền/hàng và xuất báo cáo Excel.

---

## Chạy thử local với Database ngay trong project

Nếu máy chưa cài PostgreSQL/Docker hệ thống, dự án hỗ trợ chạy **PostgreSQL 16 cục bộ** lưu dữ liệu trực tiếp trong thư mục `backend/.pgdata/` thông qua `embedded-postgres`:

```bash
# Terminal 1: Khởi chạy PostgreSQL cục bộ trong project (localhost:5432, db: mda_sguet)
cd backend
npm run db:local

# Terminal 2: Chạy migration, seed (chỉ cần lần đầu hoặc khi reset) và start backend
cd backend
npm run migration:run
npm run seed
npm run start:dev          # API tại http://localhost:3000/api

# Terminal 3: Chạy frontend dev server
cd frontend
npm run dev                # Web tại http://localhost:5173 (proxy /api -> :3000)
```

> **Tài khoản mẫu khi seed:** `admin` / `Admin@123`.  
> Có thể chạy thêm `cd backend && npm run simulate` để tạo ~35 nhân sự mẫu, lịch trực, ca mẫu, đơn hàng, bill và quyên góp để trải nghiệm đầy đủ các màn hình.
