import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Kho / điểm bán (G3, GD4, Hoà Lạc...) */
@Entity('warehouses')
export class Warehouse {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 30, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  address: string | null;

  /** true = điểm bán (mở ca trực được); false = chỉ là kho chứa */
  @Column({ name: 'is_sales_point', default: true })
  isSalesPoint: boolean;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  /** Khu vực: nội thành hay Hoà Lạc – quyết định nhân sự khoá nào trực ở đây */
  @Column({ type: 'varchar', length: 10, default: 'CITY' })
  zone: 'CITY' | 'HOA_LAC';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 40, unique: true })
  sku: string;

  @Column({ type: 'varchar', length: 160 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: 'cái' })
  unit: string;

  /** Danh mục hiển thị ở màn bán hàng (Đồ ăn, Đồ uống...) */
  @Index()
  @Column({ type: 'varchar', length: 60, nullable: true })
  category: string | null;

  /** Giá bán (VND) */
  @Column({ type: 'int' })
  price: number;

  /** Giá vốn (VND) để tính lãi quyên góp */
  @Column({ name: 'cost_price', type: 'int', default: 0 })
  costPrice: number;

  @Column({ name: 'low_stock_threshold', type: 'int', default: 5 })
  lowStockThreshold: number;

  @Column({ name: 'image_url', type: 'varchar', length: 500, nullable: true })
  imageUrl: string | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  /** Admin đã xoá mặt hàng nhưng còn lịch sử bán / kho → ẩn khỏi mọi danh sách, giữ tên cho đơn cũ */
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/** Tồn kho hiện tại theo (kho, mặt hàng). Luôn thay đổi kèm 1 StockMovement. */
@Entity('stocks')
@Index(['productId'])
export class Stock {
  @PrimaryColumn({ name: 'warehouse_id', type: 'int' })
  warehouseId: number;

  @PrimaryColumn({ name: 'product_id', type: 'int' })
  productId: number;

  @Column({ type: 'int', default: 0 })
  quantity: number;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @ManyToOne(() => Product)
  @JoinColumn({ name: 'product_id' })
  product: Product;
}
