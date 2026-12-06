/**
 * CA TRỰC TỰ ĐỘNG THEO GIỜ – không mở ca / kết ca bằng tay.
 *
 *  - Đến giờ (từ 10 phút trước giờ ca), nhân sự có tên trong lịch bấm "Vào ca" → được bán.
 *    Người vào đầu tiên tự tạo ca (Shift) cho lịch đó; người sau được thêm vào ca.
 *  - Hết giờ ca vẫn được bán thêm GRACE_MIN phút (khách đông không bị kẹt), sau đó khoá.
 *  - Mỗi phút: ca nào đã quá giờ kết thúc + GRACE_MIN → tự kết thúc.
 *  - Ca hỗ trợ (dựng bàn / thu dọn) không bán hàng nên không có "Vào ca".
 */
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { isUniqueViolation, vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { ScheduleKind, Shift, ShiftMember, ShiftSchedule, ShiftScheduleMember, ShiftStatus } from '../../database/entities';

/** Được vào ca sớm bao nhiêu phút trước giờ bắt đầu */
export const EARLY_MIN = 10;
/** Hết giờ ca vẫn được bán thêm bao nhiêu phút */
export const GRACE_MIN = 15;

const at = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}:00+07:00`);
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

class CheckInDto {
  @Type(() => Number)
  @IsInt()
  scheduleId: number;
}

export interface DutyItem {
  scheduleId: number;
  label: string;
  date: string;
  startTime: string;
  endTime: string;
  warehouse: { id: number; code: string; name: string };
  isLead: boolean;
  leadName: string | null;
  memberNames: string[];
  shiftId: number | null;
  checkedIn: boolean;
  /** now trong [giờ ca − EARLY_MIN, giờ kết thúc + GRACE_MIN) */
  canCheckIn: boolean;
  /** đã vào ca và còn trong giờ được bán */
  selling: boolean;
  /** đã hết giờ ca nhưng còn trong GRACE_MIN phút bán nốt */
  inGrace: boolean;
  startsAt: string;
  endsAt: string;
  sellUntil: string;
}

@Injectable()
export class DutyService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Duty');
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: EventsService,
  ) {}

  onModuleInit() {
    // Tự kết thúc ca quá giờ – chạy mỗi phút (và 1 lần ngay khi khởi động)
    const tick = () => this.autoClose().catch((e) => this.log.error(e?.message ?? e));
    setTimeout(tick, 5_000);
    this.timer = setInterval(tick, 60_000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Kết thúc các ca theo lịch đã quá giờ kết thúc + GRACE_MIN */
  async autoClose() {
    const rows: { id: number; warehouse_id: number }[] = await this.ds.query(
      `UPDATE shifts s
          SET status = 'CLOSED',
              closed_at = ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(mins => $1),
              closing_note = COALESCE(s.closing_note, 'Tự kết thúc theo giờ ca')
         FROM shift_schedules sc
        WHERE sc.id = s.schedule_id
          AND s.status = 'OPEN'
          AND ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(mins => $1) <= now()
        RETURNING s.id, s.warehouse_id`,
      [GRACE_MIN],
    );
    const list = Array.isArray(rows[0]) ? (rows[0] as unknown as typeof rows) : rows;
    for (const r of list) this.events.emit({ type: 'shift', id: r.id, warehouseId: r.warehouse_id });
    if (list.length) {
      this.events.emit({ type: 'schedule' });
      this.log.log(`Tự kết thúc ${list.length} ca: ${list.map((r) => `#${r.id}`).join(', ')}`);
    }
    return list.length;
  }

  /** Ca của tôi hôm nay + trạng thái vào ca / được bán */
  async mine(user: AuthUser): Promise<DutyItem[]> {
    const today = vnToday();
    const rows: {
      id: number;
      label: string;
      date: string;
      start_time: string;
      end_time: string;
      wid: number;
      wcode: string;
      wname: string;
      lead_id: number | null;
      lead_name: string | null;
      members: string[] | null;
      shift_id: number | null;
      checked_in: boolean;
    }[] = await this.ds.query(
      `SELECT sc.id, sc.label, to_char(sc.date, 'YYYY-MM-DD') AS date, sc.start_time, sc.end_time,
              w.id AS wid, w.code AS wcode, w.name AS wname, sc.lead_id, lu.full_name AS lead_name,
              (SELECT array_agg(u.full_name ORDER BY u.full_name) FROM shift_schedule_members m JOIN users u ON u.id = m.user_id
                WHERE m.schedule_id = sc.id) AS members,
              s.id AS shift_id,
              EXISTS (SELECT 1 FROM shift_members sm WHERE sm.shift_id = s.id AND sm.user_id = $2) AS checked_in
         FROM shift_schedules sc
         JOIN warehouses w ON w.id = sc.warehouse_id
         LEFT JOIN users lu ON lu.id = sc.lead_id
         LEFT JOIN shifts s ON s.schedule_id = sc.id
        WHERE sc.date = $1 AND sc.kind = 'SHIFT' AND sc.published_at IS NOT NULL
          AND (sc.lead_id = $2 OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $2))
        ORDER BY sc.start_time`,
      [today, user.id],
    );
    const now = new Date();
    return rows.map((r) => {
      const startsAt = at(r.date, r.start_time);
      const endsAt = at(r.date, r.end_time);
      const sellUntil = addMin(endsAt, GRACE_MIN);
      const canCheckIn = now >= addMin(startsAt, -EARLY_MIN) && now < sellUntil;
      return {
        scheduleId: r.id,
        label: r.label,
        date: r.date,
        startTime: r.start_time.slice(0, 5),
        endTime: r.end_time.slice(0, 5),
        warehouse: { id: r.wid, code: r.wcode, name: r.wname },
        isLead: r.lead_id === user.id,
        leadName: r.lead_name,
        memberNames: r.members ?? [],
        shiftId: r.shift_id,
        checkedIn: r.checked_in,
        canCheckIn,
        selling: r.checked_in && now < sellUntil,
        inGrace: now >= endsAt && now < sellUntil,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        sellUntil: sellUntil.toISOString(),
      };
    });
  }

  /** "Vào ca": tạo ca cho lịch nếu chưa có (người vào đầu tiên), thêm mình vào ca */
  async checkIn(scheduleId: number, user: AuthUser) {
    const sc = await this.ds.getRepository(ShiftSchedule).findOneBy({ id: scheduleId });
    if (!sc || !sc.publishedAt) throw new BadRequestException('Không tìm thấy ca trong lịch');
    if (sc.kind === ScheduleKind.SUPPORT) throw new BadRequestException(`${sc.label} là ca hỗ trợ, không bán hàng`);
    if (sc.date !== vnToday()) throw new BadRequestException('Chỉ vào được ca của hôm nay');
    const members = await this.ds.getRepository(ShiftScheduleMember).find({ where: { scheduleId }, select: ['userId'] });
    const inSchedule = sc.leadId === user.id || members.some((m) => m.userId === user.id);
    if (!inSchedule && !isAdmin(user)) throw new ForbiddenException('Bạn không có tên trong ca này');

    const now = new Date();
    const startsAt = at(sc.date, sc.startTime);
    const sellUntil = addMin(at(sc.date, sc.endTime), GRACE_MIN);
    if (now < addMin(startsAt, -EARLY_MIN)) {
      throw new BadRequestException(`Chưa tới giờ – vào ca được từ ${addMin(startsAt, -EARLY_MIN).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })}`);
    }
    if (now >= sellUntil) throw new BadRequestException(`${sc.label} đã kết thúc`);

    const repo = this.ds.getRepository(Shift);
    let shift = await repo.findOneBy({ scheduleId });
    if (!shift) {
      try {
        shift = await repo.save(
          repo.create({ warehouseId: sc.warehouseId, leadId: sc.leadId ?? user.id, scheduleId, openingCash: 0, openingNote: 'Tự mở khi vào ca' }),
        );
      } catch (e) {
        // 2 người bấm cùng lúc → người kia đã tạo
        if (!isUniqueViolation(e)) throw e;
        shift = await repo.findOneByOrFail({ scheduleId });
      }
    }
    if (shift.status !== ShiftStatus.OPEN) throw new BadRequestException(`${sc.label} đã kết thúc`);
    await this.ds.createQueryBuilder().insert().into(ShiftMember).values({ shiftId: shift.id, userId: user.id }).orIgnore().execute();
    this.events.emit({ type: 'shift', id: shift.id, warehouseId: shift.warehouseId });
    this.events.emit({ type: 'schedule' });
    return { shiftId: shift.id, warehouseId: shift.warehouseId, sellUntil: sellUntil.toISOString() };
  }

  /**
   * Kiểm hàng tại điểm bán theo ca: đầu ca có bao nhiêu → bán bao nhiêu → nhập/chuyển thêm → còn lại.
   * Tính ngược từ tồn hiện tại và sổ kho, nên không cần ai đếm tay.
   * Ca được chọn: ca hôm nay gần nhất ở điểm này mà mình có tên (admin: ca hôm nay gần nhất);
   * chưa có ca nào → tính từ 0h hôm nay.
   */
  async stockCheck(warehouseId: number, user: AuthUser) {
    const today = vnToday();
    const [shift]: StockShift[] = await this.ds.query(
      `SELECT s.id, s.status, s.opened_at AS "openedAt", s.closed_at AS "closedAt",
              sc.label, sc.start_time AS "startTime", sc.end_time AS "endTime"
         FROM shifts s LEFT JOIN shift_schedules sc ON sc.id = s.schedule_id
        WHERE s.warehouse_id = $1
          AND (s.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $2::date
          AND ($3::boolean OR s.lead_id = $4 OR EXISTS (SELECT 1 FROM shift_members m WHERE m.shift_id = s.id AND m.user_id = $4))
        ORDER BY (s.status = 'OPEN') DESC, s.opened_at DESC
        LIMIT 1`,
      [warehouseId, today, isAdmin(user), user.id],
    );
    const since = shift ? new Date(shift.openedAt) : new Date(`${today}T00:00:00+07:00`);
    const until = shift?.closedAt ? new Date(shift.closedAt) : null;
    const rows: StockRow[] = await this.ds.query(
      `SELECT p.id AS "productId", p.name, p.unit, st.quantity AS cur,
              COALESCE(SUM(m.quantity) FILTER (WHERE m.created_at >= $2), 0)::int AS "afterSince",
              COALESCE(SUM(m.quantity) FILTER (WHERE $3::timestamptz IS NOT NULL AND m.created_at >= $3), 0)::int AS "afterUntil",
              COALESCE(SUM(m.quantity) FILTER (WHERE m.created_at >= $2 AND ($3::timestamptz IS NULL OR m.created_at < $3)
                                                 AND m.type IN ('SALE', 'SALE_CANCEL')), 0)::int AS "saleNet"
         FROM stocks st
         JOIN products p ON p.id = st.product_id
         LEFT JOIN stock_movements m ON m.warehouse_id = st.warehouse_id AND m.product_id = st.product_id AND m.created_at >= $2
        WHERE st.warehouse_id = $1
        GROUP BY p.id, p.name, p.unit, st.quantity
        ORDER BY p.name`,
      [warehouseId, since, until],
    );
    const items = rows
      .map((r) => {
        const start = r.cur - r.afterSince;
        const end = r.cur - r.afterUntil;
        const sold = -r.saleNet;
        return { productId: r.productId, name: r.name, unit: r.unit, start, sold, other: end - start + sold, end };
      })
      .filter((r) => r.start || r.end || r.sold || r.other);
    return { shift: shift ?? null, since: since.toISOString(), until: until?.toISOString() ?? null, items };
  }
}

interface StockShift {
  id: number;
  status: ShiftStatus;
  openedAt: string;
  closedAt: string | null;
  label: string | null;
  startTime: string | null;
  endTime: string | null;
}
interface StockRow {
  productId: number;
  name: string;
  unit: string;
  cur: number;
  afterSince: number;
  afterUntil: number;
  saleNet: number;
}

@Controller('duty')
export class DutyController {
  constructor(private readonly service: DutyService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.mine(user);
  }

  /** Kiểm hàng theo ca tại một điểm bán: đầu ca / đã bán / nhập-chuyển / còn lại */
  @Get('stock')
  stock(@Query('warehouseId', ParseIntPipe) warehouseId: number, @CurrentUser() user: AuthUser) {
    return this.service.stockCheck(warehouseId, user);
  }

  @Post('check-in')
  checkIn(@Body() dto: CheckInDto, @CurrentUser() user: AuthUser) {
    return this.service.checkIn(dto.scheduleId, user);
  }
}
