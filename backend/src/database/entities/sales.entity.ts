import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Product, Warehouse } from './catalog.entity';
import { DonationStatus, OrderStatus, PaymentMethod } from './enums';
import { Shift } from './shift.entity';
import { User } from './user.entity';

@Entity('orders')
@Index(['status', 'createdAt'])
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  /** Mã đơn, đồng thời là nội dung chuyển khoản để đối soát (VD: MDA7K3P9Q) */
  @Column({ type: 'varchar', length: 20, unique: true })
  code: string;

  @Column({ name: 'warehouse_id', type: 'int' })
  warehouseId: number;

  @Index()
  @Column({ name: 'shift_id', type: 'int', nullable: true })
  shiftId: number | null;

  @Column({ name: 'buyer_name', type: 'varchar', length: 120 })
  buyerName: string;

  @Column({ name: 'buyer_phone', type: 'varchar', length: 20, nullable: true })
  buyerPhone: string | null;

  @Column({ name: 'payment_method', type: 'enum', enum: PaymentMethod })
  paymentMethod: PaymentMethod;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING_PAYMENT })
  status: OrderStatus;

  @Column({ name: 'total_amount', type: 'int' })
  totalAmount: number;

  /** Số tiền khách thực chuyển khi chuyển DƯ để quyên góp thêm (null = chuyển đúng tiền đơn). Phần dư vẫn nằm ở quỹ bán hàng – lead tài chính chuyển sang quỹ quyên góp sau */
  @Column({ name: 'paid_amount', type: 'int', nullable: true })
  paidAmount: number | null;

  /** Tiền THẬT về tài khoản ngân hàng (webhook GPM Pay/SePay) đã khớp đơn: số tiền & thời điểm ngân hàng ghi nhận */
  @Column({ name: 'bank_amount', type: 'int', nullable: true })
  bankAmount: number | null;

  @Column({ name: 'bank_at', type: 'timestamptz', nullable: true })
  bankAt: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  /** Mã do client sinh mỗi lần bấm thanh toán – chống tạo đơn trùng khi mạng chập chờn */
  @Column({ name: 'client_request_id', type: 'uuid', nullable: true, unique: true })
  clientRequestId: string | null;

  /** Mã giao dịch ngân hàng (khi xác nhận tự động qua webhook) */
  @Column({ name: 'payment_ref', type: 'varchar', length: 120, nullable: true })
  paymentRef: string | null;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @Column({ name: 'confirmed_by_id', type: 'int', nullable: true })
  confirmedById: number | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'cancel_reason', type: 'varchar', length: 500, nullable: true })
  cancelReason: string | null;

  @Index()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @ManyToOne(() => Shift, { nullable: true })
  @JoinColumn({ name: 'shift_id' })
  shift: Shift | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'confirmed_by_id' })
  confirmedBy: User | null;

  @OneToMany(() => OrderItem, (i) => i.order, { cascade: ['insert'] })
  items: OrderItem[];
}

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'order_id', type: 'int' })
  orderId: number;

  @Index()
  @Column({ name: 'product_id', type: 'int' })
  productId: number;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ name: 'unit_price', type: 'int' })
  unitPrice: number;

  @Column({ name: 'unit_cost', type: 'int', default: 0 })
  unitCost: number;

  @Column({ name: 'line_total', type: 'int' })
  lineTotal: number;

  @ManyToOne(() => Order, (o) => o.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @ManyToOne(() => Product)
  @JoinColumn({ name: 'product_id' })
  product: Product;
}

/** Nhật ký tiền về tài khoản từ webhook ngân hàng (GPM Pay / SePay) – chống xử lý trùng & đối soát */
@Entity('payment_transactions')
@Unique(['provider', 'externalId'])
export class PaymentTransaction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 30 })
  provider: string;

  @Column({ name: 'external_id', type: 'varchar', length: 120 })
  externalId: string;

  @Column({ type: 'int' })
  amount: number;

  @Column({ type: 'varchar', length: 500 })
  content: string;

  @Column({ name: 'matched_order_code', type: 'varchar', length: 20, nullable: true })
  matchedOrderCode: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  result: string | null;

  /** Mã giao dịch của ngân hàng (FT…) */
  @Column({ name: 'bank_ref', type: 'varchar', length: 60, nullable: true })
  bankRef: string | null;

  /** Thời điểm ngân hàng ghi nhận giao dịch */
  @Column({ name: 'transferred_at', type: 'timestamptz', nullable: true })
  transferredAt: Date | null;

  @Column({ type: 'jsonb' })
  raw: unknown;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('donations')
@Index(['status', 'createdAt'])
export class Donation {
  @PrimaryGeneratedColumn()
  id: number;

  /** Mã quyên góp, dùng làm nội dung chuyển khoản (VD: MDQ7K3P9Q) */
  @Column({ type: 'varchar', length: 20, unique: true })
  code: string;

  /** Điểm nhận quyên góp (G3 / GD4 / Hoà Lạc) */
  @Column({ name: 'warehouse_id', type: 'int', nullable: true })
  warehouseId: number | null;

  @ManyToOne(() => Warehouse, { nullable: true })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse | null;

  @Index()
  @Column({ name: 'shift_id', type: 'int', nullable: true })
  shiftId: number | null;

  @Column({ name: 'donor_name', type: 'varchar', length: 120 })
  donorName: string;

  @Column({ name: 'donor_phone', type: 'varchar', length: 20, nullable: true })
  donorPhone: string | null;

  /** Không bắt buộc: khách quét QR cố định, góp bao nhiêu tuỳ ý */
  @Column({ type: 'int', nullable: true })
  amount: number | null;

  @Column({ name: 'payment_method', type: 'enum', enum: PaymentMethod })
  paymentMethod: PaymentMethod;

  @Column({ type: 'enum', enum: DonationStatus, default: DonationStatus.PENDING_PAYMENT })
  status: DonationStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ name: 'client_request_id', type: 'uuid', nullable: true, unique: true })
  clientRequestId: string | null;

  @Column({ name: 'payment_ref', type: 'varchar', length: 120, nullable: true })
  paymentRef: string | null;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @Column({ name: 'confirmed_by_id', type: 'int', nullable: true })
  confirmedById: number | null;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'cancel_reason', type: 'varchar', length: 500, nullable: true })
  cancelReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Shift, { nullable: true })
  @JoinColumn({ name: 'shift_id' })
  shift: Shift | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'confirmed_by_id' })
  confirmedBy: User | null;
}

/**
 * Ảnh bill chuyển khoản. Mỗi đơn / khoản quyên góp có tối đa 1 bill (chụp lại = thay thế).
 * File lưu ở thư mục private, chỉ xem được khi đăng nhập.
 */
@Entity('payment_bills')
@Index(['createdAt'])
export class PaymentBill {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true, where: '"order_id" IS NOT NULL' })
  @Column({ name: 'order_id', type: 'int', nullable: true })
  orderId: number | null;

  @Index({ unique: true, where: '"donation_id" IS NOT NULL' })
  @Column({ name: 'donation_id', type: 'int', nullable: true })
  donationId: number | null;

  /** Đường dẫn tương đối trong thư mục lưu trữ */
  @Column({ name: 'file_key', type: 'varchar', length: 255 })
  fileKey: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 50 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes: number;

  @Column({ name: 'uploaded_by_id', type: 'int' })
  uploadedById: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Order, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order | null;

  @ManyToOne(() => Donation, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'donation_id' })
  donation: Donation | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'uploaded_by_id' })
  uploadedBy: User;
}

@Entity('settings')
export class Setting {
  @Column({ type: 'varchar', length: 60, primary: true })
  key: string;

  /** text: nội dung trang Hướng dẫn dài hơn 1000 ký tự (các cấu hình khác vẫn tự giới hạn 1000 khi ghi) */
  @Column({ type: 'text' })
  value: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
