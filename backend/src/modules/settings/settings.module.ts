import { Body, Controller, Get, Injectable, Module, Put } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Repository } from 'typeorm';
import { AdminOnly } from '../../common/auth';
import { Setting } from '../../database/entities';

/** Cấu hình tài khoản nhận chuyển khoản (hiển thị QR VietQR) */
export class PaymentSettingsDto {
  /** Mã BIN ngân hàng theo chuẩn Napas, VD: 970436 (Vietcombank), 970422 (MB) */
  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'Mã BIN ngân hàng gồm 6 chữ số' })
  bankBin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  bankName?: string;

  @IsOptional()
  @Matches(/^[0-9A-Za-z]{4,30}$/, { message: 'Số tài khoản không hợp lệ' })
  accountNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountName?: string;
}

const KEYS = {
  bankBin: 'payment.bankBin',
  bankName: 'payment.bankName',
  accountNo: 'payment.accountNo',
  accountName: 'payment.accountName',
} as const;

export type PaymentSettings = Required<PaymentSettingsDto>;

@Injectable()
export class SettingsService {
  constructor(@InjectRepository(Setting) private readonly repo: Repository<Setting>) {}

  async getPayment(): Promise<PaymentSettings> {
    const rows = await this.repo.find();
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      bankBin: map.get(KEYS.bankBin) ?? '',
      bankName: map.get(KEYS.bankName) ?? '',
      accountNo: map.get(KEYS.accountNo) ?? '',
      accountName: map.get(KEYS.accountName) ?? '',
    };
  }

  async updatePayment(dto: PaymentSettingsDto) {
    const rows = (Object.keys(KEYS) as (keyof typeof KEYS)[])
      .filter((k) => dto[k] !== undefined)
      .map((k) => ({ key: KEYS[k], value: (dto[k] ?? '').trim() }));
    if (rows.length) await this.repo.upsert(rows, ['key']);
    return this.getPayment();
  }

  /** Ảnh QR VietQR đã điền sẵn số tiền + nội dung CK. null nếu chưa cấu hình tài khoản. */
  static buildQrUrl(s: PaymentSettings, amount: number, content: string): string | null {
    if (!s.bankBin || !s.accountNo) return null;
    const params = new URLSearchParams({ amount: String(amount), addInfo: content });
    if (s.accountName) params.set('accountName', s.accountName);
    return `https://img.vietqr.io/image/${s.bankBin}-${encodeURIComponent(s.accountNo)}-compact2.png?${params}`;
  }
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get('payment')
  getPayment() {
    return this.service.getPayment();
  }

  @AdminOnly()
  @Put('payment')
  updatePayment(@Body() dto: PaymentSettingsDto) {
    return this.service.updatePayment(dto);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Setting])],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
