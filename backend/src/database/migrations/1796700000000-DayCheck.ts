import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Kiểm hàng theo ngày như sheet năm trước:
 *  - table_counts: từng ca – hàng bày lên bàn đầu ca, hàng fill thêm trong ca, đếm còn lại cuối ca
 *  - day_end_counts: kiểm hàng cuối ngày (tổng còn lại ở điểm bán)
 *  - stock_check_notes: ghi chú của từng ca (lệch hàng, lý do…)
 * Hàng nhập đầu ngày ghi thẳng vào sổ kho (phiếu nhập trong ngày), không cần bảng riêng.
 */
export class DayCheck1796700000000 implements MigrationInterface {
  name = 'DayCheck1796700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "table_counts" (
        "schedule_id" integer NOT NULL REFERENCES "shift_schedules"("id") ON DELETE CASCADE,
        "product_id" integer NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "start_qty" integer,
        "fill_qty" integer NOT NULL DEFAULT 0,
        "end_qty" integer,
        "updated_by_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        PRIMARY KEY ("schedule_id", "product_id"),
        CHECK ("start_qty" IS NULL OR "start_qty" >= 0),
        CHECK ("fill_qty" >= 0),
        CHECK ("end_qty" IS NULL OR "end_qty" >= 0)
      )`);
    await queryRunner.query(`
      CREATE TABLE "day_end_counts" (
        "warehouse_id" integer NOT NULL REFERENCES "warehouses"("id") ON DELETE CASCADE,
        "date" date NOT NULL,
        "product_id" integer NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "qty" integer NOT NULL CHECK ("qty" >= 0),
        "updated_by_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        PRIMARY KEY ("warehouse_id", "date", "product_id")
      )`);
    await queryRunner.query(`
      CREATE TABLE "stock_check_notes" (
        "schedule_id" integer PRIMARY KEY REFERENCES "shift_schedules"("id") ON DELETE CASCADE,
        "note" character varying(300) NOT NULL,
        "updated_by_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "stock_check_notes"`);
    await queryRunner.query(`DROP TABLE "day_end_counts"`);
    await queryRunner.query(`DROP TABLE "table_counts"`);
  }
}
