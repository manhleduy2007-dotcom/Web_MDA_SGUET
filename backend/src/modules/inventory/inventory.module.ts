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
import { InjectDataSource, TypeOrmModule } from '@nestjs/typeorm';
import { IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';
import { DataSource, EntityManager, FindOptionsRelations } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { EventsService } from '../../common/events';
import { likePattern, paginate } from '../../common/http';
import {
  MovementType,
  StockMovement,
  StockReceipt,
  StockTransfer,
  TransferStatus,
} from '../../database/entities';
import {
  CreateAdjustmentDto,
  CreateReceiptDto,
  CreateTransferDto,
  MovementQueryDto,
  ReceiptQueryDto,
  ReceiptSummaryQueryDto,
  ReceiveTransferDto,
  TransferQueryDto,
} from './inventory.dto';
import { DailySheetController, DailySheetService } from './daily-sheet';
import { normalizeLines, StockLedgerService } from './stock-ledger.service';

class StockQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;
}

export interface StockRow {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  price: number;
  category: string | null;
  imageUrl: string | null;
  lowStockThreshold: number;
  warehouseId: number;
  quantity: number;
  /** Mặt hàng đã từng nhập/chuyển về điểm này (có dòng tồn kho) – điểm bán chỉ hiện các món này */
  stocked: boolean;
}

@Injectable()
export class InventoryService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: StockLedgerService,
    private readonly events: EventsService,
  ) {}

  private notify(...warehouseIds: number[]) {
    this.events.emit({ type: 'stock', warehouseIds });
  }

  /** Bảng tồn kho: mọi mặt hàng đang bán × mọi kho đang hoạt động (thiếu = 0) */
  async stocks(warehouseId?: number): Promise<StockRow[]> {
    const rows = await this.ds.query(
      `SELECT p.id AS "productId", p.sku, p.name, p.unit, p.price, p.category, p.image_url AS "imageUrl",
              p.low_stock_threshold AS "lowStockThreshold",
              w.id AS "warehouseId", COALESCE(s.quantity, 0)::int AS quantity,
              (s.product_id IS NOT NULL) AS stocked
       FROM products p
       CROSS JOIN warehouses w
       LEFT JOIN stocks s ON s.product_id = p.id AND s.warehouse_id = w.id
       WHERE p.is_active AND w.is_active AND ($1::int IS NULL OR w.id = $1)
       ORDER BY p.sort_order, p.name, w.id`,
      [warehouseId ?? null],
    );
    return rows;
  }

  async movements(q: MovementQueryDto) {
    const qb = this.ds
      .getRepository(StockMovement)
      .createQueryBuilder('m')
      .leftJoin('m.product', 'p')
      .leftJoin('m.warehouse', 'w')
      .leftJoin('m.createdBy', 'u')
      .addSelect(['p.id', 'p.sku', 'p.name', 'p.unit', 'w.id', 'w.name', 'u.id', 'u.fullName'])
      .orderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC');
    if (q.warehouseId) qb.andWhere('m.warehouseId = :wid', { wid: q.warehouseId });
    if (q.productId) qb.andWhere('m.productId = :pid', { pid: q.productId });
    if (q.type) qb.andWhere('m.type = :type', { type: q.type });
    if (q.from) qb.andWhere('m.createdAt >= :from', { from: q.from });
    if (q.to) qb.andWhere('m.createdAt <= :to', { to: q.to });
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    return paginate(items, total, q);
  }

  // ---------------- Nhập hàng ----------------

  async createReceipt(dto: CreateReceiptDto, user: AuthUser) {
    const lines = normalizeLines(dto.items);
    const res = await this.ds.transaction(async (em) => {
      await this.ledger.loadWarehouse(em, dto.warehouseId);
      await this.ledger.loadProducts(em, lines.map((l) => l.productId), false);

      const receipt = await em.save(
        em.create(StockReceipt, {
          warehouseId: dto.warehouseId,
          supplier: dto.supplier?.trim() || null,
          note: dto.note?.trim() || null,
          createdById: user.id,
          totalCost: lines.reduce((s, l) => s + l.quantity * (l.unitCost ?? 0), 0),
          items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, unitCost: l.unitCost ?? 0 })),
        }),
      );
      await this.ledger.applyMany(
        em,
        lines.map((l) => ({
          warehouseId: dto.warehouseId,
          productId: l.productId,
          delta: l.quantity,
          type: MovementType.RECEIPT,
          userId: user.id,
          referenceType: 'RECEIPT',
          referenceId: receipt.id,
          note: dto.supplier ? `Nhập từ ${dto.supplier}` : null,
        })),
      );
      return receipt;
    });
    this.notify(dto.warehouseId);
    return res;
  }

  async receipts(q: ReceiptQueryDto) {
    const qb = this.ds
      .getRepository(StockReceipt)
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.items', 'i')
      .leftJoin('i.product', 'p')
      .leftJoin('r.warehouse', 'w')
      .leftJoin('r.createdBy', 'u')
      .addSelect(['p.id', 'p.name', 'p.unit', 'w.id', 'w.name', 'u.id', 'u.fullName'])
      .orderBy('r.id', 'DESC');
    if (q.warehouseId) qb.andWhere('r.warehouseId = :wid', { wid: q.warehouseId });
    if (q.from) qb.andWhere('r.createdAt >= :from', { from: q.from });
    if (q.to) qb.andWhere('r.createdAt <= :to', { to: q.to });
    if (q.search) qb.andWhere('r.supplier ILIKE :s', { s: likePattern(q.search.trim()) });
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    return paginate(items, total, q);
  }

  /**
   * Tổng hợp nhập hàng: theo từng kho (số phiếu, số lượng, tiền vốn, lần nhập gần nhất)
   * và bảng chéo mặt hàng × kho (đã nhập bao nhiêu).
   */
  async receiptSummary(from: string | null, to: string | null) {
    const p = [from, to];
    const range = `($1::timestamptz IS NULL OR r.created_at >= $1) AND ($2::timestamptz IS NULL OR r.created_at <= $2)`;
    const [byWarehouse, byProduct] = await Promise.all([
      this.ds.query(
        `SELECT w.id AS "warehouseId", w.code, w.name, w.address, w.is_sales_point AS "isSalesPoint",
                COUNT(DISTINCT r.id)::int AS receipts,
                COALESCE(SUM(i.quantity), 0)::int AS quantity,
                COALESCE(SUM(i.quantity * i.unit_cost), 0)::bigint AS cost,
                MAX(r.created_at) AS "lastAt",
                (SELECT COALESCE(SUM(s.quantity), 0)::int FROM stocks s WHERE s.warehouse_id = w.id) AS "stockNow"
         FROM warehouses w
         LEFT JOIN stock_receipts r ON r.warehouse_id = w.id AND ${range}
         LEFT JOIN stock_receipt_items i ON i.receipt_id = r.id
         WHERE w.is_active
         GROUP BY w.id ORDER BY w.name`,
        p,
      ),
      this.ds.query(
        `SELECT p.id AS "productId", p.name, p.unit, r.warehouse_id AS "warehouseId",
                SUM(i.quantity)::int AS quantity, SUM(i.quantity * i.unit_cost)::bigint AS cost
         FROM stock_receipt_items i
         JOIN stock_receipts r ON r.id = i.receipt_id
         JOIN products p ON p.id = i.product_id
         WHERE ${range}
         GROUP BY p.id, r.warehouse_id ORDER BY p.name`,
        p,
      ),
    ]);
    const toNum = (r: Record<string, unknown>) => ({ ...r, cost: Number(r.cost) });
    return { byWarehouse: byWarehouse.map(toNum), byProduct: byProduct.map(toNum) };
  }

  // ---------------- Chuyển kho ----------------

  async createTransfer(dto: CreateTransferDto, user: AuthUser) {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException('Kho nguồn và kho đích phải khác nhau');
    }
    const lines = normalizeLines(dto.items);
    const res = await this.ds.transaction(async (em) => {
      const [from, to] = await Promise.all([
        this.ledger.loadWarehouse(em, dto.fromWarehouseId),
        this.ledger.loadWarehouse(em, dto.toWarehouseId),
      ]);
      await this.ledger.loadProducts(em, lines.map((l) => l.productId), false);

      const transfer = await em.save(
        em.create(StockTransfer, {
          fromWarehouseId: from.id,
          toWarehouseId: to.id,
          note: dto.note?.trim() || null,
          createdById: user.id,
          items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        }),
      );
      await this.ledger.applyMany(
        em,
        lines.map((l) => ({
          warehouseId: from.id,
          productId: l.productId,
          delta: -l.quantity,
          type: MovementType.TRANSFER_OUT,
          userId: user.id,
          referenceType: 'TRANSFER',
          referenceId: transfer.id,
          note: `Chuyển sang ${to.name}`,
        })),
      );
      return transfer;
    });
    this.notify(dto.fromWarehouseId);
    return res;
  }

  async receiveTransfer(id: number, dto: ReceiveTransferDto, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      const transfer = await this.lockTransfer(em, id, { items: { product: true }, fromWarehouse: true });
      if (transfer.status !== TransferStatus.IN_TRANSIT) {
        throw new BadRequestException('Phiếu chuyển đã được xử lý');
      }

      const received = new Map(dto.items?.map((i) => [i.productId, i.receivedQuantity]) ?? []);
      const shortages: string[] = [];
      for (const item of transfer.items) {
        const qty = received.has(item.productId) ? received.get(item.productId)! : item.quantity;
        if (qty > item.quantity) {
          throw new BadRequestException('Số lượng nhận không được lớn hơn số lượng chuyển');
        }
        item.receivedQuantity = qty;
        if (qty < item.quantity) shortages.push(`${item.product.name}: thiếu ${item.quantity - qty}`);
      }
      await em.save(transfer.items);

      await this.ledger.applyMany(
        em,
        transfer.items
          .filter((i) => i.receivedQuantity! > 0)
          .map((i) => ({
            warehouseId: transfer.toWarehouseId,
            productId: i.productId,
            delta: i.receivedQuantity!,
            type: MovementType.TRANSFER_IN,
            userId: user.id,
            referenceType: 'TRANSFER',
            referenceId: transfer.id,
            note:
              `Nhận từ ${transfer.fromWarehouse.name}` +
              (i.receivedQuantity! < i.quantity ? ` (thiếu ${i.quantity - i.receivedQuantity!})` : ''),
          })),
      );

      transfer.status = TransferStatus.RECEIVED;
      transfer.receivedById = user.id;
      transfer.receivedAt = new Date();
      transfer.receiveNote =
        [dto.note?.trim(), shortages.length ? `Hao hụt: ${shortages.join(', ')}` : null]
          .filter(Boolean)
          .join(' | ') || null;
      await em.save(StockTransfer, {
        id: transfer.id,
        status: transfer.status,
        receivedById: transfer.receivedById,
        receivedAt: transfer.receivedAt,
        receiveNote: transfer.receiveNote,
      });
      return { success: true, shortages, warehouseId: transfer.toWarehouseId };
    });
    this.notify(res.warehouseId);
    return res;
  }

  async cancelTransfer(id: number, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      const transfer = await this.lockTransfer(em, id, { items: true });
      if (transfer.status !== TransferStatus.IN_TRANSIT) {
        throw new BadRequestException('Chỉ huỷ được phiếu đang vận chuyển');
      }
      if (!isAdmin(user) && transfer.createdById !== user.id) {
        throw new ForbiddenException('Chỉ người tạo phiếu hoặc admin được huỷ');
      }
      await this.ledger.applyMany(
        em,
        transfer.items.map((i) => ({
          warehouseId: transfer.fromWarehouseId,
          productId: i.productId,
          delta: i.quantity,
          type: MovementType.TRANSFER_CANCEL,
          userId: user.id,
          referenceType: 'TRANSFER',
          referenceId: transfer.id,
          note: 'Huỷ phiếu chuyển, hoàn hàng về kho nguồn',
        })),
      );
      await em.update(StockTransfer, id, { status: TransferStatus.CANCELLED });
      return { success: true, warehouseId: transfer.fromWarehouseId };
    });
    this.notify(res.warehouseId);
    return res;
  }

  async transfers(q: TransferQueryDto) {
    const qb = this.ds
      .getRepository(StockTransfer)
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.items', 'i')
      .leftJoin('i.product', 'p')
      .leftJoin('t.fromWarehouse', 'fw')
      .leftJoin('t.toWarehouse', 'tw')
      .leftJoin('t.createdBy', 'cu')
      .leftJoin('t.receivedBy', 'ru')
      .addSelect([
        'p.id', 'p.name', 'p.unit',
        'fw.id', 'fw.name', 'tw.id', 'tw.name',
        'cu.id', 'cu.fullName', 'ru.id', 'ru.fullName',
      ])
      .orderBy('t.id', 'DESC');
    if (q.status) qb.andWhere('t.status = :status', { status: q.status });
    if (q.warehouseId) {
      qb.andWhere('(t.fromWarehouseId = :wid OR t.toWarehouseId = :wid)', { wid: q.warehouseId });
    }
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    return paginate(items, total, q);
  }

  /** Khoá dòng phiếu chuyển (SELECT ... FOR UPDATE) rồi nạp quan hệ – chống nhận/huỷ trùng */
  private async lockTransfer(
    em: EntityManager,
    id: number,
    relations: FindOptionsRelations<StockTransfer>,
  ) {
    const locked = await em.findOne(StockTransfer, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!locked) throw new NotFoundException('Không tìm thấy phiếu chuyển');
    return em.findOneOrFail(StockTransfer, { where: { id }, relations });
  }

  // ---------------- Điều chỉnh (kiểm kê, hư hỏng) ----------------

  async createAdjustment(dto: CreateAdjustmentDto, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      await this.ledger.loadWarehouse(em, dto.warehouseId);
      await this.ledger.loadProducts(em, dto.items.map((i) => i.productId), false);
      await this.ledger.applyMany(
        em,
        dto.items.map((i) => ({
          warehouseId: dto.warehouseId,
          productId: i.productId,
          delta: i.delta,
          type: MovementType.ADJUSTMENT,
          userId: user.id,
          referenceType: 'ADJUSTMENT',
          note: dto.reason.trim(),
        })),
      );
      return { success: true };
    });
    this.notify(dto.warehouseId);
    return res;
  }
}

@Controller('inventory')
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get('stocks')
  stocks(@Query() q: StockQueryDto) {
    return this.service.stocks(q.warehouseId);
  }

  @Get('movements')
  movements(@Query() q: MovementQueryDto) {
    return this.service.movements(q);
  }

  @Get('receipts')
  receipts(@Query() q: ReceiptQueryDto) {
    return this.service.receipts(q);
  }

  @Get('receipts/summary')
  receiptSummary(@Query() q: ReceiptSummaryQueryDto) {
    return this.service.receiptSummary(q.from ?? null, q.to ?? null);
  }

  @AdminOnly()
  @Post('receipts')
  createReceipt(@Body() dto: CreateReceiptDto, @CurrentUser() user: AuthUser) {
    return this.service.createReceipt(dto, user);
  }

  @Get('transfers')
  transfers(@Query() q: TransferQueryDto) {
    return this.service.transfers(q);
  }

  @Post('transfers')
  createTransfer(@Body() dto: CreateTransferDto, @CurrentUser() user: AuthUser) {
    return this.service.createTransfer(dto, user);
  }

  @Post('transfers/:id/receive')
  @HttpCode(200)
  receiveTransfer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReceiveTransferDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.receiveTransfer(id, dto, user);
  }

  @Post('transfers/:id/cancel')
  @HttpCode(200)
  cancelTransfer(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.cancelTransfer(id, user);
  }

  @AdminOnly()
  @Post('adjustments')
  createAdjustment(@Body() dto: CreateAdjustmentDto, @CurrentUser() user: AuthUser) {
    return this.service.createAdjustment(dto, user);
  }
}

import { DayCheckController, DayCheckService } from './day-check';

@Module({
  imports: [TypeOrmModule.forFeature([StockMovement, StockReceipt, StockTransfer])],
  controllers: [InventoryController, DailySheetController, DayCheckController],
  providers: [InventoryService, StockLedgerService, DailySheetService, DayCheckService],
  exports: [StockLedgerService, InventoryService, DayCheckService],
})
export class InventoryModule {}
