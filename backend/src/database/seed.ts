/**
 * Khởi tạo dữ liệu ban đầu (chạy lại nhiều lần không bị trùng):
 *  - Tài khoản admin (SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD)
 *  - Các kho / điểm bán mặc định
 *  - Danh sách mặt hàng 2026 (chỉ khi bảng products đang trống và SEED_SAMPLE_PRODUCTS != false)
 */
import * as bcrypt from 'bcryptjs';
import dataSource from './data-source';
import { Product, Role, User, Warehouse } from './entities';

const WAREHOUSES: Partial<Warehouse>[] = [
  { code: 'GD4', name: 'GD4 – Phòng trực giảng 106 tòa B', isSalesPoint: true },
  { code: 'G3', name: 'G3 – Văn phòng Đoàn', isSalesPoint: true },
  { code: 'XT', name: 'Kho Xuân Thuỷ', isSalesPoint: false },
  { code: 'HL', name: 'Kho Hoà Lạc', isSalesPoint: true, zone: 'HOA_LAC' as const },
];

/**
 * Mặt hàng Mùa Đông Ấm 2026 (theo bản kế hoạch).
 *  - Xuân Thuỷ (G3, GD4): cả 9 món
 *  - Hoà Lạc: Lego, Tranh số hoá, Crinkle, Su kem, Bỏng ngô
 * Điểm nào bán món nào do việc NHẬP / CHUYỂN KHO quyết định: món chưa từng về điểm đó thì không hiện ở trang Bán hàng.
 *
 * Giá có số = giá năm 2025. Món mới (price: 0) được tạo ở trạng thái TẮT – admin vào "Mặt hàng" nhập giá rồi bật lên.
 * Giá vốn để 0, admin điền sau nếu muốn báo cáo lãi.
 */
const PRODUCTS_2026: Partial<Product>[] = [
  // Đồ ăn
  { sku: 'CRINKLE', name: 'Crinkle', unit: 'cái', category: 'Đồ ăn', price: 25000, sortOrder: 1 },
  { sku: 'SU-KEM', name: 'Su kem', unit: 'hộp', category: 'Đồ ăn', price: 30000, sortOrder: 2 },
  { sku: 'BONG-NGO', name: 'Bỏng ngô', unit: 'túi', category: 'Đồ ăn', price: 25000, sortOrder: 3 },
  { sku: 'MY-TRE-EM', name: 'Mỳ trẻ em', unit: 'gói', category: 'Đồ ăn', price: 0, sortOrder: 4 },
  { sku: 'TEAGO', name: 'Teago', unit: 'gói', category: 'Đồ ăn', price: 5000, sortOrder: 5 },
  // Quà lưu niệm
  { sku: 'LEGO-GS', name: 'Lego giáng sinh', unit: 'hộp', category: 'Quà lưu niệm', price: 25000, sortOrder: 6 },
  { sku: 'TRANH-SO-HOA', name: 'Tranh số hoá', unit: 'bức', category: 'Quà lưu niệm', price: 30000, sortOrder: 7 },
  { sku: 'VONG-TAY', name: 'Vòng tay', unit: 'cái', category: 'Quà lưu niệm', price: 0, sortOrder: 8 },
  { sku: 'CHARM-GS', name: 'Charm giáng sinh', unit: 'cái', category: 'Quà lưu niệm', price: 0, sortOrder: 9 },
];

async function main() {
  await dataSource.initialize();
  try {
    const users = dataSource.getRepository(User);
    const username = (process.env.SEED_ADMIN_USERNAME ?? 'admin').toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123';
    if (!(await users.exists({ where: { username } }))) {
      await users.save(
        users.create({
          username,
          fullName: 'Quản trị viên',
          role: Role.ADMIN,
          passwordHash: await bcrypt.hash(password, 10),
        }),
      );
      console.log(`✔ Tạo admin "${username}" – HÃY ĐỔI MẬT KHẨU sau khi đăng nhập`);
    }

    await dataSource.getRepository(Warehouse).upsert(WAREHOUSES, { conflictPaths: ['code'], skipUpdateIfNoValuesChanged: true });
    console.log(`✔ ${WAREHOUSES.length} kho / điểm bán`);

    const products = dataSource.getRepository(Product);
    if (process.env.SEED_SAMPLE_PRODUCTS !== 'false' && (await products.count()) === 0) {
      await products.save(PRODUCTS_2026.map((p) => products.create({ ...p, isActive: (p.price ?? 0) > 0 })));
      const off = PRODUCTS_2026.filter((p) => !p.price).map((p) => p.name);
      console.log(`✔ ${PRODUCTS_2026.length} mặt hàng 2026`);
      if (off.length) console.log(`  ⚠ Chưa có giá, đang TẮT: ${off.join(', ')} – vào "Mặt hàng" nhập giá rồi bật`);
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
