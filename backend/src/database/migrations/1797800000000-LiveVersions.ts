import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * "Có gì thay đổi?" cho cập nhật trực tiếp trên serverless (Vercel):
 * mỗi lần dữ liệu đổi, trigger GHI THÊM 1 dòng (nhóm dữ liệu, số thứ tự) vào live_events – vd. stock:3 = tồn kho điểm 3.
 * Máy nhân sự chỉ gọi 1 API nhẹ (GET /api/live) lấy số mới nhất của từng nhóm, nhóm nào tăng mới tải lại đúng phần đó,
 * thay vì cứ 30 giây tải lại 6–7 loại dữ liệu → giảm mạnh lượt gọi function (giới hạn gói Vercel).
 *
 * Chỉ INSERT (số thứ tự lấy từ sequence) → không khoá dòng nào, nhiều đơn cùng lúc không chờ nhau / không deadlock.
 * Trigger chạy trong cùng giao dịch với thay đổi → không bao giờ "quên" báo thay đổi. Dòng cũ hơn 2 ngày được dọn.
 */
export class LiveVersions1797800000000 implements MigrationInterface {
  name = 'LiveVersions1797800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS "live_events" (
      "id" bigserial PRIMARY KEY,
      "k" varchar(40) NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now()
    )`);
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_live_events_k_id" ON "live_events" ("k", "id" DESC)`);
    // Chỉ backend (chủ bảng) đọc/ghi; bật RLS để API công khai của Supabase không đụng tới được
    await q.query(`ALTER TABLE "live_events" ENABLE ROW LEVEL SECURITY`);

    await q.query(`CREATE OR REPLACE FUNCTION live_bump(p_key text) RETURNS void
      LANGUAGE sql SET search_path = public, pg_temp AS $fn$
        INSERT INTO live_events (k) VALUES (p_key);
      $fn$`);

    // Trigger theo DÒNG: nhóm dữ liệu gắn với 1 điểm bán / 1 người
    await q.query(`CREATE OR REPLACE FUNCTION live_bump_row() RETURNS trigger
      LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
      DECLARE r record;
      BEGIN
        IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
        PERFORM live_bump(TG_ARGV[0] || ':' || COALESCE(to_jsonb(r) ->> TG_ARGV[1], '0'));
        -- Đổi điểm bán / người nhận (hiếm) → báo cả bên cũ
        IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) ->> TG_ARGV[1]) IS DISTINCT FROM (to_jsonb(NEW) ->> TG_ARGV[1]) THEN
          PERFORM live_bump(TG_ARGV[0] || ':' || COALESCE(to_jsonb(OLD) ->> TG_ARGV[1], '0'));
        END IF;
        RETURN NULL;
      END $fn$`);

    // Trigger theo CÂU LỆNH: nhóm dữ liệu chung (1 lần / câu lệnh, dù đổi nhiều dòng)
    await q.query(`CREATE OR REPLACE FUNCTION live_bump_stmt() RETURNS trigger
      LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
      BEGIN
        PERFORM live_bump(TG_ARGV[0]);
        RETURN NULL;
      END $fn$`);

    const row: [string, string, string][] = [
      ['stocks', 'stock', 'warehouse_id'],
      ['orders', 'order', 'warehouse_id'],
      ['donations', 'donation', 'warehouse_id'],
      ['shifts', 'shift', 'warehouse_id'],
      ['notifications', 'notif', 'user_id'],
    ];
    for (const [table, key, col] of row) {
      await q.query(`DROP TRIGGER IF EXISTS live_${table} ON "${table}"`);
      await q.query(
        `CREATE TRIGGER live_${table} AFTER INSERT OR UPDATE OR DELETE ON "${table}"
         FOR EACH ROW EXECUTE FUNCTION live_bump_row('${key}', '${col}')`,
      );
    }

    const stmt: [string, string][] = [
      ['payment_bills', 'bill'],
      ['shift_members', 'shift'],
      ['shift_schedules', 'schedule'],
      ['shift_schedule_members', 'schedule'],
      ['shift_swap_requests', 'schedule'],
      ['availability_rounds', 'avail'],
      ['availability_entries', 'avail'],
      ['availability_submissions', 'avail'],
      ['table_fills', 'daycheck'],
      ['shift_stock_checks', 'daycheck'],
      ['stock_day_notes', 'daycheck'],
      ['products', 'catalog'],
      ['warehouses', 'catalog'],
      ['settings', 'settings'],
      ['payment_transactions', 'bank'],
    ];
    for (const [table, key] of stmt) {
      await q.query(`DROP TRIGGER IF EXISTS live_${table} ON "${table}"`);
      await q.query(
        `CREATE TRIGGER live_${table} AFTER INSERT OR UPDATE OR DELETE ON "${table}"
         FOR EACH STATEMENT EXECUTE FUNCTION live_bump_stmt('${key}')`,
      );
    }

    // Supabase: dọn dòng cũ hằng ngày (chỉ cần số mới nhất của mỗi nhóm)
    await q.query(`DO $outer$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule('mda-live-prune', '27 20 * * *',
          $job$DELETE FROM live_events e WHERE e.created_at < now() - interval '2 days'
                 AND e.id < (SELECT max(id) FROM live_events x WHERE x.k = e.k)$job$);
      END IF;
    END $outer$`);

    // Không cho API công khai (PostgREST) gọi các hàm này
    await q.query(`REVOKE EXECUTE ON FUNCTION live_bump(text) FROM PUBLIC`);
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION live_bump(text) FROM anon, authenticated';
        EXECUTE 'REVOKE ALL ON TABLE live_events FROM anon, authenticated';
      END IF;
    END $$`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
         AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mda-live-prune') THEN
        PERFORM cron.unschedule('mda-live-prune');
      END IF;
    END $$`);
    const tables = [
      'stocks', 'orders', 'donations', 'shifts', 'notifications', 'payment_bills', 'shift_members', 'shift_schedules',
      'shift_schedule_members', 'shift_swap_requests', 'availability_rounds', 'availability_entries', 'availability_submissions',
      'table_fills', 'shift_stock_checks', 'stock_day_notes', 'products', 'warehouses', 'settings', 'payment_transactions',
    ];
    for (const t of tables) await q.query(`DROP TRIGGER IF EXISTS live_${t} ON "${t}"`);
    await q.query(`DROP FUNCTION IF EXISTS live_bump_stmt()`);
    await q.query(`DROP FUNCTION IF EXISTS live_bump_row()`);
    await q.query(`DROP FUNCTION IF EXISTS live_bump(text)`);
    await q.query(`DROP TABLE IF EXISTS "live_events"`);
  }
}
