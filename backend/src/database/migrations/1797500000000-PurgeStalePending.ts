import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đơn / khoản quyên góp chuyển khoản tạo ra mà không bao giờ có bill (nhân sự tắt tab, mất mạng, khách bỏ đi)
 * → quá p_minutes phút thì xoá hẳn như chưa từng bán: trả hàng về kho, xoá dòng trừ kho, xoá đơn.
 * Cùng logic với discardPendingOrder() trong orders.service.ts.
 *
 * Trên Supabase: tự lên lịch chạy mỗi 5 phút bằng pg_cron (job 'mda-purge-pending', giữ đơn 15 phút).
 * Postgres thường (docker / dev) không có pg_cron thì chỉ tạo hàm.
 */
export class PurgeStalePending1797500000000 implements MigrationInterface {
  name = 'PurgeStalePending1797500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE OR REPLACE FUNCTION purge_stale_pending(p_minutes integer DEFAULT 15)
      RETURNS integer
      LANGUAGE plpgsql
      SET search_path = public, pg_temp
      AS $fn$
      DECLARE
        o record;
        n integer := 0;
        d integer;
      BEGIN
        FOR o IN
          SELECT id, warehouse_id FROM orders
           WHERE status = 'PENDING_PAYMENT' AND payment_method = 'TRANSFER'
             AND created_at < now() - make_interval(mins => p_minutes)
             AND NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.order_id = orders.id)
           FOR UPDATE SKIP LOCKED
        LOOP
          UPDATE stocks st SET quantity = st.quantity + i.quantity, updated_at = now()
            FROM order_items i
           WHERE i.order_id = o.id AND st.warehouse_id = o.warehouse_id AND st.product_id = i.product_id;
          DELETE FROM stock_movements WHERE reference_type = 'ORDER' AND reference_id = o.id;
          DELETE FROM orders WHERE id = o.id;
          n := n + 1;
        END LOOP;

        DELETE FROM donations dn
         WHERE dn.status = 'PENDING_PAYMENT' AND dn.payment_method = 'TRANSFER'
           AND dn.created_at < now() - make_interval(mins => p_minutes)
           AND NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.donation_id = dn.id);
        GET DIAGNOSTICS d = ROW_COUNT;
        RETURN n + d;
      END
      $fn$`);
    await q.query(`REVOKE EXECUTE ON FUNCTION purge_stale_pending(integer) FROM PUBLIC`);
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION purge_stale_pending(integer) FROM anon, authenticated';
      END IF;
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule('mda-purge-pending', '*/5 * * * *', 'select purge_stale_pending(15)');
      END IF;
    END $$`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
         AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mda-purge-pending') THEN
        PERFORM cron.unschedule('mda-purge-pending');
      END IF;
    END $$`);
    await q.query(`DROP FUNCTION IF EXISTS purge_stale_pending(integer)`);
  }
}
