import { MigrationInterface, QueryRunner } from 'typeorm';

/** Xoá mặt hàng đã có lịch sử bán / kho: ẩn hẳn (deleted_at) thay vì xoá dòng, để đơn cũ vẫn giữ tên & giá */
export class ProductSoftDelete1797900000000 implements MigrationInterface {
  name = 'ProductSoftDelete1797900000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "products" DROP COLUMN IF EXISTS "deleted_at"`);
  }
}
