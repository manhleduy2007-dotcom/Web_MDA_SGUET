import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Supabase Cron ghi 1 dòng log cho mỗi lần chạy `mda-auto-close` (mỗi phút) → ~8 MB/tháng trong
 * cron.job_run_details, không bao giờ tự xoá. Thêm job dọn hằng ngày, chỉ giữ log 3 ngày gần nhất.
 * Chỉ chạy khi có extension pg_cron (Supabase); Postgres thường (docker / dev) thì bỏ qua.
 */
export class PurgeCronLog1797400000000 implements MigrationInterface {
  name = 'PurgeCronLog1797400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`DO $outer$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule(
          'mda-cron-log-purge',
          '17 20 * * *',
          $job$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '3 days'$job$
        );
        DELETE FROM cron.job_run_details WHERE end_time < now() - interval '3 days';
      END IF;
    END $outer$`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $outer$ BEGIN
      IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mda-cron-log-purge') THEN
        PERFORM cron.unschedule('mda-cron-log-purge');
      END IF;
    EXCEPTION WHEN undefined_table OR invalid_schema_name THEN NULL;
    END $outer$`);
  }
}
