import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { CODE_PREFIX, generateCode, isUniqueViolation } from '../../common/codes';
import { EventsService } from '../../common/events';
import { likePattern, paginate, PaginationQueryDto } from '../../common/http';
import { inShift } from '../shifts/shift-access';
import { Donation, DonationStatus, FundType, PaymentMethod, Shift, ShiftStatus } from '../../database/entities';
import { BillsModule, BillsService } from '../bills/bills.module';
import { SettingsModule, SettingsService } from '../settings/settings.module';
import { resolveSellingShift, resolveShiftById } from '../shifts/shift-access';

class CreateDonationDto {
  /** Gắn vào ca trực để đối soát. Bỏ trống chỉ khi admin ghi nhận ngoài ca. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shiftId?: number;

  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập tên người quyên góp' })
  @MaxLength(120)
  donorName: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  donorPhone?: string;

  /** Không bắt buộc – khách quét QR cố định, góp bao nhiêu tuỳ ý */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000, { message: 'Số tiền tối thiểu 1.000đ' })
  @Max(1_000_000_000)
  amount?: number;

  /** Điểm nhận quyên góp (G3 / GD4 / Hoà Lạc) – chọn tự do */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsUUID()
  clientRequestId?: string;
}

class ConfirmDonationDto {
  @IsOptional()
  @IsBoolean()
  fundChecked?: boolean;
}

class CancelDonationDto {
  @IsString()
  @MinLength(2, { message: 'Vui lòng nhập lý do huỷ' })
  @MaxLength(400)
  reason: string;
}

class DonationQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DonationStatus)
  status?: DonationStatus;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shiftId?: number;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

@Injectable()
export class DonationsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly settings: SettingsService,
    private readonly bills: BillsService,
    private readonly events: EventsService,
  ) {}

  async create(dto: CreateDonationDto, user: AuthUser) {
    if (dto.clientRequestId) {
      const existing = await this.findByClientRequest(dto.clientRequestId, user);
      if (existing) return this.detail(existing);
    }
    const isCash = dto.paymentMethod === PaymentMethod.CASH;
    // Tiền mặt: nhân sự cầm tiền trong tay → phải ghi số tiền để cuối ca đối soát két
    if (isCash && !dto.amount) throw new BadRequestException('Nhập số tiền mặt đã nhận');
    let saved: Donation;
    try {
      saved = await this.ds.transaction(async (em) => {
        // Chọn điểm nhận: tính vào ca theo giờ tại điểm đó (không bắt buộc có ca)
        let shiftId: number | null = null;
        let warehouseId: number | null = dto.warehouseId ?? null;
        if (dto.shiftId) {
          const shift = await resolveShiftById(em, dto.shiftId, user);
          shiftId = shift?.id ?? null;
          warehouseId = warehouseId ?? shift?.warehouseId ?? null;
        } else if (warehouseId) {
          const wh = await em.query(`SELECT id FROM warehouses WHERE id = $1 AND is_active`, [warehouseId]);
          if (!wh.length) throw new BadRequestException('Điểm nhận không tồn tại');
          // Giống đơn bán: tính vào ca theo GIỜ nhận tại điểm đó (ngoài giờ → ca gần nhất)
          shiftId = (await resolveSellingShift(em, warehouseId, user))?.id ?? null;
        } else if (!isAdmin(user)) throw new BadRequestException('Vui lòng chọn điểm nhận quyên góp');
        return em.save(
          em.create(Donation, {
            code: await this.uniqueCode(em),
            clientRequestId: dto.clientRequestId ?? null,
            shiftId,
            warehouseId,
            donorName: dto.donorName.trim(),
            donorPhone: dto.donorPhone?.trim() || null,
            amount: dto.amount ?? null,
            paymentMethod: dto.paymentMethod,
            status: isCash ? DonationStatus.CONFIRMED : DonationStatus.PENDING_PAYMENT,
            confirmedById: isCash ? user.id : null,
            confirmedAt: isCash ? new Date() : null,
            note: dto.note?.trim() || null,
            createdById: user.id,
          }),
        );
      });
    } catch (e) {
      if (dto.clientRequestId && isUniqueViolation(e, 'client_request_id')) {
        const existing = await this.findByClientRequest(dto.clientRequestId, user);
        if (existing) return this.detail(existing);
      }
      throw e;
    }
    this.events.emit({ type: 'donation', id: saved.id, status: saved.status, shiftId: saved.shiftId });
    return this.detail(saved.id);
  }

  async detail(id: number) {
    const d = await this.ds.getRepository(Donation).findOne({
      where: { id },
      relations: { createdBy: true, confirmedBy: true, shift: { warehouse: true }, warehouse: true },
    });
    if (!d) throw new NotFoundException('Không tìm thấy khoản quyên góp');
    const [payment, bill, general] = await Promise.all([
      // QR quyên góp giờ là ảnh cố định (Cài đặt → Quỹ quyên góp), không tạo QR theo từng khoản
      d.paymentMethod === PaymentMethod.TRANSFER && d.status === DonationStatus.PENDING_PAYMENT && d.amount
        ? this.settings.paymentInfo(FundType.DONATION, d.amount, d.code)
        : null,
      d.paymentMethod === PaymentMethod.TRANSFER ? this.bills.findForRef({ donationId: id }) : null,
      this.settings.getGeneral(),
    ]);
    return { ...d, payment, bill, requireBill: general.requireBillForTransfer };
  }

  async confirm(id: number, dto: ConfirmDonationDto, user: AuthUser) {
    const general = await this.settings.getGeneral();
    const result = await this.ds.transaction(async (em) => {
      const d = await this.lock(em, id);
      // Tiền về ngân hàng trước / bấm lại do mạng chập chờn → đã xác nhận thì thôi, không báo lỗi
      if (d.status === DonationStatus.CONFIRMED) return { already: true as const };
      if (d.status === DonationStatus.CANCELLED) throw new BadRequestException('Khoản quyên góp đã bị huỷ');
      // Quyên góp chuyển khoản (QR cố định, không có mã để ngân hàng tự khớp): nhân sự luôn phải chụp bill.
      // Admin xác nhận tay theo cài đặt "Bắt buộc chụp bill".
      const needBill = d.paymentMethod === PaymentMethod.TRANSFER && (!isAdmin(user) || general.requireBillForTransfer);
      if (needBill && !(await this.bills.hasBill(em, { donationId: id }))) {
        throw new BadRequestException('Chưa chụp bill chuyển khoản');
      }
      await em.update(Donation, id, { status: DonationStatus.CONFIRMED, confirmedAt: new Date(), confirmedById: user.id });
      return { already: false as const, shiftId: d.shiftId };
    });
    if (!result.already) this.events.emit({ type: 'donation', id, status: DonationStatus.CONFIRMED, shiftId: result.shiftId });
    return this.detail(id);
  }

  async cancel(id: number, dto: CancelDonationDto, user: AuthUser) {
    const { shiftId, deleted } = await this.ds.transaction(async (em) => {
      const d = await this.lock(em, id);
      if (d.status === DonationStatus.CANCELLED) throw new BadRequestException('Đã huỷ trước đó');
      if (d.status === DonationStatus.CONFIRMED && !isAdmin(user)) {
        throw new ForbiddenException('Khoản đã xác nhận chỉ admin được huỷ');
      }
      if (!isAdmin(user) && d.createdById !== user.id) throw new ForbiddenException('Chỉ người ghi nhận hoặc admin được huỷ');
      if (d.shiftId && !isAdmin(user)) {
        const shift = await em.findOneBy(Shift, { id: d.shiftId });
        if (shift?.status === ShiftStatus.CLOSED) throw new ForbiddenException('Ca đã kết thúc, liên hệ admin');
      }
      // Chuyển khoản chưa nhận tiền (chưa có bill) → "bỏ hẳn": xoá sạch, không để lại khoản huỷ
      if (d.status === DonationStatus.PENDING_PAYMENT && !(await this.bills.hasBill(em, { donationId: id }))) {
        await em.query(`DELETE FROM donations WHERE id = $1`, [id]);
        return { shiftId: d.shiftId, deleted: true };
      }
      await em.update(Donation, id, { status: DonationStatus.CANCELLED, cancelledAt: new Date(), cancelReason: dto.reason.trim() });
      return { shiftId: d.shiftId, deleted: false };
    });
    this.events.emit({ type: 'donation', id, status: deleted ? 'DELETED' : DonationStatus.CANCELLED, shiftId });
    return deleted ? { id, deleted: true } : this.detail(id);
  }

  points(): Promise<{ id: number; code: string; name: string }[]> {
    return this.ds.query(`SELECT id, code, name FROM warehouses WHERE is_active AND is_sales_point ORDER BY code = 'HL', name`);
  }

  async list(q: DonationQueryDto, user: AuthUser) {
    const qb = this.ds
      .getRepository(Donation)
      .createQueryBuilder('d')
      .leftJoin('d.createdBy', 'u')
      .leftJoin('d.confirmedBy', 'cu')
      .leftJoin('d.shift', 's')
      .leftJoin('s.warehouse', 'w')
      .leftJoin('d.warehouse', 'dw')
      .addSelect(['u.id', 'u.fullName', 'cu.id', 'cu.fullName', 's.id', 'w.id', 'w.name', 'dw.id', 'dw.code', 'dw.name'])
      .orderBy('d.createdAt', 'DESC')
      .addOrderBy('d.id', 'DESC');
    if (q.status) qb.andWhere('d.status = :st', { st: q.status });
    if (q.paymentMethod) qb.andWhere('d.paymentMethod = :pm', { pm: q.paymentMethod });
    if (q.shiftId) qb.andWhere('d.shiftId = :sid', { sid: q.shiftId });
    // Nhân sự chỉ xem quyên góp mình ghi nhận (hoặc của ca mình có trong đó)
    if (!isAdmin(user) && !(q.shiftId && (await inShift(this.ds, q.shiftId, user.id)))) {
      qb.andWhere('d.createdById = :uid', { uid: user.id });
    }
    if (q.from) qb.andWhere('d.createdAt >= :from', { from: q.from });
    if (q.to) qb.andWhere('d.createdAt <= :to', { to: q.to });
    if (q.search) qb.andWhere('(d.donorName ILIKE :s OR d.code ILIKE :s)', { s: likePattern(q.search.trim()) });
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    if (items.length) {
      const rows: { donationId: number; id: number }[] = await this.ds.query(
        `SELECT donation_id AS "donationId", id FROM payment_bills WHERE donation_id = ANY($1)`,
        [items.map((d) => d.id)],
      );
      const map = new Map(rows.map((r) => [r.donationId, r.id]));
      for (const d of items) (d as Donation & { billId: number | null }).billId = map.get(d.id) ?? null;
    }
    return paginate(items, total, q);
  }

  private async findByClientRequest(clientRequestId: string, user: AuthUser) {
    const d = await this.ds.getRepository(Donation).findOne({ where: { clientRequestId }, select: ['id', 'createdById'] });
    if (!d) return null;
    if (d.createdById !== user.id) throw new BadRequestException('Mã yêu cầu không hợp lệ');
    return d.id;
  }

  private async lock(em: EntityManager, id: number) {
    const d = await em.findOne(Donation, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!d) throw new NotFoundException('Không tìm thấy khoản quyên góp');
    return d;
  }

  private async uniqueCode(em: EntityManager) {
    for (let i = 0; i < 5; i++) {
      const code = generateCode(CODE_PREFIX.DONATION);
      if (!(await em.exists(Donation, { where: { code } }))) return code;
    }
    throw new Error('Không sinh được mã duy nhất');
  }
}

@Controller('donations')
export class DonationsController {
  constructor(private readonly service: DonationsService) {}

  @Post()
  create(@Body() dto: CreateDonationDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Get()
  list(@Query() q: DonationQueryDto, @CurrentUser() user: AuthUser) {
    return this.service.list(q, user);
  }

  /** Các điểm nhận quyên góp – nhân sự chọn tự do G3 / GD4 / Hoà Lạc */
  @Get('points')
  points() {
    return this.service.points();
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@Param('id', ParseIntPipe) id: number, @Body() dto: ConfirmDonationDto, @CurrentUser() user: AuthUser) {
    return this.service.confirm(id, dto, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseIntPipe) id: number, @Body() dto: CancelDonationDto, @CurrentUser() user: AuthUser) {
    return this.service.cancel(id, dto, user);
  }
}

@Module({
  imports: [SettingsModule, BillsModule],
  controllers: [DonationsController],
  providers: [DonationsService],
})
export class DonationsModule {}
