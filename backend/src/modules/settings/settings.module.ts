import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  ParseEnumPipe,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUrl, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Repository } from 'typeorm';
import { AdminOnly } from '../../common/auth';
import { EventsService } from '../../common/events';
import { MAX_IMAGE_BYTES, StorageService } from '../../common/storage';
import { inspectVietQr, vietQrWithAmount } from '../../common/vietqr';
import * as QRCode from 'qrcode';
import { FundType, Setting } from '../../database/entities';
import { DEFAULT_GUIDE_REV, GUIDE_KEY, GuideContent, normalizeGuide, SaveGuideDto, uploadedKeys } from './guide';

/**
 * Cách hiển thị QR thanh toán của mỗi quỹ:
 *  - VIETQR    : tạo QR VietQR có sẵn số tiền + nội dung (cần mã BIN + số tài khoản).
 *                Quỹ nhóm MoMo dùng được nếu lấy được số TK tương ứng trong "QR góp quỹ".
 *  - MOMO_FUND : tải ảnh "QR góp quỹ" MoMo (hoặc bất kỳ VietQR tĩnh) → mỗi đơn tự tạo QR có sẵn số tiền + mã đơn.
 *  - STATIC_QR : hiển thị ảnh QR cố định (VD ảnh "QR góp quỹ" MoMo) + số tiền, mã đơn để khách tự nhập.
 *  - NONE      : chưa cấu hình.
 */
export enum QrMode {
  VIETQR = 'VIETQR',
  MOMO_FUND = 'MOMO_FUND',
  STATIC_QR = 'STATIC_QR',
  NONE = 'NONE',
}

export class FundSettingsDto {
  @IsEnum(QrMode)
  mode: QrMode;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string;

  @ValidateIf((o: FundSettingsDto) => o.mode === QrMode.VIETQR)
  @Matches(/^\d{6}$/, { message: 'Mã BIN ngân hàng gồm 6 chữ số' })
  bankBin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  bankName?: string;

  @ValidateIf((o: FundSettingsDto) => o.mode === QrMode.VIETQR)
  @Matches(/^[0-9A-Za-z]{4,30}$/, { message: 'Số tài khoản không hợp lệ' })
  accountNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountName?: string;

  /** Nội dung mã QR tĩnh của quỹ (đọc từ ảnh "QR góp quỹ") – dùng cho MOMO_FUND */
  @ValidateIf((o: FundSettingsDto) => o.mode === QrMode.MOMO_FUND || !!o.qrPayload)
  @IsString({ message: 'Hãy tải ảnh QR góp quỹ của MoMo lên' })
  @MaxLength(400)
  qrPayload?: string;

  /** Link xem quỹ (MoMo) */
  @IsOptional()
  @ValidateIf((o: FundSettingsDto) => !!o.fundLink)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Link quỹ phải bắt đầu bằng https://' })
  @MaxLength(500)
  fundLink?: string;
}

export class GeneralSettingsDto {
  /** Bắt buộc chụp bill trước khi xác nhận đơn chuyển khoản */
  @IsBoolean()
  requireBillForTransfer: boolean;

  /** Tự xác nhận chuyển khoản theo tiền về tài khoản ngân hàng (GPM Pay) – ẩn bước chụp bill */
  @IsOptional()
  @IsBoolean()
  bankAutoConfirm?: boolean;
}

export interface FundSettings {
  mode: QrMode;
  displayName: string;
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  fundLink: string;
  qrImageUrl: string | null;
  /** Nội dung mã QR tĩnh (MOMO_FUND) */
  qrPayload: string;
}

export interface GeneralSettings {
  requireBillForTransfer: boolean;
  /** Bật: chỉ xác nhận khi tiền THẬT về tài khoản ngân hàng (webhook GPM Pay), nhân sự không chụp bill / tự bấm xác nhận */
  bankAutoConfirm: boolean;
}

export interface PaymentInfo {
  fund: FundType;
  fundName: string;
  mode: QrMode;
  /** Ảnh QR để hiển thị (VietQR động hoặc ảnh tĩnh) */
  qrUrl: string | null;
  /** true nếu QR đã chứa sẵn số tiền + nội dung */
  qrHasAmount: boolean;
  bankName: string;
  accountNo: string;
  accountName: string;
  fundLink: string;
  /** null = QR không cài số tiền (khách tự nhập) */
  amount: number | null;
  content: string;
}

const FUND_KEY = (f: FundType) => `fund.${f}`;
const GENERAL_KEY = 'general';
const DEFAULT_NAMES: Record<FundType, string> = {
  [FundType.SALES]: 'Quỹ bán hàng',
  [FundType.DONATION]: 'Quỹ quyên góp',
};
const DEFAULT_GENERAL: GeneralSettings = { requireBillForTransfer: true, bankAutoConfirm: false };

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(Setting) private readonly repo: Repository<Setting>,
    private readonly storage: StorageService,
  ) {}

  async getAll() {
    const [sales, donation, general] = await Promise.all([
      this.getFund(FundType.SALES),
      this.getFund(FundType.DONATION),
      this.getGeneral(),
    ]);
    return { funds: { SALES: sales, DONATION: donation }, general };
  }

  async getFund(fund: FundType): Promise<FundSettings> {
    const raw = await this.readJson<Partial<FundSettings> & { qrImageKey?: string }>(FUND_KEY(fund));
    const legacy = fund === FundType.SALES && !raw ? await this.legacySalesFund() : null;
    const v: Partial<FundSettings> & { qrImageKey?: string } = raw ?? legacy ?? {};
    return {
      mode: v.mode ?? QrMode.NONE,
      displayName: v.displayName || DEFAULT_NAMES[fund],
      bankBin: v.bankBin ?? '',
      bankName: v.bankName ?? '',
      accountNo: v.accountNo ?? '',
      accountName: v.accountName ?? '',
      fundLink: v.fundLink ?? '',
      qrImageUrl: v.qrImageKey ? this.storage.publicUrl(v.qrImageKey) : null,
      qrPayload: v.qrPayload ?? '',
    };
  }

  async updateFund(fund: FundType, dto: FundSettingsDto) {
    const current = (await this.readJson<Record<string, unknown>>(FUND_KEY(fund))) ?? {};
    const qrPayload = dto.qrPayload?.trim() || (current.qrPayload as string | undefined) || '';
    let qrAccount: { bankBin: string; accountNo: string } | null = null;
    if (dto.mode === QrMode.MOMO_FUND || dto.qrPayload) {
      try {
        qrAccount = inspectVietQr(qrPayload);
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
    }
    const next = {
      ...current,
      mode: dto.mode,
      displayName: dto.displayName?.trim() || DEFAULT_NAMES[fund],
      bankBin: dto.bankBin?.trim() ?? '',
      bankName: dto.bankName?.trim() ?? '',
      accountNo: dto.accountNo?.trim() ?? '',
      accountName: dto.accountName?.trim().toUpperCase() ?? '',
      fundLink: dto.fundLink?.trim() ?? '',
      qrPayload,
      // QR quỹ MoMo: số TK + ngân hàng lấy từ chính mã QR (để hiện cho khách đọc)
      ...(dto.mode === QrMode.MOMO_FUND && qrAccount
        ? { bankBin: qrAccount.bankBin, accountNo: qrAccount.accountNo, bankName: qrAccount.bankBin === '971025' ? 'MoMo' : (dto.bankName?.trim() ?? '') }
        : {}),
    };
    await this.writeJson(FUND_KEY(fund), next);
    return this.getFund(fund);
  }

  async uploadFundQr(fund: FundType, file: Express.Multer.File | undefined) {
    const stored = await this.storage.saveImage(file?.buffer, 'public', 'fund-qr');
    const current = (await this.readJson<Record<string, unknown>>(FUND_KEY(fund))) ?? {};
    const oldKey = current.qrImageKey as string | undefined;
    await this.writeJson(FUND_KEY(fund), { ...current, qrImageKey: stored.key });
    await this.storage.remove(oldKey);
    return this.getFund(fund);
  }

  async getGeneral(): Promise<GeneralSettings> {
    return { ...DEFAULT_GENERAL, ...((await this.readJson<GeneralSettings>(GENERAL_KEY)) ?? {}) };
  }

  async updateGeneral(dto: GeneralSettingsDto) {
    const cur = await this.getGeneral();
    await this.writeJson(GENERAL_KEY, {
      requireBillForTransfer: dto.requireBillForTransfer,
      bankAutoConfirm: dto.bankAutoConfirm ?? cur.bankAutoConfirm,
    });
    return this.getGeneral();
  }

  /** Thông tin thanh toán chuyển khoản hiển thị cho 1 đơn / 1 khoản quyên góp */
  async paymentInfo(fund: FundType, amount: number | null, content: string): Promise<PaymentInfo> {
    const s = await this.getFund(fund);
    let qrUrl: string | null = null;
    let qrHasAmount = false;
    if (s.mode === QrMode.VIETQR && s.bankBin && s.accountNo) {
      const params = new URLSearchParams({ addInfo: content });
      if (amount != null) params.set('amount', String(amount));
      if (s.accountName) params.set('accountName', s.accountName);
      qrUrl = `https://img.vietqr.io/image/${s.bankBin}-${encodeURIComponent(s.accountNo)}-compact2.png?${params}`;
      qrHasAmount = amount != null;
    } else if (s.mode === QrMode.MOMO_FUND && s.qrPayload) {
      try {
        qrUrl = await QRCode.toDataURL(vietQrWithAmount(s.qrPayload, amount, content), {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 512,
        });
        qrHasAmount = amount != null;
      } catch {
        // Mã lỗi → quay về ảnh QR gốc, khách tự nhập số tiền + mã đơn
        qrUrl = s.qrImageUrl;
      }
    }
    if (!qrUrl && (s.mode === QrMode.STATIC_QR || s.mode === QrMode.MOMO_FUND) && s.qrImageUrl) {
      qrUrl = s.qrImageUrl;
    }
    return {
      fund,
      fundName: s.displayName,
      mode: s.mode,
      qrUrl,
      qrHasAmount,
      bankName: s.bankName,
      accountNo: s.accountNo,
      accountName: s.accountName,
      fundLink: s.fundLink,
      amount,
      content,
    };
  }

  private async legacySalesFund(): Promise<Partial<FundSettings> | null> {
    const rows = await this.repo.find();
    const m = new Map(rows.map((r) => [r.key, r.value]));
    if (!m.get('payment.bankBin') || !m.get('payment.accountNo')) return null;
    return {
      mode: QrMode.VIETQR,
      bankBin: m.get('payment.bankBin'),
      bankName: m.get('payment.bankName') ?? '',
      accountNo: m.get('payment.accountNo'),
      accountName: m.get('payment.accountName') ?? '',
    };
  }

  // ---------------- Trang Hướng dẫn ----------------

  /** null = chưa sửa lần nào → frontend dùng bản mặc định */
  getGuide() {
    return this.readJson<GuideContent>(GUIDE_KEY);
  }

  async saveGuide(dto: SaveGuideDto) {
    const prev = await this.getGuide();
    // Chưa lưu lần nào → tính tiếp từ số rev của bản mặc định trên web (frontend DEFAULT_GUIDE_REV)
    const next = normalizeGuide(dto, prev?.rev ?? DEFAULT_GUIDE_REV);
    const json = JSON.stringify(next);
    if (json.length > 200_000) throw new BadRequestException('Hướng dẫn quá dài');
    await this.repo.upsert({ key: GUIDE_KEY, value: json }, ['key']);
    // Dọn ảnh admin đã tải lên nhưng không còn dùng
    const keep = uploadedKeys(next);
    for (const k of uploadedKeys(prev)) if (!keep.has(k)) await this.storage.remove(k);
    return next;
  }

  /** Về bản mặc định trong code (giữ số lần "hiện lại" để không bật lại cho người đã xem) */
  async resetGuide() {
    const prev = await this.getGuide();
    await this.repo.delete({ key: GUIDE_KEY });
    for (const k of uploadedKeys(prev)) await this.storage.remove(k);
    return null;
  }

  async uploadGuideImage(file: Express.Multer.File | undefined) {
    const stored = await this.storage.saveImage(file?.buffer, 'public', 'guide');
    return { url: this.storage.publicUrl(stored.key) };
  }

  private async readJson<T>(key: string): Promise<T | null> {
    const row = await this.repo.findOneBy({ key });
    if (!row) return null;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return null;
    }
  }

  private async writeJson(key: string, value: unknown) {
    const json = JSON.stringify(value);
    if (json.length > 1000) throw new BadRequestException('Cấu hình quá dài');
    await this.repo.upsert({ key, value: json }, ['key']);
  }
}

@Controller('settings')
export class SettingsController {
  constructor(
    private readonly service: SettingsService,
    private readonly events: EventsService,
  ) {}

  @Get()
  getAll() {
    return this.service.getAll();
  }

  @AdminOnly()
  @Put('funds/:fund')
  async updateFund(@Param('fund', new ParseEnumPipe(FundType)) fund: FundType, @Body() dto: FundSettingsDto) {
    const res = await this.service.updateFund(fund, dto);
    this.events.emit({ type: 'catalog' });
    return res;
  }

  @AdminOnly()
  @Post('funds/:fund/qr-image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }))
  uploadFundQr(@Param('fund', new ParseEnumPipe(FundType)) fund: FundType, @UploadedFile() file?: Express.Multer.File) {
    return this.service.uploadFundQr(fund, file);
  }

  /** Xem trước QR của quỹ với đơn thử 10.000đ */
  @AdminOnly()
  @Get('funds/:fund/preview')
  preview(@Param('fund', new ParseEnumPipe(FundType)) fund: FundType) {
    return this.service.paymentInfo(fund, 10000, 'MDATEST01');
  }

  /** Nội dung trang Hướng dẫn – mọi người đăng nhập đều đọc được */
  @Get('guide')
  async guide() {
    return { content: await this.service.getGuide() };
  }

  @AdminOnly()
  @Put('guide')
  async saveGuide(@Body() dto: SaveGuideDto) {
    const content = await this.service.saveGuide(dto);
    this.events.emit({ type: 'catalog' });
    return { content };
  }

  @AdminOnly()
  @Delete('guide')
  async resetGuide() {
    await this.service.resetGuide();
    this.events.emit({ type: 'catalog' });
    return { content: null };
  }

  @AdminOnly()
  @Post('guide/image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }))
  uploadGuideImage(@UploadedFile() file?: Express.Multer.File) {
    return this.service.uploadGuideImage(file);
  }

  @AdminOnly()
  @Put('general')
  updateGeneral(@Body() dto: GeneralSettingsDto) {
    return this.service.updateGeneral(dto);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Setting])],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
