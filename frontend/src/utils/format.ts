import dayjs from './dayjs';
import type { MovementType, OrderStatus, PaymentMethod, TransferStatus } from '../api/types';

const vnd = new Intl.NumberFormat('vi-VN');
export const money = (n: number | null | undefined) => `${vnd.format(n ?? 0)}đ`;
export const dateTime = (s: string | null | undefined) => (s ? dayjs(s).format('HH:mm DD/MM/YYYY') : '—');
export const time = (s: string | null | undefined) => (s ? dayjs(s).format('HH:mm') : '—');

/** Parser/formatter cho InputNumber kiểu tiền VND */
export const moneyInput = {
  formatter: (v?: string | number) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
  parser: (v?: string) => Number((v ?? '').replace(/\D/g, '')) as unknown as 0,
};

export const ORDER_STATUS: Record<OrderStatus, { label: string; color: string }> = {
  PENDING_PAYMENT: { label: 'Chờ thanh toán', color: 'gold' },
  PAID: { label: 'Đã thanh toán', color: 'green' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
};

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  CASH: 'Tiền mặt',
  TRANSFER: 'Chuyển khoản',
};

export const TRANSFER_STATUS: Record<TransferStatus, { label: string; color: string }> = {
  IN_TRANSIT: { label: 'Đang chuyển', color: 'processing' },
  RECEIVED: { label: 'Đã nhận', color: 'green' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
};

export const MOVEMENT_TYPE: Record<MovementType, { label: string; color: string }> = {
  RECEIPT: { label: 'Nhập hàng', color: 'green' },
  TRANSFER_OUT: { label: 'Chuyển đi', color: 'orange' },
  TRANSFER_IN: { label: 'Nhận chuyển', color: 'cyan' },
  TRANSFER_CANCEL: { label: 'Huỷ chuyển', color: 'default' },
  SALE: { label: 'Bán', color: 'red' },
  SALE_CANCEL: { label: 'Huỷ đơn', color: 'default' },
  ADJUSTMENT: { label: 'Điều chỉnh', color: 'purple' },
};

/** "Nguyễn Đức Mạnh" → "M" (chữ đầu của tên gọi) – dùng cho avatar */
export const initials = (name?: string) => (name?.trim().split(/\s+/).pop()?.[0] ?? '?').toUpperCase();

/** Số tiền quyên góp: không ghi số tiền → "Tuỳ tâm" */
export const donationAmount = (v: number | null | undefined) => (v ? money(v) : 'Tuỳ tâm');
