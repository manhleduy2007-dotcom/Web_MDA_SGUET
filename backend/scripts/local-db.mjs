#!/usr/bin/env node
/**
 * Khởi chạy PostgreSQL 16 cục bộ ngay trong thư mục project (backend/.pgdata)
 * không cần cài PostgreSQL hay Docker trên máy.
 *
 * Dùng cho phát triển & chạy thử local:
 *   cd backend && npm run db:local
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const backendDir = resolve(__dirname, '..');
const dataDir = resolve(backendDir, '.pgdata');

function readDatabaseConfig() {
  let rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    try {
      const envText = readFileSync(resolve(backendDir, '.env'), 'utf8');
      const m = envText.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/m);
      if (m) rawUrl = m[1];
    } catch {
      /* dùng mặc định */
    }
  }
  const u = new URL(rawUrl || 'postgresql://postgres:postgres@localhost:5432/mda_sguet');
  return {
    user: decodeURIComponent(u.username || 'postgres'),
    password: decodeURIComponent(u.password || 'postgres'),
    port: Number(u.port || 5432),
    dbName: u.pathname.replace(/^\//, '') || 'mda_sguet',
  };
}

async function ensureDatabase(pg, dbName) {
  const client = pg.getPgClient('postgres');
  await client.connect();
  try {
    const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (res.rowCount === 0) {
      await pg.createDatabase(dbName);
      console.log(`✔ Đã tạo database "${dbName}"`);
    }
  } finally {
    await client.end();
  }
}

async function main() {
  const cfg = readDatabaseConfig();
  const isFresh = !existsSync(resolve(dataDir, 'PG_VERSION'));

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: cfg.user,
    password: cfg.password,
    port: cfg.port,
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: (msg) => {
      const text = String(msg).trim();
      if (text) console.log(`[pg] ${text}`);
    },
    onError: (err) => {
      console.error('[pg:error]', err);
    },
  });

  if (isFresh) {
    console.log(`Đang khởi tạo cụm PostgreSQL 16 mới tại ${dataDir}...`);
    await pg.initialise();
  } else {
    console.log(`Đang mở lại dữ liệu PostgreSQL tại ${dataDir}...`);
  }

  await pg.start();
  await ensureDatabase(pg, cfg.dbName);

  console.log('');
  console.log(`✔ PostgreSQL 16 đang chạy tại localhost:${cfg.port}`);
  console.log(`  Database : ${cfg.dbName}`);
  console.log(`  User     : ${cfg.user}`);
  console.log(`  Data dir : ${dataDir}`);
  console.log('  Nhấn Ctrl+C để dừng database.');

  const shutdown = async () => {
    console.log('\nĐang dừng PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Giữ tiến trình chạy ở chế độ nền
  setInterval(() => {}, 60_000);
}

main().catch((err) => {
  console.error('Không khởi động được PostgreSQL cục bộ:', err);
  process.exit(1);
});
