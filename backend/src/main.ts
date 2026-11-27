import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    Logger.warn('JWT_SECRET nên dài tối thiểu 32 ký tự ngẫu nhiên khi chạy production', 'Bootstrap');
  }

  // Cần khi chạy sau reverse proxy (Render, Railway, Nginx) để rate-limit đúng IP
  app.set('trust proxy', 1);
  app.use(helmet());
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
