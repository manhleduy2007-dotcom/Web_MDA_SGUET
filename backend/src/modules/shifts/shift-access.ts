import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from '../../common/auth';
import { vnToday } from '../../common/codes';
import { Shift, ShiftMember, ShiftStatus } from '../../database/entities';
import { EARLY_MIN, GRACE_MIN } from './duty';

/**
 * Ca mà người dùng được phép bán tại điểm này (ca tự động theo giờ – xem duty.ts).
 * - Nhân sự: đã "Vào ca" của một ca đang mở tại điểm, và còn trong giờ được bán
 *   (tới giờ kết thúc ca + 15 phút). 2 ca có thể gối đầu nhau trong 15 phút đó.
 * - Admin: bán lúc nào cũng được; nếu đang có ca ở điểm thì gắn vào ca mới nhất để đối soát.
 */
export async function resolveSellingShift(em: EntityManager, warehouseId: number, user: AuthUser) {
  if (isAdmin(user)) {
    return em.findOne(Shift, { where: { warehouseId, status: ShiftStatus.OPEN }, order: { openedAt: 'DESC' } });
  }
  const rows: { id: number }[] = await em.query(
    `SELECT s.id FROM shifts s
       JOIN shift_members m ON m.shift_id = s.id AND m.user_id = $2
       LEFT JOIN shift_schedules sc ON sc.id = s.schedule_id
      WHERE s.warehouse_id = $1 AND s.status = 'OPEN'
        AND (sc.id IS NULL OR ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(mins => $3) > now())
      ORDER BY s.opened_at DESC LIMIT 1`,
    [warehouseId, user.id, GRACE_MIN],
  );
  if (rows.length) return em.findOneByOrFail(Shift, { id: rows[0].id });

  // Không bán được: nói rõ vì sao
  const mine: { label: string; start: string; status: string }[] = await em.query(
    `SELECT sc.label, left(sc.start_time, 5) AS start,
            CASE WHEN ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(mins => $4) <= now() THEN 'ended'
                 WHEN ((sc.date + sc.start_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') - make_interval(mins => $5) > now() THEN 'early'
                 ELSE 'checkin' END AS status
       FROM shift_schedules sc
      WHERE sc.warehouse_id = $1 AND sc.date = $3 AND sc.kind = 'SHIFT' AND sc.published_at IS NOT NULL
        AND (sc.lead_id = $2 OR EXISTS (SELECT 1 FROM shift_schedule_members x WHERE x.schedule_id = sc.id AND x.user_id = $2))
      ORDER BY sc.start_time`,
    [warehouseId, user.id, vnToday(), GRACE_MIN, EARLY_MIN],
  );
  const now = mine.find((m) => m.status === 'checkin');
  if (now) throw new ForbiddenException(`Đã đến ${now.label} của bạn – bấm "Vào ca" để bắt đầu bán`);
  const next = mine.find((m) => m.status === 'early');
  if (next) throw new ForbiddenException(`Chưa tới ${next.label} của bạn (bắt đầu ${next.start})`);
  if (mine.length) throw new ForbiddenException('Ca của bạn đã kết thúc – quyền bán khoá sau giờ kết ca 15 phút');
  throw new ForbiddenException('Bạn không có ca trực nào ở điểm bán này hôm nay');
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
