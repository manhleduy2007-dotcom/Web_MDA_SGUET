import { MigrationInterface, QueryRunner } from 'typeorm';

/** Nhân sự tự đăng ký bằng Gmail → tài khoản chờ admin duyệt (pending = true, is_active = false) */
export class SelfRegister1797300000000 implements MigrationInterface {
  name = 'SelfRegister1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "pending" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`CREATE INDEX "IDX_users_email" ON "users" ("email")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_users_email"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "pending"`);
  }
}
