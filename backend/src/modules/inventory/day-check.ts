/**
 * KIỂM HÀNG TRONG NGÀY – nhân sự chỉ bán và ghi số hàng đưa lên bàn, còn lại web tự tính.
 *
 *  ① Đầu ngày   – đội setup ghi số hàng mang tới điểm (= phiếu nhập trong ngày).
 *                 Tổng đầu ngày = tồn hôm qua + mang tới. Hàng nằm "trong thùng".
 *  ② Mỗi ca     – ① Đầu ca: ca đầu tiên trong ngày ghi số bày ra bàn; ca sau tự = còn lại của ca trước.
 *                 Ca đầu tiên MỞ TỪ GIỜ SETUP (thường 7h): bày hàng, fill, bán lúc dựng bàn đều tính vào ca 1.
 *                 ② Fill thêm: mang thêm hàng lên bàn, mỗi lần ghi là 1 dòng.
 *                 ③ Cuối ca: web tự tính, nhân sự không phải đếm.
 *                 Web tự tính:  đầu ca  = còn trên bàn của ca trước (ca đầu tiên = số bày ra bàn)
 *                               tổng ca = đầu ca + mang lên trong ca
 *                               đã bán  = theo đơn của ca (mọi đơn chưa huỷ, tiền mặt hay chuyển khoản, trừ ngay khi tạo đơn)
 *                               còn lại = tổng ca − đã bán  →  thành đầu ca của ca sau
 *                 Trong thùng = tồn trên web − đang trên bàn. Không cho mang lên quá số trong thùng.
 *
 * Đơn không thuộc ca nào (admin bán / bán ngoài lịch) được tính vào ca đang diễn ra lúc tạo đơn.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsOptional, Matches, Max, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { assertWarehouseVisible } from '../../common/zones';
import { DailySheetService } from './daily-sheet';
import { firstShiftOpen } from '../shifts/shift-window';

const TZ = 'Asia/Ho_Chi_Minh';
type Num = Record<number, number>;

class QtyLine {
  @Type(() => Number)
  @IsInt()
  productId: number;
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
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
class FillLine {
  @Type(() => Number)
  @IsInt()
  productId: number;
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity: number;
}
class FillDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => FillLine)
  items: FillLine[];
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
}
interface FillRow {
  id: number;
  kind: 'START' | 'FILL';
  sid: number;
  pid: number;
  qty: number;
  byId: number | null;
  by: string | null;
  at: string;
}

const toMap = (rows: { pid: number; q: number }[]): Num => Object.fromEntries(rows.map((r) => [r.pid, Number(r.q)]));
const add = (a: Num, b: Num, sign = 1): Num => {
  const out: Num = { ...a };
  for (const [k, v] of Object.entries(b)) out[+k] = (out[+k] ?? 0) + sign * v;
  return out;
};
const vnHm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

/** Mặc định 4 giây; 0 = tắt cache */
const DAY_CHECK_CACHE_MS = Number(process.env.DAY_CHECK_CACHE_MS ?? 4_000);

@Injectable()
export class DayCheckService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly sheet: DailySheetService,
    private readonly events: EventsService,
  ) {
    // Có bán hàng / nhập kho / ca / lịch / danh mục thay đổi (trên instance này) → bỏ cache ngay
    this.events.stream().subscribe((e) => {
      if (e.type !== 'notification' && e.type !== 'availability' && e.type !== 'donation') this.rawCache.clear();
    });
  }

  private async schedules(warehouseId: number, date: string): Promise<ScheduleRow[]> {
    return this.ds.query(
      `SELECT sc.id, sc.kind, sc.label, left(sc.start_time, 5) AS "startTime", left(sc.end_time, 5) AS "endTime",
              sc.lead_id AS "leadId", lu.full_name AS "leadName",
              (SELECT array_agg(m.user_id) FROM shift_schedule_members m WHERE m.schedule_id = sc.id) AS "memberIds",
              (SELECT array_agg(u.full_name ORDER BY u.full_name) FROM shift_schedule_members m JOIN users u ON u.id = m.user_id
                WHERE m.schedule_id = sc.id) AS "memberNames"
         FROM shift_schedules sc
         LEFT JOIN users lu ON lu.id = sc.lead_id
        WHERE sc.warehouse_id = $1 AND sc.date = $2 AND sc.published_at IS NOT NULL
        ORDER BY sc.start_time::time, sc.id`,
      [warehouseId, date],
    );
  }

  private inSchedule = (s: ScheduleRow, uid: number) => s.leadId === uid || (s.memberIds ?? []).includes(uid);

  /** Ghi đầu ngày: admin; nhân sự cùng khu (ai bán được ở điểm này), chỉ trong hôm nay – khu đã kiểm ở get / saveReceived */
  private canEditDay(_list: ScheduleRow[], date: string, user: AuthUser) {
    return isAdmin(user) || date === vnToday();
  }

  /**
   * Số liệu thô của 1 điểm / 1 ngày (8 truy vấn) – giống nhau cho mọi người xem, nên cache ngắn + gộp các
   * request trùng lúc (mọi máy ở điểm cùng làm mới mỗi vài giây). Có thay đổi hàng / đơn / ca → xoá cache ngay.
   * Kiểm tra trước khi ghi (mang lên bàn, bày đầu ca, bán) luôn đọc mới (fresh).
   */
  private readonly rawCache = new Map<string, { at: number; value: ReturnType<DayCheckService['loadRaw']> }>();

  private raw(warehouseId: number, date: string, fresh: boolean) {
    const key = `${warehouseId}|${date}`;
    const now = Date.now();
    const hit = this.rawCache.get(key);
    if (!fresh && hit && now - hit.at < DAY_CHECK_CACHE_MS) return hit.value;
    if (this.rawCache.size > 50) this.rawCache.clear();
    const value = this.loadRaw(warehouseId, date);
    this.rawCache.set(key, { at: now, value });
    value.catch(() => this.rawCache.get(key)?.value === value && this.rawCache.delete(key));
    return value;
  }

  private async loadRaw(warehouseId: number, date: string) {
    const [wh] = await this.ds.query(`SELECT id, code, name FROM warehouses WHERE id = $1`, [warehouseId]);
    if (!wh) return null;

    const dayStart = `${date} 00:00:00+07`;
    const nextDay = new Date(new Date(`${date}T00:00:00+07:00`).getTime() + 86_400_000).toISOString();
    const all = await this.schedules(warehouseId, date);
    const ids = all.filter((s) => s.kind === 'SHIFT').map((s) => s.id);

    // Món đang bán + món còn tồn ở điểm + món đã ngừng bán nhưng ngày này có nhập/bán/bày (xem lại ngày cũ vẫn đủ)
    const products: { id: number; name: string; unit: string }[] = await this.ds.query(
      `SELECT p.id, p.name, p.unit FROM products p
        WHERE p.deleted_at IS NULL
          AND (p.is_active
               OR EXISTS (SELECT 1 FROM stocks st WHERE st.product_id = p.id AND st.warehouse_id = $1 AND st.quantity <> 0)
               OR EXISTS (SELECT 1 FROM stock_movements m
                          WHERE m.product_id = p.id AND m.warehouse_id = $1 AND m.created_at >= $2 AND m.created_at < $3)
               OR EXISTS (SELECT 1 FROM table_fills f JOIN shift_schedules sc ON sc.id = f.schedule_id
                          WHERE f.product_id = p.id AND sc.warehouse_id = $1 AND sc.date = $4::date))
        ORDER BY p.id`,
      [warehouseId, dayStart, nextDay, date],
    );

    const [cur, afterStart, afterEnd, received, sales, fills] = await Promise.all([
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
      // Mọi đơn chưa huỷ của điểm trong ngày (kể cả chờ chuyển khoản – hàng đã rời bàn)
      this.ds.query(
        `SELECT o.created_at AS at, s.schedule_id AS sid, i.product_id AS pid, i.quantity AS q
           FROM orders o JOIN order_items i ON i.order_id = o.id LEFT JOIN shifts s ON s.id = o.shift_id
          WHERE o.warehouse_id = $1 AND o.status <> 'CANCELLED' AND (o.created_at AT TIME ZONE '${TZ}')::date = $2`,
        [warehouseId, date],
      ),
      ids.length
        ? this.ds.query(
            `SELECT f.id, f.kind, f.schedule_id AS sid, f.product_id AS pid, f.qty, f.created_by_id AS "byId", u.full_name AS by, f.created_at AS at
               FROM table_fills f LEFT JOIN users u ON u.id = f.created_by_id
              WHERE f.schedule_id = ANY($1) ORDER BY f.created_at, f.id`,
            [ids],
          )
        : Promise.resolve([]),
    ]);
    return { wh: wh as { id: number; code: string; name: string }, all, products, cur, afterStart, afterEnd, received, sales, fills };
  }

  async get(warehouseId: number, dateIn: string | undefined, user: AuthUser, fresh = false) {
    const today = vnToday();
    const date = dateIn ?? today;
    if (!isAdmin(user) && date !== today) throw new ForbiddenException('Nhân sự chỉ xem được kiểm hàng của hôm nay');
    await assertWarehouseVisible(this.ds, user, warehouseId);
    const raw = await this.raw(warehouseId, date, fresh);
    if (!raw) throw new NotFoundException('Không tìm thấy điểm bán');
    const { wh, all, products, cur, afterStart, afterEnd, received, sales, fills } = raw;
    const shifts = all.filter((s) => s.kind === 'SHIFT');
    const support = all.filter((s) => s.kind === 'SUPPORT');
    const ids = shifts.map((s) => s.id);
    // Giờ "mở" của từng ca: ca đầu tiên mở từ giờ Setup (dựng bàn), các ca sau đúng giờ ca
    const setupStart = shifts.length
      ? support.map((s) => s.startTime).filter((t) => t < shifts[0].startTime).sort()[0] ?? null
      : null;
    const openOf = (s: ScheduleRow) => (s === shifts[0] ? firstShiftOpen(s.startTime, setupStart) : s.startTime);

    const curM = toMap(cur);
    const aS = toMap(afterStart);
    const aE = toMap(afterEnd);
    const prev: Num = {};
    const system: Num = {};
    for (const p of products) {
      const c = curM[p.id] ?? 0;
      prev[p.id] = c - (aS[p.id] ?? 0);
      system[p.id] = c - (aE[p.id] ?? 0);
    }
    const recM = toMap(received);

    // Đơn nào thuộc ca nào: theo ca của người bán; không có ca → ca đang diễn ra lúc tạo đơn (hoặc ca gần nhất trước đó)
    const soldBy: Record<number, Num> = Object.fromEntries(ids.map((id) => [id, {}]));
    const soldNoShift: Num = {};
    for (const r of sales as { at: string; sid: number | null; pid: number; q: number }[]) {
      let sid = r.sid && soldBy[r.sid] ? r.sid : null;
      if (!sid && shifts.length) {
        const hm = vnHm(new Date(r.at));
        const started = shifts.filter((s) => openOf(s) <= hm);
        sid = (started[started.length - 1] ?? shifts[0]).id;
      }
      const bucket = sid ? soldBy[sid] : soldNoShift;
      bucket[r.pid] = (bucket[r.pid] ?? 0) + Number(r.q);
    }

    const nowHm = vnHm(new Date());
    let carry: Num = {}; // hàng trên bàn chuyển sang ca sau
    let onTable: Num = {}; // trên bàn bây giờ (sau ca gần nhất đã bắt đầu)
    const blocks = shifts.map((s, idx) => {
      const isFirst = idx === 0;
      const openTime = openOf(s);
      const status = date < today || (date === today && s.endTime <= nowHm) ? 'past' : date === today && openTime <= nowHm ? 'now' : 'future';
      const mineAll = (fills as FillRow[]).filter((f) => f.sid === s.id);
      const mine = mineAll.filter((f) => f.kind === 'FILL');
      const start: Num = {};
      for (const f of mineAll) if (f.kind === 'START') start[f.pid] = (start[f.pid] ?? 0) + f.qty;
      const fillSum: Num = {};
      for (const f of mine) fillSum[f.pid] = (fillSum[f.pid] ?? 0) + f.qty;
      const sold = soldBy[s.id];
      // Ca đầu tiên: đầu ca = số bày ra bàn; ca sau: = còn lại của ca trước
      const before = isFirst ? start : carry;
      const total = add(before, fillSum);
      const after = add(total, sold, -1);
      // Ai cùng khu bán được thì ghi được hàng lên bàn của ca hôm nay (bán hộ khi người ca sau chưa tới)
      const canEdit = isAdmin(user) || date === today;
      if (status !== 'future') {
        carry = after;
        onTable = after;
      }
      return {
        scheduleId: s.id,
        label: s.label,
        startTime: s.startTime,
        endTime: s.endTime,
        /** Giờ bắt đầu được bày / fill / bán (ca đầu tiên = giờ Setup) */
        openTime,
        leadName: s.leadName,
        memberNames: (s.memberNames ?? []).filter((n) => n !== s.leadName),
        status,
        isFirst,
        hasStart: Object.keys(start).length > 0,
        mine: this.inSchedule(s, user.id),
        canEdit,
        before,
        fill: fillSum,
        total,
        sold,
        after: status === 'future' ? {} : after,
        fills: mine.map((f) => ({
          id: f.id,
          productId: f.pid,
          qty: f.qty,
          by: f.by,
          at: f.at,
          canDelete: isAdmin(user) || (date === today && f.byId === user.id),
        })),
      };
    });

    const inBox: Num = {};
    for (const p of products) inBox[p.id] = Math.max(0, system[p.id] - (onTable[p.id] ?? 0));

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
      day: { prev, received: recM, system, soldNoShift },
      now: { onTable, inBox },
      shifts: blocks,
    };
  }

  /** ① Đầu ngày: số hàng mang tới điểm hôm nay (ghi đè tổng nhập trong ngày của từng món) */
  async saveReceived(warehouseId: number, dto: QtyLinesDto, user: AuthUser) {
    const date = dto.date && isAdmin(user) ? dto.date : vnToday();
    await assertWarehouseVisible(this.ds, user, warehouseId);
    const list = await this.schedules(warehouseId, date);
    if (!this.canEditDay(list, date, user)) throw new ForbiddenException('Chỉ ghi được hàng đầu ngày của hôm nay');
    await this.sheet.saveDay(warehouseId, date, { items: dto.items }, user);
    return this.get(warehouseId, date, user, true);
  }

  private async scheduleFor(scheduleId: number, user: AuthUser) {
    const [sc] = await this.ds.query(
      `SELECT sc.id, sc.warehouse_id AS "warehouseId", to_char(sc.date, 'YYYY-MM-DD') AS date, sc.kind, sc.lead_id AS "leadId",
              left(sc.start_time, 5) AS "startTime",
              EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $2) AS member
         FROM shift_schedules sc WHERE sc.id = $1 AND sc.published_at IS NOT NULL`,
      [scheduleId, user.id],
    );
    if (!sc || sc.kind !== 'SHIFT') throw new NotFoundException('Không tìm thấy ca');
    if (!isAdmin(user)) {
      // Ai cùng khu bán được thì ghi được hàng lên bàn (bán hộ khi người ca sau chưa tới)
      await assertWarehouseVisible(this.ds, user, sc.warehouseId);
      if (sc.date !== vnToday()) throw new ForbiddenException('Chỉ ghi được cho ca hôm nay');
    }
    return sc as { id: number; warehouseId: number; date: string; startTime: string };
  }

  /** ② Mang hàng lên bàn (bày đầu ca / fill thêm) – mỗi lần ghi là 1 dòng, web tự cộng */
  async addFills(scheduleId: number, dto: FillDto, user: AuthUser) {
    const sc = await this.scheduleFor(scheduleId, user);
    const state = await this.get(sc.warehouseId, sc.date, user, true);
    // Ghi được từ 15 phút trước giờ mở ca (ca đầu tiên mở từ giờ Setup)
    const openTime = state.shifts.find((b) => b.scheduleId === scheduleId)?.openTime ?? sc.startTime;
    if (sc.date === vnToday() && openTime > vnHm(new Date(Date.now() + 15 * 60_000)) && !isAdmin(user))
      throw new BadRequestException('Ca chưa tới giờ – 15 phút trước giờ ca mới ghi được');
    const want: Num = {};
    for (const l of dto.items) want[l.productId] = (want[l.productId] ?? 0) + l.quantity;
    for (const [pid, q] of Object.entries(want)) {
      const box = state.now.inBox[+pid] ?? 0;
      if (q > box) {
        const name = state.products.find((p) => p.id === +pid)?.name ?? `#${pid}`;
        throw new BadRequestException(`${name}: trong thùng chỉ còn ${box} – không mang lên ${q} được. Kiểm tra lại số, hoặc ghi thêm hàng mang tới ở "Đầu ngày".`);
      }
    }
    await this.ds.transaction(async (em) => {
      for (const [pid, q] of Object.entries(want))
        await em.query(`INSERT INTO table_fills (schedule_id, product_id, qty, created_by_id, kind) VALUES ($1, $2, $3, $4, 'FILL')`, [scheduleId, +pid, q, user.id]);
    });
    this.events.emit({ type: 'stock', warehouseIds: [sc.warehouseId] });
    return this.get(sc.warehouseId, sc.date, user, true);
  }

  /** ① Đầu ca của ca đầu tiên trong ngày: số bày ra bàn (ghi đè, sửa được) */
  async saveStart(scheduleId: number, dto: QtyLinesDto, user: AuthUser) {
    const sc = await this.scheduleFor(scheduleId, user);
    const state = await this.get(sc.warehouseId, sc.date, user, true);
    const block = state.shifts.find((b) => b.scheduleId === scheduleId);
    if (!block?.isFirst) throw new BadRequestException('Ca này nhận hàng của ca trước – chỉ ca đầu tiên trong ngày mới ghi số bày lên bàn. Mang thêm thì ghi ở “Fill thêm”.');
    for (const l of dto.items) {
      const total = state.day.system[l.productId] ?? 0;
      if (l.quantity > total) {
        const name = state.products.find((p) => p.id === l.productId)?.name ?? `#${l.productId}`;
        throw new BadRequestException(`${name}: cả điểm chỉ có ${total} – không bày ${l.quantity} được. Thiếu hàng thì ghi thêm ở “Đầu ngày”.`);
      }
    }
    await this.ds.transaction(async (em) => {
      for (const l of dto.items) {
        await em.query(`DELETE FROM table_fills WHERE schedule_id = $1 AND product_id = $2 AND kind = 'START'`, [scheduleId, l.productId]);
        if (l.quantity > 0)
          await em.query(`INSERT INTO table_fills (schedule_id, product_id, qty, created_by_id, kind) VALUES ($1, $2, $3, $4, 'START')`, [
            scheduleId,
            l.productId,
            l.quantity,
            user.id,
          ]);
      }
    });
    this.events.emit({ type: 'stock', warehouseIds: [sc.warehouseId] });
    return this.get(sc.warehouseId, sc.date, user, true);
  }

  /**
   * Trước khi bán: món nào bán nhiều hơn số đang trên bàn? (nhân sự quên ghi bày đầu ca / fill)
   * Trả về null nếu đủ, hoặc danh sách món thiếu + ca cần ghi.
   */
  async tableShortage(warehouseId: number, scheduleId: number | null, lines: { productId: number; quantity: number }[], user: AuthUser) {
    if (!scheduleId) return null;
    const state = await this.get(warehouseId, undefined, user, true);
    const block = state.shifts.find((b) => b.scheduleId === scheduleId);
    if (!block) return null;
    const want: Num = {};
    for (const l of lines) want[l.productId] = (want[l.productId] ?? 0) + l.quantity;
    const short = Object.entries(want)
      .map(([pid, q]) => ({
        productId: +pid,
        name: state.products.find((p) => p.id === +pid)?.name ?? `#${pid}`,
        onTable: Math.max(0, state.now.onTable[+pid] ?? 0),
        want: q,
        inBox: state.now.inBox[+pid] ?? 0,
      }))
      .filter((x) => x.want > x.onTable);
    if (!short.length) return null;
    return { scheduleId, label: block.label, isStart: block.isFirst && !block.hasStart, short };
  }

  /** Xoá một lần ghi nhầm (người ghi, trong hôm nay; admin lúc nào cũng được) */
  async deleteFill(id: number, user: AuthUser) {
    const [f] = await this.ds.query(
      `SELECT f.id, f.created_by_id AS "byId", sc.warehouse_id AS "warehouseId", to_char(sc.date, 'YYYY-MM-DD') AS date
         FROM table_fills f JOIN shift_schedules sc ON sc.id = f.schedule_id WHERE f.id = $1`,
      [id],
    );
    if (!f) throw new NotFoundException('Không tìm thấy lần ghi này');
    if (!isAdmin(user) && (f.byId !== user.id || f.date !== vnToday())) throw new ForbiddenException('Chỉ người ghi mới xoá được, và chỉ trong hôm nay');
    await this.ds.query(`DELETE FROM table_fills WHERE id = $1`, [id]);
    this.events.emit({ type: 'stock', warehouseIds: [f.warehouseId] });
    return this.get(f.warehouseId, f.date, user, true);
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

  @Put('shift/:scheduleId/start')
  start(@Param('scheduleId', ParseIntPipe) scheduleId: number, @Body() dto: QtyLinesDto, @CurrentUser() user: AuthUser) {
    return this.service.saveStart(scheduleId, dto, user);
  }

  @Post('shift/:scheduleId/fills')
  fills(@Param('scheduleId', ParseIntPipe) scheduleId: number, @Body() dto: FillDto, @CurrentUser() user: AuthUser) {
    return this.service.addFills(scheduleId, dto, user);
  }

  @Delete('fills/:id')
  deleteFill(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.deleteFill(id, user);
  }
}
