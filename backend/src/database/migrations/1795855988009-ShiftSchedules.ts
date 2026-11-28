import { MigrationInterface, QueryRunner } from "typeorm";

export class ShiftSchedules1795855988009 implements MigrationInterface {
    name = 'ShiftSchedules1795855988009'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "donations" DROP CONSTRAINT "chk_donation_amount"`);
        await queryRunner.query(`CREATE TABLE "shift_schedules" ("id" SERIAL NOT NULL, "date" date NOT NULL, "warehouse_id" integer NOT NULL, "label" character varying(30) NOT NULL, "start_time" character varying(5) NOT NULL, "end_time" character varying(5) NOT NULL, "lead_id" integer, "note" character varying(300), "created_by_id" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_dd73dd4789bb3168312d01db92e" UNIQUE ("date", "warehouse_id", "start_time"), CONSTRAINT "PK_ace9da77d77775e7e806f0bad99" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_a7ac121ac7159fe961bc546f2f" ON "shift_schedules" ("date") `);
        await queryRunner.query(`CREATE TABLE "shift_schedule_members" ("schedule_id" integer NOT NULL, "user_id" integer NOT NULL, CONSTRAINT "PK_2e00a51971b605884c71f22991f" PRIMARY KEY ("schedule_id", "user_id"))`);
        await queryRunner.query(`ALTER TABLE "shifts" ADD "schedule_id" integer`);
        await queryRunner.query(`ALTER TABLE "shifts" ADD CONSTRAINT "UQ_b17c445e16bf291ee1f6cbf5168" UNIQUE ("schedule_id")`);
        await queryRunner.query(`ALTER TABLE "shifts" ADD CONSTRAINT "FK_b17c445e16bf291ee1f6cbf5168" FOREIGN KEY ("schedule_id") REFERENCES "shift_schedules"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD CONSTRAINT "FK_fa60117323267ba090c982e3388" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD CONSTRAINT "FK_eb1f55a257606c09fd9fd2d880f" FOREIGN KEY ("lead_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_schedule_members" ADD CONSTRAINT "FK_9a514744c8100ce17d79676cd3c" FOREIGN KEY ("schedule_id") REFERENCES "shift_schedules"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_schedule_members" ADD CONSTRAINT "FK_fc68967619b088eeac3eefb0726" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" ADD CONSTRAINT "chk_schedule_time" CHECK ("start_time" ~ '^[0-2][0-9]:[0-5][0-9]$' AND "end_time" ~ '^[0-2][0-9]:[0-5][0-9]$' AND "end_time" > "start_time")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP CONSTRAINT "chk_schedule_time"`);
        await queryRunner.query(`ALTER TABLE "shift_schedule_members" DROP CONSTRAINT "FK_fc68967619b088eeac3eefb0726"`);
        await queryRunner.query(`ALTER TABLE "shift_schedule_members" DROP CONSTRAINT "FK_9a514744c8100ce17d79676cd3c"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP CONSTRAINT "FK_eb1f55a257606c09fd9fd2d880f"`);
        await queryRunner.query(`ALTER TABLE "shift_schedules" DROP CONSTRAINT "FK_fa60117323267ba090c982e3388"`);
        await queryRunner.query(`ALTER TABLE "shifts" DROP CONSTRAINT "FK_b17c445e16bf291ee1f6cbf5168"`);
        await queryRunner.query(`ALTER TABLE "shifts" DROP CONSTRAINT "UQ_b17c445e16bf291ee1f6cbf5168"`);
        await queryRunner.query(`ALTER TABLE "shifts" DROP COLUMN "schedule_id"`);
        await queryRunner.query(`DROP TABLE "shift_schedule_members"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a7ac121ac7159fe961bc546f2f"`);
        await queryRunner.query(`DROP TABLE "shift_schedules"`);
        await queryRunner.query(`ALTER TABLE "donations" ADD CONSTRAINT "chk_donation_amount" CHECK ((amount >= 0))`);
    }

}
