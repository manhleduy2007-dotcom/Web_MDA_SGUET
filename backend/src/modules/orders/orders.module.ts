import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  Patch,
  ParseIntPipe,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import { AdminOnly, AuthUser, CurrentUser, Public } from '../../common/auth';
import { BillsModule } from '../bills/bills.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SettingsModule } from '../settings/settings.module';
import { CancelOrderDto, ConfirmPaymentDto, CreateOrderDto, OrderDayQueryDto, OrderQueryDto, UpdateBuyerDto } from './orders.dto';
import { OrdersService, SepayPayload } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post()
  create(@Body() dto: CreateOrderDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Get()
  list(@Query() q: OrderQueryDto, @CurrentUser() user: AuthUser) {
    return this.service.list(q, user);
  }

  /** Admin: tổng quan đơn của 1 ngày, chia theo ca (tiền mặt / chuyển khoản / thiếu bill) */
  @AdminOnly()
  @Get('day')
  day(@Query() q: OrderDayQueryDto) {
    return this.service.daySummary(q);
  }

  /** Lịch sử bán của tôi (đơn + quyên góp), xếp theo ca */
  @Get('my-history')
  myHistory(@CurrentUser() user: AuthUser) {
    return this.service.myHistory(user);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }

  /** QR gốc của quỹ bán hàng, không cài số tiền – khách muốn chuyển dư để quyên góp thêm */
  @Get(':id/open-qr')
  openQr(@Param('id', ParseIntPipe) id: number) {
    return this.service.openQr(id);
  }

  @Patch(':id/buyer')
  updateBuyer(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateBuyerDto, @CurrentUser() user: AuthUser) {
    return this.service.updateBuyer(id, dto, user);
  }

  @Post(':id/confirm-payment')
  @HttpCode(200)
  confirm(@Param('id', ParseIntPipe) id: number, @Body() dto: ConfirmPaymentDto, @CurrentUser() user: AuthUser) {
    return this.service.confirmPayment(id, dto, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseIntPipe) id: number, @Body() dto: CancelOrderDto, @CurrentUser() user: AuthUser) {
    return this.service.cancel(id, dto, user);
  }
}

/**
 * Webhook nhận biến động số dư từ SePay (https://sepay.vn).
 * Cấu hình trên SePay: URL = {API}/api/payments/sepay/webhook, xác thực "API Key" = SEPAY_WEBHOOK_KEY.
 */
@Controller('payments')
export class PaymentsWebhookController {
  constructor(
    private readonly service: OrdersService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @SkipThrottle()
  @Post('sepay/webhook')
  @HttpCode(200)
  sepay(@Headers('authorization') auth: string | undefined, @Body() payload: SepayPayload) {
    const key = this.config.get<string>('SEPAY_WEBHOOK_KEY');
    if (!key) throw new UnauthorizedException('Webhook chưa được bật');
    const expected = Buffer.from(`Apikey ${key}`);
    const got = Buffer.from(auth ?? '');
    if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
      throw new UnauthorizedException();
    }
    if (payload?.id === undefined) return { success: false };
    return this.service.handleSepayWebhook(payload);
  }
}

@Module({
  imports: [InventoryModule, SettingsModule, BillsModule],
  controllers: [OrdersController, PaymentsWebhookController],
  providers: [OrdersService],
})
export class OrdersModule {}
