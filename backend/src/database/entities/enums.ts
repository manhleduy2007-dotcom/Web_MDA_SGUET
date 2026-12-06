export enum Role {
  ADMIN = 'ADMIN',
  MEMBER = 'MEMBER',
}

export enum MovementType {
  RECEIPT = 'RECEIPT', // Nhập hàng
  TRANSFER_OUT = 'TRANSFER_OUT', // Xuất chuyển kho
  TRANSFER_IN = 'TRANSFER_IN', // Nhận chuyển kho
  TRANSFER_CANCEL = 'TRANSFER_CANCEL', // Hoàn hàng khi huỷ phiếu chuyển
  SALE = 'SALE', // Bán hàng
  SALE_CANCEL = 'SALE_CANCEL', // Hoàn hàng khi huỷ đơn
  ADJUSTMENT = 'ADJUSTMENT', // Điều chỉnh kiểm kê / hư hỏng
}

export enum TransferStatus {
  IN_TRANSIT = 'IN_TRANSIT',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum ShiftStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

export enum CheckPhase {
  OPENING = 'OPENING',
  CLOSING = 'CLOSING',
}

export enum PaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
}

export enum OrderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}

export enum DonationStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
}

/** Hai quỹ nhận tiền riêng biệt */
export enum FundType {
  SALES = 'SALES',
  DONATION = 'DONATION',
}

/** Khu vực trực: nội thành (Xuân Thuỷ: G3, GD4) hoặc Hoà Lạc */
export enum Zone {
  CITY = 'CITY',
  HOA_LAC = 'HOA_LAC',
}

/** SHIFT = ca bán (mở ca được); SUPPORT = hỗ trợ setup / thu dọn */
export enum ScheduleKind {
  SHIFT = 'SHIFT',
  SUPPORT = 'SUPPORT',
}

export enum RoundStatus {
  OPEN = 'OPEN', // nhân sự đang báo lịch rảnh
  CLOSED = 'CLOSED', // hết hạn báo, admin đang xếp / đã công bố
}

export enum SwapStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  DECLINED = 'DECLINED',
  CANCELLED = 'CANCELLED',
}
