import { MigrationInterface, QueryRunner } from 'typeorm';

/** Thống kê hàng hoá theo ngày: ghi chú cho từng ngày của từng điểm (cột "Ghi chú" như sheet năm trước) */
export class StockDayNotes1796600000000 implements MigrationInterface {
  name = 'StockDayNotes1796600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "stock_day_notes" (
        "warehouse_id" integer NOT NULL REFERENCES "warehouses"("id") ON DELETE CASCADE,
        "date" date NOT NULL,
        "note" character varying(300) NOT NULL,
        "updated_by_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        PRIMARY KEY ("warehouse_id", "date")
      )`);
    // Truy vấn nhập/bán theo ngày lọc theo loại + kho + thời điểm
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_movements_wh_type_time" ON "stock_movements" ("warehouse_id", "type", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_movements_wh_type_time"`);
    await queryRunner.query(`DROP TABLE "stock_day_notes"`);
  }
}
