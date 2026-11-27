export type Role = 'ADMIN' | 'MEMBER';
export type PaymentMethod = 'CASH' | 'TRANSFER';
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED';
export type ShiftStatus = 'OPEN' | 'CLOSED';
export type TransferStatus = 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';
export type DonationType = 'MONEY' | 'ITEM';
export type MovementType =
  | 'RECEIPT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'TRANSFER_CANCEL'
  | 'SALE'
  | 'SALE_CANCEL'
  | 'ADJUSTMENT';

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserRef {
  id: number;
  fullName: string;
  username?: string;
}

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
}

export interface User extends AuthUser {
  phone: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface Warehouse {
  id: number;
  code: string;
  name: string;
  address: string | null;
  isSalesPoint: boolean;
  isActive: boolean;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  unit: string;
  price: number;
  costPrice: number;
  lowStockThreshold: number;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface StockRow {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  price: number;
  lowStockThreshold: number;
  warehouseId: number;
  quantity: number;
}

export interface ProductRef {
  id: number;
  name: string;
  unit: string;
  sku?: string;
}

export interface StockMovement {
  id: number;
  type: MovementType;
  warehouseId: number;
  productId: number;
  quantity: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: number | null;
  note: string | null;
  createdAt: string;
  product: ProductRef;
  warehouse: { id: number; name: string };
  createdBy: UserRef;
}

export interface StockReceipt {
  id: number;
  warehouseId: number;
  supplier: string | null;
  note: string | null;
  totalCost: number;
  createdAt: string;
  warehouse: { id: number; name: string };
  createdBy: UserRef;
  items: { id: number; productId: number; quantity: number; unitCost: number; product: ProductRef }[];
}

export interface StockTransfer {
  id: number;
  fromWarehouseId: number;
  toWarehouseId: number;
  status: TransferStatus;
  note: string | null;
  receiveNote: string | null;
  createdAt: string;
  receivedAt: string | null;
  fromWarehouse: { id: number; name: string };
  toWarehouse: { id: number; name: string };
  createdBy: UserRef;
  receivedBy: UserRef | null;
  createdById: number;
  items: {
    id: number;
    productId: number;
    quantity: number;
    receivedQuantity: number | null;
    product: ProductRef;
  }[];
}

export interface ShiftSummary {
  openingCash: number;
  cashSales: number;
  transferSales: number;
  paidOrders: number;
  pendingOrders: number;
  pendingAmount: number;
  cancelledOrders: number;
  cashDonations: number;
  transferDonations: number;
  itemDonations: number;
  expectedCash: number;
  currentExpectedCash: number;
  closingCashCounted: number | null;
  cashDifference: number | null;
}

export interface StockCheck {
  id: number;
  phase: 'OPENING' | 'CLOSING';
  productId: number;
  expectedQty: number;
  actualQty: number;
  note: string | null;
  product: ProductRef;
}

export interface Shift {
  id: number;
  warehouseId: number;
  leadId: number;
  status: ShiftStatus;
  openingCash: number;
  openingNote: string | null;
  openedAt: string;
  closingCashCounted: number | null;
  closingNote: string | null;
  closedAt: string | null;
  warehouse: { id: number; name: string; code: string };
  lead: UserRef;
  members: { shiftId: number; userId: number; user: UserRef }[];
  stockChecks?: StockCheck[];
  summary?: ShiftSummary;
}

export interface Discrepancy {
  productId: number;
  productName: string;
  expectedQty: number;
  actualQty: number;
  diff: number;
}

export interface PaymentInfo {
  qrUrl: string | null;
  bankName: string;
  accountNo: string;
  accountName: string;
  amount: number;
  content: string;
}

export interface Order {
  id: number;
  code: string;
  warehouseId: number;
  shiftId: number | null;
  buyerName: string;
  buyerPhone: string | null;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  totalAmount: number;
  note: string | null;
  paymentRef: string | null;
  createdById: number;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  warehouse: { id: number; name: string };
  createdBy: UserRef;
  confirmedBy: UserRef | null;
  items: {
    id: number;
    productId: number;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    product: ProductRef;
  }[];
  payment?: PaymentInfo | null;
}

export interface Donation {
  id: number;
  shiftId: number | null;
  donorName: string;
  donorPhone: string | null;
  type: DonationType;
  amount: number;
  paymentMethod: PaymentMethod | null;
  itemsDescription: string | null;
  note: string | null;
  createdAt: string;
  createdBy: UserRef;
  shift: { id: number; warehouse: { id: number; name: string } } | null;
}

export interface PaymentSettings {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
}

export interface Dashboard {
  totals: {
    revenue: number;
    cashRevenue: number;
    transferRevenue: number;
    paidOrders: number;
    pendingOrders: number;
    pendingAmount: number;
    cancelledOrders: number;
    grossProfit: number;
  };
  donations: { moneyTotal: number; moneyCount: number; itemCount: number };
  byDay: { date: string; revenue: number; orders: number }[];
  topProducts: { productId: number; name: string; unit: string; quantity: number; revenue: number }[];
  byWarehouse: { warehouseId: number; name: string; revenue: number; orders: number }[];
  lowStock: {
    productId: number;
    name: string;
    unit: string;
    warehouseId: number;
    warehouseName: string;
    quantity: number;
    threshold: number;
  }[];
  pendingTransfers: number;
}
