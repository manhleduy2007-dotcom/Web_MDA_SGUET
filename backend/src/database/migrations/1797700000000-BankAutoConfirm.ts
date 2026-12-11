import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tự xác nhận chuyển khoản theo tiền THẬT về tài khoản ngân hàng (webhook GPM Pay):
 *  - orders.bank_amount / bank_at: số tiền & thời điểm ngân hàng ghi nhận cho đơn (admin đối soát)
 *  - payment_transactions.bank_ref / transferred_at: mã FT & giờ giao dịch của ngân hàng
 */
export class BankAutoConfirm1797700000000 implements MigrationInterface {
  name = 'BankAutoConfirm1797700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "bank_amount" integer`);
    await q.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "bank_at" timestamptz`);
    await q.query(`ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "bank_ref" varchar(60)`);
    await q.query(`ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "transferred_at" timestamptz`);
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_payment_transactions_created" ON "payment_transactions" ("created_at")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_payment_transactions_created"`);
    await q.query(`ALTER TABLE "payment_transactions" DROP COLUMN IF EXISTS "transferred_at"`);
    await q.query(`ALTER TABLE "payment_transactions" DROP COLUMN IF EXISTS "bank_ref"`);
    await q.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "bank_at"`);
    await q.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "bank_amount"`);
  }
}
