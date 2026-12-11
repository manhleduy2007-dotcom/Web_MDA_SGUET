import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';
import { StorageService } from './common/storage';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Giữ nguyên byte body (req.rawBody) để kiểm chữ ký HMAC webhook GPM Pay
    rawBody: true,
    // Serverless (Vercel): mỗi lần khởi động lạnh Nest in ~200 dòng "Mapped route" → chỉ giữ cảnh báo / lỗi
    logger: process.env.VERCEL ? ['error', 'warn'] : undefined,
  });

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    Logger.warn('JWT_SECRET nên dài tối thiểu 32 ký tự ngẫu nhiên khi chạy production', 'Bootstrap');
  }

  // Số lớp reverse proxy phía trước (để rate-limit theo IP THẬT của người dùng):
  //  - 1: chỉ nginx (docker compose thường, Render, Railway)
  //  - 2: Caddy (HTTPS) → nginx → API (docker-compose.prod.yml)
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
  // cross-origin: cho phép frontend ở domain khác hiển thị ảnh sản phẩm / QR quỹ
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // Ảnh public (sản phẩm, QR quỹ). Ảnh bill nằm ở thư mục private, chỉ đọc qua API có đăng nhập.
  // (Khi lưu ảnh trên Supabase Storage thì không có thư mục – FilesController phục vụ thay.)
  const storage = app.get(StorageService);
  if (storage.driver === 'disk') {
    const publicDir = join(storage.root, 'public');
    mkdirSync(publicDir, { recursive: true });
    app.useStaticAssets(publicDir, { prefix: '/api/files/public/', index: false, dotfiles: 'deny', maxAge: '7d' });
  }
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
    credentials: false,
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`API đang chạy tại http://localhost:${port}/api`, 'Bootstrap');
}
void bootstrap();
