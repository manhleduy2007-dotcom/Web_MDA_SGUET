import { MigrationInterface, QueryRunner } from 'typeorm';

/** Phân biệt "bày đầu ca" (START – chỉ ca đầu tiên trong ngày, 1 số mỗi món) với "fill thêm" (FILL – mỗi lần 1 dòng) */
export class TableFillKind1796900000000 implements MigrationInterface {
  name = 'TableFillKind1796900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "table_fills" ADD "kind" character varying(10) NOT NULL DEFAULT 'FILL'`);
    await queryRunner.query(`ALTER TABLE "table_fills" ADD CONSTRAINT "CHK_table_fills_kind" CHECK ("kind" IN ('START', 'FILL'))`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "table_fills" DROP CONSTRAINT "CHK_table_fills_kind"`);
    await queryRunner.query(`ALTER TABLE "table_fills" DROP COLUMN "kind"`);
  }
}
