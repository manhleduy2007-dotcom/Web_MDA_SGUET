/**
 * CA TRỰC TỰ ĐỘNG THEO GIỜ – không mở ca / kết ca bằng tay.
 *
 *  - Đến giờ (từ 10 phút trước giờ ca; ca đầu tiên trong ngày: từ giờ Setup), nhân sự có tên trong lịch bấm "Vào ca".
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
  Post,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { isUniqueViolation, vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { ScheduleKind, Shift, ShiftMember, ShiftSchedule, ShiftScheduleMember, ShiftStatus } from '../../database/entities';
import { FIRST_SHIFT_START_SQL, firstShiftOpen, SETUP_START_SQL } from './shift-window';

/** Được vào ca sớm bao nhiêu phút trước giờ bắt đầu */
export const EARLY_MIN = 10;
/** Hết giờ ca vẫn được bán thêm bao nhiêu phút */
export const GRACE_MIN = 15;

const at = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}:00+07:00`);
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

/** Lúc bắt đầu được vào ca: 10 phút trước giờ ca; ca đầu tiên trong ngày thì từ giờ Setup nếu sớm hơn */
const checkInFrom = (date: string, start: string, firstStart: string | null, setupStart: string | null) => {
  const early = addMin(at(date, start), -EARLY_MIN);
  if (!firstStart || start.slice(0, 5) !== firstStart) return early;
  const open = at(date, firstShiftOpen(firstStart, setupStart));
  return open < early ? open : early;
};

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
  /** Ca đã ghi hàng mang lên bàn ở trang Kiểm hàng chưa */
  hasFill: boolean;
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
    // Serverless (Vercel) không có tiến trình chạy nền → việc này do Supabase Cron làm (xem DEPLOY_VERCEL_SUPABASE.md)
    if (process.env.VERCEL || process.env.DISABLE_INTERNAL_CRON === 'true') return;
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
    // Hàm SQL tạo ở migration AutoCloseFn – Supabase Cron cũng gọi đúng hàm này
    const rows: { id: number; warehouse_id: number }[] = await this.ds.query(
      `SELECT id, warehouse_id FROM auto_close_shifts($1)`,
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
      has_fill: boolean;
      first_start: string | null;
      setup_start: string | null;
    }[] = await this.ds.query(
      `SELECT sc.id, sc.label, to_char(sc.date, 'YYYY-MM-DD') AS date, sc.start_time, sc.end_time,
              w.id AS wid, w.code AS wcode, w.name AS wname, sc.lead_id, lu.full_name AS lead_name,
              (SELECT array_agg(u.full_name ORDER BY u.full_name) FROM shift_schedule_members m JOIN users u ON u.id = m.user_id
                WHERE m.schedule_id = sc.id) AS members,
              s.id AS shift_id,
              EXISTS (SELECT 1 FROM shift_members sm WHERE sm.shift_id = s.id AND sm.user_id = $2) AS checked_in,
              EXISTS (SELECT 1 FROM table_fills t WHERE t.schedule_id = sc.id) AS has_fill,
              ${FIRST_SHIFT_START_SQL} AS first_start,
              ${SETUP_START_SQL} AS setup_start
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
      const canCheckIn = now >= checkInFrom(r.date, r.start_time, r.first_start, r.setup_start) && now < sellUntil;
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
        hasFill: r.has_fill,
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
    const [win]: { first_start: string | null; setup_start: string | null }[] = await this.ds.query(
      `SELECT ${FIRST_SHIFT_START_SQL} AS first_start, ${SETUP_START_SQL} AS setup_start FROM shift_schedules sc WHERE sc.id = $1`,
      [scheduleId],
    );
    const from = checkInFrom(sc.date, sc.startTime, win?.first_start ?? null, win?.setup_start ?? null);
    const sellUntil = addMin(at(sc.date, sc.endTime), GRACE_MIN);
    if (now < from) {
      throw new BadRequestException(`Chưa tới giờ – vào ca được từ ${from.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })}`);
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
}

@Controller('duty')
export class DutyController {
  constructor(private readonly service: DutyService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.mine(user);
  }

  @Post('check-in')
  checkIn(@Body() dto: CheckInDto, @CurrentUser() user: AuthUser) {
    return this.service.checkIn(dto.scheduleId, user);
  }
}
