import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from './common/throttle';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard, Public, RolesGuard } from './common/auth';
import { EventsModule } from './common/events';
import { LiveModule } from './common/live';
import { NotificationsModule } from './common/notifications';
import { RosterModule } from './modules/roster/roster.module';
import { AllExceptionsFilter } from './common/http';
import { StorageModule } from './common/storage';
import { dataSourceOptions } from './database/data-source';
import { AuthModule } from './modules/auth/auth.module';
import { BillsModule } from './modules/bills/bills.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { DonationsModule } from './modules/donations/donations.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ShiftsModule } from './modules/shifts/shifts.module';
import { UsersModule } from './modules/users/users.module';

@Controller('health')
class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok', time: new Date().toISOString() };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      ...dataSourceOptions,
      migrations: process.env.RUN_MIGRATIONS === 'true' ? dataSourceOptions.migrations : [],
      migrationsRun: process.env.RUN_MIGRATIONS === 'true',
    }),
    // Mỗi tài khoản 600 request/phút (dư cho 1 người bấm liên tục); chưa đăng nhập thì tính theo IP
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    StorageModule,
    EventsModule,
    LiveModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    CatalogModule,
    InventoryModule,
    ShiftsModule,
    SettingsModule,
    OrdersModule,
    DonationsModule,
    BillsModule,
    ReportsModule,
    SchedulesModule,
    RosterModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
