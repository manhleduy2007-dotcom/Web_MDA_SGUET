import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectDataSource } from '@nestjs/typeorm';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional } from 'class-validator';
import { Response } from 'express';
import { DataSource, EntityManager } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { EventsService } from '../../common/events';
import { paginate, PaginationQueryDto, vnDayBound } from '../../common/http';
import { MAX_IMAGE_BYTES, StorageService } from '../../common/storage';
import { buildBillsWorkbook } from '../reports/reports.excel';
import {
  Donation,
  DonationStatus,
  Order,
  OrderStatus,
  PaymentBill,
  PaymentMethod,
  ShiftMember,
} from '../../database/entities';

export class BillQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

  @IsOptional()
  @Transform(vnDayBound(false))
  @IsISO8601()
  from?: string;

  @IsOptional()
  @Transform(vnDayBound(true))
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shiftId?: number;

  /** Người bán / người ghi nhận */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  userId?: number;

  @IsOptional()
  @IsIn(['ORDER', 'DONATION'])
  kind?: 'ORDER' | 'DONATION';
}

export interface BillShiftGroup {
  shiftId: number | null;
  label: string;
  warehouseName: string | null;
  leadName: string | null;
  openedAt: string | null;
  closedAt: string | null;
  status: 'OPEN' | 'CLOSED' | null;
  members: string[];
  stats: { bills: number; billAmount: number; transferOrders: number; transferAmount: number; missingBills: number };
  bills: BillRow[];
}

export interface BillDayGroup {
  date: string;
  bills: number;
  amount: number;
  shifts: BillShiftGroup[];
}

export class BillTreeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

  @IsOptional()
  @Transform(vnDayBound(false))
  @IsISO8601()
  from?: string;

  @IsOptional()
  @Transform(vnDayBound(true))
  @IsISO8601()
  to?: string;
}

export interface BillRow {
  billId: number;
  kind: 'ORDER' | 'DONATION';
  refId: number;
  code: string;
  customerName: string;
  itemsSummary: string;
  amount: number;
  status: string;
  sellerId: number;
  sellerName: string;
  uploadedByName: string;
  shiftId: number | null;
  warehouseName: string | null;
  warehouseId: number | null;
  createdAt: string;
  billAt: string;
}

/** Truy vấn chung cho danh sách bill + xuất Excel */
const BILL_ROWS_SQL = `
  SELECT * FROM (
    SELECT b.id AS "billId", 'ORDER' AS kind, o.id AS "refId", o.code, o.buyer_name AS "customerName",
           (SELECT string_agg(p.name || ' x' || i.quantity, ', ' ORDER BY i.id)
              FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = o.id) AS "itemsSummary",
           o.total_amount AS amount, o.status::text AS status,
           o.created_by_id AS "sellerId", su.full_name AS "sellerName", uu.full_name AS "uploadedByName",
           o.shift_id AS "shiftId", w.name AS "warehouseName", o.created_at AS "createdAt", b.created_at AS "billAt",
           o.warehouse_id AS "warehouseId"
    FROM payment_bills b
    JOIN orders o ON o.id = b.order_id
    JOIN users su ON su.id = o.created_by_id
    JOIN users uu ON uu.id = b.uploaded_by_id
    JOIN warehouses w ON w.id = o.warehouse_id
    UNION ALL
    SELECT b.id, 'DONATION', d.id, d.code, d.donor_name, 'Quyên góp', d.amount, d.status::text,
           d.created_by_id, su.full_name, uu.full_name, d.shift_id, w.name, d.created_at, b.created_at, s.warehouse_id
    FROM payment_bills b
    JOIN donations d ON d.id = b.donation_id
    JOIN users su ON su.id = d.created_by_id
    JOIN users uu ON uu.id = b.uploaded_by_id
    LEFT JOIN shifts s ON s.id = d.shift_id
    LEFT JOIN warehouses w ON w.id = s.warehouse_id
  ) x
  WHERE ($1::timestamptz IS NULL OR x."billAt" >= $1)
    AND ($2::timestamptz IS NULL OR x."billAt" <= $2)
    AND ($3::int IS NULL OR x."shiftId" = $3)
    AND ($4::int IS NULL OR x."sellerId" = $4)
    AND ($5::text IS NULL OR x.kind = $5)
    AND ($6::int IS NULL OR x."warehouseId" = $6)`;

@Injectable()
export class BillsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly storage: StorageService,
    private readonly events: EventsService,
  ) {}

  async attachToOrder(orderId: number, file: Express.Multer.File | undefined, user: AuthUser) {
    const order = await this.ds.getRepository(Order).findOneBy({ id: orderId });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    if (order.paymentMethod !== PaymentMethod.TRANSFER) throw new BadRequestException('Đơn tiền mặt không cần bill');
    if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Đơn đã bị huỷ');
    await this.assertCanTouch(order.createdById, order.shiftId, user);

    const bill = await this.save({ orderId }, file, user);
    this.events.emit({ type: 'order', id: order.id, status: order.status, shiftId: order.shiftId });
    return bill;
  }

  async attachToDonation(donationId: number, file: Express.Multer.File | undefined, user: AuthUser) {
    const d = await this.ds.getRepository(Donation).findOneBy({ id: donationId });
    if (!d) throw new NotFoundException('Không tìm thấy khoản quyên góp');
    if (d.paymentMethod !== PaymentMethod.TRANSFER) throw new BadRequestException('Quyên góp tiền mặt không cần bill');
    if (d.status === DonationStatus.CANCELLED) throw new BadRequestException('Khoản quyên góp đã bị huỷ');
    await this.assertCanTouch(d.createdById, d.shiftId, user);

    const bill = await this.save({ donationId }, file, user);
    this.events.emit({ type: 'donation', id: d.id, status: d.status, shiftId: d.shiftId });
    return bill;
  }

  hasBill(em: EntityManager, ref: { orderId: number } | { donationId: number }) {
    return em.exists(PaymentBill, { where: ref });
  }

  findForRef(ref: { orderId: number } | { donationId: number }) {
    return this.ds.getRepository(PaymentBill).findOne({
      where: ref,
      relations: { uploadedBy: true },
      select: { id: true, createdAt: true, uploadedBy: { id: true, fullName: true } },
    });
  }

  async image(id: number) {
    const bill = await this.ds.getRepository(PaymentBill).findOneBy({ id });
    if (!bill) throw new NotFoundException('Không tìm thấy bill');
    const { stream, size } = await this.storage.openStream(bill.fileKey);
    return { stream, size, mimeType: bill.mimeType };
  }

  async list(q: BillQueryDto) {
    const params = [q.from ?? null, q.to ?? null, q.shiftId ?? null, q.userId ?? null, q.kind ?? null, q.warehouseId ?? null];
    const [rows, [{ count }]] = await Promise.all([
      this.ds.query(`${BILL_ROWS_SQL} ORDER BY x."billAt" DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`, params),
      this.ds.query(`SELECT COUNT(*)::int AS count FROM (${BILL_ROWS_SQL}) c`, params),
    ]);
    return paginate<BillRow>(rows, count, q);
  }

  /** Toàn bộ bill trong khoảng thời gian (xuất Excel) */
  rows(from: string | null, to: string | null, warehouseId: number | null = null): Promise<BillRow[]> {
    return this.ds.query(`${BILL_ROWS_SQL} ORDER BY x."billAt"`, [from, to, null, null, null, warehouseId]);
  }

  /**
   * Bill gom theo Ngày → Ca trực → Bill (giờ Việt Nam). Mỗi ca kèm thống kê:
   * số bill, tổng tiền trên bill, số đơn chuyển khoản, đơn CK thiếu bill.
   */
  async tree(q: BillTreeQueryDto): Promise<BillDayGroup[]> {
    const rows = await this.rows(q.from ?? null, q.to ?? null, q.warehouseId ?? null);
    const shiftIds = [...new Set(rows.map((r) => r.shiftId).filter((x): x is number => !!x))];
    // Ca trong khoảng thời gian (kể cả ca chưa có bill) để thấy ca nào thiếu bill
    const shifts: {
      id: number; date: string; warehouseName: string; leadName: string; openedAt: string; closedAt: string | null;
      status: 'OPEN' | 'CLOSED'; label: string | null; startTime: string | null; endTime: string | null;
      transferOrders: number; transferAmount: number; missingBills: number;
    }[] = await this.ds.query(
      `SELECT s.id, to_char(s.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS date,
              w.name AS "warehouseName", u.full_name AS "leadName", s.opened_at AS "openedAt", s.closed_at AS "closedAt",
              s.status::text AS status, sc.label, sc.start_time AS "startTime", sc.end_time AS "endTime",
              COUNT(o.id) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER')::int AS "transferOrders",
              COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'), 0)::int AS "transferAmount",
              COUNT(o.id) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'
                                   AND o.bank_amount IS NULL
                                   AND NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.order_id = o.id))::int AS "missingBills"
       FROM shifts s
       JOIN warehouses w ON w.id = s.warehouse_id
       JOIN users u ON u.id = s.lead_id
       LEFT JOIN shift_schedules sc ON sc.id = s.schedule_id
       LEFT JOIN orders o ON o.shift_id = s.id
       WHERE (s.id = ANY($1) OR (($2::timestamptz IS NULL OR s.opened_at >= $2) AND ($3::timestamptz IS NULL OR s.opened_at <= $3)
              AND ($4::int IS NULL OR s.warehouse_id = $4)))
       GROUP BY s.id, w.name, u.full_name, sc.label, sc.start_time, sc.end_time`,
      [shiftIds, q.from ?? null, q.to ?? null, q.warehouseId ?? null],
    );
    const members: { shiftId: number; fullName: string }[] = shifts.length
      ? await this.ds.query(
          `SELECT m.shift_id AS "shiftId", u.full_name AS "fullName" FROM shift_members m JOIN users u ON u.id = m.user_id
           WHERE m.shift_id = ANY($1) ORDER BY u.full_name`,
          [shifts.map((s) => s.id)],
        )
      : [];

    const vnDay = (iso: string) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
    const hhmm = (iso: string) =>
      new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

    const days = new Map<string, Map<string, BillShiftGroup>>();
    const group = (date: string, key: string, init: () => BillShiftGroup) => {
      if (!days.has(date)) days.set(date, new Map());
      const m = days.get(date)!;
      if (!m.has(key)) m.set(key, init());
      return m.get(key)!;
    };
    const emptyStats = () => ({ bills: 0, billAmount: 0, transferOrders: 0, transferAmount: 0, missingBills: 0 });

    for (const s of shifts) {
      group(s.date, `s${s.id}`, () => ({
        shiftId: s.id,
        label: s.label
          ? `${s.label} (${s.startTime}–${s.endTime})`
          : `Ca #${s.id} (${hhmm(s.openedAt)}–${s.closedAt ? hhmm(s.closedAt) : 'đang mở'})`,
        warehouseName: s.warehouseName,
        leadName: s.leadName,
        openedAt: s.openedAt,
        closedAt: s.closedAt,
        status: s.status,
        members: members.filter((m) => m.shiftId === s.id).map((m) => m.fullName),
        stats: { ...emptyStats(), transferOrders: s.transferOrders, transferAmount: s.transferAmount, missingBills: s.missingBills },
        bills: [],
      }));
    }
    const shiftDate = new Map(shifts.map((s) => [s.id, s.date]));
    for (const r of rows) {
      const date = (r.shiftId && shiftDate.get(r.shiftId)) || vnDay(r.billAt);
      const g = r.shiftId
        ? days.get(date)!.get(`s${r.shiftId}`)!
        : group(date, 'none', () => ({
            shiftId: null,
            label: 'Ngoài ca (admin ghi nhận)',
            warehouseName: r.warehouseName,
            leadName: null,
            openedAt: null,
            closedAt: null,
            status: null,
            members: [],
            stats: emptyStats(),
            bills: [],
          }));
      g.bills.push(r);
      g.stats.bills += 1;
      g.stats.billAmount += r.amount;
    }

    return [...days.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, m]) => {
        // Ca theo giờ mở; nhóm "ngoài ca" xếp cuối
        const ts = (g: BillShiftGroup) => (g.openedAt ? new Date(g.openedAt).getTime() : Number.MAX_SAFE_INTEGER);
        const shiftsArr = [...m.values()].sort((a, b) => ts(a) - ts(b));
        return {
          date,
          bills: shiftsArr.reduce((s, g) => s + g.stats.bills, 0),
          amount: shiftsArr.reduce((s, g) => s + g.stats.billAmount, 0),
          shifts: shiftsArr,
        };
      });
  }

  private async save(ref: { orderId: number } | { donationId: number }, file: Express.Multer.File | undefined, user: AuthUser) {
    const stored = await this.storage.saveImage(file?.buffer, 'private', 'bills');
    const repo = this.ds.getRepository(PaymentBill);
    const existing = await repo.findOneBy(ref);
    let bill: PaymentBill;
    try {
      if (existing) {
        await repo.update(existing.id, {
          fileKey: stored.key,
          mimeType: stored.mimeType,
          sizeBytes: stored.size,
          uploadedById: user.id,
          createdAt: new Date(),
        });
        bill = await repo.findOneByOrFail({ id: existing.id });
      } else {
        bill = await repo.save(
          repo.create({ ...ref, fileKey: stored.key, mimeType: stored.mimeType, sizeBytes: stored.size, uploadedById: user.id }),
        );
      }
    } catch (e) {
      await this.storage.remove(stored.key);
      throw e;
    }
    if (existing) await this.storage.remove(existing.fileKey);
    return { id: bill.id, createdAt: bill.createdAt };
  }

  /** Người tạo, thành viên của ca chứa đơn, hoặc admin */
  private async assertCanTouch(createdById: number, shiftId: number | null, user: AuthUser) {
    if (isAdmin(user) || createdById === user.id) return;
    if (shiftId && (await this.ds.getRepository(ShiftMember).exists({ where: { shiftId, userId: user.id } }))) return;
    throw new ForbiddenException('Bạn không thuộc ca của đơn này');
  }
}

const imageUpload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }));

@Controller()
export class BillsController {
  constructor(private readonly service: BillsService) {}

  @Post('orders/:id/bill')
  @imageUpload()
  attachToOrder(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.service.attachToOrder(id, file, user);
  }

  @Post('donations/:id/bill')
  @imageUpload()
  attachToDonation(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.service.attachToDonation(id, file, user);
  }

  @AdminOnly()
  @Get('bills')
  list(@Query() q: BillQueryDto) {
    return this.service.list(q);
  }

  @AdminOnly()
  @Get('bills/tree')
  tree(@Query() q: BillTreeQueryDto) {
    return this.service.tree(q);
  }

  /** Sheet bill theo thứ tự Ngày → Ca → Bill (lọc theo điểm bán) */
  @AdminOnly()
  @Get('bills/export.xlsx')
  async export(@Query() q: BillTreeQueryDto, @Res({ passthrough: true }) res: Response) {
    const days = await this.service.tree(q);
    const buffer = await buildBillsWorkbook(days);
    res.set({ 'Content-Disposition': `attachment; filename="bill-chuyen-khoan-${new Date().toISOString().slice(0, 10)}.xlsx"` });
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      length: buffer.length,
    });
  }

  /** Ảnh bill – cần đăng nhập (frontend tải bằng fetch có token rồi hiển thị) */
  @Get('bills/:id/image')
  async image(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const { stream, size, mimeType } = await this.service.image(id);
    res.set({ 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(stream, { type: mimeType, length: size });
  }
}

@Module({
  controllers: [BillsController],
  providers: [BillsService],
  exports: [BillsService],
})
export class BillsModule {}
