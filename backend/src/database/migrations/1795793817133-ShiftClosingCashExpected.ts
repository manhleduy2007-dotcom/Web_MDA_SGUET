import { MigrationInterface, QueryRunner } from "typeorm";

export class ShiftClosingCashExpected1795793817133 implements MigrationInterface {
    name = 'ShiftClosingCashExpected1795793817133'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."uq_shift_open_per_warehouse"`);
        await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "chk_product_price"`);
        await queryRunner.query(`ALTER TABLE "stocks" DROP CONSTRAINT "chk_stock_non_negative"`);
        await queryRunner.query(`ALTER TABLE "stock_receipt_items" DROP CONSTRAINT "chk_receipt_item_qty"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "chk_transfer_diff_wh"`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "chk_transfer_item_qty"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP CONSTRAINT "chk_order_item_qty"`);
        await queryRunner.query(`ALTER TABLE "shifts" ADD "closing_cash_expected" integer`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "shifts" DROP COLUMN "closing_cash_expected"`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_item_qty" CHECK ((quantity > 0))`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "chk_transfer_item_qty" CHECK ((quantity > 0))`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "chk_transfer_diff_wh" CHECK ((from_warehouse_id <> to_warehouse_id))`);
        await queryRunner.query(`ALTER TABLE "stock_receipt_items" ADD CONSTRAINT "chk_receipt_item_qty" CHECK ((quantity > 0))`);
        await queryRunner.query(`ALTER TABLE "stocks" ADD CONSTRAINT "chk_stock_non_negative" CHECK ((quantity >= 0))`);
        await queryRunner.query(`ALTER TABLE "products" ADD CONSTRAINT "chk_product_price" CHECK (((price >= 0) AND (cost_price >= 0)))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_shift_open_per_warehouse" ON "shifts" ("warehouse_id") WHERE (status = 'OPEN'::shifts_status_enum)`);
    }

}
