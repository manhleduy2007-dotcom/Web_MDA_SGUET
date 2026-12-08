import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hàm tự kết thúc ca quá giờ (giờ kết thúc + grace phút) – nằm trong database để
 * Supabase Cron gọi được mỗi phút khi backend chạy serverless (Vercel):
 *   select cron.schedule('mda-auto-close', '* * * * *', $$select count(*) from auto_close_shifts(15)$$);
 * Backend chạy thường (VPS / máy local) cũng gọi chính hàm này mỗi phút.
 */
export class AutoCloseFn1797100000000 implements MigrationInterface {
  name = 'AutoCloseFn1797100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE OR REPLACE FUNCTION auto_close_shifts(grace_min integer DEFAULT 15)
      RETURNS TABLE (id integer, warehouse_id integer)
      LANGUAGE sql AS $fn$
        UPDATE shifts s
           SET status = 'CLOSED',
               closed_at = ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(mins => grace_min),
               closing_note = COALESCE(s.closing_note, 'Tự kết thúc theo giờ ca')
          FROM shift_schedules sc
         WHERE sc.id = s.schedule_id
           AND s.status = 'OPEN'
           AND ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(mins => grace_min) <= now()
        RETURNING s.id, s.warehouse_id
      $fn$`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP FUNCTION IF EXISTS auto_close_shifts(integer)`);
  }
}
