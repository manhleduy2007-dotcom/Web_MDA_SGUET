import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Kiểm hàng kiểu mới: nhân sự chỉ ghi "mang lên bàn" (mỗi lần 1 dòng), web tự tính phần còn lại.
 * Bỏ các bảng đếm cuối ca / cuối ngày / ghi chú của bản trước; số "bày đầu ca" + "fill" đã ghi được chuyển sang.
 */
export class TableFills1796800000000 implements MigrationInterface {
  name = 'TableFills1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "table_fills" (
        "id" SERIAL PRIMARY KEY,
        "schedule_id" integer NOT NULL REFERENCES "shift_schedules"("id") ON DELETE CASCADE,
        "product_id" integer NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "qty" integer NOT NULL CHECK ("qty" > 0),
        "created_by_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_table_fills_schedule" ON "table_fills" ("schedule_id")`);
    await queryRunner.query(`
      INSERT INTO table_fills (schedule_id, product_id, qty, created_by_id, created_at)
      SELECT schedule_id, product_id, COALESCE(start_qty, 0) + fill_qty, updated_by_id, updated_at
        FROM table_counts WHERE COALESCE(start_qty, 0) + fill_qty > 0`);
    await queryRunner.query(`DROP TABLE "stock_check_notes"`);
    await queryRunner.query(`DROP TABLE "day_end_counts"`);
    await queryRunner.query(`DROP TABLE "table_counts"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "table_fills"`);
    // Các bảng cũ được tạo lại rỗng bởi migration DayCheck khi revert tiếp
    await queryRunner.query(`
      CREATE TABLE "table_counts" ("schedule_id" integer NOT NULL, "product_id" integer NOT NULL, "start_qty" integer, "fill_qty" integer NOT NULL DEFAULT 0,
        "end_qty" integer, "updated_by_id" integer, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), PRIMARY KEY ("schedule_id", "product_id"))`);
    await queryRunner.query(`
      CREATE TABLE "day_end_counts" ("warehouse_id" integer NOT NULL, "date" date NOT NULL, "product_id" integer NOT NULL, "qty" integer NOT NULL,
        "updated_by_id" integer, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), PRIMARY KEY ("warehouse_id", "date", "product_id"))`);
    await queryRunner.query(`
      CREATE TABLE "stock_check_notes" ("schedule_id" integer PRIMARY KEY, "note" character varying(300) NOT NULL, "updated_by_id" integer,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now())`);
  }
}
