import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from '../../common/auth';
import { vnToday } from '../../common/codes';
import { EventsService } from '../../common/events';
import { NotificationsService } from '../../common/notifications';
import {
  AvailabilityEntry,
  AvailabilityRound,
  AvailabilitySubmission,
  RoundStatus,
  ShiftSchedule,
  ShiftScheduleMember,
  ShiftSwapRequest,
  SwapStatus,
  User,
  Warehouse,
  Zone,
} from '../../database/entities';
import { SchedulesService, ScheduleView } from '../schedules/schedules.module';
import { SLOT_KEYS, SLOTS } from '../schedules/slots';
import type { CreateRoundDto, CreateSwapDto, SaveAvailabilityDto, UpdateRoundDto } from './roster.dto';

/** Postgres trả date[] có thể là Date, chuỗi hoặc "{a,b}" tuỳ driver → luôn về YYYY-MM-DD */
const isoDate = (v: unknown): string =>
  v instanceof Date
    ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(v)
    : String(v).slice(0, 10);
export const roundDates = (r: { dates: unknown }): string[] => {
  const raw = r.dates;
  const arr = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.replace(/[{}]/g, '').split(',').filter(Boolean) : [];
  return [...new Set(arr.map(isoDate))].sort();
};

const ddmm = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
/** Thời điểm bắt đầu ca (giờ Việt Nam) */
const startsAt = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

export interface RoundView {
  id: number;
  title: string;
  dates: string[];
  deadline: string;
  zone: Zone | null;
  status: RoundStatus;
  publishedAt: string | null;
  /** Hết hạn báo lịch rảnh (đóng tay hoặc quá hạn) */
  locked: boolean;
  mySubmittedAt?: string | null;
  myCount?: number;
  submitted?: number;
  eligible?: number;
}

@Injectable()
export class RosterService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly schedules: SchedulesService,
    private readonly notifications: NotificationsService,
    private readonly events: EventsService,
  ) {}

  // ======================= Đợt báo lịch rảnh =======================

  private isLocked(r: AvailabilityRound) {
    return r.status !== RoundStatus.OPEN || new Date(r.deadline).getTime() <= Date.now();
  }

  private view(r: AvailabilityRound): RoundView {
    return {
      id: r.id,
      title: r.title,
      dates: roundDates(r),
      deadline: new Date(r.deadline).toISOString(),
      zone: r.zone,
      status: r.status,
      publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      locked: this.isLocked(r),
    };
  }

  /** Người dùng có thuộc phạm vi đợt / kho này không (zone null = mọi nơi) */
  private zoneMatch(userZone: Zone | null, zone: Zone | string | null) {
    return !zone || !userZone || userZone === zone;
  }

  /** Nhân sự có nghĩa vụ báo lịch của 1 đợt */
  private eligibleUsersSql(zoneParam: string) {
    return `SELECT u.id FROM users u WHERE u.is_active AND u.role = 'MEMBER'
            AND (${zoneParam}::varchar IS NULL OR u.zone IS NULL OR u.zone = ${zoneParam})`;
  }

  async listRounds(user: AuthUser) {
    const me = await this.ds.getRepository(User).findOneByOrFail({ id: user.id });
    const rounds = await this.ds.getRepository(AvailabilityRound).find({ order: { createdAt: 'DESC' }, take: 30 });
    const visible = isAdmin(user) ? rounds : rounds.filter((r) => this.zoneMatch(me.zone, r.zone));
    if (!visible.length) return [];
    const ids = visible.map((r) => r.id);
    const [mine, counts, subs] = await Promise.all([
      this.ds.query(
        `SELECT s.round_id AS "roundId", s.submitted_at AS "submittedAt",
                (SELECT COUNT(*)::int FROM availability_entries e WHERE e.round_id = s.round_id AND e.user_id = s.user_id) AS n
         FROM availability_submissions s WHERE s.user_id = $1 AND s.round_id = ANY($2)`,
        [user.id, ids],
      ),
      isAdmin(user)
        ? this.ds.query(
            `SELECT r.id, (SELECT COUNT(*)::int FROM (${this.eligibleUsersSql('r.zone')}) e) AS eligible
             FROM availability_rounds r WHERE r.id = ANY($1)`,
            [ids],
          )
        : [],
      isAdmin(user)
        ? this.ds.query(
            `SELECT round_id AS "roundId", COUNT(*)::int AS n FROM availability_submissions WHERE round_id = ANY($1) GROUP BY round_id`,
            [ids],
          )
        : [],
    ]);
    return visible.map((r) => {
      const m = mine.find((x: { roundId: number }) => x.roundId === r.id);
      return {
        ...this.view(r),
        mySubmittedAt: m?.submittedAt ?? null,
        myCount: m?.n ?? 0,
        ...(isAdmin(user)
          ? {
              eligible: counts.find((x: { id: number }) => x.id === r.id)?.eligible ?? 0,
              submitted: subs.find((x: { roundId: number }) => x.roundId === r.id)?.n ?? 0,
            }
          : {}),
      };
    });
  }

  private normalizeDates(dates: string[]) {
    const out = [...new Set(dates.map((d) => d.slice(0, 10)))].sort();
    if (!out.length) throw new BadRequestException('Chọn ít nhất 1 ngày');
    if (out.length > 31) throw new BadRequestException('Tối đa 31 ngày trong 1 đợt');
    return out;
  }

  async createRound(dto: CreateRoundDto, user: AuthUser) {
    const dates = this.normalizeDates(dto.dates);
    const deadline = new Date(dto.deadline);
    if (deadline.getTime() <= Date.now()) throw new BadRequestException('Hạn chót phải ở tương lai');
    const round = await this.ds.transaction(async (em) => {
      const r = await em.save(
        em.create(AvailabilityRound, {
          title: dto.title.trim(),
          dates,
          deadline,
          zone: dto.zone ?? null,
          status: RoundStatus.OPEN,
          createdById: user.id,
        }),
      );
      const users: { id: number }[] = await em.query(this.eligibleUsersSql('$1'), [r.zone]);
      await this.notifications.send(
        users.map((u) => u.id),
        {
          type: 'availability',
          title: `Báo lịch rảnh: ${r.title}`,
          body: `Tick các ca bạn rảnh trước ${this.fmtDeadline(deadline)}. Các ngày: ${dates.map(ddmm).join(', ')}`,
          link: '/availability',
        },
        em,
      );
      return { r, userIds: users.map((u) => u.id) };
    });
    this.notifications.flush(round.userIds);
    this.events.emit({ type: 'availability', roundId: round.r.id });
    return this.view(round.r);
  }

  async updateRound(id: number, dto: UpdateRoundDto) {
    const repo = this.ds.getRepository(AvailabilityRound);
    const r = await repo.findOneBy({ id });
    if (!r) throw new NotFoundException('Không tìm thấy đợt báo lịch');
    if (dto.title !== undefined) r.title = dto.title.trim();
    if (dto.dates) r.dates = this.normalizeDates(dto.dates);
    if (dto.deadline) r.deadline = new Date(dto.deadline);
    if (dto.zone !== undefined) r.zone = dto.zone;
    if (dto.status) r.status = dto.status;
    await repo.save(r);
    // Bỏ các ô rảnh của ngày đã bị gỡ khỏi đợt
    if (dto.dates) await this.ds.query(`DELETE FROM availability_entries WHERE round_id = $1 AND NOT (date = ANY($2::date[]))`, [id, roundDates(r)]);
    this.events.emit({ type: 'availability', roundId: id });
    return this.view(r);
  }

  async deleteRound(id: number) {
    const published = await this.ds.query(
      `SELECT 1 FROM shift_schedules WHERE round_id = $1 AND published_at IS NOT NULL LIMIT 1`,
      [id],
    );
    if (published.length) throw new BadRequestException('Đợt này đã công bố lịch trực, không xoá được');
    await this.ds.transaction(async (em) => {
      await em.query(`DELETE FROM shift_schedules WHERE round_id = $1 AND published_at IS NULL`, [id]);
      await em.delete(AvailabilityRound, { id });
    });
    this.events.emit({ type: 'availability', roundId: id });
    return { success: true };
  }

  private async loadRound(id: number) {
    const r = await this.ds.getRepository(AvailabilityRound).findOneBy({ id });
    if (!r) throw new NotFoundException('Không tìm thấy đợt báo lịch');
    return r;
  }

  async myAvailability(id: number, user: AuthUser) {
    const r = await this.loadRound(id);
    const [entries, sub] = await Promise.all([
      this.ds.query(
        `SELECT to_char(date, 'YYYY-MM-DD') AS date, slot FROM availability_entries WHERE round_id = $1 AND user_id = $2`,
        [id, user.id],
      ),
      this.ds.getRepository(AvailabilitySubmission).findOneBy({ roundId: id, userId: user.id }),
    ]);
    return {
      round: this.view(r),
      slots: SLOTS,
      entries: entries as { date: string; slot: string }[],
      submittedAt: sub?.submittedAt ?? null,
      note: sub?.note ?? null,
    };
  }

  async saveAvailability(id: number, dto: SaveAvailabilityDto, user: AuthUser) {
    const r = await this.loadRound(id);
    if (this.isLocked(r)) throw new BadRequestException('Đã hết hạn báo lịch rảnh – nhắn admin nếu cần sửa');
    const me = await this.ds.getRepository(User).findOneByOrFail({ id: user.id });
    if (!this.zoneMatch(me.zone, r.zone)) throw new ForbiddenException('Đợt này không dành cho khu vực của bạn');
    const dates = new Set(roundDates(r));
    const cells = new Map<string, { date: string; slot: string }>();
    for (const e of dto.entries) {
      const date = e.date.slice(0, 10);
      if (!dates.has(date)) throw new BadRequestException(`Ngày ${ddmm(date)} không thuộc đợt này`);
      if (!SLOT_KEYS.includes(e.slot)) throw new BadRequestException(`Khung giờ "${e.slot}" không hợp lệ`);
      cells.set(`${date}|${e.slot}`, { date, slot: e.slot });
    }
    await this.ds.transaction(async (em) => {
      await em.delete(AvailabilityEntry, { roundId: id, userId: user.id });
      if (cells.size) {
        await em.insert(
          AvailabilityEntry,
          [...cells.values()].map((c) => ({ roundId: id, userId: user.id, date: c.date, slot: c.slot })),
        );
      }
      await em.upsert(
        AvailabilitySubmission,
        { roundId: id, userId: user.id, note: dto.note?.trim() || null, submittedAt: new Date() },
        ['roundId', 'userId'],
      );
    });
    this.events.emit({ type: 'availability', roundId: id });
    return { success: true, count: cells.size };
  }

  /** Bảng tổng hợp lịch rảnh: người × (ngày, khung giờ), giống sheet khảo sát */
  async summary(id: number) {
    const r = await this.loadRound(id);
    const [users, entries, assigned] = await Promise.all([
      this.ds.query(
        `SELECT u.id, u.full_name AS "fullName", u.cohort, u.zone, s.submitted_at AS "submittedAt", s.note
         FROM users u LEFT JOIN availability_submissions s ON s.user_id = u.id AND s.round_id = $1
         WHERE u.is_active AND (u.role = 'MEMBER' OR s.user_id IS NOT NULL)
           AND ($2::varchar IS NULL OR u.zone IS NULL OR u.zone = $2 OR s.user_id IS NOT NULL)
         ORDER BY u.cohort NULLS LAST, u.full_name`,
        [id, r.zone],
      ),
      this.ds.query(
        `SELECT user_id AS "userId", to_char(date, 'YYYY-MM-DD') AS date, slot FROM availability_entries WHERE round_id = $1`,
        [id],
      ),
      this.ds.query(
        `SELECT x.uid AS "userId", COUNT(*)::int AS n
         FROM shift_schedules sc
         JOIN LATERAL (SELECT sc.lead_id AS uid UNION SELECT m.user_id FROM shift_schedule_members m WHERE m.schedule_id = sc.id) x ON x.uid IS NOT NULL
         WHERE sc.date = ANY($1::date[])
         GROUP BY x.uid`,
        [roundDates(r)],
      ),
    ]);
    const byUser = new Map<number, string[]>();
    const counts: Record<string, number> = {};
    for (const e of entries as { userId: number; date: string; slot: string }[]) {
      const k = `${e.date}|${e.slot}`;
      byUser.set(e.userId, [...(byUser.get(e.userId) ?? []), k]);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return {
      round: this.view(r),
      slots: SLOTS,
      counts,
      users: (users as { id: number; fullName: string; cohort: string | null; zone: Zone | null; submittedAt: string | null; note: string | null }[]).map(
        (u) => ({
          ...u,
          entries: byUser.get(u.id) ?? [],
          assigned: (assigned as { userId: number; n: number }[]).find((a) => a.userId === u.id)?.n ?? 0,
        }),
      ),
    };
  }

  /** Nhắc những người chưa báo lịch */
  async remind(id: number) {
    const r = await this.loadRound(id);
    if (this.isLocked(r)) throw new BadRequestException('Đợt này đã khoá');
    const users: { id: number }[] = await this.ds.query(
      `${this.eligibleUsersSql('$1')} AND NOT EXISTS (SELECT 1 FROM availability_submissions s WHERE s.round_id = $2 AND s.user_id = u.id)`,
      [r.zone, id],
    );
    await this.notifications.send(
      users.map((u) => u.id),
      {
        type: 'availability',
        title: `Nhắc: bạn chưa báo lịch rảnh "${r.title}"`,
        body: `Hạn chót ${this.fmtDeadline(new Date(r.deadline))}`,
        link: '/availability',
      },
    );
    return { reminded: users.length };
  }

  // ======================= Bảng xếp ca =======================

  /** Sinh sẵn các ô lịch nháp: mỗi ngày × mỗi điểm bán đúng khu vực × 7 khung giờ */
  async prepareBoard(id: number, user: AuthUser) {
    const r = await this.loadRound(id);
    const warehouses = await this.boardWarehouses(r);
    if (!warehouses.length) throw new BadRequestException('Không có điểm bán nào thuộc khu vực của đợt này');
    const values = roundDates(r).flatMap((date) =>
      warehouses.flatMap((w) =>
        SLOTS.map((s) => ({
          date,
          warehouseId: w.id,
          label: s.label,
          startTime: s.startTime,
          endTime: s.endTime,
          slot: s.key,
          kind: s.kind,
          roundId: id,
          publishedAt: null,
          createdById: user.id,
        })),
      ),
    );
    const res = await this.ds.createQueryBuilder().insert().into(ShiftSchedule).values(values).orIgnore().execute();
    // Lịch đã có sẵn từ trước của các ngày này cũng gắn vào đợt để xếp chung 1 bảng
    await this.ds.query(
      `UPDATE shift_schedules SET round_id = $1 WHERE round_id IS NULL AND date = ANY($2::date[]) AND warehouse_id = ANY($3)`,
      [id, roundDates(r), warehouses.map((w) => w.id)],
    );
    this.events.emit({ type: 'schedule' });
    return { created: res.raw.length };
  }

  private async boardWarehouses(r: AvailabilityRound) {
    const all = await this.ds.getRepository(Warehouse).find({ where: { isActive: true, isSalesPoint: true }, order: { name: 'ASC' } });
    return all.filter((w) => !r.zone || w.zone === r.zone);
  }

  async board(id: number) {
    const r = await this.loadRound(id);
    const dates = roundDates(r);
    const warehouses = await this.boardWarehouses(r);
    // Lấy theo NGÀY của đợt (không theo round_id): đợt làm lại trùng ngày vẫn thấy và sửa được các ô đã có
    const whIds = new Set(warehouses.map((w) => w.id));
    const dateSet = new Set(dates);
    const schedules = (
      await this.schedules.list(dates[0], dates[dates.length - 1], undefined, undefined, { includeDrafts: true })
    ).filter((s) => dateSet.has(s.date) && whIds.has(s.warehouseId));
    return {
      round: this.view(r),
      slots: SLOTS,
      warehouses: warehouses.map((w) => ({ id: w.id, code: w.code, name: w.name, zone: w.zone })),
      schedules,
    };
  }

  /** Công bố: các ô đã có người → nhân sự thấy; báo cho từng người số ca của mình */
  async publish(id: number) {
    const r = await this.loadRound(id);
    const dates = roundDates(r);
    const whIds = (await this.boardWarehouses(r)).map((w) => w.id);
    const recipients = await this.ds.transaction(async (em) => {
      await em.query(
        `UPDATE shift_schedules sc SET published_at = now(), round_id = COALESCE(sc.round_id, $1)
         WHERE sc.date = ANY($2::date[]) AND sc.warehouse_id = ANY($3) AND sc.published_at IS NULL
           AND (sc.lead_id IS NOT NULL OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id))`,
        [id, dates, whIds],
      );
      await em.update(AvailabilityRound, id, { publishedAt: new Date(), status: RoundStatus.CLOSED });
      const rows: { userId: number; date: string; label: string; startTime: string; code: string; isLead: boolean }[] = await em.query(
        `SELECT x.uid AS "userId", to_char(sc.date, 'YYYY-MM-DD') AS date, sc.label, sc.start_time AS "startTime", w.code,
                (sc.lead_id = x.uid) AS "isLead"
         FROM shift_schedules sc
         JOIN warehouses w ON w.id = sc.warehouse_id
         JOIN LATERAL (SELECT sc.lead_id AS uid UNION SELECT m.user_id FROM shift_schedule_members m WHERE m.schedule_id = sc.id) x ON x.uid IS NOT NULL
         WHERE sc.date = ANY($1::date[]) AND sc.warehouse_id = ANY($2) AND sc.published_at IS NOT NULL
         ORDER BY sc.date, sc.start_time`,
        [dates, whIds],
      );
      const byUser = new Map<number, typeof rows>();
      for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
      const items = [...byUser.entries()].map(([userId, list]) => ({
        userId,
        n: {
          type: 'schedule',
          title: `Lịch trực "${r.title}" đã có: bạn có ${list.length} ca`,
          body: list
            .slice(0, 6)
            .map((x) => `${ddmm(x.date)} ${x.label} ${x.code}${x.isLead ? ' (trưởng ca)' : ''}`)
            .join(' · ') + (list.length > 6 ? ' …' : ''),
          link: '/my-shifts',
        },
      }));
      await this.notifications.sendMany(items, em);
      return items.map((i) => i.userId);
    });
    this.notifications.flush(recipients);
    this.events.emit({ type: 'schedule' });
    this.events.emit({ type: 'availability', roundId: id });
    return { notified: recipients.length };
  }

  // ======================= Đổi ca =======================

  private async loadSchedule(em: EntityManager, id: number, lock = false) {
    const sc = await em.findOne(ShiftSchedule, { where: { id }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
    if (!sc || !sc.publishedAt) throw new NotFoundException('Không tìm thấy ca trong lịch');
    return sc;
  }

  private async scheduleMemberIds(em: EntityManager, sc: ShiftSchedule) {
    const rows = await em.find(ShiftScheduleMember, { where: { scheduleId: sc.id } });
    return rows.map((m) => m.userId);
  }

  private async assertSwappable(em: EntityManager, sc: ShiftSchedule) {
    if (startsAt(sc.date, sc.startTime).getTime() <= Date.now()) throw new BadRequestException('Ca này đã bắt đầu, không đổi được nữa');
    const opened = await em.query(`SELECT 1 FROM shifts WHERE schedule_id = $1`, [sc.id]);
    if (opened.length) throw new BadRequestException('Ca này đã được nhận, không đổi được nữa');
  }

  /** Những người có thể nhận ca: đúng khu vực, chưa có trong ca, không trùng giờ. Người đã tick rảnh xếp trước. */
  async candidates(scheduleId: number, user: AuthUser) {
    const sc = await this.loadSchedule(this.ds.manager, scheduleId);
    const members = await this.scheduleMemberIds(this.ds.manager, sc);
    if (!isAdmin(user) && sc.leadId !== user.id && !members.includes(user.id)) throw new ForbiddenException('Bạn không có tên trong ca này');
    return this.eligible(sc, members);
  }

  private async eligible(sc: ShiftSchedule, members: number[]) {
    const wh = await this.ds.getRepository(Warehouse).findOneByOrFail({ id: sc.warehouseId });
    const rows: { id: number; fullName: string; cohort: string | null; free: boolean; shifts: number }[] = await this.ds.query(
      `SELECT u.id, u.full_name AS "fullName", u.cohort,
              EXISTS (SELECT 1 FROM availability_entries e WHERE e.round_id = $6 AND e.user_id = u.id AND e.date = $2 AND e.slot = $5) AS free,
              (SELECT COUNT(*)::int FROM shift_schedules o
                 WHERE o.date = $2 AND o.published_at IS NOT NULL
                   AND (o.lead_id = u.id OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = o.id AND m.user_id = u.id))) AS shifts
       FROM users u
       WHERE u.is_active AND u.id <> ALL($7::int[])
         AND (u.zone IS NULL OR u.zone = $1)
         -- Tài khoản admin chỉ hiện khi đã tick rảnh (admin cũng là thành viên CLB đi trực)
         AND (u.role = 'MEMBER' OR EXISTS (SELECT 1 FROM availability_entries e WHERE e.round_id = $6 AND e.user_id = u.id AND e.date = $2 AND e.slot = $5))
         AND NOT EXISTS (
           SELECT 1 FROM shift_schedules o
           WHERE o.date = $2 AND o.start_time < $4 AND $3 < o.end_time
             AND (o.lead_id = u.id OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = o.id AND m.user_id = u.id)))
       ORDER BY free DESC, shifts ASC, u.full_name
       LIMIT 200`,
      [wh.zone, sc.date, sc.startTime, sc.endTime, sc.slot ?? '', sc.roundId ?? 0, [...members, ...(sc.leadId ? [sc.leadId] : [])]],
    );
    return rows;
  }

  async createSwap(dto: CreateSwapDto, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      const sc = await this.loadSchedule(em, dto.scheduleId, true);
      const members = await this.scheduleMemberIds(em, sc);
      if (sc.leadId !== user.id && !members.includes(user.id)) throw new ForbiddenException('Bạn không có tên trong ca này');
      await this.assertSwappable(em, sc);
      if (dto.toUserId) {
        if (dto.toUserId === user.id) throw new BadRequestException('Không thể đổi với chính mình');
        const ok = (await this.eligible(sc, members)).some((c) => c.id === dto.toUserId);
        if (!ok) throw new BadRequestException('Người này không nhận được ca (khác khu vực, đã có ca trùng giờ hoặc đã trong ca)');
      }
      const exists = await em.findOneBy(ShiftSwapRequest, { scheduleId: sc.id, fromUserId: user.id, status: SwapStatus.PENDING });
      if (exists) throw new ConflictException('Bạn đã có 1 yêu cầu đổi ca này đang chờ – huỷ yêu cầu cũ trước');
      const req = await em.save(
        em.create(ShiftSwapRequest, {
          scheduleId: sc.id,
          fromUserId: user.id,
          toUserId: dto.toUserId ?? null,
          note: dto.note?.trim() || null,
        }),
      );
      const wh = await em.findOneByOrFail(Warehouse, { id: sc.warehouseId });
      const what = `${sc.label} (${sc.startTime}–${sc.endTime}) ${ddmm(sc.date)} · ${wh.name}`;
      const fromName = (await em.findOneByOrFail(User, { id: user.id })).fullName;
      let notify: number[];
      if (dto.toUserId) {
        notify = [dto.toUserId];
      } else {
        // Nhờ chung: báo cho những người đã tick rảnh khung giờ này
        notify = (await this.eligible(sc, members)).filter((c) => c.free).map((c) => c.id).slice(0, 60);
      }
      await this.notifications.send(
        notify,
        {
          type: 'swap',
          title: dto.toUserId ? `${fromName} nhờ bạn nhận ca` : `${fromName} cần người nhận ca`,
          body: `${what}${sc.leadId === user.id ? ' · bạn sẽ là trưởng ca' : ''}${dto.note ? ` – "${dto.note.trim()}"` : ''}`,
          link: '/my-shifts',
        },
        em,
      );
      return { id: req.id, notify };
    });
    this.notifications.flush(res.notify);
    this.events.emit({ type: 'schedule' });
    return { id: res.id };
  }

  async acceptSwap(id: number, user: AuthUser) {
    const res = await this.ds.transaction(async (em) => {
      const req = await em.findOne(ShiftSwapRequest, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!req) throw new NotFoundException('Không tìm thấy yêu cầu đổi ca');
      if (req.status !== SwapStatus.PENDING) throw new ConflictException('Yêu cầu này đã được xử lý');
      if (req.toUserId && req.toUserId !== user.id) throw new ForbiddenException('Yêu cầu này không gửi cho bạn');
      if (req.fromUserId === user.id) throw new BadRequestException('Không thể tự nhận ca của mình');
      const sc = await this.loadSchedule(em, req.scheduleId, true);
      await this.assertSwappable(em, sc);
      const members = await this.scheduleMemberIds(em, sc);
      const fromIsLead = sc.leadId === req.fromUserId;
      if (!fromIsLead && !members.includes(req.fromUserId)) throw new ConflictException('Người nhờ không còn trong ca này');
      if (sc.leadId === user.id || members.includes(user.id)) throw new ConflictException('Bạn đã có trong ca này');
      const me = await em.findOneByOrFail(User, { id: user.id });
      const wh = await em.findOneByOrFail(Warehouse, { id: sc.warehouseId });
      if (!this.zoneMatch(me.zone, wh.zone)) throw new ForbiddenException('Ca này thuộc khu vực khác với bạn');

      // Trưởng ca đổi ca → người nhận làm trưởng ca
      const newLead = fromIsLead ? user.id : sc.leadId;
      const newMembers = fromIsLead ? members : [...members.filter((m) => m !== req.fromUserId), user.id];
      if (fromIsLead) await em.update(ShiftSchedule, sc.id, { leadId: newLead });
      // setMembers kiểm tra trùng giờ cho người nhận
      await this.schedules.setMembers(em, sc, newLead, newMembers, sc.leadId);

      await em.update(ShiftSwapRequest, req.id, { status: SwapStatus.ACCEPTED, acceptedById: user.id, respondedAt: new Date() });
      const what = `${sc.label} (${sc.startTime}–${sc.endTime}) ${ddmm(sc.date)} · ${wh.name}`;
      await this.notifications.send(
        [req.fromUserId],
        { type: 'swap', title: `${me.fullName} đã nhận ca của bạn`, body: `${what} – bạn không còn trong ca này`, link: '/my-shifts' },
        em,
      );
      if (fromIsLead && sc.leadId) {
        await this.notifications.send(
          members,
          { type: 'swap', title: `Trưởng ca mới: ${me.fullName}`, body: what, link: '/my-shifts' },
          em,
        );
      }
      return [req.fromUserId, ...(fromIsLead ? members : [])];
    });
    this.notifications.flush(res);
    this.events.emit({ type: 'schedule' });
    return { success: true };
  }

  async declineSwap(id: number, user: AuthUser) {
    const req = await this.ds.getRepository(ShiftSwapRequest).findOneBy({ id });
    if (!req || req.status !== SwapStatus.PENDING) throw new NotFoundException('Yêu cầu không còn hiệu lực');
    if (req.toUserId !== user.id) throw new ForbiddenException('Chỉ người được nhờ mới từ chối được');
    await this.ds.getRepository(ShiftSwapRequest).update(id, { status: SwapStatus.DECLINED, respondedAt: new Date() });
    const me = await this.ds.getRepository(User).findOneByOrFail({ id: user.id });
    await this.notifications.send([req.fromUserId], {
      type: 'swap',
      title: `${me.fullName} không nhận được ca`,
      body: 'Bạn có thể nhờ người khác hoặc nhờ chung',
      link: '/my-shifts',
    });
    this.events.emit({ type: 'schedule' });
    return { success: true };
  }

  async cancelSwap(id: number, user: AuthUser) {
    const req = await this.ds.getRepository(ShiftSwapRequest).findOneBy({ id });
    if (!req || req.status !== SwapStatus.PENDING) throw new NotFoundException('Yêu cầu không còn hiệu lực');
    if (req.fromUserId !== user.id && !isAdmin(user)) throw new ForbiddenException('Không phải yêu cầu của bạn');
    await this.ds.getRepository(ShiftSwapRequest).update(id, { status: SwapStatus.CANCELLED, respondedAt: new Date() });
    this.events.emit({ type: 'schedule' });
    return { success: true };
  }

  /** Yêu cầu gửi tới tôi, yêu cầu nhờ chung tôi nhận được, và yêu cầu tôi đã gửi */
  async mySwaps(user: AuthUser) {
    const me = await this.ds.getRepository(User).findOneByOrFail({ id: user.id });
    const rows: SwapRow[] = await this.ds.query(
      `SELECT r.id, r.status, r.note, r.created_at AS "createdAt", r.responded_at AS "respondedAt",
              r.schedule_id AS "scheduleId", r.from_user_id AS "fromUserId", fu.full_name AS "fromName",
              r.to_user_id AS "toUserId", tu.full_name AS "toName", au.full_name AS "acceptedByName",
              to_char(sc.date, 'YYYY-MM-DD') AS date, sc.label, sc.start_time AS "startTime", sc.end_time AS "endTime",
              w.name AS "warehouseName", w.zone AS "warehouseZone", (sc.lead_id = r.from_user_id) AS "isLead"
       FROM shift_swap_requests r
       JOIN shift_schedules sc ON sc.id = r.schedule_id
       JOIN warehouses w ON w.id = sc.warehouse_id
       JOIN users fu ON fu.id = r.from_user_id
       LEFT JOIN users tu ON tu.id = r.to_user_id
       LEFT JOIN users au ON au.id = r.accepted_by_id
       WHERE (r.from_user_id = $1 AND r.created_at > now() - interval '30 days')
          OR (r.status = 'PENDING' AND sc.date >= $2 AND (r.to_user_id = $1 OR r.to_user_id IS NULL))
       ORDER BY r.created_at DESC
       LIMIT 100`,
      [user.id, vnToday()],
    );
    const future = (r: SwapRow) => startsAt(r.date, r.startTime).getTime() > Date.now();
    const open = rows.filter(
      (r) => r.status === 'PENDING' && !r.toUserId && r.fromUserId !== user.id && future(r) && this.zoneMatch(me.zone, r.warehouseZone),
    );
    // Loại các ca nhờ chung mà tôi đã có trong ca hoặc trùng giờ
    const eligibleOpen: SwapRow[] = [];
    for (const r of open) {
      const sc = await this.ds.getRepository(ShiftSchedule).findOneBy({ id: r.scheduleId });
      if (!sc) continue;
      const c = await this.eligible(sc, await this.scheduleMemberIds(this.ds.manager, sc));
      if (c.some((x) => x.id === user.id)) eligibleOpen.push(r);
    }
    return {
      incoming: rows.filter((r) => r.status === 'PENDING' && r.toUserId === user.id && future(r)),
      open: eligibleOpen,
      outgoing: rows.filter((r) => r.fromUserId === user.id),
    };
  }

  /** Ca của tôi sắp tới (đã công bố), kèm yêu cầu đổi đang chờ của tôi */
  async myShifts(user: AuthUser) {
    const today = vnToday();
    const until = vnToday(new Date(Date.now() + 45 * 86_400_000));
    const list: ScheduleView[] = await this.schedules.list(today, until, undefined, user.id);
    const pending: { scheduleId: number; id: number; toName: string | null }[] = await this.ds.query(
      `SELECT r.schedule_id AS "scheduleId", r.id, u.full_name AS "toName"
       FROM shift_swap_requests r LEFT JOIN users u ON u.id = r.to_user_id
       WHERE r.from_user_id = $1 AND r.status = 'PENDING'`,
      [user.id],
    );
    return list.map((s) => ({
      ...s,
      isLead: s.lead?.id === user.id,
      pendingSwap: pending.find((p) => p.scheduleId === s.id) ?? null,
      canSwap: !s.shift && startsAt(s.date, s.startTime).getTime() > Date.now(),
    }));
  }

  private fmtDeadline(d: Date) {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
    }).format(d);
  }
}

export interface SwapRow {
  id: number;
  status: SwapStatus;
  note: string | null;
  createdAt: string;
  respondedAt: string | null;
  scheduleId: number;
  fromUserId: number;
  fromName: string;
  toUserId: number | null;
  toName: string | null;
  acceptedByName: string | null;
  date: string;
  label: string;
  startTime: string;
  endTime: string;
  warehouseName: string;
  warehouseZone: Zone;
  isLead: boolean;
}

