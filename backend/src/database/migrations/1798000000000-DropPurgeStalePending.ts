import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bỏ cơ chế tự xoá đơn / quyên góp chuyển khoản chưa có bill sau 15 phút (job pg_cron 'mda-purge-pending').
 * Nay tiền về ngân hàng (GPM Pay) tự xác nhận đơn, bill chỉ là đường dự phòng – tiền có thể về muộn hơn 15 phút,
 * nên đơn chỉ bị xoá khi nhân sự chủ động bấm "Bỏ hẳn đơn".
 */
export class DropPurgeStalePending1798000000000 implements MigrationInterface {
  name = 'DropPurgeStalePending1798000000000';

  public async up(q: QueryRunner): Promise<void> {
    // Kiểm tra pg_cron trước, truy vấn cron.job bằng EXECUTE: DB không có pg_cron (máy dev) thì bảng cron.job không tồn tại
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        EXECUTE 'SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = ''mda-purge-pending''';
      END IF;
    END $$`);
    await q.query(`DROP FUNCTION IF EXISTS purge_stale_pending(integer)`);
  }

  public async down(): Promise<void> {
    // Không khôi phục: muốn bật lại thì chạy lại migration PurgeStalePending1797500000000
  }
}
