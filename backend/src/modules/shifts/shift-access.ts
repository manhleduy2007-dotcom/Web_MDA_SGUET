import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from '../../common/auth';
import { assertWarehouseVisible } from '../../common/zones';
import { vnToday } from '../../common/codes';
import { Shift, ShiftMember, ShiftStatus } from '../../database/entities';
import { firstShiftOpen, SETUP_START_SQL } from './shift-window';

/**
 * Ca mà đơn bán ra được TÍNH VÀO – theo GIỜ BÁN, không theo người bán.
 *  - Ai cùng khu cũng bán được (S14↓: G3, GD4; S15: Hoà Lạc) – không cần có tên trong ca hay bấm "Vào ca".
 *  - Đơn tính vào ca có khung giờ đúng lúc bán tại điểm đó (ca 1 xong, người ca 2 chưa tới mà có khách
 *    → ai đang ở đó bán, đơn tính cho ca 2).
 *  - Ca 1 mở từ giờ Setup (dựng bàn, lấy hàng – thường 7h): bán lúc đó tính thẳng vào ca 1 (xem shift-window.ts).
 *  - Ngoài mọi khung giờ (thu dọn sau ca cuối, khoảng trống giữa 2 ca) → ca GẦN NHẤT.
 *  - Hôm nay điểm này không có ca nào → null ("ngoài ca", admin đối soát).
 *  - Ca chưa ai "Vào ca" thì tự tạo (ca vẫn tự kết thúc theo giờ).
 */
export interface SellingTarget {
  scheduleId: number;
  label: string;
  start: string;
  end: string;
  leadId: number | null;
  leadName: string | null;
  /** true = đang trong khung giờ ca; false = ngoài giờ, tính vào ca gần nhất */
  inWindow: boolean;
  hasFill: boolean;
}

/** Lịch ca (theo giờ) mà đơn bán lúc này ở điểm này sẽ tính vào – không ghi gì vào DB */
export async function sellingTarget(db: DataSource | EntityManager, warehouseId: number): Promise<SellingTarget | null> {
  const schedules: (Omit<SellingTarget, 'inWindow'> & { date: string; setupStart: string | null })[] = await db.query(
    `SELECT sc.id AS "scheduleId", sc.label, to_char(sc.date, 'YYYY-MM-DD') AS date, left(sc.start_time, 5) AS start,
            ${SETUP_START_SQL} AS "setupStart",
            left(sc.end_time, 5) AS "end", sc.lead_id AS "leadId", u.full_name AS "leadName",
            EXISTS (SELECT 1 FROM table_fills f WHERE f.schedule_id = sc.id) AS "hasFill"
       FROM shift_schedules sc LEFT JOIN users u ON u.id = sc.lead_id
      WHERE sc.warehouse_id = $1 AND sc.date = $2 AND sc.kind = 'SHIFT' AND sc.published_at IS NOT NULL
      ORDER BY sc.start_time`,
    [warehouseId, vnToday()],
  );
  if (!schedules.length) return null;
  const now = Date.now();
  const at = (date: string, hm: string) => new Date(`${date}T${hm}:00+07:00`).getTime();
  // Ca đầu tiên trong ngày mở sớm từ giờ Setup
  const open = (sc: (typeof schedules)[number]) => (sc === schedules[0] ? firstShiftOpen(sc.start, sc.setupStart) : sc.start);
  // Khoảng cách (ms) từ lúc bán tới khung giờ ca: 0 = đang trong ca
  const dist = (sc: (typeof schedules)[number]) => {
    const start = at(sc.date, open(sc));
    const end = at(sc.date, sc.end);
    return now < start ? start - now : now >= end ? now - end + 1 : 0;
  };
  const t = schedules.reduce((best, sc) => (dist(sc) < dist(best) ? sc : best));
  const { date: _date, setupStart: _setup, ...rest } = t;
  void _date;
  void _setup;
  return { ...rest, inWindow: dist(t) === 0 };
}

export async function resolveSellingShift(em: EntityManager, warehouseId: number, user: AuthUser) {
  if (!isAdmin(user)) await assertWarehouseVisible(em, user, warehouseId);
  const target = await sellingTarget(em, warehouseId);
  if (!target) return null;
  // Lấy ca (Shift) của lịch đó; chưa có thì tạo – ON CONFLICT để 2 máy bán cùng lúc không đụng nhau / không làm hỏng giao dịch
  await em.query(
    `INSERT INTO shifts (warehouse_id, lead_id, schedule_id, opening_cash, opening_note)
     VALUES ($1, $2, $3, 0, 'Tự mở khi có đơn đầu tiên')
     ON CONFLICT (schedule_id) DO NOTHING`,
    [warehouseId, target.leadId ?? user.id, target.scheduleId],
  );
  return em.findOneByOrFail(Shift, { scheduleId: target.scheduleId });
}

/** Ca theo id mà người dùng được phép ghi nhận (quyên góp...) */
export async function resolveShiftById(em: EntityManager, shiftId: number | undefined, user: AuthUser) {
  if (!shiftId) {
    if (isAdmin(user)) return null;
    throw new BadRequestException('Vui lòng chọn ca trực');
  }
  const shift = await em.findOneBy(Shift, { id: shiftId });
  if (!shift) throw new BadRequestException('Ca trực không tồn tại');
  if (isAdmin(user)) return shift;
  if (shift.status !== ShiftStatus.OPEN) throw new ForbiddenException('Ca trực đã kết thúc');
  const isMember = await em.exists(ShiftMember, { where: { shiftId: shift.id, userId: user.id } });
  if (!isMember) throw new ForbiddenException('Bạn chưa vào ca trực này');
  return shift;
}

/** Người dùng có trong ca này không (trưởng ca hoặc thành viên) */
export async function inShift(db: DataSource | EntityManager, shiftId: number, userId: number): Promise<boolean> {
  const rows: unknown[] = await db.query(
    `SELECT 1 FROM shifts s
      WHERE s.id = $1 AND (s.lead_id = $2 OR EXISTS (SELECT 1 FROM shift_members m WHERE m.shift_id = s.id AND m.user_id = $2))`,
    [shiftId, userId],
  );
  return rows.length > 0;
}
