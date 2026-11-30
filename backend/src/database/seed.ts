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
  { code: 'G3', name: 'G3 – Văn phòng Đoàn', isSalesPoint: true },
  { code: 'XT', name: 'Kho Xuân Thuỷ', isSalesPoint: false },
  { code: 'HL', name: 'Kho Hoà Lạc', isSalesPoint: true, zone: 'HOA_LAC' as const },
];

const SAMPLE_PRODUCTS: Partial<Product>[] = [
  {
    sku: 'TEA-PLUS',
    name: 'Trà Ô Long Tea+',
    unit: 'chai',
    category: 'Đồ uống',
    price: 15000,
    costPrice: 9000,
    sortOrder: 1,
    imageUrl: 'https://product.hstatic.net/1000301274/product/_10100997__tra_oolong_tea___plus__450ml_chai_928f8b032b5147cbb82cfa2354eaf2d4_grande.png',
  },
  {
    sku: 'BONG-NGO',
    name: 'Bỏng ngô',
    unit: 'túi',
    category: 'Đồ ăn',
    price: 20000,
    costPrice: 10000,
    sortOrder: 2,
    imageUrl: 'https://images.unsplash.com/photo-1574894078563-01e879b89809?auto=format&fit=crop&w=400&q=80',
  },
  {
    sku: 'SU-KEM',
    name: 'Su kem',
    unit: 'hộp',
    category: 'Đồ ăn',
    price: 25000,
    costPrice: 15000,
    sortOrder: 3,
    imageUrl: 'https://images.unsplash.com/photo-1667804957728-fefedd4de4c4?auto=format&fit=crop&w=400&q=80',
  },
  {
    sku: 'KHAN-LEN',
    name: 'Khăn len',
    unit: 'cái',
    category: 'Phụ kiện',
    price: 50000,
    costPrice: 30000,
    sortOrder: 4,
    imageUrl: 'https://images.unsplash.com/photo-1737043818804-5b2654929779?auto=format&fit=crop&w=400&q=80',
  },
  {
    sku: 'MOC-KHOA',
    name: 'Móc khoá',
    unit: 'cái',
    category: 'Phụ kiện',
    price: 15000,
    costPrice: 7000,
    sortOrder: 5,
    imageUrl: 'https://images.unsplash.com/photo-1696245460888-4c0dfba77954?auto=format&fit=crop&w=400&q=80',
  },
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
