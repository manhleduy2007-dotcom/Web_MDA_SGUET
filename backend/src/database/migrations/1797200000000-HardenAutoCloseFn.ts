import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bảo mật hàm auto_close_shifts (cảnh báo của Supabase Security Advisor):
 *  - cố định search_path để không bị chèn bảng/hàm giả qua schema khác
 *  - chỉ chủ database (backend + Supabase Cron) được gọi; anon / authenticated của Data API thì không
 */
export class HardenAutoCloseFn1797200000000 implements MigrationInterface {
  name = 'HardenAutoCloseFn1797200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER FUNCTION auto_close_shifts(integer) SET search_path = public, pg_temp`);
    await q.query(`REVOKE EXECUTE ON FUNCTION auto_close_shifts(integer) FROM PUBLIC`);
    // Role anon / authenticated chỉ có trên Supabase
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION auto_close_shifts(integer) FROM anon, authenticated';
      END IF;
    END $$`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER FUNCTION auto_close_shifts(integer) RESET search_path`);
    await q.query(`GRANT EXECUTE ON FUNCTION auto_close_shifts(integer) TO PUBLIC`);
  }
}
