/**
 * Giờ "mở" của ca bán đầu tiên trong ngày ở 1 điểm.
 * Khung Setup (dựng bàn, lấy hàng) trước ca 1 cũng là lúc khách tới → cho bán, ghi hàng lên bàn, vào ca
 * từ giờ bắt đầu Setup, đơn tính vào ca 1. Điểm không có Setup → mở sớm SETUP_FALLBACK_MIN phút.
 * Các ca sau giữ nguyên giờ.
 */
export const SETUP_FALLBACK_MIN = 60;

/** "08:00" ± phút → "HH:MM" (không vượt qua nửa đêm) */
export function shiftHm(hm: string, minutes: number): string {
  const [h, m] = hm.slice(0, 5).split(':').map(Number);
  const t = Math.min(Math.max(h * 60 + m + minutes, 0), 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/**
 * @param firstStart giờ bắt đầu ca bán đầu tiên trong ngày ("HH:MM")
 * @param setupStart giờ bắt đầu sớm nhất của ca hỗ trợ (đã công bố) trước ca đầu tiên, nếu có
 */
export function firstShiftOpen(firstStart: string, setupStart?: string | null): string {
  const first = firstStart.slice(0, 5);
  const setup = setupStart?.slice(0, 5);
  return setup && setup < first ? setup : shiftHm(first, -SETUP_FALLBACK_MIN);
}

/** SQL lấy giờ bắt đầu sớm nhất của Setup (đã công bố) trước ca bán đầu tiên của cùng điểm, cùng ngày – alias sc */
export const SETUP_START_SQL = `(SELECT left(min(x.start_time)::text, 5) FROM shift_schedules x
   WHERE x.warehouse_id = sc.warehouse_id AND x.date = sc.date AND x.kind = 'SUPPORT' AND x.published_at IS NOT NULL
     AND x.start_time < (SELECT min(y.start_time) FROM shift_schedules y
                          WHERE y.warehouse_id = sc.warehouse_id AND y.date = sc.date AND y.kind = 'SHIFT' AND y.published_at IS NOT NULL))`;

/** SQL: giờ bắt đầu ca bán đầu tiên (đã công bố) của cùng điểm, cùng ngày – alias sc */
export const FIRST_SHIFT_START_SQL = `(SELECT left(min(y.start_time)::text, 5) FROM shift_schedules y
   WHERE y.warehouse_id = sc.warehouse_id AND y.date = sc.date AND y.kind = 'SHIFT' AND y.published_at IS NOT NULL)`;
