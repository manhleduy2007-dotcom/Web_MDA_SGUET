import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Product, Warehouse } from './catalog.entity';
import { MovementType, TransferStatus } from './enums';
import { User } from './user.entity';

/** Sổ cái biến động kho – mọi thay đổi tồn kho đều phải ghi 1 dòng ở đây */
@Entity('stock_movements')
@Index(['warehouseId', 'createdAt'])
@Index(['productId', 'createdAt'])
@Index(['referenceType', 'referenceId'])
export class StockMovement {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'enum', enum: MovementType })
  type: MovementType;

  @Column({ name: 'warehouse_id', type: 'int' })
  warehouseId: number;

  @Column({ name: 'product_id', type: 'int' })
  productId: number;

  /** + nhập vào, - xuất ra */
  @Column({ type: 'int' })
  quantity: number;

  @Column({ name: 'balance_after', type: 'int' })
  balanceAfter: number;

  @Column({ name: 'reference_type', type: 'varchar', length: 30, nullable: true })
  referenceType: string | null;

  @Column({ name: 'reference_id', type: 'int', nullable: true })
  referenceId: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @ManyToOne(() => Product)
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;
}

/** Phiếu nhập hàng (từ nguồn hàng / nhà cung cấp) */
@Entity('stock_receipts')
export class StockReceipt {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'warehouse_id', type: 'int' })
  warehouseId: number;

  @Column({ type: 'varchar', length: 160, nullable: true })
  supplier: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ name: 'total_cost', type: 'int', default: 0 })
  totalCost: number;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @Index()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;

  @OneToMany(() => StockReceiptItem, (i) => i.receipt, { cascade: ['insert'] })
  items: StockReceiptItem[];
}

@Entity('stock_receipt_items')
export class StockReceiptItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'receipt_id', type: 'int' })
  receiptId: number;

  @Column({ name: 'product_id', type: 'int' })
  productId: number;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ name: 'unit_cost', type: 'int', default: 0 })
  unitCost: number;

  @ManyToOne(() => StockReceipt, (r) => r.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'receipt_id' })
  receipt: StockReceipt;

  @ManyToOne(() => Product)
  @JoinColumn({ name: 'product_id' })
  product: Product;
}

/** Phiếu chuyển kho 2 bước: tạo (trừ kho nguồn) -> nhận (cộng kho đích) */
@Entity('stock_transfers')
@Index(['status', 'createdAt'])
export class StockTransfer {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'from_warehouse_id', type: 'int' })
  fromWarehouseId: number;

  @Column({ name: 'to_warehouse_id', type: 'int' })
  toWarehouseId: number;

  @Column({ type: 'enum', enum: TransferStatus, default: TransferStatus.IN_TRANSIT })
  status: TransferStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ name: 'receive_note', type: 'varchar', length: 500, nullable: true })
  receiveNote: string | null;

  @Column({ name: 'created_by_id', type: 'int' })
  createdById: number;

  @Column({ name: 'received_by_id', type: 'int', nullable: true })
  receivedById: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'received_at', type: 'timestamptz', nullable: true })
  receivedAt: Date | null;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'from_warehouse_id' })
  fromWarehouse: Warehouse;

  @ManyToOne(() => Warehouse)
  @JoinColumn({ name: 'to_warehouse_id' })
  toWarehouse: Warehouse;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'received_by_id' })
  receivedBy: User | null;

  @OneToMany(() => StockTransferItem, (i) => i.transfer, { cascade: ['insert'] })
  items: StockTransferItem[];
}

@Entity('stock_transfer_items')
export class StockTransferItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'transfer_id', type: 'int' })
  transferId: number;

  @Column({ name: 'product_id', type: 'int' })
  productId: number;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ name: 'received_quantity', type: 'int', nullable: true })
  receivedQuantity: number | null;

  @ManyToOne(() => StockTransfer, (t) => t.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transfer_id' })
  transfer: StockTransfer;

  @ManyToOne(() => Product)
  @JoinColumn({ name: 'product_id' })
  product: Product;
}
