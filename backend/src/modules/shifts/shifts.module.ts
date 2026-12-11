import {
  BadRequestException,
  Body,
  ConflictException,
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
  Put,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DataSource, EntityManager, In } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { paginate, PaginationQueryDto } from '../../common/http';
import {
  CheckPhase,
  ScheduleKind,
  Shift,
  ShiftMember,
  ShiftSchedule,
  ShiftScheduleMember,
  ShiftStatus,
  ShiftStockCheck,
  User,
} from '../../database/entities';
import { InventoryModule } from '../inventory/inventory.module';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { EventsService } from '../../common/events';
import { vnToday } from '../../common/codes';
import { DutyController, DutyService } from './duty';

// ---------------- DTO ----------------

class StockCheckLineDto {
  @Type(() => Number)
  @IsInt()
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  actualQty: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

class OpenShiftDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;

  /** Nhận ca theo lịch trực đã xếp (thành viên lấy từ lịch) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  scheduleId?: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  openingCash: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  openingNote?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  memberIds?: number[];

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => StockCheckLineDto)
  stockChecks?: StockCheckLineDto[];
}

class CloseShiftDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  closingCashCounted: number;

  /** Tổng tiền chuyển khoản thấy trên quỹ bán hàng (để đối chiếu, không bắt buộc) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  closingTransferCounted?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  closingNote?: string;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => StockCheckLineDto)
  stockChecks?: StockCheckLineDto[];
}

class SetMembersDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  memberIds: number[];
}

class ShiftQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

  @IsOptional()
  @IsEnum(ShiftStatus)
  status?: ShiftStatus;
}

class HandoverQueryDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;
}

export interface ShiftItemStat {
  productId: number;
  name: string;
  unit: string;
  quantity: number;
  revenue: number;
}

export interface ShiftSummary {
  openingCash: number;
  cashSales: number;
  transferSales: number;
  paidOrders: number;
  pendingOrders: number;
  pendingAmount: number;
  cancelledOrders: number;
  cashDonations: number;
  transferDonations: number;
  expectedCash: number;
  currentExpectedCash: number;
  closingCashCounted: number | null;
  cashDifference: number | null;
  transferOrders: number;
  transferMissingBills: number;
  closingTransferCounted: number | null;
  transferDifference: number | null;
  items: ShiftItemStat[];
}

// ---------------- Service ----------------

@Injectable()
export class ShiftsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: StockLedgerService,
    private readonly events: EventsService,
  ) {}

  async list(q: ShiftQueryDto) {
    const qb = this.baseQuery().orderBy('s.id', 'DESC');
    if (q.warehouseId) qb.andWhere('s.warehouseId = :wid', { wid: q.warehouseId });
    if (q.status) qb.andWhere('s.status = :st', { st: q.status });
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    return paginate(items, total, q);
  }

  /** Các ca đang mở – dùng cho màn bán hàng */
  current() {
    return this.baseQuery().where('s.status = :st', { st: ShiftStatus.OPEN }).orderBy('w.name').getMany();
  }

  async detail(id: number) {
    const shift = await this.baseQuery()
      .leftJoinAndSelect('s.stockChecks', 'c')
      .leftJoin('c.product', 'cp')
      .addSelect(['cp.id', 'cp.name', 'cp.unit', 'cp.sku'])
      .where('s.id = :id', { id })
      .getOne();
    if (!shift) throw new NotFoundException('Không tìm thấy ca trực');
    return { ...shift, summary: await this.summary(id) };
  }

  /** Gợi ý bàn giao: ca đã đóng gần nhất + tồn kho hiện tại để kiểm đếm */
  async handover(warehouseId: number) {
    const previous = await this.baseQuery()
      .where('s.warehouseId = :wid AND s.status = :st', { wid: warehouseId, st: ShiftStatus.CLOSED })
      .orderBy('s.closedAt', 'DESC')
      .getOne();
    const open = await this.ds.getRepository(Shift).findOne({
      where: { warehouseId, status: ShiftStatus.OPEN },
      select: ['id'],
    });
    return {
      openShiftId: open?.id ?? null,
      previousShift: previous ?? null,
      suggestedOpeningCash: previous?.closingCashCounted ?? 0,
    };
  }

  async open(dto: OpenShiftDto, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      const wh = await this.ledger.loadWarehouse(em, dto.warehouseId);
      if (!wh.isSalesPoint) throw new BadRequestException(`"${wh.name}" không phải điểm bán`);

      const existing = await em.findOne(Shift, {
        where: { warehouseId: wh.id, status: ShiftStatus.OPEN },
        select: ['id'],
      });
      if (existing) throw new ConflictException(`${wh.name} đang có ca #${existing.id} chưa kết thúc`);

      // Nhận ca theo lịch: kiểm tra lịch đúng điểm, đúng ngày, chưa ai nhận; lấy thành viên từ lịch
      let scheduleMembers: number[] = [];
      let leadId = user.id;
      // Nhân sự chỉ được nhận ca có tên mình trong lịch; mở ca ngoài lịch là việc của admin
      if (!dto.scheduleId && !isAdmin(user)) {
        throw new ForbiddenException('Bạn chỉ nhận được ca có tên mình trong lịch trực. Ca ngoài lịch do admin mở.');
      }
      if (dto.scheduleId) {
        const sc = await em.findOne(ShiftSchedule, { where: { id: dto.scheduleId }, lock: { mode: 'pessimistic_write' } });
        if (!sc || !sc.publishedAt) throw new BadRequestException('Không tìm thấy ca trong lịch');
        if (sc.kind === ScheduleKind.SUPPORT) throw new BadRequestException(`${sc.label} là ca hỗ trợ, không mở bán`);
        if (sc.warehouseId !== wh.id) throw new BadRequestException('Lịch trực không thuộc điểm bán này');
        if (sc.date !== vnToday()) throw new BadRequestException('Chỉ nhận được ca của ngày hôm nay');
        if (await em.exists(Shift, { where: { scheduleId: sc.id } })) {
          throw new ConflictException(`${sc.label} đã được nhận rồi`);
        }
        const rows = await em.find(ShiftScheduleMember, { where: { scheduleId: sc.id }, select: ['userId'] });
        scheduleMembers = [...(sc.leadId ? [sc.leadId] : []), ...rows.map((r) => r.userId)];
        if (!isAdmin(user) && !scheduleMembers.includes(user.id)) {
          throw new ForbiddenException('Bạn không có tên trong ca này');
        }
        // Trưởng ca theo lịch luôn là người chịu trách nhiệm, kể cả khi người khác mở hộ
        if (sc.leadId) leadId = sc.leadId;
      }

      const shift = await em.save(
        em.create(Shift, {
          warehouseId: wh.id,
          leadId,
          scheduleId: dto.scheduleId ?? null,
          openingCash: dto.openingCash,
          openingNote: dto.openingNote?.trim() || null,
        }),
      );
      await this.replaceMembers(em, shift.id, [leadId, user.id, ...scheduleMembers, ...(dto.memberIds ?? [])], true);
      const discrepancies = await this.saveChecks(em, shift, CheckPhase.OPENING, dto.stockChecks);
      return { id: shift.id, discrepancies };
    });
    this.events.emit({ type: 'shift', id: res.id, warehouseId: dto.warehouseId });
    if (dto.scheduleId) this.events.emit({ type: 'schedule' });
    return res;
  }

  /** Thành viên tự vào ca đang mở (1 chạm) */
  async join(id: number, user: AuthUser) {
    const shift = await this.ds.getRepository(Shift).findOneBy({ id });
    if (!shift) throw new NotFoundException('Không tìm thấy ca trực');
    if (shift.status !== ShiftStatus.OPEN) throw new BadRequestException('Ca trực đã kết thúc');
    if (!isAdmin(user)) {
      const allowed: unknown[] = shift.scheduleId
        ? await this.ds.query(
            `SELECT 1 FROM shift_schedules sc WHERE sc.id = $1 AND (sc.lead_id = $2
               OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $2))`,
            [shift.scheduleId, user.id],
          )
        : [];
      if (!allowed.length) throw new ForbiddenException('Bạn không có tên trong ca này – nhờ trưởng ca hoặc admin thêm vào');
    }
    await this.ds
      .createQueryBuilder()
      .insert()
      .into(ShiftMember)
      .values({ shiftId: id, userId: user.id })
      .orIgnore()
      .execute();
    this.events.emit({ type: 'shift', id, warehouseId: shift.warehouseId });
    return { success: true };
  }

  async setMembers(id: number, dto: SetMembersDto, user: AuthUser) {
    const warehouseId = await this.ds.transaction(async (em) => {
      const shift = await this.loadOpenShift(em, id, user);
      await this.replaceMembers(em, shift.id, [shift.leadId, ...dto.memberIds]);
      return shift.warehouseId;
    });
    this.events.emit({ type: 'shift', id, warehouseId });
    return { success: true };
  }

  async close(id: number, dto: CloseShiftDto, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      const shift = await this.loadOpenShift(em, id, user);

      const [{ orders, donations }] = await em.query(
        `SELECT (SELECT COUNT(*) FROM orders WHERE shift_id = $1 AND status = 'PENDING_PAYMENT')::int AS orders,
                (SELECT COUNT(*) FROM donations WHERE shift_id = $1 AND status = 'PENDING_PAYMENT')::int AS donations`,
        [id],
      );
      if (orders > 0 || donations > 0) {
        const parts = [orders && `${orders} đơn hàng`, donations && `${donations} khoản quyên góp`].filter(Boolean);
        throw new BadRequestException(
          `Còn ${parts.join(' và ')} chờ thanh toán. Hãy xác nhận đã nhận tiền hoặc huỷ trước khi kết ca.`,
        );
      }

      const discrepancies = await this.saveChecks(em, shift, CheckPhase.CLOSING, dto.stockChecks);
      const { expectedCash } = await this.summary(id, em);
      await em.update(Shift, id, {
        status: ShiftStatus.CLOSED,
        closingCashExpected: expectedCash,
        closingTransferCounted: dto.closingTransferCounted ?? null,
        closingCashCounted: dto.closingCashCounted,
        closingNote: dto.closingNote?.trim() || null,
        closedAt: new Date(),
      });
      return { success: true, discrepancies, summary: await this.summary(id, em), warehouseId: shift.warehouseId };
    });
    this.events.emit({ type: 'shift', id, warehouseId: res.warehouseId });
    return res;
  }

  async summary(id: number, em: EntityManager = this.ds.manager): Promise<ShiftSummary> {
    const [row] = await em.query(
      `SELECT s.opening_cash AS "openingCash", s.closing_cash_counted AS "closingCashCounted",
         s.closing_cash_expected AS "closingCashExpected", s.closing_transfer_counted AS "closingTransferCounted",
         COALESCE(o."cashSales", 0)::int AS "cashSales", COALESCE(o."transferSales", 0)::int AS "transferSales",
         COALESCE(o."paidOrders", 0)::int AS "paidOrders", COALESCE(o."pendingOrders", 0)::int AS "pendingOrders",
         COALESCE(o."pendingAmount", 0)::int AS "pendingAmount", COALESCE(o."cancelledOrders", 0)::int AS "cancelledOrders",
         COALESCE(o."transferOrders", 0)::int AS "transferOrders", COALESCE(o."transferMissingBills", 0)::int AS "transferMissingBills",
         COALESCE(d."cashDonations", 0)::int AS "cashDonations", COALESCE(d."transferDonations", 0)::int AS "transferDonations"
       FROM shifts s
       LEFT JOIN LATERAL (
         SELECT SUM(total_amount) FILTER (WHERE status = 'PAID' AND payment_method = 'CASH') AS "cashSales",
                SUM(total_amount) FILTER (WHERE status = 'PAID' AND payment_method = 'TRANSFER') AS "transferSales",
                COUNT(*) FILTER (WHERE status = 'PAID') AS "paidOrders",
                COUNT(*) FILTER (WHERE status = 'PENDING_PAYMENT') AS "pendingOrders",
                SUM(total_amount) FILTER (WHERE status = 'PENDING_PAYMENT') AS "pendingAmount",
                COUNT(*) FILTER (WHERE status = 'CANCELLED') AS "cancelledOrders",
                COUNT(*) FILTER (WHERE status = 'PAID' AND payment_method = 'TRANSFER') AS "transferOrders",
                COUNT(*) FILTER (WHERE status = 'PAID' AND payment_method = 'TRANSFER'
                                 AND bank_amount IS NULL
                                 AND NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.order_id = orders.id)) AS "transferMissingBills"
         FROM orders WHERE shift_id = s.id
       ) o ON true
       LEFT JOIN LATERAL (
         SELECT SUM(amount) FILTER (WHERE payment_method = 'CASH') AS "cashDonations",
                SUM(amount) FILTER (WHERE payment_method = 'TRANSFER') AS "transferDonations"
         FROM donations WHERE shift_id = s.id AND status = 'CONFIRMED'
       ) d ON true
       WHERE s.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Không tìm thấy ca trực');
    const items: ShiftItemStat[] = await em.query(
      `SELECT p.id AS "productId", p.name, p.unit, SUM(i.quantity)::int AS quantity, SUM(i.line_total)::int AS revenue
       FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
       WHERE o.shift_id = $1 AND o.status = 'PAID'
       GROUP BY p.id ORDER BY quantity DESC, p.name`,
      [id],
    );
    const { closingCashExpected, ...rest } = row;
    // Ca đã kết: dùng số chốt lúc kết ca để đối soát không bị ảnh hưởng bởi thao tác sau đó
    const liveExpected = row.openingCash + row.cashSales + row.cashDonations;
    const expectedCash = closingCashExpected ?? liveExpected;
    return {
      ...rest,
      expectedCash,
      currentExpectedCash: liveExpected,
      cashDifference: row.closingCashCounted === null ? null : row.closingCashCounted - expectedCash,
      transferDifference: row.closingTransferCounted === null ? null : row.closingTransferCounted - row.transferSales,
      items,
    };
  }

  // ---------------- helpers ----------------

  private baseQuery() {
    return this.ds
      .getRepository(Shift)
      .createQueryBuilder('s')
      .leftJoin('s.warehouse', 'w')
      .leftJoin('s.lead', 'l')
      .leftJoinAndSelect('s.members', 'm')
      .leftJoin('m.user', 'mu')
      .leftJoin('s.schedule', 'sc')
      .addSelect([
        'w.id', 'w.name', 'w.code', 'l.id', 'l.fullName', 'mu.id', 'mu.fullName', 'mu.username',
        'sc.id', 'sc.label', 'sc.startTime', 'sc.endTime', 'sc.date',
      ]);
  }

  private async loadOpenShift(em: EntityManager, id: number, user: AuthUser) {
    const shift = await em.findOne(Shift, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!shift) throw new NotFoundException('Không tìm thấy ca trực');
    if (shift.status !== ShiftStatus.OPEN) throw new BadRequestException('Ca trực đã kết thúc');
    if (!isAdmin(user) && shift.leadId !== user.id) {
      throw new ForbiddenException('Chỉ trưởng ca hoặc admin được thực hiện');
    }
    return shift;
  }

  private async replaceMembers(em: EntityManager, shiftId: number, userIds: number[], skipInactive = false) {
    let ids = [...new Set(userIds)];
    const users = await em.find(User, { where: { id: In(ids), isActive: true }, select: ['id'] });
    if (skipInactive) ids = users.map((u) => u.id);
    else if (users.length !== ids.length) throw new BadRequestException('Có thành viên không tồn tại hoặc đã bị khoá');
    await em.delete(ShiftMember, { shiftId });
    await em.insert(ShiftMember, ids.map((userId) => ({ shiftId, userId })));
  }

  /** Lưu kiểm đếm; số "hệ thống" lấy từ tồn kho thực tại thời điểm kiểm. Trả về các dòng lệch. */
  private async saveChecks(
    em: EntityManager,
    shift: Shift,
    phase: CheckPhase,
    lines: StockCheckLineDto[] | undefined,
  ) {
    if (!lines?.length) return [];
    const ids = [...new Set(lines.map((l) => l.productId))];
    const products = await this.ledger.loadProducts(em, ids, false);
    const stockRows: { productId: number; quantity: number }[] = await em.query(
      `SELECT product_id AS "productId", quantity FROM stocks WHERE warehouse_id = $1 AND product_id = ANY($2)`,
      [shift.warehouseId, ids],
    );
    const expected = new Map(stockRows.map((r) => [r.productId, r.quantity]));

    const checks = lines.map((l) => ({
      shiftId: shift.id,
      phase,
      productId: l.productId,
      expectedQty: expected.get(l.productId) ?? 0,
      actualQty: l.actualQty,
      note: l.note?.trim() || null,
    }));
    await em.upsert(ShiftStockCheck, checks, ['shiftId', 'phase', 'productId']);

    return checks
      .filter((c) => c.actualQty !== c.expectedQty)
      .map((c) => ({
        productId: c.productId,
        productName: products.get(c.productId)!.name,
        expectedQty: c.expectedQty,
        actualQty: c.actualQty,
        diff: c.actualQty - c.expectedQty,
      }));
  }
}

// ---------------- Controller ----------------

@Controller('shifts')
export class ShiftsController {
  constructor(private readonly service: ShiftsService) {}

  @Get()
  list(@Query() q: ShiftQueryDto) {
    return this.service.list(q);
  }

  @Get('current')
  current() {
    return this.service.current();
  }

  @Get('handover')
  handover(@Query() q: HandoverQueryDto) {
    return this.service.handover(q.warehouseId);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }

  @Post()
  open(@Body() dto: OpenShiftDto, @CurrentUser() user: AuthUser) {
    return this.service.open(dto, user);
  }

  @Post(':id/join')
  @HttpCode(200)
  join(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.join(id, user);
  }

  @Put(':id/members')
  setMembers(@Param('id', ParseIntPipe) id: number, @Body() dto: SetMembersDto, @CurrentUser() user: AuthUser) {
    return this.service.setMembers(id, dto, user);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@Param('id', ParseIntPipe) id: number, @Body() dto: CloseShiftDto, @CurrentUser() user: AuthUser) {
    return this.service.close(id, dto, user);
  }
}

@Module({
  imports: [InventoryModule],
  controllers: [ShiftsController, DutyController],
  providers: [ShiftsService, DutyService],
  exports: [ShiftsService],
})
export class ShiftsModule {}
