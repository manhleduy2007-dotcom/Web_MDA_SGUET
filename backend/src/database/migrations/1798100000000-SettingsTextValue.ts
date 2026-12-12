import { MigrationInterface, QueryRunner } from 'typeorm';

/** settings.value: varchar(1000) → text, để lưu nội dung trang Hướng dẫn do admin sửa. Postgres đổi kiểu này không viết lại bảng. */
export class SettingsTextValue1798100000000 implements MigrationInterface {
  name = 'SettingsTextValue1798100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "settings" ALTER COLUMN "value" TYPE text`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM "settings" WHERE length("value") > 1000`);
    await q.query(`ALTER TABLE "settings" ALTER COLUMN "value" TYPE varchar(1000)`);
  }
}
