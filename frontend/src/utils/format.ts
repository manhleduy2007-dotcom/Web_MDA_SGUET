import dayjs from 'dayjs';
import type { DonationStatus, MovementType, OrderStatus, PaymentMethod, ShiftStatus, TransferStatus } from '../api/types';

const vnd = new Intl.NumberFormat('vi-VN');
export const money = (n: number | null | undefined) => `${vnd.format(n ?? 0)}đ`;
export const dateTime = (s: string | null | undefined) => (s ? dayjs(s).format('HH:mm DD/MM/YYYY') : '—');
export const time = (s: string | null | undefined) => (s ? dayjs(s).format('HH:mm') : '—');

/** Ngày hiện tại theo múi giờ Việt Nam (YYYY-MM-DD), khớp với backend vnToday() */
export function vnToday(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return dayjs().format('YYYY-MM-DD');
  }
}

/** Giờ hiện tại theo múi giờ Việt Nam (HH:mm) */
export function vnNowHm(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return dayjs().format('HH:mm');
  }
}

/** Parser/formatter cho InputNumber kiểu tiền VND */
export const moneyInput = {
  formatter: (v?: string | number) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
  parser: (v?: string) => Number((v ?? '').replace(/\D/g, '')) as unknown as 0,
};

export type StatusTone = 'ok' | 'warn' | 'danger' | 'info' | 'brand' | 'neutral';
export type LocTheme = 'ocean' | 'g3' | 'hola';
export type LocTone = 'brand' | 'cyan' | 'amber' | 'palm';

interface LocLike {
  code?: string | null;
  name?: string | null;
  zone?: string | null;
}

const isHola = (loc?: LocLike | null) =>
  !!loc &&
  (loc.code?.toUpperCase() === 'HL' ||
    loc.code?.toUpperCase() === 'HOLA' ||
    loc.zone === 'HOA_LAC' ||
    /ho[aà]\s*l[ạa]c/i.test(loc.name ?? ''));

/** Chuẩn hoá mã viết tắt hiển thị cho điểm bán (Hoà Lạc → HOLA) */
export function locDisplayCode(loc?: LocLike | null): string {
  if (!loc) return '';
  if (isHola(loc)) return 'HOLA';
  return loc.code ?? '';
}

/** Chuẩn hoá tên đầy đủ hiển thị cho thẻ địa điểm (HL / Kho Hoà Lạc → HOLA – Kho Hoà Lạc) */
export function locDisplayName(loc?: LocLike | null): string {
  if (!loc) return '';
  const raw = (loc.name ?? '').trim();
  if (isHola(loc)) {
    const cleaned = raw.replace(/^(HL|HOLA)\s*[–-]\s*/i, '').trim() || 'Kho Hoà Lạc';
    return `HOLA – ${cleaned}`;
  }
  return raw;
}

/** Ánh xạ vị trí trực sang bộ màu toàn trang: G3 = Cam, GD4 = Xanh nước biển, Hoà Lạc (HOLA) = Vàng */
export function locThemeOf(loc?: LocLike | null): LocTheme {
  if (!loc) return 'ocean';
  if (loc.code?.toUpperCase() === 'G3') return 'g3';
  if (isHola(loc)) return 'hola';
  return 'ocean';
}

/** Tông màu cố định của nút/thẻ chọn vị trí (không phụ thuộc thứ tự mảng API) */
export function locToneOf(loc?: LocLike | null): LocTone {
  const t = locThemeOf(loc);
  return t === 'g3' ? 'brand' : t === 'hola' ? 'amber' : 'cyan';
}

export const ORDER_STATUS: Record<OrderStatus, { label: string; color: string; tone: StatusTone }> = {
  PENDING_PAYMENT: { label: 'Chờ thanh toán', color: 'gold', tone: 'warn' },
  PAID: { label: 'Đã thanh toán', color: 'green', tone: 'ok' },
  CANCELLED: { label: 'Đã huỷ', color: 'default', tone: 'neutral' },
};

export const DONATION_STATUS: Record<DonationStatus, { label: string; color: string; tone: StatusTone }> = {
  PENDING_PAYMENT: { label: 'Chờ xác nhận', color: 'gold', tone: 'warn' },
  CONFIRMED: { label: 'Đã nhận', color: 'green', tone: 'ok' },
  CANCELLED: { label: 'Đã huỷ', color: 'default', tone: 'neutral' },
};

export const SHIFT_STATUS: Record<ShiftStatus, { label: string; color: string; tone: StatusTone }> = {
  OPEN: { label: 'Đang mở', color: 'green', tone: 'ok' },
  CLOSED: { label: 'Đã kết ca', color: 'default', tone: 'neutral' },
};

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  CASH: 'Tiền mặt',
  TRANSFER: 'Chuyển khoản',
};

export const TRANSFER_STATUS: Record<TransferStatus, { label: string; color: string; tone: StatusTone }> = {
  IN_TRANSIT: { label: 'Đang chuyển', color: 'cyan', tone: 'info' },
  RECEIVED: { label: 'Đã nhận', color: 'green', tone: 'ok' },
  CANCELLED: { label: 'Đã huỷ', color: 'default', tone: 'neutral' },
};

export const MOVEMENT_TYPE: Record<MovementType, { label: string; color: string; tone: StatusTone }> = {
  RECEIPT: { label: 'Nhập hàng', color: 'green', tone: 'ok' },
  TRANSFER_OUT: { label: 'Chuyển đi', color: 'orange', tone: 'warn' },
  TRANSFER_IN: { label: 'Nhận chuyển', color: 'cyan', tone: 'info' },
  TRANSFER_CANCEL: { label: 'Huỷ chuyển', color: 'default', tone: 'neutral' },
  SALE: { label: 'Bán', color: 'gold', tone: 'brand' },
  SALE_CANCEL: { label: 'Huỷ đơn', color: 'default', tone: 'neutral' },
  ADJUSTMENT: { label: 'Điều chỉnh', color: 'blue', tone: 'info' },
};

/** "Nguyễn Đức Mạnh" → "M" (chữ đầu của tên gọi) – dùng cho avatar */
export const initials = (name?: string) => (name?.trim().split(/\s+/).pop()?.[0] ?? '?').toUpperCase();
