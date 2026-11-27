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
import { DonationType, OrderStatus, PaymentMethod } from './enums';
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

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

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

/** Nhật ký giao dịch từ webhook ngân hàng (SePay...) – chống xử lý trùng & đối soát */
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

  @Column({ type: 'jsonb' })
  raw: unknown;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('donations')
export class Donation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'shift_id', type: 'int', nullable: true })
  shiftId: number | null;

  @Column({ name: 'donor_name', type: 'varchar', length: 120 })
  donorName: string;

  @Column({ name: 'donor_phone', type: 'varchar', length: 20, nullable: true })
  donorPhone: string | null;

  @Column({ type: 'enum', enum: DonationType })
  type: DonationType;

  @Column({ type: 'int', default: 0 })
  amount: number;

  @Column({ name: 'payment_method', type: 'enum', enum: PaymentMethod, nullable: true })
  paymentMethod: PaymentMethod | null;

  @Column({ name: 'items_description', type: 'varchar', length: 1000, nullable: true })
  itemsDescription: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @Index()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Shift, { nullable: true })
  @JoinColumn({ name: 'shift_id' })
  shift: Shift | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;
}

@Entity('settings')
export class Setting {
  @Column({ type: 'varchar', length: 60, primary: true })
  key: string;

  @Column({ type: 'varchar', length: 1000 })
  value: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
