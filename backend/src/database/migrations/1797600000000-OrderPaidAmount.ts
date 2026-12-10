import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Khách mua hàng rồi chuyển DƯ để quyên góp thêm (vd. đơn 88k chuyển 100k):
 * paid_amount = số tiền khách thực chuyển (null = chuyển đúng tiền đơn). Phần dư nằm ở quỹ bán hàng,
 * lead tài chính chuyển sang quỹ quyên góp sau – web chỉ đánh dấu đỏ để đối soát.
 */
export class OrderPaidAmount1797600000000 implements MigrationInterface {
  name = 'OrderPaidAmount1797600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "paid_amount" integer`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "paid_amount"`);
  }
}
