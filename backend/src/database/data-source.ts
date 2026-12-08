import 'reflect-metadata';
import 'dotenv/config';
import { join } from 'path';
import { DataSource, DataSourceOptions } from 'typeorm';
import { ENTITIES } from './entities';

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: ENTITIES,
  migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  synchronize: false,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
  // Serverless (Vercel) + pooler của Supabase: mỗi instance chỉ giữ vài kết nối
  extra: {
    max: Number(process.env.DB_POOL_MAX ?? 10),
    // Màn hình tự làm mới mỗi 10 giây: giữ kết nối rảnh lâu hơn chu kỳ đó để khỏi mở lại (TLS + xác thực) mỗi lần
    idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS ?? 60_000),
    keepAlive: true,
    connectionTimeoutMillis: 10_000,
  },
};

/** Dùng cho TypeORM CLI (migration:generate / migration:run) */
export default new DataSource(dataSourceOptions);
