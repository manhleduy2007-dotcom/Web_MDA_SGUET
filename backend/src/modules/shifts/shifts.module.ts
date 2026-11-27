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
  OrderStatus,
  Shift,
  ShiftMember,
  ShiftStatus,
  ShiftStockCheck,
  User,
} from '../../database/entities';
import { InventoryModule } from '../inventory/inventory.module';
import { StockLedgerService } from '../inventory/stock-ledger.service';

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
  itemDonations: number;
  expectedCash: number;
  currentExpectedCash: number;
  closingCashCounted: number | null;
  cashDifference: number | null;
}

// ---------------- Service ----------------

@Injectable()
export class ShiftsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: StockLedgerService,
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
    return this.ds.transaction(async (em) => {
      const wh = await this.ledger.loadWarehouse(em, dto.warehouseId);
      if (!wh.isSalesPoint) throw new BadRequestException(`"${wh.name}" không phải điểm bán`);

      const existing = await em.findOne(Shift, {
        where: { warehouseId: wh.id, status: ShiftStatus.OPEN },
        select: ['id'],
      });
      if (existing) throw new ConflictException(`${wh.name} đang có ca #${existing.id} chưa kết thúc`);

      const shift = await em.save(
        em.create(Shift, {
          warehouseId: wh.id,
          leadId: user.id,
          openingCash: dto.openingCash,
          openingNote: dto.openingNote?.trim() || null,
        }),
      );
      await this.replaceMembers(em, shift.id, [user.id, ...(dto.memberIds ?? [])]);
      const discrepancies = await this.saveChecks(em, shift, CheckPhase.OPENING, dto.stockChecks);
      return { id: shift.id, discrepancies };
    });
  }

  async setMembers(id: number, dto: SetMembersDto, user: AuthUser) {
    return this.ds.transaction(async (em) => {
      const shift = await this.loadOpenShift(em, id, user);
      await this.replaceMembers(em, shift.id, [shift.leadId, ...dto.memberIds]);
      return { success: true };
    });
  }

  async close(id: number, dto: CloseShiftDto, user: AuthUser) {
    return this.ds.transaction(async (em) => {
      const shift = await this.loadOpenShift(em, id, user);

      const [{ count }] = await em.query(
        `SELECT COUNT(*)::int AS count FROM orders WHERE shift_id = $1 AND status = $2`,
        [id, OrderStatus.PENDING_PAYMENT],
      );
      if (count > 0) {
        throw new BadRequestException(
          `Còn ${count} đơn chờ thanh toán. Hãy xác nhận đã nhận tiền hoặc huỷ trước khi kết ca.`,
        );
      }

      const discrepancies = await this.saveChecks(em, shift, CheckPhase.CLOSING, dto.stockChecks);
      const { expectedCash } = await this.summary(id, em);
      await em.update(Shift, id, {
        status: ShiftStatus.CLOSED,
        closingCashExpected: expectedCash,
        closingCashCounted: dto.closingCashCounted,
        closingNote: dto.closingNote?.trim() || null,
        closedAt: new Date(),
      });
      return { success: true, discrepancies, summary: await this.summary(id, em) };
    });
  }

  async summary(id: number, em: EntityManager = this.ds.manager): Promise<ShiftSummary> {
    const [row] = await em.query(
      `SELECT s.opening_cash AS "openingCash", s.closing_cash_counted AS "closingCashCounted",
         s.closing_cash_expected AS "closingCashExpected",
         COALESCE((SELECT SUM(total_amount) FROM orders WHERE shift_id = s.id AND status = 'PAID' AND payment_method = 'CASH'), 0)::int AS "cashSales",
         COALESCE((SELECT SUM(total_amount) FROM orders WHERE shift_id = s.id AND status = 'PAID' AND payment_method = 'TRANSFER'), 0)::int AS "transferSales",
         (SELECT COUNT(*) FROM orders WHERE shift_id = s.id AND status = 'PAID')::int AS "paidOrders",
         (SELECT COUNT(*) FROM orders WHERE shift_id = s.id AND status = 'PENDING_PAYMENT')::int AS "pendingOrders",
         COALESCE((SELECT SUM(total_amount) FROM orders WHERE shift_id = s.id AND status = 'PENDING_PAYMENT'), 0)::int AS "pendingAmount",
         (SELECT COUNT(*) FROM orders WHERE shift_id = s.id AND status = 'CANCELLED')::int AS "cancelledOrders",
         COALESCE((SELECT SUM(amount) FROM donations WHERE shift_id = s.id AND type = 'MONEY' AND payment_method = 'CASH'), 0)::int AS "cashDonations",
         COALESCE((SELECT SUM(amount) FROM donations WHERE shift_id = s.id AND type = 'MONEY' AND payment_method = 'TRANSFER'), 0)::int AS "transferDonations",
         (SELECT COUNT(*) FROM donations WHERE shift_id = s.id AND type = 'ITEM')::int AS "itemDonations"
       FROM shifts s WHERE s.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Không tìm thấy ca trực');
    const { closingCashExpected, ...rest } = row;
    // Ca đã kết: dùng số chốt lúc kết ca để đối soát không bị ảnh hưởng bởi thao tác sau đó
    const liveExpected = row.openingCash + row.cashSales + row.cashDonations;
    const expectedCash = closingCashExpected ?? liveExpected;
    return {
      ...rest,
      expectedCash,
      /** Khác expectedCash khi có đơn bị huỷ / sửa sau khi kết ca */
      currentExpectedCash: liveExpected,
      cashDifference: row.closingCashCounted === null ? null : row.closingCashCounted - expectedCash,
    };
  }

  /** Thành viên có thuộc ca đang mở của kho này không (dùng khi tạo đơn) */
  async findOpenShiftForSale(em: EntityManager, warehouseId: number) {
    return em.findOne(Shift, { where: { warehouseId, status: ShiftStatus.OPEN } });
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
      .addSelect(['w.id', 'w.name', 'w.code', 'l.id', 'l.fullName', 'mu.id', 'mu.fullName', 'mu.username']);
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

  private async replaceMembers(em: EntityManager, shiftId: number, userIds: number[]) {
    const ids = [...new Set(userIds)];
    const users = await em.find(User, { where: { id: In(ids), isActive: true }, select: ['id'] });
    if (users.length !== ids.length) throw new BadRequestException('Có thành viên không tồn tại hoặc đã bị khoá');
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
  controllers: [ShiftsController],
  providers: [ShiftsService],
  exports: [ShiftsService],
})
export class ShiftsModule {}
