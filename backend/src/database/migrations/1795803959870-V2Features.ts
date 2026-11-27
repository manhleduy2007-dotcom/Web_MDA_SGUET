import { MigrationInterface, QueryRunner } from "typeorm";

export class V2Features1795803959870 implements MigrationInterface {
    name = 'V2Features1795803959870'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_45df7bb2a2e7435cb4647392cc"`);
        await queryRunner.query(`CREATE TABLE "payment_bills" ("id" SERIAL NOT NULL, "order_id" integer, "donation_id" integer, "file_key" character varying(255) NOT NULL, "mime_type" character varying(50) NOT NULL, "size_bytes" integer NOT NULL, "uploaded_by_id" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_acdc93d4f77f6356147296e8c32" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_cef3b4388778d5e53337172e90" ON "payment_bills" ("order_id") WHERE "order_id" IS NOT NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_efe5669a94bd13a8ebc493a5fb" ON "payment_bills" ("donation_id") WHERE "donation_id" IS NOT NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_e2a626a3d9003bc980a6ae028c" ON "payment_bills" ("created_at") `);
        // Năm nay bỏ quyên góp hiện vật: giữ lại bản ghi cũ nhưng đánh dấu để huỷ sau khi có cột status
        await queryRunner.query(`CREATE TEMP TABLE _item_donations AS SELECT id FROM "donations" WHERE "type" = 'ITEM'`);
        await queryRunner.query(`UPDATE "donations" SET "payment_method" = 'CASH' WHERE "payment_method" IS NULL`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "type"`);
        await queryRunner.query(`DROP TYPE "public"."donations_type_enum"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "items_description"`);
        await queryRunner.query(`ALTER TABLE "products" ADD "category" character varying(60)`);
        await queryRunner.query(`ALTER TABLE "shifts" ADD "closing_transfer_counted" integer`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "client_request_id" uuid`);
        await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "UQ_62e2b02c2a89bc2044c04ffb4ba" UNIQUE ("client_request_id")`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "code" character varying(20)`);
        await queryRunner.query(`UPDATE "donations" SET "code" = 'MDQOLD' || lpad("id"::text, 6, '0') WHERE "code" IS NULL`);
        await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "code" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "donations" ADD CONSTRAINT "UQ_50feed70cd27091ea0017260db4" UNIQUE ("code")`);
        await queryRunner.query(`CREATE TYPE "public"."donations_status_enum" AS ENUM('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED')`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "status" "public"."donations_status_enum" NOT NULL DEFAULT 'PENDING_PAYMENT'`);
        await queryRunner.query(`UPDATE "donations" SET "status" = 'CONFIRMED'`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "client_request_id" uuid`);
        await queryRunner.query(`ALTER TABLE "donations" ADD CONSTRAINT "UQ_c071505a8308ea8900d3e997ae8" UNIQUE ("client_request_id")`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "payment_ref" character varying(120)`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "confirmed_by_id" integer`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "confirmed_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "cancelled_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "cancel_reason" character varying(500)`);
        await queryRunner.query(`UPDATE "donations" SET "status" = 'CANCELLED', "cancel_reason" = 'Quyên góp hiện vật (không dùng năm nay)' WHERE "id" IN (SELECT id FROM _item_donations)`);
        await queryRunner.query(`DROP TABLE _item_donations`);
        await queryRunner.query(`ALTER TABLE "donations" ADD CONSTRAINT "chk_donation_amount" CHECK ("amount" >= 0)`);
        // Đổi tên điểm bán VNU -> G3 cho khớp với lịch chia bàn
        await queryRunner.query(`UPDATE "warehouses" SET "code" = 'G3', "name" = 'G3 – Văn phòng Đoàn' WHERE "code" = 'VNU' AND NOT EXISTS (SELECT 1 FROM "warehouses" WHERE "code" = 'G3')`);
        await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "amount" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "payment_method" SET NOT NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_c3932231d2385ac248d0888d95" ON "products" ("category") `);
        await queryRunner.query(`CREATE INDEX "IDX_6225a81b45412119653d5478d1" ON "donations" ("shift_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_cf82e99262bc6e2cc95ff87897" ON "donations" ("status", "created_at") `);
        await queryRunner.query(`ALTER TABLE "donations" ADD CONSTRAINT "FK_97c92304d58050d697551c69c63" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_bills" ADD CONSTRAINT "FK_524c48bc0d40b1786d24feed067" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_bills" ADD CONSTRAINT "FK_5d4e3f4a9a2de9a2961183eb94c" FOREIGN KEY ("donation_id") REFERENCES "donations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_bills" ADD CONSTRAINT "FK_40916d115b8ad3843f79316c6df" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payment_bills" DROP CONSTRAINT "FK_40916d115b8ad3843f79316c6df"`);
        await queryRunner.query(`ALTER TABLE "payment_bills" DROP CONSTRAINT "FK_5d4e3f4a9a2de9a2961183eb94c"`);
        await queryRunner.query(`ALTER TABLE "payment_bills" DROP CONSTRAINT "FK_524c48bc0d40b1786d24feed067"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP CONSTRAINT "FK_97c92304d58050d697551c69c63"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cf82e99262bc6e2cc95ff87897"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_6225a81b45412119653d5478d1"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c3932231d2385ac248d0888d95"`);
        await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "payment_method" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "donations" ALTER COLUMN "amount" SET DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "cancel_reason"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "cancelled_at"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "confirmed_at"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "confirmed_by_id"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "payment_ref"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP CONSTRAINT "UQ_c071505a8308ea8900d3e997ae8"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "client_request_id"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "status"`);
        await queryRunner.query(`DROP TYPE "public"."donations_status_enum"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP CONSTRAINT "chk_donation_amount"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP CONSTRAINT "UQ_50feed70cd27091ea0017260db4"`);
        await queryRunner.query(`ALTER TABLE "donations" DROP COLUMN "code"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "UQ_62e2b02c2a89bc2044c04ffb4ba"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "client_request_id"`);
        await queryRunner.query(`ALTER TABLE "shifts" DROP COLUMN "closing_transfer_counted"`);
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "category"`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "items_description" character varying(1000)`);
        await queryRunner.query(`CREATE TYPE "public"."donations_type_enum" AS ENUM('MONEY', 'ITEM')`);
        await queryRunner.query(`ALTER TABLE "donations" ADD "type" "public"."donations_type_enum" NOT NULL`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e2a626a3d9003bc980a6ae028c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_efe5669a94bd13a8ebc493a5fb"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cef3b4388778d5e53337172e90"`);
        await queryRunner.query(`DROP TABLE "payment_bills"`);
        await queryRunner.query(`CREATE INDEX "IDX_45df7bb2a2e7435cb4647392cc" ON "donations" ("created_at") `);
    }

}
