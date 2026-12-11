export type Role = 'ADMIN' | 'MEMBER';
export type PaymentMethod = 'CASH' | 'TRANSFER';
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED';
export type ShiftStatus = 'OPEN' | 'CLOSED';
export type TransferStatus = 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';
export type DonationStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED';
export type FundType = 'SALES' | 'DONATION';
export type QrMode = 'VIETQR' | 'MOMO_FUND' | 'STATIC_QR' | 'NONE';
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

export type Zone = 'CITY' | 'HOA_LAC';

export interface User extends AuthUser {
  phone: string | null;
  department: string | null;
  email: string | null;
  cohort: string | null;
  zone: Zone | null;
  isActive: boolean;
  /** tự đăng ký, chờ admin duyệt */
  pending?: boolean;
  createdAt: string;
}

export interface Warehouse {
  id: number;
  code: string;
  name: string;
  address: string | null;
  isSalesPoint: boolean;
  isActive: boolean;
  zone: Zone;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  unit: string;
  category: string | null;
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
  category: string | null;
  imageUrl: string | null;
  lowStockThreshold: number;
  warehouseId: number;
  quantity: number;
  /** Mặt hàng đã từng nhập/chuyển về điểm này (có dòng tồn kho) – điểm bán chỉ hiện các món này */
  stocked: boolean;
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
  expectedCash: number;
  currentExpectedCash: number;
  closingCashCounted: number | null;
  cashDifference: number | null;
  transferOrders: number;
  transferMissingBills: number;
  closingTransferCounted: number | null;
  transferDifference: number | null;
  items: ItemStat[];
}

export interface ItemStat {
  productId: number;
  name: string;
  unit: string;
  quantity: number;
  revenue: number;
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
  closingTransferCounted: number | null;
  closingNote: string | null;
  closedAt: string | null;
  warehouse: { id: number; name: string; code: string };
  lead: UserRef;
  scheduleId?: number | null;
  schedule?: { id: number; label: string; startTime: string; endTime: string; date: string } | null;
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
  fund: FundType;
  fundName: string;
  mode: QrMode;
  qrUrl: string | null;
  qrHasAmount: boolean;
  bankName: string;
  accountNo: string;
  accountName: string;
  fundLink: string;
  amount: number | null;
  content: string;
}

export interface BillRef {
  id: number;
  createdAt: string;
  uploadedBy: UserRef;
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
  /** Khách chuyển dư để quyên góp: số tiền thực chuyển (null = đúng tiền đơn) */
  paidAmount?: number | null;
  /** Tiền THẬT về tài khoản ngân hàng đã khớp đơn (webhook GPM Pay) */
  bankAmount?: number | null;
  bankAt?: string | null;
  /** Chi tiết đơn: đang bật tự xác nhận qua ngân hàng */
  bankAuto?: boolean;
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
  bill?: BillRef | null;
  billId?: number | null;
  requireBill?: boolean;
}

export interface Donation {
  id: number;
  code: string;
  shiftId: number | null;
  donorName: string;
  donorPhone: string | null;
  /** Không bắt buộc – khách quét QR cố định, góp tuỳ tâm */
  amount: number | null;
  paymentMethod: PaymentMethod;
  status: DonationStatus;
  warehouseId?: number | null;
  warehouse?: { id: number; code: string; name: string } | null;
  note: string | null;
  createdAt: string;
  confirmedAt: string | null;
  cancelReason: string | null;
  createdById: number;
  createdBy: UserRef;
  confirmedBy: UserRef | null;
  shift: { id: number; warehouse: { id: number; name: string } } | null;
  payment?: PaymentInfo | null;
  bill?: BillRef | null;
  billId?: number | null;
  requireBill?: boolean;
}

export interface FundSettings {
  mode: QrMode;
  displayName: string;
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  fundLink: string;
  qrImageUrl: string | null;
  /** Nội dung mã QR tĩnh đọc từ ảnh (chế độ MOMO_FUND) */
  qrPayload: string;
}

export interface AppSettings {
  funds: Record<FundType, FundSettings>;
  general: { requireBillForTransfer: boolean; bankAutoConfirm?: boolean };
}

export interface BillRow {
  billId: number;
  kind: 'ORDER' | 'DONATION';
  refId: number;
  code: string;
  customerName: string;
  itemsSummary: string;
  amount: number;
  status: string;
  sellerId: number;
  sellerName: string;
  uploadedByName: string;
  shiftId: number | null;
  warehouseName: string | null;
  warehouseId: number | null;
  createdAt: string;
  billAt: string;
}

export interface DailyRow {
  date: string;
  orders: number;
  cash: number;
  transfer: number;
  revenue: number;
  profit: number;
  donationCash: number;
  donationTransfer: number;
  items: ItemStat[];
}

export interface ShiftReportRow {
  shiftId: number;
  date: string;
  warehouseName: string;
  leadName: string;
  openedAt: string;
  closedAt: string | null;
  status: ShiftStatus;
  orders: number;
  cancelledOrders: number;
  cash: number;
  transfer: number;
  revenue: number;
  donationCash: number;
  donationTransfer: number;
  openingCash: number;
  expectedCash: number;
  closingCashCounted: number | null;
  cashDifference: number | null;
  closingTransferCounted: number | null;
  transferDifference: number | null;
  transferMissingBills: number;
  items: ItemStat[];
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
    itemsSold: number;
  };
  donations: { moneyTotal: number; moneyCount: number; pendingCount: number };
  byDay: { date: string; revenue: number; orders: number }[];
  topProducts: { productId: number; name: string; unit: string; imageUrl: string | null; quantity: number; revenue: number }[];
  byHour: { hour: number; revenue: number; orders: number }[];
  byWarehouse: { warehouseId: number; name: string; revenue: number; orders: number }[];
  emptyPoints: { warehouseId: number; name: string }[];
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

export interface ScheduleView {
  id: number;
  date: string;
  warehouseId: number;
  warehouseName: string;
  label: string;
  startTime: string;
  endTime: string;
  note: string | null;
  slot: string | null;
  kind: 'SHIFT' | 'SUPPORT';
  published: boolean;
  roundId: number | null;
  lead: UserRef | null;
  members: UserRef[];
  shift: { id: number; status: ShiftStatus; openedAt: string; closedAt: string | null; leadName: string } | null;
}

export interface LocationOverview {
  warehouseId: number;
  code: string;
  name: string;
  address: string | null;
  openShift: { id: number; openedAt: string; leadName: string; scheduleLabel: string | null; members: UserRef[] } | null;
  schedules: ScheduleView[];
  stats: {
    orders: number;
    revenue: number;
    cash: number;
    transfer: number;
    pendingOrders: number;
    bills: number;
    transferMissingBills: number;
    donations: number;
  };
}

export interface BillShiftGroup {
  shiftId: number | null;
  label: string;
  warehouseName: string | null;
  leadName: string | null;
  openedAt: string | null;
  closedAt: string | null;
  status: ShiftStatus | null;
  members: string[];
  stats: { bills: number; billAmount: number; transferOrders: number; transferAmount: number; missingBills: number };
  bills: BillRow[];
}

export interface BillDayGroup {
  date: string;
  bills: number;
  amount: number;
  shifts: BillShiftGroup[];
}

// ---------------- Lịch rảnh · xếp ca · đổi ca ----------------

export interface SlotDef {
  key: string;
  label: string;
  startTime: string;
  endTime: string;
  kind: 'SHIFT' | 'SUPPORT';
}

export interface Round {
  id: number;
  title: string;
  dates: string[];
  deadline: string;
  zone: Zone | null;
  status: 'OPEN' | 'CLOSED';
  publishedAt: string | null;
  locked: boolean;
  mySubmittedAt?: string | null;
  myCount?: number;
  submitted?: number;
  eligible?: number;
}

export interface MyAvailability {
  round: Round;
  slots: SlotDef[];
  entries: { date: string; slot: string }[];
  submittedAt: string | null;
  note: string | null;
}

export interface RoundSummary {
  round: Round;
  slots: SlotDef[];
  counts: Record<string, number>;
  users: {
    id: number;
    fullName: string;
    cohort: string | null;
    zone: Zone | null;
    submittedAt: string | null;
    note: string | null;
    entries: string[];
    assigned: number;
  }[];
}

export interface RoundBoard {
  round: Round;
  slots: SlotDef[];
  warehouses: { id: number; code: string; name: string; zone: Zone }[];
  schedules: ScheduleView[];
}

export interface MyShift extends ScheduleView {
  isLead: boolean;
  canSwap: boolean;
  pendingSwap: { id: number; scheduleId: number; toName: string | null } | null;
}

export interface SwapCandidate {
  id: number;
  fullName: string;
  cohort: string | null;
  free: boolean;
  shifts: number;
}

export interface SwapRow {
  id: number;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
  note: string | null;
  createdAt: string;
  respondedAt: string | null;
  scheduleId: number;
  fromUserId: number;
  fromName: string;
  toUserId: number | null;
  toName: string | null;
  acceptedByName: string | null;
  date: string;
  label: string;
  startTime: string;
  endTime: string;
  warehouseName: string;
  isLead: boolean;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface Profile {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  department: string | null;
  cohort: string | null;
  email: string | null;
  phone: string | null;
  zone: Zone | null;
  createdAt: string;
  stats: { upcomingShifts: number; shiftsWorked: number; ordersSold: number; salesAmount: number; donationsReceived: number };
}

/** Ca trực của tôi hôm nay (GET /duty/me) */
export interface DutyItem {
  scheduleId: number;
  label: string;
  date: string;
  startTime: string;
  endTime: string;
  warehouse: { id: number; code: string; name: string };
  isLead: boolean;
  leadName: string | null;
  memberNames: string[];
  shiftId: number | null;
  checkedIn: boolean;
  /** Ca đã ghi hàng mang lên bàn chưa */
  hasFill: boolean;
  canCheckIn: boolean;
  selling: boolean;
  inGrace: boolean;
  startsAt: string;
  endsAt: string;
  sellUntil: string;
}
