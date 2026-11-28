import { randomInt } from 'crypto';

/** Bỏ các ký tự dễ nhầm (0/O, 1/I/L) để khách gõ tay nội dung chuyển khoản không sai */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const CODE_PREFIX = { ORDER: 'MDA', DONATION: 'MDQ' } as const;

/** Tìm mã đơn (MDAxxxxxx) hoặc mã quyên góp (MDQxxxxxx) trong nội dung chuyển khoản */
export const PAYMENT_CODE_REGEX = /MD[AQ][A-HJKMNP-Z2-9]{6}/;

export function generateCode(prefix: string) {
  let s = prefix;
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/** Lỗi vi phạm unique của PostgreSQL trên một constraint/cột cụ thể */
export function isUniqueViolation(err: unknown, column?: string) {
  const e = err as { code?: string; detail?: string };
  return e?.code === '23505' && (!column || (e.detail ?? '').includes(column));
}

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD */
export const vnToday = (d: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
