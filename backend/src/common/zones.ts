import { ForbiddenException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from './auth';

/**
 * Nhân sự chỉ thấy cơ sở mình làm: Xuân Thuỷ (CITY: G3 + GD4) hoặc Hoà Lạc (HOA_LAC).
 * Cơ sở của một người = khu vực ghi trong hồ sơ + khu vực của mọi điểm họ từng/được xếp ca.
 * Admin: thấy hết (trả về null).
 */
export async function visibleWarehouseIds(db: DataSource | EntityManager, user: AuthUser): Promise<number[] | null> {
  if (isAdmin(user)) return null;
  const rows: { id: number }[] = await db.query(
    `WITH z AS (
        SELECT u.zone FROM users u WHERE u.id = $1 AND u.zone IS NOT NULL
        UNION
        SELECT w.zone FROM shift_schedules sc JOIN warehouses w ON w.id = sc.warehouse_id
         WHERE sc.published_at IS NOT NULL
           AND (sc.lead_id = $1 OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $1))
     )
     SELECT w.id FROM warehouses w WHERE w.zone IN (SELECT zone FROM z)`,
    [user.id],
  );
  return rows.map((r) => r.id);
}

export async function assertWarehouseVisible(db: DataSource | EntityManager, user: AuthUser, warehouseId: number) {
  const ids = await visibleWarehouseIds(db, user);
  if (ids && !ids.includes(warehouseId)) throw new ForbiddenException('Điểm bán này thuộc cơ sở khác – bạn chỉ xem được cơ sở mình trực');
}
