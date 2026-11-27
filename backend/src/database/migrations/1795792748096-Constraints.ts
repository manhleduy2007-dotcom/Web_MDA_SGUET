import { MigrationInterface, QueryRunner } from 'typeorm';

/** Ràng buộc toàn vẹn dữ liệu mà ORM không tự sinh */
export class Constraints1795792748096 implements MigrationInterface {
  name = 'Constraints1795792748096';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "stocks" ADD CONSTRAINT "chk_stock_non_negative" CHECK ("quantity" >= 0)`);
    await q.query(`ALTER TABLE "products" ADD CONSTRAINT "chk_product_price" CHECK ("price" >= 0 AND "cost_price" >= 0)`);
    await q.query(`ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_item_qty" CHECK ("quantity" > 0)`);
    await q.query(`ALTER TABLE "stock_receipt_items" ADD CONSTRAINT "chk_receipt_item_qty" CHECK ("quantity" > 0)`);
    await q.query(`ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "chk_transfer_item_qty" CHECK ("quantity" > 0)`);
    await q.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "chk_transfer_diff_wh" CHECK ("from_warehouse_id" <> "to_warehouse_id")`);
    // Mỗi điểm bán chỉ có tối đa 1 ca đang mở
    await q.query(`CREATE UNIQUE INDEX "uq_shift_open_per_warehouse" ON "shifts" ("warehouse_id") WHERE "status" = 'OPEN'`);
    // Tìm kiếm người mua / đơn hàng theo tên không phân biệt hoa thường
    await q.query(`CREATE INDEX "idx_orders_buyer_name_lower" ON "orders" (lower("buyer_name"))`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "idx_orders_buyer_name_lower"`);
    await q.query(`DROP INDEX "uq_shift_open_per_warehouse"`);
    await q.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "chk_transfer_diff_wh"`);
    await q.query(`ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "chk_transfer_item_qty"`);
    await q.query(`ALTER TABLE "stock_receipt_items" DROP CONSTRAINT "chk_receipt_item_qty"`);
    await q.query(`ALTER TABLE "order_items" DROP CONSTRAINT "chk_order_item_qty"`);
    await q.query(`ALTER TABLE "products" DROP CONSTRAINT "chk_product_price"`);
    await q.query(`ALTER TABLE "stocks" DROP CONSTRAINT "chk_stock_non_negative"`);
  }
}
