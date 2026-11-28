import { MigrationInterface, QueryRunner } from "typeorm";

export class Roster1795884462966 implements MigrationInterface {
    name = 'Roster1795884462966'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "availability_rounds" ("id" SERIAL NOT NULL, "title" character varying(120) NOT NULL, "dates" date array NOT NULL, "deadline" TIMESTAMP WITH TIME ZONE NOT NULL, "zone" character varying(10), "status" character varying(10) NOT NULL DEFAULT 'OPEN', "published_at" TIMESTAMP WITH TIME ZONE, "created_by_id" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_5a3bb9d7087e7d2d6e824399f3a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "availability_entries" ("round_id" integer NOT NULL, "user_id" integer NOT NULL, "date" date NOT NULL, "slot" character varying(10) NOT NULL, CONSTRAINT "PK_71afe0e12447d2d3946d3a96cf6" PRIMARY KEY ("round_id", "user_id", "date", "slot"))`);
        await queryRunner.query(`CREATE INDEX "IDX_be1459c8c1f9d7f98c084623d6" ON "availability_entries" ("round_id", "date", "slot") `);
        await queryRunner.query(`CREATE TABLE "availability_submissions" ("round_id" integer NOT NULL, "user_id" integer NOT NULL, "note" character varying(300), "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_27215bb448876a799e5c2e37136" PRIMARY KEY ("round_id", "user_id"))`);
        await queryRunner.query(`CREATE TABLE "notifications" ("id" SERIAL NOT NULL, "user_id" integer NOT NULL, "type" character varying(30) NOT NULL, "title" character varying(160) NOT NULL, "body" character varying(500), "link" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "read_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_310667f935698fcd8cb319113a" ON "notifications" ("user_id", "created_at") `);
        await queryRunner.query(`CREATE TABLE "shift_swap_requests" ("id" SERIAL NOT NULL, "schedule_id" integer NOT NULL, "from_user_id" integer NOT NULL, "to_user_id" integer, "status" character varying(10) NOT NULL DEFAULT 'PENDING', "note" character varying(300), "accepted_by_id" integer, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "responded_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_65b212b948b24350cffb8c4cec4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_7664cd9b64b6235ac2bdef7075" ON "shift_swap_requests" ("status", "schedule_id") `);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "zone" character varying(10) NOT NULL DEFAULT 'CITY'`);
        await queryRunner.query(`ALTER TABLE "users" ADD "cohort" character varying(10)`);
        await queryRunner.query(`ALTER TABLE "users" ADD "zone" character varying(10)`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD "slot" character varying(10)`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD "kind" character varying(10) NOT NULL DEFAULT 'SHIFT'`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD "published_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD "round_id" integer`);
        await queryRunner.query(`ALTER TABLE "availability_entries" ADD CONSTRAINT "FK_db1dfe6b12dcc3c459ea57bbbc6" FOREIGN KEY ("round_id") REFERENCES "availability_rounds"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "availability_entries" ADD CONSTRAINT "FK_3531ed676071b3a094e2c948ff0" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "availability_submissions" ADD CONSTRAINT "FK_421c119cf231b874bb8d0c95646" FOREIGN KEY ("round_id") REFERENCES "availability_rounds"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_9a8a82462cab47c73d25f49261f" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "FK_0bde4cec0cb83a6c3dc71e47b12" FOREIGN KEY ("schedule_id") REFERENCES "shift_schedules"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "FK_af5643e0f593ad21abae8eb0611" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "FK_d5179588b9b7b60f5eecb3f05a5" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "FK_58b01f9f480de566e0d4fd94a93" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);

        // ---- Dữ liệu cũ & ràng buộc bổ sung ----
        // Lịch đã có trước đây coi như đã công bố, gán mã khung giờ theo giờ bắt đầu
        await queryRunner.query(`UPDATE "shift_schedules" SET "published_at" = "created_at" WHERE "published_at" IS NULL`);
        await queryRunner.query(`UPDATE "shift_schedules" SET "slot" = CASE "start_time"
            WHEN '07:00' THEN 'SETUP' WHEN '08:00' THEN 'CA1' WHEN '10:00' THEN 'CA2' WHEN '12:00' THEN 'CA3'
            WHEN '14:00' THEN 'CA4' WHEN '16:00' THEN 'CA5' WHEN '18:00' THEN 'CLEANUP' END`);
        // Kho Hoà Lạc thuộc khu Hoà Lạc
        await queryRunner.query(`UPDATE "warehouses" SET "zone" = 'HOA_LAC' WHERE "code" ILIKE 'HL%' OR "name" ILIKE '%Hoà Lạc%' OR "name" ILIKE '%Hòa Lạc%'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD CONSTRAINT "chk_warehouse_zone" CHECK ("zone" IN ('CITY','HOA_LAC'))`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "chk_user_zone" CHECK ("zone" IS NULL OR "zone" IN ('CITY','HOA_LAC'))`);
        await queryRunner.query(`ALTER TABLE "availability_rounds" ADD CONSTRAINT "chk_round_zone" CHECK ("zone" IS NULL OR "zone" IN ('CITY','HOA_LAC'))`);
        await queryRunner.query(`ALTER TABLE "availability_rounds" ADD CONSTRAINT "chk_round_status" CHECK ("status" IN ('OPEN','CLOSED'))`);
        await queryRunner.query(`ALTER TABLE "availability_rounds" ADD CONSTRAINT "chk_round_dates" CHECK (cardinality("dates") BETWEEN 1 AND 31)`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD CONSTRAINT "chk_schedule_kind" CHECK ("kind" IN ('SHIFT','SUPPORT'))`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "chk_swap_status" CHECK ("status" IN ('PENDING','ACCEPTED','DECLINED','CANCELLED'))`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "chk_swap_self" CHECK ("to_user_id" IS NULL OR "to_user_id" <> "from_user_id")`);
        // Mỗi người chỉ có 1 yêu cầu đổi đang chờ cho 1 ca
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_swap_pending" ON "shift_swap_requests" ("schedule_id", "from_user_id") WHERE "status" = 'PENDING'`);
        await queryRunner.query(`CREATE INDEX "idx_notifications_unread" ON "notifications" ("user_id") WHERE "read_at" IS NULL`);
        await queryRunner.query(`CREATE INDEX "idx_schedules_round" ON "shift_schedules" ("round_id")`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD CONSTRAINT "fk_schedule_round" FOREIGN KEY ("round_id") REFERENCES "availability_rounds"("id") ON DELETE SET NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP CONSTRAINT "fk_schedule_round"`);
        await queryRunner.query(`DROP INDEX "idx_schedules_round"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP CONSTRAINT "chk_schedule_kind"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "chk_user_zone"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP CONSTRAINT "chk_warehouse_zone"`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" DROP CONSTRAINT "FK_58b01f9f480de566e0d4fd94a93"`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" DROP CONSTRAINT "FK_d5179588b9b7b60f5eecb3f05a5"`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" DROP CONSTRAINT "FK_af5643e0f593ad21abae8eb0611"`);
        await queryRunner.query(`ALTER TABLE "shift_swap_requests" DROP CONSTRAINT "FK_0bde4cec0cb83a6c3dc71e47b12"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_9a8a82462cab47c73d25f49261f"`);
        await queryRunner.query(`ALTER TABLE "availability_submissions" DROP CONSTRAINT "FK_421c119cf231b874bb8d0c95646"`);
        await queryRunner.query(`ALTER TABLE "availability_entries" DROP CONSTRAINT "FK_3531ed676071b3a094e2c948ff0"`);
        await queryRunner.query(`ALTER TABLE "availability_entries" DROP CONSTRAINT "FK_db1dfe6b12dcc3c459ea57bbbc6"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP COLUMN "round_id"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP COLUMN "published_at"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP COLUMN "kind"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP COLUMN "slot"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "zone"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "cohort"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "zone"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7664cd9b64b6235ac2bdef7075"`);
        await queryRunner.query(`DROP TABLE "shift_swap_requests"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_310667f935698fcd8cb319113a"`);
        await queryRunner.query(`DROP TABLE "notifications"`);
        await queryRunner.query(`DROP TABLE "availability_submissions"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_be1459c8c1f9d7f98c084623d6"`);
        await queryRunner.query(`DROP TABLE "availability_entries"`);
        await queryRunner.query(`DROP TABLE "availability_rounds"`);
    }

}
