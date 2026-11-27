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
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional } from 'class-validator';
import { Response } from 'express';
import { DataSource, EntityManager } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { EventsService } from '../../common/events';
import { paginate, PaginationQueryDto } from '../../common/http';
import { MAX_IMAGE_BYTES, StorageService } from '../../common/storage';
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
  @IsISO8601()
  from?: string;

  @IsOptional()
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
           o.shift_id AS "shiftId", w.name AS "warehouseName", o.created_at AS "createdAt", b.created_at AS "billAt"
    FROM payment_bills b
    JOIN orders o ON o.id = b.order_id
    JOIN users su ON su.id = o.created_by_id
    JOIN users uu ON uu.id = b.uploaded_by_id
    JOIN warehouses w ON w.id = o.warehouse_id
    UNION ALL
    SELECT b.id, 'DONATION', d.id, d.code, d.donor_name, 'Quyên góp', d.amount, d.status::text,
           d.created_by_id, su.full_name, uu.full_name, d.shift_id, w.name, d.created_at, b.created_at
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
    AND ($5::text IS NULL OR x.kind = $5)`;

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
    const params = [q.from ?? null, q.to ?? null, q.shiftId ?? null, q.userId ?? null, q.kind ?? null];
    const [rows, [{ count }]] = await Promise.all([
      this.ds.query(`${BILL_ROWS_SQL} ORDER BY x."billAt" DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`, params),
      this.ds.query(`SELECT COUNT(*)::int AS count FROM (${BILL_ROWS_SQL}) c`, params),
    ]);
    return paginate<BillRow>(rows, count, q);
  }

  /** Toàn bộ bill trong khoảng thời gian (xuất Excel) */
  rows(from: string | null, to: string | null): Promise<BillRow[]> {
    return this.ds.query(`${BILL_ROWS_SQL} ORDER BY x."billAt"`, [from, to, null, null, null]);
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
