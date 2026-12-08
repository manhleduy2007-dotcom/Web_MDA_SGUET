/**
 * XOÁ DỮ LIỆU ĐỂ BẮT ĐẦU LẠI (sau đợt chạy thử) – giữ cấu hình + vài tài khoản.
 *
 *   npm run reset:data -- --keep admin,manh123
 *   npm run reset:data -- --keep admin,manh123 --yes        # không hỏi lại
 *
 * Dùng DATABASE_URL (+ DATABASE_SSL) trong biến môi trường hoặc file .env.
 *
 * XOÁ:  đơn hàng, ca, lịch trực, lịch rảnh, đổi ca, quyên góp, bill, giao dịch, kiểm hàng,
 *       nhập / chuyển kho, tồn kho (về 0), thông báo, mọi tài khoản KHÔNG nằm trong --keep.
 * GIỮ:  tài khoản trong --keep, mặt hàng + giá + ảnh, điểm bán (G3 / GD4 / Hoà Lạc), cài đặt (QR quỹ…).
 * Ảnh bill trên ổ đĩa (UPLOAD_DIR/private) cũng được xoá; nếu lưu trên Supabase Storage thì
 * vào Storage → bucket uploads → xoá thư mục "private".
 */
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import 'dotenv/config';
import pg from 'pg';

const args = process.argv.slice(2);
const arg = (k) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const keep = (arg('keep') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const C = { r: '\x1b[31m', g: '\x1b[32m', b: '\x1b[1m', x: '\x1b[0m' };

if (!keep.length) {
  console.error(`${C.r}Thiếu --keep, ví dụ: npm run reset:data -- --keep admin,manh123${C.x}`);
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error(`${C.r}Chưa có DATABASE_URL${C.x}`);
  process.exit(1);
}

/** Bảng giữ nguyên; mọi bảng khác trong schema public bị xoá sạch */
const KEEP_TABLES = new Set(['migrations', 'users', 'products', 'warehouses', 'settings']);

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});
await db.connect();

try {
  const host = new URL(process.env.DATABASE_URL).host;
  const { rows: found } = await db.query('SELECT username, full_name, role FROM users WHERE username = ANY($1)', [keep]);
  const missing = keep.filter((u) => !found.some((f) => f.username === u));
  if (missing.length) throw new Error(`Không có tài khoản: ${missing.join(', ')} – kiểm tra lại tên đăng nhập`);
  if (!found.some((f) => f.role === 'ADMIN')) throw new Error('Phải giữ ít nhất 1 tài khoản admin');

  const { rows: tables } = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`);
  const wipe = tables.map((t) => t.tablename).filter((t) => !KEEP_TABLES.has(t));
  const { rows: [{ n: users }] } = await db.query('SELECT COUNT(*)::int AS n FROM users');
  const { rows: [{ n: orders }] } = await db.query(`SELECT COUNT(*)::int AS n FROM orders`);

  console.log(`\n${C.b}Database:${C.x} ${host}`);
  console.log(`${C.b}Giữ tài khoản:${C.x} ${found.map((f) => `${f.username} (${f.full_name})`).join(', ')}`);
  console.log(`${C.b}Xoá:${C.x} ${orders} đơn, ${users - found.length} tài khoản khác và toàn bộ dữ liệu của ${wipe.length} bảng`);
  console.log(`${C.b}Giữ:${C.x} mặt hàng, điểm bán, cài đặt\n`);

  if (!args.includes('--yes')) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans = await rl.question(`Gõ ${C.r}XOA${C.x} để xoá (không hoàn tác được): `);
    rl.close();
    if (ans.trim() !== 'XOA') {
      console.log('Đã huỷ, không xoá gì.');
      process.exit(0);
    }
  }

  await db.query('BEGIN');
  await db.query(`TRUNCATE ${wipe.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
  const del = await db.query('DELETE FROM users WHERE username <> ALL($1)', [keep]);
  await db.query('COMMIT');

  // Ảnh bill trên ổ đĩa (chạy local / VPS)
  const dir = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'uploads'), 'private');
  rmSync(dir, { recursive: true, force: true });

  console.log(`${C.g}✔ Đã xoá dữ liệu, xoá ${del.rowCount} tài khoản. Còn lại: ${found.map((f) => f.username).join(', ')}${C.x}`);
  console.log(`${C.g}✔ Đã xoá ảnh bill trong ${dir}${C.x}`);
  if (process.env.SUPABASE_URL || host.includes('supabase')) {
    console.log('→ Ảnh bill trên Supabase: Storage → bucket "uploads" → xoá thư mục "private".');
  }
} catch (e) {
  await db.query('ROLLBACK').catch(() => {});
  console.error(`${C.r}✖ ${e.message}${C.x}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
