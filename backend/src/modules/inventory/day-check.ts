/**
 * KIỂM HÀNG TRONG NGÀY – theo đúng quy trình sheet năm trước, cho từng điểm bán:
 *
 *  ① Đầu ngày  – đội setup mang hàng tới, ghi số lượng từng món (= phiếu nhập trong ngày).
 *                Tổng đầu ngày = tồn cuối hôm qua + nhập hôm nay.
 *  ② Đầu ca    – đếm số hàng bày lên bàn. Ca sau mặc định = số đếm cuối ca trước.
 *  ③ Trong ca  – mang thêm hàng lên bàn thì ghi "fill".
 *  ④ Cuối ca   – đếm hàng còn trên bàn. Web tự tính "phải còn" = bày + fill − đã bán (theo đơn) → lệch tô đỏ.
 *  ⑤ Cuối ngày – đếm tổng hàng còn ở điểm, so với tồn trên web.
 *
 * Số đếm chỉ để đối chiếu, không tự sửa tồn kho; lệch thì admin xem và điều chỉnh ở Kho hàng.
 */
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  Put,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { DailySheetService } from './daily-sheet';

const TZ = 'Asia/Ho_Chi_Minh';
type Num = Record<number, number>;

class QtyLine {
  @Type(() => Number)
  @IsInt()
  productId: number;
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity: number;
}
class QtyLinesDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => QtyLine)
  items: QtyLine[];
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}
class TableLine {
  @Type(() => Number)
  @IsInt()
  productId: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  start?: number | null;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  fill?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  end?: number | null;
}
class TableDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TableLine)
  items: TableLine[];
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
class DayQuery {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}

interface ScheduleRow {
  id: number;
  kind: 'SHIFT' | 'SUPPORT';
  label: string;
  startTime: string;
  endTime: string;
  leadId: number | null;
  leadName: string | null;
  memberIds: number[] | null;
  memberNames: string[] | null;
  shiftId: number | null;
  shiftStatus: string | null;
}

const toMap = (rows: { pid: number; q: number }[]): Num => Object.fromEntries(rows.map((r) => [r.pid, Number(r.q)]));

@Injectable()
export class DayCheckService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly sheet: DailySheetService,
    private readonly events: EventsService,
  ) {}

  private async schedules(warehouseId: number, date: string): Promise<ScheduleRow[]> {
    return this.ds.query(
      `SELECT sc.id, sc.kind, sc.label, left(sc.start_time, 5) AS "startTime", left(sc.end_time, 5) AS "endTime",
              sc.lead_id AS "leadId", lu.full_name AS "leadName",
              (SELECT array_agg(m.user_id) FROM shift_schedule_members m WHERE m.schedule_id = sc.id) AS "memberIds",
              (SELECT array_agg(u.full_name ORDER BY u.full_name) FROM shift_schedule_members m JOIN users u ON u.id = m.user_id
                WHERE m.schedule_id = sc.id) AS "memberNames",
              s.id AS "shiftId", s.status AS "shiftStatus"
         FROM shift_schedules sc
         LEFT JOIN users lu ON lu.id = sc.lead_id
         LEFT JOIN shifts s ON s.schedule_id = sc.id
        WHERE sc.warehouse_id = $1 AND sc.date = $2 AND sc.published_at IS NOT NULL
        ORDER BY sc.start_time::time, sc.id`,
      [warehouseId, date],
    );
  }

  private inSchedule = (s: ScheduleRow, uid: number) => s.leadId === uid || (s.memberIds ?? []).includes(uid);

  /** Ai được ghi ở ngày này: admin; nhân sự có tên trong lịch (ca bán hoặc hỗ trợ) ở điểm này, chỉ trong hôm nay */
  private canEditDay(list: ScheduleRow[], date: string, user: AuthUser) {
    return isAdmin(user) || (date === vnToday() && list.some((s) => this.inSchedule(s, user.id)));
  }

  async get(warehouseId: number, dateIn: string | undefined, user: AuthUser) {
    const today = vnToday();
    const date = dateIn ?? today;
    if (!isAdmin(user) && date !== today) throw new ForbiddenException('Nhân sự chỉ xem được kiểm hàng của hôm nay');
    const [wh] = await this.ds.query(`SELECT id, code, name FROM warehouses WHERE id = $1`, [warehouseId]);
    if (!wh) throw new NotFoundException('Không tìm thấy điểm bán');

    const dayStart = `${date} 00:00:00+07`;
    const nextDay = new Date(new Date(`${date}T00:00:00+07:00`).getTime() + 86_400_000).toISOString();
    const all = await this.schedules(warehouseId, date);
    const shifts = all.filter((s) => s.kind === 'SHIFT');
    const support = all.filter((s) => s.kind === 'SUPPORT');

    // Món hiển thị: món đang bán + món từng có ở điểm này
    const products: { id: number; name: string; unit: string }[] = await this.ds.query(
      `SELECT p.id, p.name, p.unit FROM products p
        WHERE p.is_active OR EXISTS (SELECT 1 FROM stocks st WHERE st.product_id = p.id AND st.warehouse_id = $1 AND st.quantity <> 0)
        ORDER BY p.id`,
      [warehouseId],
    );

    const [cur, afterStart, afterEnd, received, soldDay, dayEnd] = await Promise.all([
      this.ds.query(`SELECT product_id AS pid, quantity AS q FROM stocks WHERE warehouse_id = $1`, [warehouseId]),
      this.ds.query(
        `SELECT product_id AS pid, SUM(quantity)::int AS q FROM stock_movements WHERE warehouse_id = $1 AND created_at >= $2 GROUP BY 1`,
        [warehouseId, dayStart],
      ),
      this.ds.query(
        `SELECT product_id AS pid, SUM(quantity)::int AS q FROM stock_movements WHERE warehouse_id = $1 AND created_at >= $2 GROUP BY 1`,
        [warehouseId, nextDay],
      ),
      this.ds.query(
        `SELECT product_id AS pid, SUM(quantity)::int AS q FROM stock_movements
          WHERE warehouse_id = $1 AND type = 'RECEIPT' AND (created_at AT TIME ZONE '${TZ}')::date = $2 GROUP BY 1`,
        [warehouseId, date],
      ),
      this.ds.query(
        `SELECT product_id AS pid, (-SUM(quantity))::int AS q FROM stock_movements
          WHERE warehouse_id = $1 AND type IN ('SALE', 'SALE_CANCEL') AND (created_at AT TIME ZONE '${TZ}')::date = $2 GROUP BY 1`,
        [warehouseId, date],
      ),
      this.ds.query(
        `SELECT d.product_id AS pid, d.qty AS q, u.full_name AS by, d.updated_at AS at
           FROM day_end_counts d LEFT JOIN users u ON u.id = d.updated_by_id
          WHERE d.warehouse_id = $1 AND d.date = $2`,
        [warehouseId, date],
      ),
    ]);
    const curM = toMap(cur);
    const aS = toMap(afterStart);
    const aE = toMap(afterEnd);
    const recM = toMap(received);
    const startOfDay: Num = {};
    const endOfDay: Num = {};
    const otherDay: Num = {}; // chuyển kho / điều chỉnh trong ngày
    for (const p of products) {
      const c = curM[p.id] ?? 0;
      endOfDay[p.id] = c - (aE[p.id] ?? 0);
      startOfDay[p.id] = c - (aS[p.id] ?? 0);
    }
    const soldM = toMap(soldDay);
    for (const p of products) {
      otherDay[p.id] = endOfDay[p.id] - startOfDay[p.id] - (recM[p.id] ?? 0) + (soldM[p.id] ?? 0);
    }
    const last = dayEnd.reduce(
      (a: { by: string | null; at: string | null }, r: { by: string; at: string }) => (!a.at || r.at > a.at ? r : a),
      { by: null, at: null },
    );

    // Từng ca: số đếm + đã bán theo đơn của ca đó
    const ids = shifts.map((s) => s.id);
    const [counts, sold, notes] = ids.length
      ? await Promise.all([
          this.ds.query(
            `SELECT t.schedule_id AS sid, t.product_id AS pid, t.start_qty AS start, t.fill_qty AS fill, t.end_qty AS "end",
                    u.full_name AS by, t.updated_at AS at
               FROM table_counts t LEFT JOIN users u ON u.id = t.updated_by_id WHERE t.schedule_id = ANY($1)`,
            [ids],
          ),
          this.ds.query(
            `SELECT s.schedule_id AS sid, i.product_id AS pid, SUM(i.quantity)::int AS q
               FROM orders o JOIN shifts s ON s.id = o.shift_id JOIN order_items i ON i.order_id = o.id
              WHERE s.schedule_id = ANY($1) AND o.status <> 'CANCELLED'
              GROUP BY 1, 2`,
            [ids],
          ),
          this.ds.query(`SELECT schedule_id AS sid, note FROM stock_check_notes WHERE schedule_id = ANY($1)`, [ids]),
        ])
      : [[], [], []];

    const nowHm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    let prevEnd: Num | null = null;
    const shiftBlocks = shifts.map((s) => {
      const mine = counts.filter((c: { sid: number }) => c.sid === s.id);
      const start: Num = {};
      const fill: Num = {};
      const end: Num = {};
      let by: string | null = null;
      let at: string | null = null;
      for (const c of mine) {
        if (c.start !== null) start[c.pid] = c.start;
        if (c.fill) fill[c.pid] = c.fill;
        if (c.end !== null) end[c.pid] = c.end;
        if (!at || c.at > at) [by, at] = [c.by, c.at];
      }
      const soldS = toMap(sold.filter((r: { sid: number }) => r.sid === s.id));
      const status = date < today || (date === today && s.endTime <= nowHm) ? 'past' : date === today && s.startTime <= nowHm ? 'now' : 'future';
      const block = {
        scheduleId: s.id,
        label: s.label,
        startTime: s.startTime,
        endTime: s.endTime,
        leadName: s.leadName,
        memberNames: (s.memberNames ?? []).filter((n) => n !== s.leadName),
        shiftId: s.shiftId,
        status,
        mine: this.inSchedule(s, user.id),
        canEdit: isAdmin(user) || (date === today && this.inSchedule(s, user.id)),
        start,
        fill,
        end,
        // Ca sau: hàng đầu ca mặc định = số đếm cuối ca trước
        suggestedStart: prevEnd ?? {},
        sold: soldS,
        note: notes.find((n: { sid: number }) => n.sid === s.id)?.note ?? '',
        updatedBy: by,
        updatedAt: at,
      };
      if (Object.keys(end).length) prevEnd = end;
      return block;
    });

    return {
      date,
      today,
      warehouse: wh,
      canEditDay: this.canEditDay(all, date, user),
      products,
      support: support.map((s) => ({
        label: s.label,
        startTime: s.startTime,
        endTime: s.endTime,
        names: [s.leadName, ...(s.memberNames ?? []).filter((n) => n !== s.leadName)].filter(Boolean),
      })),
      day: {
        prev: startOfDay,
        received: recM,
        sold: soldM,
        other: otherDay,
        system: endOfDay,
        endCount: toMap(dayEnd),
        endBy: last.by,
        endAt: last.at,
      },
      shifts: shiftBlocks,
    };
  }

  /** ① Đầu ngày: số hàng mang tới điểm hôm nay (ghi đè tổng nhập trong ngày của từng món) */
  async saveReceived(warehouseId: number, dto: QtyLinesDto, user: AuthUser) {
    const date = dto.date && isAdmin(user) ? dto.date : vnToday();
    const list = await this.schedules(warehouseId, date);
    if (!this.canEditDay(list, date, user)) throw new ForbiddenException('Chỉ người có lịch trực ở điểm này hôm nay mới ghi được hàng đầu ngày');
    await this.sheet.saveDay(warehouseId, date, { items: dto.items }, user);
    return this.get(warehouseId, date, user);
  }

  /** ②③④ Bảng hàng trên bàn của một ca */
  async saveTable(scheduleId: number, dto: TableDto, user: AuthUser) {
    const [sc] = await this.ds.query(
      `SELECT sc.id, sc.warehouse_id AS "warehouseId", to_char(sc.date, 'YYYY-MM-DD') AS date, sc.kind, sc.lead_id AS "leadId",
              EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $2) AS member
         FROM shift_schedules sc WHERE sc.id = $1 AND sc.published_at IS NOT NULL`,
      [scheduleId, user.id],
    );
    if (!sc || sc.kind !== 'SHIFT') throw new NotFoundException('Không tìm thấy ca');
    if (!isAdmin(user)) {
      if (sc.leadId !== user.id && !sc.member) throw new ForbiddenException('Chỉ người trong ca này mới ghi được kiểm hàng của ca');
      if (sc.date !== vnToday()) throw new ForbiddenException('Chỉ ghi được kiểm hàng của ca hôm nay');
    }
    await this.ds.transaction(async (em) => {
      for (const l of dto.items) {
        if (l.start === undefined && l.fill === undefined && l.end === undefined) continue;
        await em.query(
          `INSERT INTO table_counts (schedule_id, product_id, start_qty, fill_qty, end_qty, updated_by_id, updated_at)
           VALUES ($1, $2, $3, COALESCE($4, 0), $5, $6, now())
           ON CONFLICT (schedule_id, product_id) DO UPDATE SET
             start_qty = CASE WHEN $7 THEN EXCLUDED.start_qty ELSE table_counts.start_qty END,
             fill_qty  = CASE WHEN $8 THEN EXCLUDED.fill_qty  ELSE table_counts.fill_qty  END,
             end_qty   = CASE WHEN $9 THEN EXCLUDED.end_qty   ELSE table_counts.end_qty   END,
             updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
          [
            scheduleId,
            l.productId,
            l.start ?? null,
            l.fill ?? null,
            l.end ?? null,
            user.id,
            l.start !== undefined,
            l.fill !== undefined,
            l.end !== undefined,
          ],
        );
      }
      if (dto.note !== undefined) {
        const note = dto.note.trim();
        if (note)
          await em.query(
            `INSERT INTO stock_check_notes (schedule_id, note, updated_by_id, updated_at) VALUES ($1, $2, $3, now())
             ON CONFLICT (schedule_id) DO UPDATE SET note = EXCLUDED.note, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
            [scheduleId, note, user.id],
          );
        else await em.query(`DELETE FROM stock_check_notes WHERE schedule_id = $1`, [scheduleId]);
      }
    });
    this.events.emit({ type: 'stock', warehouseIds: [sc.warehouseId] });
    return this.get(sc.warehouseId, sc.date, user);
  }

  /** ⑤ Cuối ngày: đếm tổng hàng còn lại ở điểm */
  async saveDayEnd(warehouseId: number, dto: QtyLinesDto, user: AuthUser) {
    const date = dto.date && isAdmin(user) ? dto.date : vnToday();
    const list = await this.schedules(warehouseId, date);
    if (!this.canEditDay(list, date, user)) throw new ForbiddenException('Chỉ người có lịch trực ở điểm này hôm nay mới ghi được kiểm hàng cuối ngày');
    if (!dto.items.length) throw new BadRequestException('Chưa có số liệu');
    await this.ds.transaction(async (em) => {
      for (const l of dto.items) {
        await em.query(
          `INSERT INTO day_end_counts (warehouse_id, date, product_id, qty, updated_by_id, updated_at) VALUES ($1, $2, $3, $4, $5, now())
           ON CONFLICT (warehouse_id, date, product_id) DO UPDATE SET qty = EXCLUDED.qty, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
          [warehouseId, date, l.productId, l.quantity, user.id],
        );
      }
    });
    this.events.emit({ type: 'stock', warehouseIds: [warehouseId] });
    return this.get(warehouseId, date, user);
  }
}

@Controller('day-check')
export class DayCheckController {
  constructor(private readonly service: DayCheckService) {}

  @Get()
  get(@Query() q: DayQuery, @CurrentUser() user: AuthUser) {
    return this.service.get(q.warehouseId, q.date, user);
  }

  @Put(':warehouseId/received')
  received(@Param('warehouseId', ParseIntPipe) warehouseId: number, @Body() dto: QtyLinesDto, @CurrentUser() user: AuthUser) {
    return this.service.saveReceived(warehouseId, dto, user);
  }

  @Put('shift/:scheduleId')
  table(@Param('scheduleId', ParseIntPipe) scheduleId: number, @Body() dto: TableDto, @CurrentUser() user: AuthUser) {
    return this.service.saveTable(scheduleId, dto, user);
  }

  @Put(':warehouseId/day-end')
  dayEnd(@Param('warehouseId', ParseIntPipe) warehouseId: number, @Body() dto: QtyLinesDto, @CurrentUser() user: AuthUser) {
    return this.service.saveDayEnd(warehouseId, dto, user);
  }
}
