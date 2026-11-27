/**
 * Khởi tạo dữ liệu ban đầu (chạy lại nhiều lần không bị trùng):
 *  - Tài khoản admin (SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD)
 *  - Các kho / điểm bán mặc định
 *  - Mặt hàng mẫu (chỉ khi bảng products đang trống và SEED_SAMPLE_PRODUCTS != false)
 */
import * as bcrypt from 'bcryptjs';
import dataSource from './data-source';
import { Product, Role, User, Warehouse } from './entities';

const WAREHOUSES: Partial<Warehouse>[] = [
  { code: 'GD4', name: 'GD4 – Phòng trực giảng 106 tòa B', isSalesPoint: true },
  { code: 'VNU', name: 'VNU – Văn phòng Đoàn G3', isSalesPoint: true },
  { code: 'XT', name: 'Kho Xuân Thuỷ', isSalesPoint: false },
  { code: 'HL', name: 'Kho Hoà Lạc', isSalesPoint: true },
];

const SAMPLE_PRODUCTS: Partial<Product>[] = [
  { sku: 'KHAN-LEN', name: 'Khăn len', unit: 'cái', price: 50000, costPrice: 30000, sortOrder: 1 },
  { sku: 'GANG-TAY', name: 'Găng tay len', unit: 'đôi', price: 30000, costPrice: 15000, sortOrder: 2 },
  { sku: 'MU-LEN', name: 'Mũ len', unit: 'cái', price: 40000, costPrice: 22000, sortOrder: 3 },
  { sku: 'SU-KEM', name: 'Su kem', unit: 'hộp', price: 25000, costPrice: 15000, sortOrder: 4 },
  { sku: 'MOC-KHOA', name: 'Móc khoá', unit: 'cái', price: 15000, costPrice: 7000, sortOrder: 5 },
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
      await products.save(SAMPLE_PRODUCTS.map((p) => products.create(p)));
      console.log(`✔ ${SAMPLE_PRODUCTS.length} mặt hàng mẫu`);
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
