import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Product, Warehouse } from './catalog.entity';
import { CheckPhase, ShiftStatus } from './enums';
import { User } from './user.entity';

@Entity('shifts')
@Index(['warehouseId', 'status'])
export class Shift {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'warehouse_id', type: 'int' })
  warehouseId: number;

  /** Trưởng ca */
  @Column({ name: 'lead_id', type: 'int' })
  leadId: number;

  @Column({ type: 'enum', enum: ShiftStatus, default: ShiftStatus.OPEN })
  status: ShiftStatus;

  /** Tiền mặt nhận bàn giao từ ca trước */
  @Column({ name: 'opening_cash', type: 'int', default: 0 })
  openingCash: number;

  @Column({ name: 'opening_note', type: 'varchar', length: 1000, nullable: true })
  openingNote: string | null;

  @Index()
  @Column({ name: 'opened_at', type: 'timestamptz', default: () => 'now()' })
  openedAt: Date;

  /** Tiền mặt dự kiến chốt tại thời điểm kết ca (không đổi nếu sau đó huỷ đơn) */
  @Column({ name: 'closing_cash_expected', type: 'int', nullable: true })
  closingCashExpected: number | null;

  /** Tiền mặt đếm thực tế khi kết ca */
  @Column({ name: 'closing_cash_counted', type: 'int', nullable: true })
  closingCashCounted: number | null;

  /** Tổng tiền chuyển khoản trưởng ca thấy trên quỹ khi kết ca (để đối chiếu) */
  @Column({ name: 'closing_transfer_counted', type: 'int', nullable: true })
  closingTransferCounted: number | null;

  @Column({ name: 'closing_note', type: 'varchar', length: 1000, nullable: true })
  closingNote: string | null;

  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'lead_id' })
  lead: User;

  @OneToMany(() => ShiftMember, (m) => m.shift)
  members: ShiftMember[];

  @OneToMany(() => ShiftStockCheck, (c) => c.shift)
  stockChecks: ShiftStockCheck[];
}

@Entity('shift_members')
export class ShiftMember {
  @PrimaryColumn({ name: 'shift_id', type: 'int' })
  shiftId: number;

  @PrimaryColumn({ name: 'user_id', type: 'int' })
  userId: number;

  @ManyToOne(() => Shift, (s) => s.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'shift_id' })
  shift: Shift;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;
}

/**
 * Kiểm đếm hàng đầu ca / cuối ca. Chênh lệch chỉ được GHI NHẬN,
 * không tự sửa tồn kho – admin xác minh rồi lập phiếu điều chỉnh.
 */
@Entity('shift_stock_checks')
@Unique(['shiftId', 'phase', 'productId'])
export class ShiftStockCheck {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'shift_id', type: 'int' })
  shiftId: number;

  @Column({ type: 'enum', enum: CheckPhase })
  phase: CheckPhase;

  @Column({ name: 'product_id', type: 'int' })
  productId: number;

  @Column({ name: 'expected_qty', type: 'int' })
  expectedQty: number;

  @Column({ name: 'actual_qty', type: 'int' })
  actualQty: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @ManyToOne(() => Shift, (s) => s.stockChecks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'shift_id' })
  shift: Shift;

  @ManyToOne(() => Product)
  @JoinColumn({ name: 'product_id' })
  product: Product;
}
