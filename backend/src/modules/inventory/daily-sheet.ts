/**
 * THỐNG KÊ HÀNG HOÁ THEO NGÀY – trình bày giống sheet năm trước:
 *   mỗi ngày 3 dòng: Hàng nhập (gõ tay) · Hàng bán (tự tính) · Hàng tồn (tự tính), + Tiền nhập, Ghi chú.
 *
 * - "Hàng nhập" của 1 ngày = tổng biến động RECEIPT của ngày đó (theo giờ VN). Sửa ô → tạo phiếu nhập
 *   phần CHÊNH LỆCH (âm nếu giảm) để sổ kho luôn đầy đủ, ai sửa lúc nào đều thấy trong Lịch sử.
 * - Ngày trong quá khứ: phiếu chênh lệch được ghi lúc 07:00 sáng ngày đó → tồn của các ngày tính đúng.
 * - "Hàng bán" = −(SALE + SALE_CANCEL) trong ngày. "Hàng tồn" = tồn cuối ngày (mọi loại biến động).
 */
import { BadRequestException, Body, Controller, Get, Injectable, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsInt, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser } from '../../common/auth';
import { vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { MovementType, Product, StockReceipt } from '../../database/entities';
import { StockLedgerService } from './stock-ledger.service';

export const SHEET_DAYS = 30;
const START_KEY = 'stockSheet.startDate';
const TZ = 'Asia/Ho_Chi_Minh';

class SheetQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;
}
class StartDto {
  @IsDateString()
  startDate: string;
}
class DayLine {
  @Type(() => Number)
  @IsInt()
  productId: number;
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity: number;
}
class SaveDayDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => DayLine)
  items: DayLine[];
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
type Num = Record<number, number>;

@Injectable()
export class DailySheetService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: StockLedgerService,
    private readonly events: EventsService,
  ) {}

  async startDate() {
    const r = await this.ds.query(`SELECT value FROM settings WHERE key = $1`, [START_KEY]);
    return (r[0]?.value as string | undefined) ?? vnToday();
  }

  async setStart(startDate: string) {
    await this.ds.query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [START_KEY, startDate.slice(0, 10)],
    );
    return { startDate: startDate.slice(0, 10) };
  }

  /** 30 ngày từ ngày bắt đầu; warehouseId trống = cộng tất cả điểm */
  async sheet(warehouseId?: number) {
    const from = await this.startDate();
    const to = addDays(from, SHEET_DAYS - 1);
    const today = vnToday();
    const wh = warehouseId ? `AND m.warehouse_id = ${Number(warehouseId)}` : '';
    const vnDate = (col: string) => `(${col} AT TIME ZONE '${TZ}')::date`;

    // Món đang bán + món đã ngừng bán nhưng có nhập/bán trong khoảng ngày của bảng (xem lại lịch sử vẫn đủ cột)
    const products: Pick<Product, 'id' | 'name' | 'costPrice' | 'unit'>[] = await this.ds.query(
      `SELECT p.id, p.name, p.cost_price AS "costPrice", p.unit FROM products p
       WHERE p.is_active = true
          OR EXISTS (SELECT 1 FROM stock_movements m WHERE m.product_id = p.id AND ${vnDate('m.created_at')} BETWEEN $1 AND $2 ${wh})
       ORDER BY p.sort_order, p.id`,
      [from, to],
    );
    // Tồn đầu kỳ (trước ngày bắt đầu)
    const base: { pid: number; q: number }[] = await this.ds.query(
      `SELECT m.product_id AS pid, SUM(m.quantity)::int AS q FROM stock_movements m
       WHERE ${vnDate('m.created_at')} < $1 ${wh} GROUP BY 1`,
      [from],
    );
    // Biến động theo ngày, theo loại
    const rows: { d: string; pid: number; type: MovementType; q: number }[] = await this.ds.query(
      `SELECT to_char(${vnDate('m.created_at')}, 'YYYY-MM-DD') AS d, m.product_id AS pid, m.type, SUM(m.quantity)::int AS q
       FROM stock_movements m
       WHERE ${vnDate('m.created_at')} BETWEEN $1 AND $2 ${wh}
       GROUP BY 1, 2, 3`,
      [from, to],
    );
    const cost: { d: string; c: number }[] = await this.ds.query(
      `SELECT to_char(${vnDate('r.created_at')}, 'YYYY-MM-DD') AS d, SUM(i.quantity * i.unit_cost)::bigint AS c
       FROM stock_receipts r JOIN stock_receipt_items i ON i.receipt_id = r.id
       WHERE ${vnDate('r.created_at')} BETWEEN $1 AND $2 ${wh.replace('m.', 'r.')}
       GROUP BY 1`,
      [from, to],
    );
    const notes: { d: string; w: string; note: string }[] = await this.ds.query(
      `SELECT to_char(n.date, 'YYYY-MM-DD') AS d, w.code AS w, n.note FROM stock_day_notes n
       JOIN warehouses w ON w.id = n.warehouse_id
       WHERE n.date BETWEEN $1 AND $2 ${warehouseId ? `AND n.warehouse_id = ${Number(warehouseId)}` : ''}`,
      [from, to],
    );

    const running: Num = Object.fromEntries(base.map((b) => [b.pid, b.q]));
    const days = Array.from({ length: SHEET_DAYS }, (_, i) => {
      const date = addDays(from, i);
      const received: Num = {};
      const sold: Num = {};
      for (const r of rows.filter((x) => x.d === date)) {
        if (r.type === MovementType.RECEIPT) received[r.pid] = (received[r.pid] ?? 0) + r.q;
        if (r.type === MovementType.SALE || r.type === MovementType.SALE_CANCEL) sold[r.pid] = (sold[r.pid] ?? 0) - r.q;
        running[r.pid] = (running[r.pid] ?? 0) + r.q;
      }
      const dayNotes = notes.filter((n) => n.d === date);
      return {
        date,
        future: date > today,
        received,
        sold,
        stock: date > today ? {} : { ...running },
        receiptCost: Number(cost.find((c) => c.d === date)?.c ?? 0),
        note: warehouseId ? (dayNotes[0]?.note ?? '') : dayNotes.map((n) => `${n.w}: ${n.note}`).join(' · '),
      };
    });
    return { startDate: from, today, days: SHEET_DAYS, products, rows: days };
  }

  /** Đặt "Hàng nhập" của 1 ngày tại 1 điểm = đúng các số này (tạo phiếu nhập phần chênh lệch) */
  async saveDay(warehouseId: number, date: string, dto: SaveDayDto, user: AuthUser) {
    const today = vnToday();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('Ngày không hợp lệ');
    if (date > today) throw new BadRequestException('Chưa tới ngày này – chỉ nhập được hàng của hôm nay trở về trước');

    await this.ds.transaction(async (em) => {
      await this.ledger.loadWarehouse(em, warehouseId);
      const current: { pid: number; q: number }[] = await em.query(
        `SELECT product_id AS pid, SUM(quantity)::int AS q FROM stock_movements
         WHERE warehouse_id = $1 AND type = 'RECEIPT' AND (created_at AT TIME ZONE '${TZ}')::date = $2
         GROUP BY 1`,
        [warehouseId, date],
      );
      const now: Num = Object.fromEntries(current.map((c) => [c.pid, c.q]));
      const wanted = new Map<number, number>();
      for (const l of dto.items) wanted.set(l.productId, l.quantity);
      const changes = [...wanted.entries()]
        .map(([productId, q]) => ({ productId, delta: q - (now[productId] ?? 0) }))
        .filter((c) => c.delta !== 0);

      if (changes.length) {
        const products = await this.ledger.loadProducts(em, changes.map((c) => c.productId), false);
        // Món đã ngừng bán: không cho nhập thêm (chỉ cho sửa giảm số cũ) – tránh ghi nhầm vào món cũ
        const stopped = changes.find((c) => c.delta > 0 && products.get(c.productId)?.isActive === false);
        if (stopped) throw new BadRequestException(`Mặt hàng "${products.get(stopped.productId)?.name}" đã ngừng bán – ghi vào món đang bán`);
        const fix = Object.keys(now).length > 0;
        const receipt = await em.save(
          em.create(StockReceipt, {
            warehouseId,
            supplier: null,
            note: `${fix ? 'Sửa' : 'Nhập'} hàng ngày ${date.split('-').reverse().slice(0, 2).join('/')} (Thống kê hàng hoá)`,
            createdById: user.id,
            totalCost: changes.reduce((s, c) => s + c.delta * (products.get(c.productId)?.costPrice ?? 0), 0),
            items: changes.map((c) => ({ productId: c.productId, quantity: c.delta, unitCost: products.get(c.productId)?.costPrice ?? 0 })),
          }),
        );
        await this.ledger.applyMany(
          em,
          changes.map((c) => ({
            warehouseId,
            productId: c.productId,
            delta: c.delta,
            type: MovementType.RECEIPT,
            userId: user.id,
            referenceType: 'RECEIPT',
            referenceId: receipt.id,
            note: `Thống kê hàng hoá ${date}`,
          })),
        );
        // Ngày đã qua: ghi phiếu vào 07:00 sáng ngày đó để nhập/bán/tồn từng ngày tính đúng
        if (date < today) {
          const at = `${date} 07:00:00+07`;
          await em.query(`UPDATE stock_receipts SET created_at = $2 WHERE id = $1`, [receipt.id, at]);
          await em.query(`UPDATE stock_movements SET created_at = $2 WHERE reference_type = 'RECEIPT' AND reference_id = $1`, [receipt.id, at]);
        }
      }

      if (dto.note !== undefined) {
        const note = dto.note.trim();
        if (note)
          await em.query(
            `INSERT INTO stock_day_notes (warehouse_id, date, note, updated_by_id, updated_at) VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (warehouse_id, date) DO UPDATE SET note = EXCLUDED.note, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
            [warehouseId, date, note, user.id],
          );
        else await em.query(`DELETE FROM stock_day_notes WHERE warehouse_id = $1 AND date = $2`, [warehouseId, date]);
      }
    });
    this.events.emit({ type: 'stock', warehouseIds: [warehouseId] });
    return this.sheet(warehouseId);
  }
}

@Controller('inventory/daily-sheet')
export class DailySheetController {
  constructor(private readonly service: DailySheetService) {}

  @AdminOnly()
  @Get()
  get(@Query() q: SheetQuery) {
    return this.service.sheet(q.warehouseId);
  }

  @AdminOnly()
  @Put('start')
  start(@Body() dto: StartDto) {
    return this.service.setStart(dto.startDate);
  }

  @AdminOnly()
  @Put(':warehouseId/:date')
  save(
    @Param('warehouseId', ParseIntPipe) warehouseId: number,
    @Param('date') date: string,
    @Body() dto: SaveDayDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.saveDay(warehouseId, date, dto, user);
  }
}
