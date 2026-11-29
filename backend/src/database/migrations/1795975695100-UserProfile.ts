import { MigrationInterface, QueryRunner } from 'typeorm';

/** Trang cá nhân: thêm Ban và Email cho tài khoản (Thế hệ dùng cột cohort sẵn có) */
export class UserProfile1795975695100 implements MigrationInterface {
  name = 'UserProfile1795975695100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "department" character varying(60)`);
    await queryRunner.query(`ALTER TABLE "users" ADD "email" character varying(120)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "email"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "department"`);
  }
}
