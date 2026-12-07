import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { DataSource, EntityManager, In } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser } from '../../common/auth';
import { visibleWarehouseIds } from '../../common/zones';
import { vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { NotificationsService } from '../../common/notifications';
import { SLOTS, slotByStart } from './slots';
import { ScheduleKind, ShiftSchedule, ShiftScheduleMember, User, Warehouse } from '../../database/entities';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Khung ca bán mặc định theo sheet chia bàn (Ca 1 – Ca 5) */
export const DEFAULT_SLOTS = SLOTS.filter((s) => s.kind === ScheduleKind.SHIFT);

class CreateScheduleDto {
  @IsDateString({}, { message: 'Ngày không hợp lệ' })
  date: string;

  @Type(() => Number)
  @IsInt()
  warehouseId: number;

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  label: string;

  @Matches(TIME, { message: 'Giờ bắt đầu dạng HH:mm' })
  startTime: string;

  @Matches(TIME, { message: 'Giờ kết thúc dạng HH:mm' })
  endTime: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  leadId?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  memberIds?: number[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  @IsOptional()
  @IsEnum(ScheduleKind)
  kind?: ScheduleKind;
}
class UpdateScheduleDto extends PartialType(CreateScheduleDto) {}

class DefaultSlotsDto {
  @IsDateString()
  date: string;

  @Type(() => Number)
  @IsInt()
  warehouseId: number;
}

class ScheduleQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;
}

export interface ScheduleView {
  id: number;
  date: string;
  warehouseId: number;
  warehouseName: string;
  label: string;
  startTime: string;
  endTime: string;
  note: string | null;
  lead: { id: number; fullName: string } | null;
  members: { id: number; fullName: string }[];
  slot: string | null;
  kind: ScheduleKind;
  /** false = bản nháp, nhân sự chưa thấy */
  published: boolean;
  roundId: number | null;
  /** Ca thực tế đã mở theo lịch này */
  shift: { id: number; status: 'OPEN' | 'CLOSED'; openedAt: string; closedAt: string | null; leadName: string } | null;
}

@Injectable()
export class SchedulesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: EventsService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Lịch trực trong khoảng ngày, kèm thành viên và trạng thái ca thực tế.
   * Mặc định chỉ trả lịch đã công bố; bảng xếp ca của admin mới lấy cả bản nháp.
   */
  async list(
    from: string,
    to: string,
    warehouseId?: number,
    userId?: number,
    opts: { includeDrafts?: boolean; roundId?: number } = {},
  ): Promise<ScheduleView[]> {
    const rows: (Omit<ScheduleView, 'lead' | 'members' | 'shift'> & Record<string, unknown>)[] = await this.ds.query(
      `SELECT sc.id, to_char(sc.date, 'YYYY-MM-DD') AS date, sc.warehouse_id AS "warehouseId", w.name AS "warehouseName",
              sc.label, sc.start_time AS "startTime", sc.end_time AS "endTime", sc.note,
              sc.slot, sc.kind, sc.published_at IS NOT NULL AS published, sc.round_id AS "roundId",
              sc.lead_id AS "leadId", lu.full_name AS "leadName",
              s.id AS "shiftId", s.status::text AS "shiftStatus", s.opened_at AS "openedAt", s.closed_at AS "closedAt",
              su.full_name AS "shiftLeadName"
       FROM shift_schedules sc
       JOIN warehouses w ON w.id = sc.warehouse_id
       LEFT JOIN users lu ON lu.id = sc.lead_id
       LEFT JOIN shifts s ON s.schedule_id = sc.id
       LEFT JOIN users su ON su.id = s.lead_id
       WHERE sc.date BETWEEN $1 AND $2
         AND ($3::int IS NULL OR sc.warehouse_id = $3)
         AND ($4::int IS NULL OR sc.lead_id = $4
              OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $4))
         AND ($5::boolean OR sc.published_at IS NOT NULL)
         AND ($6::int IS NULL OR sc.round_id = $6)
       ORDER BY sc.date, sc.start_time, w.name`,
      [from, to, warehouseId ?? null, userId ?? null, !!opts.includeDrafts, opts.roundId ?? null],
    );
    if (!rows.length) return [];
    const members: { scheduleId: number; id: number; fullName: string }[] = await this.ds.query(
      `SELECT m.schedule_id AS "scheduleId", u.id, u.full_name AS "fullName"
       FROM shift_schedule_members m JOIN users u ON u.id = m.user_id
       WHERE m.schedule_id = ANY($1) ORDER BY u.full_name`,
      [rows.map((r) => r.id)],
    );
    return rows.map((r) => ({
      id: r.id,
      date: r.date,
      warehouseId: r.warehouseId,
      warehouseName: r.warehouseName,
      label: r.label,
      startTime: r.startTime,
      endTime: r.endTime,
      note: r.note,
      slot: (r.slot as string | null) ?? null,
      kind: r.kind as ScheduleKind,
      published: r.published as boolean,
      roundId: (r.roundId as number | null) ?? null,
      lead: r.leadId ? { id: r.leadId as number, fullName: r.leadName as string } : null,
      members: members.filter((m) => m.scheduleId === r.id).map(({ id, fullName }) => ({ id, fullName })),
      shift: r.shiftId
        ? {
            id: r.shiftId as number,
            status: r.shiftStatus as 'OPEN' | 'CLOSED',
            openedAt: r.openedAt as string,
            closedAt: r.closedAt as string | null,
            leadName: r.shiftLeadName as string,
          }
        : null,
    }));
  }

  /** Lịch trực của tôi từ hôm nay trở đi (dùng cho thông báo) */
  mine(user: AuthUser) {
    const today = vnToday();
    const until = vnToday(new Date(Date.now() + 14 * 86_400_000));
    return this.list(today, until, undefined, user.id);
  }

  async create(dto: CreateScheduleDto, user: AuthUser) {
    this.assertTimes(dto.startTime, dto.endTime);
    const id = await this.ds.transaction(async (em) => {
      await this.assertWarehouse(em, dto.warehouseId);
      const slot = slotByStart(dto.startTime);
      const saved = await em.save(
        em.create(ShiftSchedule, {
          date: dto.date.slice(0, 10),
          warehouseId: dto.warehouseId,
          label: dto.label.trim(),
          startTime: dto.startTime,
          endTime: dto.endTime,
          slot: slot?.key ?? null,
          kind: dto.kind ?? slot?.kind ?? ScheduleKind.SHIFT,
          publishedAt: new Date(),
          leadId: dto.leadId ?? null,
          note: dto.note?.trim() || null,
          createdById: user.id,
        }),
      );
      const diff = await this.setMembers(em, saved, dto.leadId ?? null, dto.memberIds ?? []);
      await this.notifyAssignment(em, saved, diff);
      return saved.id;
    });
    this.notifications.flush(this.pendingFlush.splice(0));
    this.notify();
    return this.one(id);
  }

  /** Tạo nhanh 5 ca mặc định cho 1 ngày tại 1 điểm (bỏ qua ca đã có) */
  async createDefaults(dto: DefaultSlotsDto, user: AuthUser) {
    await this.assertWarehouse(this.ds.manager, dto.warehouseId);
    const date = dto.date.slice(0, 10);
    const res = await this.ds
      .createQueryBuilder()
      .insert()
      .into(ShiftSchedule)
      .values(
        DEFAULT_SLOTS.map((s) => ({
          label: s.label,
          startTime: s.startTime,
          endTime: s.endTime,
          slot: s.key,
          kind: s.kind,
          publishedAt: new Date(),
          date,
          warehouseId: dto.warehouseId,
          createdById: user.id,
        })),
      )
      .orIgnore()
      .execute();
    this.notify();
    return { created: res.raw.length };
  }

  async update(id: number, dto: UpdateScheduleDto) {
    await this.ds.transaction(async (em) => {
      const sc = await em.findOne(ShiftSchedule, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!sc) throw new NotFoundException('Không tìm thấy ca trong lịch');
      const opened = await em.query(`SELECT 1 FROM shifts WHERE schedule_id = $1`, [id]);
      if (opened.length && (dto.date || dto.warehouseId)) {
        throw new BadRequestException('Ca đã được nhận, không đổi được ngày / điểm bán');
      }
      if (dto.warehouseId) await this.assertWarehouse(em, dto.warehouseId);
      const next = {
        date: dto.date?.slice(0, 10) ?? sc.date,
        warehouseId: dto.warehouseId ?? sc.warehouseId,
        label: dto.label?.trim() ?? sc.label,
        startTime: dto.startTime ?? sc.startTime,
        endTime: dto.endTime ?? sc.endTime,
        leadId: dto.leadId === undefined ? sc.leadId : dto.leadId,
        note: dto.note === undefined ? sc.note : dto.note.trim() || null,
      };
      this.assertTimes(next.startTime, next.endTime);
      const slot = slotByStart(next.startTime);
      await em.update(ShiftSchedule, id, { ...next, slot: slot?.key ?? null, ...(dto.kind ? { kind: dto.kind } : {}) });
      const updated = { ...sc, ...next };
      if (dto.memberIds !== undefined || dto.leadId !== undefined || dto.date || dto.startTime || dto.endTime) {
        const current = await em.find(ShiftScheduleMember, { where: { scheduleId: id } });
        const diff = await this.setMembers(em, updated, next.leadId, dto.memberIds ?? current.map((m) => m.userId), sc.leadId);
        if (sc.publishedAt) await this.notifyAssignment(em, updated, diff);
      }
    });
    this.notifications.flush(this.pendingFlush.splice(0));
    this.notify();
    return this.one(id);
  }

  async remove(id: number) {
    const opened = await this.ds.query(`SELECT 1 FROM shifts WHERE schedule_id = $1`, [id]);
    if (opened.length) throw new BadRequestException('Ca đã được nhận, không xoá được');
    const res = await this.ds.getRepository(ShiftSchedule).delete(id);
    if (!res.affected) throw new NotFoundException('Không tìm thấy ca trong lịch');
    this.notify();
    return { success: true };
  }

  async one(id: number) {
    const sc = await this.ds.getRepository(ShiftSchedule).findOneBy({ id });
    if (!sc) throw new NotFoundException('Không tìm thấy ca trong lịch');
    const [view] = (await this.list(sc.date, sc.date, sc.warehouseId, undefined, { includeDrafts: true })).filter((v) => v.id === id);
    return view;
  }

  // ---------------- helpers ----------------

  private notify() {
    this.events.emit({ type: 'schedule' });
  }

  private assertTimes(start: string, end: string) {
    if (end <= start) throw new BadRequestException('Giờ kết thúc phải sau giờ bắt đầu');
  }

  private async assertWarehouse(em: EntityManager, id: number) {
    const wh = await em.findOneBy(Warehouse, { id });
    if (!wh || !wh.isActive) throw new BadRequestException('Điểm bán không tồn tại hoặc đã ngừng');
    if (!wh.isSalesPoint) throw new BadRequestException(`"${wh.name}" không phải điểm bán`);
  }

  /** Người nhận thông báo đang chờ đẩy real-time sau khi transaction commit */
  private readonly pendingFlush: number[] = [];

  /**
   * Thành viên = danh sách chọn, không tính trưởng ca (trưởng ca lưu riêng).
   * Chặn xếp 1 người vào 2 ca trùng giờ trong cùng ngày. Trả về ai được thêm / bị bỏ.
   */
  async setMembers(
    em: EntityManager,
    sc: Pick<ShiftSchedule, 'id' | 'date' | 'startTime' | 'endTime'>,
    leadId: number | null,
    memberIds: number[],
    prevLeadId: number | null = null,
  ) {
    const ids = [...new Set(memberIds)].filter((id) => id !== leadId);
    const all = [...ids, ...(leadId ? [leadId] : [])];
    if (all.length) {
      const found = await em.count(User, { where: { id: In(all), isActive: true } });
      if (found !== all.length) throw new BadRequestException('Có thành viên không tồn tại hoặc đã bị khoá');
      const clash: { name: string; label: string; code: string }[] = await em.query(
        `SELECT u.full_name AS name, o.label, w.code
         FROM shift_schedules o
         JOIN warehouses w ON w.id = o.warehouse_id
         JOIN LATERAL (SELECT o.lead_id AS uid UNION SELECT m.user_id FROM shift_schedule_members m WHERE m.schedule_id = o.id) x ON x.uid IS NOT NULL
         JOIN users u ON u.id = x.uid
         WHERE o.id <> $1 AND o.date = $2 AND o.start_time < $4 AND $3 < o.end_time AND x.uid = ANY($5)
         LIMIT 3`,
        [sc.id ?? 0, sc.date, sc.startTime, sc.endTime, all],
      );
      if (clash.length) {
        throw new BadRequestException(
          `Trùng giờ: ${clash.map((c) => `${c.name} đã có ${c.label} ở ${c.code}`).join('; ')}`,
        );
      }
    }
    const before = await em.find(ShiftScheduleMember, { where: { scheduleId: sc.id } });
    const prev = new Set([...before.map((m) => m.userId), ...(prevLeadId ? [prevLeadId] : [])]);
    const next = new Set(all);
    await em.delete(ShiftScheduleMember, { scheduleId: sc.id });
    if (ids.length) await em.insert(ShiftScheduleMember, ids.map((userId) => ({ scheduleId: sc.id, userId })));
    return {
      added: [...next].filter((u) => !prev.has(u)),
      removed: [...prev].filter((u) => !next.has(u)),
      leadChanged: leadId !== prevLeadId ? leadId : null,
    };
  }

  /** Báo cho người được thêm / bị bỏ khỏi 1 ca đã công bố */
  private async notifyAssignment(
    em: EntityManager,
    sc: Pick<ShiftSchedule, 'id' | 'date' | 'label' | 'startTime' | 'endTime' | 'warehouseId'>,
    diff: { added: number[]; removed: number[]; leadChanged: number | null },
  ) {
    if (!diff.added.length && !diff.removed.length && !diff.leadChanged) return;
    const wh = await em.findOneBy(Warehouse, { id: sc.warehouseId });
    const when = `${sc.label} (${sc.startTime}–${sc.endTime}) ngày ${sc.date.split('-').reverse().slice(0, 2).join('/')} · ${wh?.name ?? ''}`;
    await this.notifications.send(diff.added, { type: 'schedule', title: 'Bạn được xếp thêm 1 ca trực', body: when, link: '/my-shifts' }, em);
    await this.notifications.send(diff.removed, { type: 'schedule', title: 'Bạn đã được rút khỏi 1 ca trực', body: when, link: '/my-shifts' }, em);
    if (diff.leadChanged && !diff.added.includes(diff.leadChanged)) {
      await this.notifications.send([diff.leadChanged], { type: 'schedule', title: 'Bạn là trưởng ca', body: when, link: '/my-shifts' }, em);
    }
    this.pendingFlush.push(...diff.added, ...diff.removed, ...(diff.leadChanged ? [diff.leadChanged] : []));
  }
}

class OverviewQueryDto {
  @IsOptional()
  @IsDateString()
  date?: string;
}

export interface LocationOverview {
  warehouseId: number;
  code: string;
  name: string;
  address: string | null;
  openShift: {
    id: number;
    openedAt: string;
    leadName: string;
    scheduleLabel: string | null;
    members: { id: number; fullName: string }[];
  } | null;
  schedules: ScheduleView[];
  stats: {
    orders: number;
    revenue: number;
    cash: number;
    transfer: number;
    pendingOrders: number;
    bills: number;
    transferMissingBills: number;
    donations: number;
  };
}

/**
 * Tổng quan theo từng điểm bán trong 1 ngày: ai đang trực, lịch ca trong ngày, số liệu bán hàng.
 * Dùng cho các block địa điểm ở trang Ca trực / Đơn hàng / Bill chuyển khoản.
 */
@Injectable()
export class LocationsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly schedules: SchedulesService,
  ) {}

  async overview(date: string): Promise<LocationOverview[]> {
    const from = `${date}T00:00:00+07:00`;
    const to = new Date(new Date(from).getTime() + 86_400_000).toISOString();
    const [warehouses, open, members, stats, schedules] = await Promise.all([
      this.ds.query(
        `SELECT id AS "warehouseId", code, name, address FROM warehouses WHERE is_active AND is_sales_point ORDER BY name`,
      ),
      this.ds.query(
        `SELECT s.id, s.warehouse_id AS "warehouseId", s.opened_at AS "openedAt", u.full_name AS "leadName", sc.label AS "scheduleLabel"
         FROM shifts s JOIN users u ON u.id = s.lead_id LEFT JOIN shift_schedules sc ON sc.id = s.schedule_id
         WHERE s.status = 'OPEN'`,
      ),
      this.ds.query(
        `SELECT m.shift_id AS "shiftId", u.id, u.full_name AS "fullName"
         FROM shift_members m JOIN users u ON u.id = m.user_id JOIN shifts s ON s.id = m.shift_id
         WHERE s.status = 'OPEN' ORDER BY u.full_name`,
      ),
      this.ds.query(
        `SELECT o.warehouse_id AS "warehouseId",
                COUNT(*) FILTER (WHERE o.status = 'PAID')::int AS orders,
                COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID'), 0)::int AS revenue,
                COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'CASH'), 0)::int AS cash,
                COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'), 0)::int AS transfer,
                COUNT(*) FILTER (WHERE o.status = 'PENDING_PAYMENT')::int AS "pendingOrders",
                COUNT(b.id)::int AS bills,
                COUNT(*) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER' AND b.id IS NULL)::int AS "transferMissingBills"
         FROM orders o LEFT JOIN payment_bills b ON b.order_id = o.id
         WHERE o.created_at >= $1 AND o.created_at < $2
         GROUP BY o.warehouse_id`,
        [from, to],
      ),
      this.schedules.list(date, date),
    ]);
    const donations: { warehouseId: number; amount: number }[] = await this.ds.query(
      `SELECT COALESCE(d.warehouse_id, s.warehouse_id) AS "warehouseId", COALESCE(SUM(d.amount), 0)::int AS amount
       FROM donations d LEFT JOIN shifts s ON s.id = d.shift_id
       WHERE d.status = 'CONFIRMED' AND d.created_at >= $1 AND d.created_at < $2
       GROUP BY 1`,
      [from, to],
    );
    const empty = { orders: 0, revenue: 0, cash: 0, transfer: 0, pendingOrders: 0, bills: 0, transferMissingBills: 0 };
    return warehouses.map((w: { warehouseId: number; code: string; name: string; address: string | null }) => {
      const o = open.find((x: { warehouseId: number }) => x.warehouseId === w.warehouseId);
      const st = stats.find((x: { warehouseId: number }) => x.warehouseId === w.warehouseId);
      return {
        ...w,
        openShift: o
          ? {
              id: o.id,
              openedAt: o.openedAt,
              leadName: o.leadName,
              scheduleLabel: o.scheduleLabel,
              members: members.filter((m: { shiftId: number }) => m.shiftId === o.id).map(({ id, fullName }: { id: number; fullName: string }) => ({ id, fullName })),
            }
          : null,
        schedules: schedules.filter((sc) => sc.warehouseId === w.warehouseId),
        stats: {
          ...empty,
          ...(st ? { ...st, warehouseId: undefined } : {}),
          donations: donations.find((d) => d.warehouseId === w.warehouseId)?.amount ?? 0,
        },
      };
    });
  }
}

@Controller('locations')
export class LocationsController {
  constructor(
    private readonly service: LocationsService,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  @Get('overview')
  async overview(@Query() q: OverviewQueryDto, @CurrentUser() user: AuthUser) {
    const rows = await this.service.overview(q.date?.slice(0, 10) ?? vnToday());
    const ids = await visibleWarehouseIds(this.ds, user);
    return ids ? rows.filter((r) => ids.includes(r.warehouseId)) : rows;
  }
}

@Controller('schedules')
export class SchedulesController {
  constructor(
    private readonly service: SchedulesService,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  /** Mặc định: hôm nay */
  @Get()
  async list(@Query() q: ScheduleQueryDto, @CurrentUser() user: AuthUser) {
    const today = vnToday();
    const rows = await this.service.list(q.from?.slice(0, 10) ?? today, q.to?.slice(0, 10) ?? q.from?.slice(0, 10) ?? today, q.warehouseId);
    // Nhân sự chỉ thấy lịch của cơ sở mình
    const ids = await visibleWarehouseIds(this.ds, user);
    return ids ? rows.filter((r) => ids.includes(r.warehouseId)) : rows;
  }

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.mine(user);
  }

  @AdminOnly()
  @Post()
  create(@Body() dto: CreateScheduleDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @AdminOnly()
  @Post('defaults')
  createDefaults(@Body() dto: DefaultSlotsDto, @CurrentUser() user: AuthUser) {
    return this.service.createDefaults(dto, user);
  }

  @AdminOnly()
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateScheduleDto) {
    return this.service.update(id, dto);
  }

  @AdminOnly()
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}

@Module({
  controllers: [SchedulesController, LocationsController],
  providers: [SchedulesService, LocationsService],
  exports: [SchedulesService],
})
export class SchedulesModule {}
