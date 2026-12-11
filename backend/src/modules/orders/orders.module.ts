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
  RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { vnToday } from '../../common/codes';
import { assertWarehouseVisible } from '../../common/zones';
import { sellingTarget } from '../shifts/shift-access';
import { AdminOnly, AuthUser, CurrentUser, isAdmin, Public } from '../../common/auth';
import { BillsModule } from '../bills/bills.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SettingsModule } from '../settings/settings.module';
import { BankDayQueryDto, BankMatchDto, CancelOrderDto, SellingShiftQueryDto, ConfirmPaymentDto, CreateOrderDto, OrderDayQueryDto, OrderQueryDto, UpdateBuyerDto } from './orders.dto';
import { OrdersService, SepayPayload } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly service: OrdersService,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  /** Đơn bán lúc này ở điểm này sẽ tính vào ca nào (theo giờ) – hiện trên màn bán hàng */
  @Get('selling-shift')
  async sellingShift(@Query() q: SellingShiftQueryDto, @CurrentUser() user: AuthUser) {
    if (!isAdmin(user)) await assertWarehouseVisible(this.ds, user, q.warehouseId);
    return { target: await sellingTarget(this.ds, q.warehouseId) };
  }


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

/**
 * Webhook GPM Pay (https://gpmpay.com) – nhận biến động số dư tài khoản ngân hàng của CLB (BIDV, MB… qua Open API của ngân hàng).
 * Cấu hình trên GPM Pay: Webhook driver HTTP, URL = {API}/api/payments/gpmpay/webhook, xác thực HMAC (mặc định),
 * secret dán vào biến môi trường GPMPAY_WEBHOOK_SECRET trên Vercel (không đưa vào code / GitHub).
 * Chữ ký: X-GPMPay-Signature: t=<unix>,v1=hex(HMAC_SHA256(secret, "<t>." + body gốc)), lệch giờ tối đa 300 giây.
 */
@Controller('payments')
export class GpmPayWebhookController {
  constructor(
    private readonly service: OrdersService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @SkipThrottle()
  @Post('gpmpay/webhook')
  @HttpCode(200)
  gpmpay(@Req() req: RawBodyRequest<Request>, @Headers('x-gpmpay-signature') signature: string | undefined) {
    const secret = this.config.get<string>('GPMPAY_WEBHOOK_SECRET');
    if (!secret) throw new UnauthorizedException('Webhook chưa được bật');
    const raw = req.rawBody;
    if (!raw || !verifyGpmPaySignature(raw, signature, secret)) throw new UnauthorizedException('Sai chữ ký');
    let p: GpmPayPayload;
    try {
      p = JSON.parse(raw.toString('utf8')) as GpmPayPayload;
    } catch {
      return { success: false };
    }
    if (p?.id === undefined) return { success: false };
    return this.service.handleBankTransfer('gpmpay', {
      id: String(p.id),
      transferType: p.transferType,
      amount: Number(p.transferAmount) || 0,
      content: `${p.content ?? ''} ${p.description ?? ''}`,
      bankRef: p.referenceCode ?? null,
      transactionDate: p.transactionDate ?? null,
      accountNumber: p.accountNumber ?? null,
      real: p.source !== 'SIMULATED',
      raw: p,
    });
  }
}

interface GpmPayPayload {
  id: string | number;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  content?: string;
  description?: string;
  transferType?: 'in' | 'out';
  transferAmount?: number;
  referenceCode?: string;
  source?: 'REAL' | 'SIMULATED';
}

function verifyGpmPaySignature(raw: Buffer, header: string | undefined, secret: string) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const i = kv.indexOf('=');
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  if (!Number.isFinite(t) || t <= 0 || !parts.v1 || !/^[0-9a-f]+$/i.test(parts.v1)) return false;
  if (Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${t}.`, 'utf8'), raw])).digest();
  const got = Buffer.from(parts.v1, 'hex');
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Admin: tiền về tài khoản ngân hàng & khớp tay */
@Controller('payments/bank')
@AdminOnly()
export class BankTransactionsController {
  constructor(private readonly service: OrdersService) {}

  @Get()
  list(@Query() q: BankDayQueryDto) {
    return this.service.bankTransactions(q.date ?? vnToday());
  }

  @Post(':id/match')
  match(@Param('id', ParseIntPipe) id: number, @Body() dto: BankMatchDto, @CurrentUser() user: AuthUser) {
    return this.service.matchBankTransaction(id, dto.code, user);
  }
}

@Module({
  imports: [InventoryModule, SettingsModule, BillsModule],
  controllers: [OrdersController, PaymentsWebhookController, GpmPayWebhookController, BankTransactionsController],
  providers: [OrdersService],
})
export class OrdersModule {}
