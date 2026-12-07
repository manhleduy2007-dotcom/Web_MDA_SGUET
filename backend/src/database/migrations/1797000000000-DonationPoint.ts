import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Quyên góp kiểu mới: khách quét 1 QR quyên góp cố định, góp bao nhiêu cũng được
 * → số tiền không bắt buộc; ghi nhận theo điểm nhận (G3 / GD4 / Hoà Lạc) thay vì bắt chọn ca.
 */
export class DonationPoint1797000000000 implements MigrationInterface {
  name = 'DonationPoint1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "amount" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "donations" ADD "warehouse_id" integer REFERENCES "warehouses"("id") ON DELETE SET NULL`);
    // Khoản cũ: điểm nhận = điểm của ca
    await queryRunner.query(`UPDATE donations d SET warehouse_id = s.warehouse_id FROM shifts s WHERE s.id = d.shift_id`);
    await queryRunner.query(`CREATE INDEX "IDX_donations_warehouse" ON "donations" ("warehouse_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_donations_warehouse"`);
    await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "warehouse_id"`);
    await queryRunner.query(`UPDATE donations SET amount = 0 WHERE amount IS NULL`);
    await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "amount" SET NOT NULL`);
  }
}
