import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from '../../common/auth';
import { CODE_PREFIX, generateCode, isUniqueViolation, PAYMENT_CODE_REGEX } from '../../common/codes';
import { EventsService } from '../../common/events';
import { likePattern, paginate } from '../../common/http';
import {
  Donation,
  DonationStatus,
  FundType,
  MovementType,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentTransaction,
  Shift,
  ShiftStatus,
} from '../../database/entities';
import { BillsService } from '../bills/bills.module';
import { normalizeLines, StockLedgerService } from '../inventory/stock-ledger.service';
import { SettingsService } from '../settings/settings.module';
import { inShift, resolveSellingShift, sellingTarget } from '../shifts/shift-access';
import { DayCheckService } from '../inventory/day-check';
import { NotificationsService } from '../../common/notifications';
import { CancelOrderDto, ConfirmPaymentDto, CreateOrderDto, OrderDayQueryDto, OrderQueryDto, UpdateBuyerDto } from './orders.dto';

export interface SepayPayload {
  id: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  content?: string;
  description?: string;
  transferType?: 'in' | 'out';
  transferAmount?: number;
  referenceCode?: string;
}

/** Giao dịch ngân hàng đã chuẩn hoá (GPM Pay / SePay) */
export interface BankTransferInput {
  id: string;
  transferType?: 'in' | 'out';
  amount: number;
  content: string;
  bankRef: string | null;
  transactionDate: string | null;
  accountNumber: string | null;
  /** false = giao dịch thử (GPM Pay "SIMULATED") – không xác nhận đơn */
  real: boolean;
  raw: unknown;
}

const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export interface MyShiftRef {
  id: number;
  warehouseId: number;
  status: string;
  openedAt: string;
  closedAt: string | null;
  label: string | null;
  startTime: string | null;
  endTime: string | null;
  date: string;
  leadName: string | null;
  memberNames: string[] | null;
}


/** Tên ghi cho đơn khi khách không để lại tên */
const WALK_IN = 'Khách lẻ';
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: StockLedgerService,
    private readonly settings: SettingsService,
    private readonly bills: BillsService,
    private readonly events: EventsService,
    private readonly dayCheck: DayCheckService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(dto: CreateOrderDto, user: AuthUser) {
    // Chống trùng: cùng 1 lần bấm "Thanh toán" (cùng clientRequestId) chỉ tạo 1 đơn
    if (dto.clientRequestId) {
      const existing = await this.findByClientRequest(dto.clientRequestId, user);
      if (existing) return this.detail(existing);
    }

    const lines = normalizeLines(dto.items);

    // Nhân sự bán quá số đang trên bàn (quên ghi bày đầu ca / fill) → chặn, bắt ghi trước rồi mới bán.
    // Kiểm tra TRƯỚC giao dịch: đọc bằng kết nối riêng trong giao dịch sẽ làm cạn pool khi nhiều đơn tới cùng lúc.
    if (!isAdmin(user)) {
      // Chỉ đọc ca đích (không tự mở ca ở bước này – đơn bị chặn thì không để lại ca rỗng)
      const target = await sellingTarget(this.ds, dto.warehouseId);
      if (target) {
        const short = await this.dayCheck.tableShortage(dto.warehouseId, target.scheduleId, lines, user);
        if (short)
          throw new ConflictException({
            statusCode: 409,
            code: 'TABLE_SHORT',
            message: short.isStart
              ? `Bạn chưa ghi hàng bày lên bàn của ${short.label} – ghi trước rồi bán`
              : `Trên bàn không đủ: ${short.short.map((x) => `${x.name} còn ${x.onTable}, đang bán ${x.want}`).join('; ')} – có thể bạn quên ghi fill`,
            ...short,
          });
      }
    }

    let created: { id: number; warehouseId: number; status: OrderStatus; shiftId: number | null };
    try {
      created = await this.ds.transaction(async (em) => {
        const wh = await this.ledger.loadWarehouse(em, dto.warehouseId);
        const shift = await resolveSellingShift(em, wh.id, user);
        const products = await this.ledger.loadProducts(em, lines.map((l) => l.productId));

        // Giá luôn lấy từ DB, không tin client
        const items = lines.map((l) => {
          const p = products.get(l.productId)!;
          return { productId: p.id, quantity: l.quantity, unitPrice: p.price, unitCost: p.costPrice, lineTotal: p.price * l.quantity };
        });
        const totalAmount = items.reduce((s, i) => s + i.lineTotal, 0);
        const isCash = dto.paymentMethod === PaymentMethod.CASH;

        const order = await em.save(
          em.create(Order, {
            code: await this.uniqueCode(em),
            clientRequestId: dto.clientRequestId ?? null,
            warehouseId: wh.id,
            shiftId: shift?.id ?? null,
            buyerName: dto.buyerName?.trim() || WALK_IN,
            buyerPhone: dto.buyerPhone?.trim() || null,
            paymentMethod: dto.paymentMethod,
            note: dto.note?.trim() || null,
            totalAmount,
            createdById: user.id,
            // Tiền mặt thu ngay tại quầy → PAID. Chuyển khoản → chờ xác nhận.
            status: isCash ? OrderStatus.PAID : OrderStatus.PENDING_PAYMENT,
            paidAt: isCash ? new Date() : null,
            confirmedById: isCash ? user.id : null,
            items,
          }),
        );

        // Trừ kho ngay khi tạo đơn (giữ hàng), hoàn lại nếu huỷ
        await this.ledger.applyMany(
          em,
          items.map((i) => ({
            warehouseId: wh.id,
            productId: i.productId,
            delta: -i.quantity,
            type: MovementType.SALE,
            userId: user.id,
            referenceType: 'ORDER',
            referenceId: order.id,
            note: order.code,
          })),
        );
        return { id: order.id, warehouseId: wh.id, status: order.status, shiftId: order.shiftId };
      });
    } catch (e) {
      // 2 request trùng chạy song song: request sau dính unique → trả về đơn của request trước
      if (dto.clientRequestId && isUniqueViolation(e, 'client_request_id')) {
        const existing = await this.findByClientRequest(dto.clientRequestId, user);
        if (existing) return this.detail(existing);
      }
      throw e;
    }

    this.events.emit({ type: 'stock', warehouseIds: [created.warehouseId] });
    this.events.emit({ type: 'order', id: created.id, status: created.status, shiftId: created.shiftId });
    return this.detail(created.id);
  }

  /**
   * Tổng quan 1 ngày cho admin: mọi ca trong lịch ngày đó (kể cả ca chưa ai vào) + nhóm "ngoài ca",
   * mỗi nhóm có số đơn, tiền mặt, chuyển khoản, đơn CK chờ xác nhận / thiếu bill.
   */
  async daySummary(q: OrderDayQueryDto) {
    const wid = q.warehouseId ?? null;
    const shifts: {
      scheduleId: number | null; shiftId: number | null; label: string | null; startTime: string | null; endTime: string | null;
      warehouseId: number; warehouseCode: string; warehouseName: string; status: string | null; leadName: string | null;
    }[] = await this.ds.query(
      `SELECT sc.id AS "scheduleId", s.id AS "shiftId", sc.label, sc.start_time AS "startTime", sc.end_time AS "endTime",
              w.id AS "warehouseId", w.code AS "warehouseCode", w.name AS "warehouseName", s.status::text AS status, u.full_name AS "leadName"
         FROM shift_schedules sc
         JOIN warehouses w ON w.id = sc.warehouse_id
         LEFT JOIN shifts s ON s.schedule_id = sc.id
         LEFT JOIN users u ON u.id = s.lead_id
        WHERE sc.date = $1::date AND ($2::int IS NULL OR sc.warehouse_id = $2)
       UNION ALL
       SELECT NULL, s.id, NULL, to_char(s.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI'),
              to_char(s.closed_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI'),
              w.id, w.code, w.name, s.status::text, u.full_name
         FROM shifts s
         JOIN warehouses w ON w.id = s.warehouse_id
         LEFT JOIN users u ON u.id = s.lead_id
        WHERE s.schedule_id IS NULL AND (s.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1::date
          AND ($2::int IS NULL OR s.warehouse_id = $2)`,
      [q.date, wid],
    );
    const stats: {
      shiftId: number | null; warehouseId: number; orders: number; cash: number; transfer: number;
      cashOrders: number; transferOrders: number; pending: number; missingBills: number; cancelled: number;
      extraOrders: number; extra: number;
    }[] = await this.ds.query(
      `SELECT o.shift_id AS "shiftId", o.warehouse_id AS "warehouseId",
              COUNT(*) FILTER (WHERE o.status <> 'CANCELLED')::int AS orders,
              COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'CASH'), 0)::int AS cash,
              COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'), 0)::int AS transfer,
              COUNT(*) FILTER (WHERE o.status <> 'CANCELLED' AND o.payment_method = 'CASH')::int AS "cashOrders",
              COUNT(*) FILTER (WHERE o.status <> 'CANCELLED' AND o.payment_method = 'TRANSFER')::int AS "transferOrders",
              COUNT(*) FILTER (WHERE o.status = 'PENDING_PAYMENT')::int AS pending,
              COUNT(*) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'
                                 AND o.bank_amount IS NULL
                                 AND NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.order_id = o.id))::int AS "missingBills",
              COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled,
              COUNT(*) FILTER (WHERE o.status = 'PAID' AND o.paid_amount > o.total_amount)::int AS "extraOrders",
              COALESCE(SUM(o.paid_amount - o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.paid_amount > o.total_amount), 0)::int AS extra
         FROM orders o
        WHERE (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1::date AND ($2::int IS NULL OR o.warehouse_id = $2)
        GROUP BY o.shift_id, o.warehouse_id`,
      [q.date, wid],
    );

    const empty = { orders: 0, cash: 0, transfer: 0, cashOrders: 0, transferOrders: 0, pending: 0, missingBills: 0, cancelled: 0, extraOrders: 0, extra: 0 };
    type Stats = typeof empty;
    const add = (a: Stats, b: Stats) => {
      for (const k of Object.keys(a) as (keyof Stats)[]) a[k] += b[k];
    };
    const byShift = new Map(stats.filter((x) => x.shiftId).map((x) => [x.shiftId, x]));
    const groups = shifts
      .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? '') || a.warehouseCode.localeCompare(b.warehouseCode))
      .map((s) => {
        const st = s.shiftId ? byShift.get(s.shiftId) : undefined;
        return {
          key: s.shiftId ? `s${s.shiftId}` : `p${s.scheduleId}`,
          shiftId: s.shiftId,
          label: s.label ?? 'Ca ngoài lịch',
          startTime: s.startTime,
          endTime: s.endTime,
          warehouseId: s.warehouseId,
          warehouseCode: s.warehouseCode,
          warehouseName: s.warehouseName,
          status: s.status as 'OPEN' | 'CLOSED' | null,
          leadName: s.leadName,
          stats: st ? { ...empty, ...pick(st) } : { ...empty },
        };
      });
    // Đơn không thuộc ca nào (admin bán ngoài ca)
    const none = stats.filter((x) => !x.shiftId);
    if (none.length) {
      const st = { ...empty };
      none.forEach((x) => add(st, pick(x)));
      groups.push({
        key: 'none', shiftId: null, label: 'Ngoài ca', startTime: null, endTime: null,
        warehouseId: 0, warehouseCode: '', warehouseName: '', status: null, leadName: null, stats: st,
      });
    }
    const total = { ...empty };
    stats.forEach((x) => add(total, pick(x)));
    return { date: q.date, total, groups };

    function pick(x: Stats): Stats {
      return {
        orders: x.orders, cash: x.cash, transfer: x.transfer, cashOrders: x.cashOrders, transferOrders: x.transferOrders,
        pending: x.pending, missingBills: x.missingBills, cancelled: x.cancelled, extraOrders: x.extraOrders, extra: x.extra,
      };
    }
  }

  async list(q: OrderQueryDto, user: AuthUser) {
    const qb = this.ds
      .getRepository(Order)
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.items', 'i')
      .leftJoin('i.product', 'p')
      .leftJoin('o.warehouse', 'w')
      .leftJoin('o.createdBy', 'cu')
      .leftJoin('o.confirmedBy', 'fu')
      .addSelect(['p.id', 'p.name', 'p.unit', 'w.id', 'w.name', 'cu.id', 'cu.fullName', 'fu.id', 'fu.fullName'])
      .orderBy('o.createdAt', 'DESC')
      .addOrderBy('o.id', 'DESC');

    if (q.status) qb.andWhere('o.status = :status', { status: q.status });
    if (q.paymentMethod) qb.andWhere('o.paymentMethod = :pm', { pm: q.paymentMethod });
    if (q.warehouseId) qb.andWhere('o.warehouseId = :wid', { wid: q.warehouseId });
    if (q.shiftId) qb.andWhere('o.shiftId = :sid', { sid: q.shiftId });
    if (q.noShift) qb.andWhere('o.shiftId IS NULL');
    if (q.from) qb.andWhere('o.createdAt >= :from', { from: q.from });
    if (q.to) qb.andWhere('o.createdAt <= :to', { to: q.to });
    // Nhân sự chỉ xem đơn mình bán; riêng trang chi tiết ca thì xem được đơn của ca mình có trong đó
    const seeShift = q.shiftId && !isAdmin(user) && (await inShift(this.ds, q.shiftId, user.id));
    if (q.mine || (!isAdmin(user) && !seeShift)) qb.andWhere('o.createdById = :uid', { uid: user.id });
    if (q.search) {
      qb.andWhere('(o.code ILIKE :s OR o.buyerName ILIKE :s OR o.buyerPhone ILIKE :s)', { s: likePattern(q.search.trim()) });
    }
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    await this.attachBillIds(items);
    return paginate(items, total, q);
  }

  /**
   * Lịch sử bán của chính mình: toàn bộ đơn + quyên góp mình ghi nhận, kèm thông tin ca
   * (điểm, tên ca, giờ) để giao diện xếp thành khối Ngày → Ca.
   */
  async myHistory(user: AuthUser) {
    // Các ca mình đã trực (đã bấm Vào ca, hoặc là trưởng ca) – xem được mọi đơn của cả team trong ca đó
    const myShiftRows: { id: number }[] = await this.ds.query(
      `SELECT s.id FROM shifts s
        WHERE s.lead_id = $1 OR EXISTS (SELECT 1 FROM shift_members m WHERE m.shift_id = s.id AND m.user_id = $1)`,
      [user.id],
    );
    const myShiftIds = myShiftRows.map((r) => r.id);
    const orders = await this.ds
      .getRepository(Order)
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.items', 'i')
      .leftJoin('i.product', 'p')
      .leftJoin('o.warehouse', 'w')
      .leftJoin('o.createdBy', 'cb')
      .addSelect(['p.id', 'p.name', 'p.unit', 'w.id', 'w.code', 'w.name', 'cb.id', 'cb.fullName'])
      .where(myShiftIds.length ? '(o.createdById = :uid OR o.shiftId IN (:...sids))' : 'o.createdById = :uid', { uid: user.id, sids: myShiftIds })
      .orderBy('o.createdAt', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .take(5000)
      .getMany();
    await this.attachBillIds(orders);
    const donations = await this.ds
      .getRepository(Donation)
      .createQueryBuilder('d')
      .leftJoin('d.createdBy', 'cb')
      .addSelect(['cb.id', 'cb.fullName'])
      .where(myShiftIds.length ? '(d.createdById = :uid OR d.shiftId IN (:...sids))' : 'd.createdById = :uid', { uid: user.id, sids: myShiftIds })
      .orderBy('d.createdAt', 'DESC')
      .addOrderBy('d.id', 'DESC')
      .take(3000)
      .getMany();
    const ids = [...new Set([...myShiftIds, ...[...orders, ...donations].map((x) => x.shiftId).filter((x): x is number => !!x)])];
    const shifts: MyShiftRef[] = ids.length
      ? await this.ds.query(
          `SELECT s.id, s.warehouse_id AS "warehouseId", s.status, s.opened_at AS "openedAt", s.closed_at AS "closedAt",
                  sc.label, sc.start_time AS "startTime", sc.end_time AS "endTime",
                  to_char(COALESCE(sc.date, (s.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date), 'YYYY-MM-DD') AS date,
                  lu.full_name AS "leadName",
                  (SELECT array_agg(u.full_name ORDER BY u.full_name) FROM shift_members m JOIN users u ON u.id = m.user_id
                    WHERE m.shift_id = s.id) AS "memberNames"
             FROM shifts s
             LEFT JOIN shift_schedules sc ON sc.id = s.schedule_id
             LEFT JOIN users lu ON lu.id = s.lead_id
            WHERE s.id = ANY($1)`,
          [ids],
        )
      : [];
    return { meId: user.id, shifts, orders, donations };
  }

  async detail(id: number) {
    const order = await this.ds.getRepository(Order).findOne({
      where: { id },
      relations: { items: { product: true }, warehouse: true, createdBy: true, confirmedBy: true },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    const [payment, bill, general] = await Promise.all([
      order.paymentMethod === PaymentMethod.TRANSFER && order.status === OrderStatus.PENDING_PAYMENT
        ? this.settings.paymentInfo(FundType.SALES, order.totalAmount, order.code)
        : null,
      order.paymentMethod === PaymentMethod.TRANSFER ? this.bills.findForRef({ orderId: id }) : null,
      this.settings.getGeneral(),
    ]);
    return { ...order, payment, bill, requireBill: general.requireBillForTransfer, bankAuto: general.bankAutoConfirm };
  }

  async confirmPayment(id: number, dto: ConfirmPaymentDto, user: AuthUser) {
    const general = await this.settings.getGeneral();
    const result = await this.ds.transaction(async (em) => {
      const order = await this.lock(em, id);
      // Tiền về ngân hàng cùng lúc nhân sự chụp bill / mạng chập chờn bấm lại → đã xác nhận rồi thì thôi, không báo lỗi
      if (order.status === OrderStatus.PAID) return { already: true as const };
      if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Đơn đã bị huỷ');
      // Chuyển khoản xác nhận tay phải có bill. Bật tự xác nhận qua ngân hàng: nhân sự vẫn xác nhận được bằng bill
      // (đường dự phòng khi tiền chưa về kịp) – tiền về sau sẽ tự khớp vào đúng đơn này, không tính 2 lần.
      if (order.paymentMethod === PaymentMethod.TRANSFER) {
        const needBill = general.bankAutoConfirm ? !isAdmin(user) : general.requireBillForTransfer;
        if (needBill && !(await this.bills.hasBill(em, { orderId: id }))) {
          throw new BadRequestException('Chưa chụp bill chuyển khoản');
        }
      }
      // Khách chuyển dư để quyên góp thêm → ghi số tiền thực chuyển (phần dư vẫn ở quỹ bán hàng)
      let paidAmount: number | null = null;
      if (dto.paidAmount != null) {
        if (order.paymentMethod !== PaymentMethod.TRANSFER) throw new BadRequestException('Chỉ đơn chuyển khoản mới ghi số tiền khách chuyển');
        if (dto.paidAmount < order.totalAmount)
          throw new BadRequestException(`Khách chuyển ít hơn tiền đơn (${order.totalAmount.toLocaleString('vi-VN')}đ) – kiểm tra lại bill`);
        if (dto.paidAmount > order.totalAmount) paidAmount = dto.paidAmount;
      }
      await em.update(Order, id, {
        status: OrderStatus.PAID,
        paidAt: new Date(),
        confirmedById: user.id,
        paymentRef: dto.paymentRef?.trim() || null,
        paidAmount,
      });
      return { already: false as const, shiftId: order.shiftId };
    });
    if (!result.already) this.events.emit({ type: 'order', id, status: OrderStatus.PAID, shiftId: result.shiftId });
    return this.detail(id);
  }

  async cancel(id: number, dto: CancelOrderDto, user: AuthUser) {
    const { warehouseId, shiftId, deleted } = await this.ds.transaction(async (em) => {
      const order = await this.lock(em, id);
      if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Đơn đã bị huỷ');

      if (order.status === OrderStatus.PAID && !isAdmin(user)) {
        throw new ForbiddenException('Đơn đã thanh toán chỉ admin được huỷ (cần hoàn tiền cho khách)');
      }
      if (!isAdmin(user) && order.createdById !== user.id && !(await this.isShiftLead(em, order, user))) {
        throw new ForbiddenException('Chỉ người tạo đơn, trưởng ca hoặc admin được huỷ');
      }
      if (order.shiftId && !isAdmin(user)) {
        const shift = await em.findOneBy(Shift, { id: order.shiftId });
        if (shift?.status === ShiftStatus.CLOSED) throw new ForbiddenException('Ca đã kết thúc, liên hệ admin để huỷ đơn');
      }

      const items: { productId: number; quantity: number }[] = await em.query(
        `SELECT product_id AS "productId", quantity FROM order_items WHERE order_id = $1`,
        [id],
      );

      // Chuyển khoản chưa trả tiền (chưa có bill) → "bỏ hẳn": xoá sạch đơn như chưa từng bán, hàng về kho
      if (order.status === OrderStatus.PENDING_PAYMENT && !(await this.bills.hasBill(em, { orderId: id }))) {
        await discardPendingOrder(em, order.id, order.warehouseId, items);
        return { warehouseId: order.warehouseId, shiftId: order.shiftId, deleted: true };
      }

      await this.ledger.applyMany(
        em,
        items.map((i) => ({
          warehouseId: order.warehouseId,
          productId: i.productId,
          delta: i.quantity,
          type: MovementType.SALE_CANCEL,
          userId: user.id,
          referenceType: 'ORDER',
          referenceId: order.id,
          note: `Huỷ ${order.code}: ${dto.reason}`,
        })),
      );
      await em.update(Order, id, { status: OrderStatus.CANCELLED, cancelledAt: new Date(), cancelReason: dto.reason.trim() });
      return { warehouseId: order.warehouseId, shiftId: order.shiftId, deleted: false };
    });
    this.events.emit({ type: 'stock', warehouseIds: [warehouseId] });
    this.events.emit({ type: 'order', id, status: deleted ? 'DELETED' : OrderStatus.CANCELLED, shiftId });
    return deleted ? { id, deleted: true } : this.detail(id);
  }

  /** Webhook SePay – chuẩn hoá rồi dùng chung logic khớp tiền với GPM Pay */
  handleSepayWebhook(payload: SepayPayload) {
    return this.handleBankTransfer('sepay', {
      id: String(payload.id),
      transferType: payload.transferType,
      amount: payload.transferAmount ?? 0,
      content: `${payload.content ?? ''} ${payload.description ?? ''}`,
      bankRef: payload.referenceCode ?? null,
      transactionDate: payload.transactionDate ?? null,
      accountNumber: payload.accountNumber ?? null,
      real: true,
      raw: payload,
    });
  }

  /**
   * Tiền về tài khoản ngân hàng (webhook GPM Pay / SePay). Idempotent theo (provider, id giao dịch).
   * Chỉ tự xác nhận khi là giao dịch THẬT, tiền VÀO, nội dung có mã đơn MDA… / MDQ… và đủ tiền.
   * Chuyển dư → ghi paidAmount (phần dư quyên góp, vẫn nằm ở quỹ bán hàng).
   * Báo riêng cho người bán đơn đó (chuông thông báo).
   */
  async handleBankTransfer(provider: string, tx: BankTransferInput) {
    if (tx.transferType !== 'in' || !tx.amount) return { success: true, result: 'IGNORED' };
    const accountFilter = (process.env.BANK_ACCOUNT_NO ?? '').replace(/\D/g, '');
    if (accountFilter && tx.accountNumber && tx.accountNumber.replace(/\D/g, '') !== accountFilter)
      return { success: true, result: 'OTHER_ACCOUNT' };
    const content = tx.content.toUpperCase().replace(/\s+/g, '');
    const code = content.match(PAYMENT_CODE_REGEX)?.[0] ?? null;
    const amount = Math.round(tx.amount);
    const bankAt = tx.transactionDate && !Number.isNaN(Date.parse(tx.transactionDate)) ? new Date(tx.transactionDate) : new Date();

    const outcome = await this.ds.transaction(async (em) => {
      const inserted = await em
        .createQueryBuilder()
        .insert()
        .into(PaymentTransaction)
        .values({
          provider,
          externalId: tx.id,
          amount,
          content: tx.content.trim().slice(0, 500),
          matchedOrderCode: code,
          bankRef: tx.bankRef?.slice(0, 60) ?? null,
          transferredAt: bankAt,
          raw: tx.raw as object,
        })
        .orIgnore()
        .returning(['id'])
        .execute();
      if (!inserted.raw.length) return { result: 'DUPLICATE' };
      const txId = inserted.raw[0].id as number;
      return this.applyBankTransfer(em, txId, code, amount, tx.bankRef ?? tx.id, bankAt, tx.real);
    });

    if ('event' in outcome && outcome.event) this.events.emit(outcome.event);
    if ('notifyUserId' in outcome && outcome.notifyUserId) this.notifications.flush([outcome.notifyUserId]);
    return { success: true, result: outcome.result };
  }

  /** Khớp 1 giao dịch ngân hàng (đã ghi nhật ký) với đơn / khoản quyên góp theo mã. Dùng cho webhook và khớp tay. */
  private async applyBankTransfer(
    em: EntityManager,
    txId: number,
    code: string | null,
    amount: number,
    ref: string,
    bankAt: Date,
    real: boolean,
    manualBy?: AuthUser,
  ): Promise<{ result: string; event?: Parameters<EventsService['emit']>[0]; notifyUserId?: number }> {
    const done = async (result: string, extra?: { event?: Parameters<EventsService['emit']>[0]; notifyUserId?: number }) => {
      await em.update(PaymentTransaction, txId, { result: manualBy ? `${result} (khớp tay: ${manualBy.fullName})`.slice(0, 200) : result, matchedOrderCode: code });
      return { result, ...extra };
    };
    // Giao dịch thử (SIMULATED) không bao giờ xác nhận đơn – chỉ tiền thật mới tính
    if (!real) return done('SIMULATED');
    if (!code) return done('NO_CODE');

    if (code.startsWith(CODE_PREFIX.DONATION)) {
      const d = await em.findOne(Donation, { where: { code }, lock: { mode: 'pessimistic_write' } });
      if (!d) return done('DONATION_NOT_FOUND');
      // Đã xác nhận bằng bill (tiền về chậm) → tiền về bây giờ là của chính khoản này: ghi "khớp", KHÔNG cộng thêm lần nữa.
      // Đã có 1 khoản tiền khớp trước đó → khoản này là chuyển 2 lần, để admin xử lý.
      if (d.status === DonationStatus.CONFIRMED && d.paymentMethod === PaymentMethod.TRANSFER && !(await this.hasBankMatch(em, code, txId))) {
        if (d.amount && amount < d.amount) return done(`UNDERPAID:${amount}/${d.amount}`);
        if (!d.amount) await em.update(Donation, d.id, { amount });
        return done('MATCHED_LATE', { event: { type: 'donation', id: d.id, status: d.status, shiftId: d.shiftId } });
      }
      if (d.status !== DonationStatus.PENDING_PAYMENT) return done(`DONATION_${d.status}`);
      if (d.amount && amount < d.amount) return done(`UNDERPAID:${amount}/${d.amount}`);
      await em.update(Donation, d.id, {
        status: DonationStatus.CONFIRMED,
        confirmedAt: new Date(),
        confirmedById: manualBy?.id ?? null,
        paymentRef: ref,
        ...(d.amount ? {} : { amount }),
      });
      await this.notifications.send(
        [d.createdById],
        { type: 'payment', title: `Đã nhận ${money(amount)} quyên góp ${d.code}`, body: 'Tiền đã về tài khoản ngân hàng của CLB.', link: '/donations' },
        em,
      );
      return done('MATCHED', { event: { type: 'donation', id: d.id, status: DonationStatus.CONFIRMED, shiftId: d.shiftId }, notifyUserId: d.createdById });
    }

    const order = await em.findOne(Order, { where: { code }, lock: { mode: 'pessimistic_write' } });
    if (!order) return done('ORDER_NOT_FOUND');
    // Nhân sự đã giao hàng theo bill (tiền chưa về kịp) → tiền về bây giờ khớp vào đúng đơn đó:
    // chỉ ghi "ngân hàng đã nhận", đơn vẫn tính 1 lần. Đơn đã có tiền ngân hàng rồi → đây là chuyển 2 lần (rơi xuống dưới).
    if (order.status === OrderStatus.PAID && order.paymentMethod === PaymentMethod.TRANSFER && order.bankAmount == null) {
      if (amount < order.totalAmount) return done(`UNDERPAID:${amount}/${order.totalAmount}`);
      await em.update(Order, order.id, {
        bankAmount: amount,
        bankAt,
        paymentRef: order.paymentRef ?? ref,
        ...(order.paidAmount == null && amount > order.totalAmount ? { paidAmount: amount } : {}),
      });
      return done('MATCHED_LATE', { event: { type: 'order', id: order.id, status: OrderStatus.PAID, shiftId: order.shiftId } });
    }
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      this.logger.warn(`Nhận tiền cho đơn ${code} đang ở trạng thái ${order.status} – cần kiểm tra thủ công`);
      return done(`ORDER_${order.status}`);
    }
    if (order.paymentMethod !== PaymentMethod.TRANSFER) return done('ORDER_NOT_TRANSFER');
    if (amount < order.totalAmount) return done(`UNDERPAID:${amount}/${order.totalAmount}`);
    await em.update(Order, order.id, {
      status: OrderStatus.PAID,
      paidAt: new Date(),
      paymentRef: ref,
      confirmedById: manualBy?.id ?? null,
      bankAmount: amount,
      bankAt,
      paidAmount: amount > order.totalAmount ? amount : null,
    });
    const extra = amount - order.totalAmount;
    await this.notifications.send(
      [order.createdById],
      {
        type: 'payment',
        title: `Đã nhận ${money(amount)} – đơn ${order.code}`,
        body: `Tiền đã về tài khoản ngân hàng, khớp đơn ${money(order.totalAmount)}${extra > 0 ? ` (dư ${money(extra)} quyên góp)` : ''}. Giao hàng cho khách.`,
        link: '/my-sales',
      },
      em,
    );
    return done('MATCHED', { event: { type: 'order', id: order.id, status: OrderStatus.PAID, shiftId: order.shiftId }, notifyUserId: order.createdById });
  }

  /** Admin: tiền về tài khoản trong 1 ngày (giờ VN) – kèm trạng thái khớp */
  async bankTransactions(date: string) {
    const rows = await this.ds.query(
      `SELECT t.id, t.provider, t.amount, t.content, t.matched_order_code AS "code", t.result, t.bank_ref AS "bankRef",
              COALESCE(t.transferred_at, t.created_at) AS "at",
              o.id AS "orderId", o.total_amount AS "orderTotal", o.status AS "orderStatus", u.full_name AS "sellerName"
         FROM payment_transactions t
         LEFT JOIN orders o ON o.code = t.matched_order_code
         LEFT JOIN users u ON u.id = o.created_by_id
        WHERE (COALESCE(t.transferred_at, t.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1::date
        ORDER BY COALESCE(t.transferred_at, t.created_at) DESC
        LIMIT 1000`,
      [date],
    );
    // Đã giao hàng / xác nhận theo bill trong ngày nhưng ngân hàng CHƯA báo tiền về → admin đối soát, đòi lại nếu tiền không về
    const awaiting: { kind: 'ORDER' | 'DONATION'; id: number; code: string; amount: number; at: string; name: string; sellerName: string }[] =
      await this.ds.query(
        `SELECT 'ORDER' AS kind, o.id, o.code, o.total_amount AS amount, o.paid_at AS at, o.buyer_name AS name, u.full_name AS "sellerName"
           FROM orders o JOIN users u ON u.id = o.created_by_id
          WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER' AND o.bank_amount IS NULL
            AND (o.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1::date
            AND NOT EXISTS (SELECT 1 FROM payment_transactions t WHERE t.matched_order_code = o.code AND t.result LIKE 'MATCHED%')
         UNION ALL
         SELECT 'DONATION', d.id, d.code, COALESCE(d.amount, 0), d.confirmed_at, d.donor_name, u.full_name
           FROM donations d JOIN users u ON u.id = d.created_by_id
          WHERE d.status = 'CONFIRMED' AND d.payment_method = 'TRANSFER'
            AND (d.confirmed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1::date
            AND NOT EXISTS (SELECT 1 FROM payment_transactions t WHERE t.matched_order_code = d.code AND t.result LIKE 'MATCHED%')
         ORDER BY at DESC`,
        [date],
      );
    const matched = rows.filter((r: { result: string | null }) => r.result?.startsWith('MATCHED'));
    // Giao dịch thử (SIMULATED) không phải tiền thật → không cộng vào tổng
    const real = rows.filter((r: { result: string | null }) => r.result !== 'SIMULATED');
    return {
      items: rows,
      total: real.reduce((a: number, r: { amount: number }) => a + r.amount, 0),
      count: real.length,
      matched: matched.length,
      matchedAmount: matched.reduce((a: number, r: { amount: number }) => a + r.amount, 0),
      awaiting,
    };
  }

  /** Admin: gán tay 1 khoản tiền "chưa khớp" (khách ghi sai nội dung) cho đơn / khoản quyên góp đang chờ */
  async matchBankTransaction(id: number, rawCode: string, user: AuthUser) {
    const code = rawCode.toUpperCase().replace(/\s+/g, '').match(PAYMENT_CODE_REGEX)?.[0];
    if (!code) throw new BadRequestException('Mã đơn không hợp lệ (dạng MDA…… hoặc MDQ……)');
    const outcome = await this.ds.transaction(async (em) => {
      const t = await em.findOne(PaymentTransaction, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!t) throw new NotFoundException('Không tìm thấy giao dịch');
      if (t.result?.startsWith('MATCHED')) throw new BadRequestException('Giao dịch này đã khớp đơn');
      if (t.result === 'SIMULATED') throw new BadRequestException('Giao dịch thử (SIMULATED) – không phải tiền thật');
      const r = await this.applyBankTransfer(em, t.id, code, t.amount, t.bankRef ?? t.externalId, t.transferredAt ?? t.createdAt, true, user);
      if (!r.result.startsWith('MATCHED')) throw new BadRequestException(`Không khớp được: ${r.result}`);
      return r;
    });
    if (outcome.event) this.events.emit(outcome.event);
    if (outcome.notifyUserId) this.notifications.flush([outcome.notifyUserId]);
    return { success: true };
  }

  // ---------------- helpers ----------------

  /** Mã đơn / quyên góp này đã có khoản tiền ngân hàng nào khớp chưa (trừ giao dịch đang xử lý) */
  private async hasBankMatch(em: EntityManager, code: string, exceptTxId: number) {
    const rows: unknown[] = await em.query(
      `SELECT 1 FROM payment_transactions WHERE matched_order_code = $1 AND id <> $2 AND result LIKE 'MATCHED%' LIMIT 1`,
      [code, exceptTxId],
    );
    return rows.length > 0;
  }

  private async findByClientRequest(clientRequestId: string, user: AuthUser) {
    const o = await this.ds.getRepository(Order).findOne({ where: { clientRequestId }, select: ['id', 'createdById'] });
    if (!o) return null;
    if (o.createdById !== user.id) throw new BadRequestException('Mã yêu cầu không hợp lệ');
    return o.id;
  }

  private async attachBillIds(orders: Order[]) {
    if (!orders.length) return;
    const rows: { orderId: number; id: number }[] = await this.ds.query(
      `SELECT order_id AS "orderId", id FROM payment_bills WHERE order_id = ANY($1)`,
      [orders.map((o) => o.id)],
    );
    const map = new Map(rows.map((r) => [r.orderId, r.id]));
    for (const o of orders) (o as Order & { billId: number | null }).billId = map.get(o.id) ?? null;
  }

  /** QR gốc (không cài số tiền) cho đơn chuyển khoản đang chờ – khách tự nhập số tiền để chuyển dư quyên góp */
  async openQr(id: number) {
    const order = await this.ds.getRepository(Order).findOneBy({ id });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    if (order.paymentMethod !== PaymentMethod.TRANSFER || order.status !== OrderStatus.PENDING_PAYMENT)
      throw new BadRequestException('Đơn không còn chờ chuyển khoản');
    return this.settings.paymentInfo(FundType.SALES, null, order.code);
  }

  /** Ghi tên / SĐT người mua sau khi bán (không bắt buộc) */
  async updateBuyer(id: number, dto: UpdateBuyerDto, user: AuthUser) {
    const shiftId = await this.ds.transaction(async (em) => {
      const order = await this.lock(em, id);
      if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Đơn đã bị huỷ');
      if (!isAdmin(user) && order.createdById !== user.id && !(await this.isShiftLead(em, order, user)))
        throw new ForbiddenException('Chỉ người bán đơn, trưởng ca hoặc admin được sửa tên người mua');
      const patch: Partial<Order> = {};
      if (dto.buyerName !== undefined) patch.buyerName = dto.buyerName.trim() || WALK_IN;
      if (dto.buyerPhone !== undefined) patch.buyerPhone = dto.buyerPhone.trim() || null;
      if (Object.keys(patch).length) await em.update(Order, id, patch);
      return order.shiftId;
    });
    this.events.emit({ type: 'order', id, status: 'UPDATED', shiftId });
    return this.detail(id);
  }

  private async isShiftLead(em: EntityManager, order: Order, user: AuthUser) {
    if (!order.shiftId) return false;
    return em.exists(Shift, { where: { id: order.shiftId, leadId: user.id } });
  }

  private async lock(em: EntityManager, id: number) {
    const order = await em.findOne(Order, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }

  private async uniqueCode(em: EntityManager) {
    for (let i = 0; i < 5; i++) {
      const code = generateCode(CODE_PREFIX.ORDER);
      if (!(await em.exists(Order, { where: { code } }))) return code;
    }
    throw new Error('Không sinh được mã đơn duy nhất');
  }
}

/**
 * Xoá hẳn 1 đơn chuyển khoản chưa thanh toán: trả hàng về kho, xoá các dòng trừ kho của đơn
 * (không để lại dấu vết "bán rồi huỷ"), xoá đơn (dòng hàng / bill xoá theo nhờ ON DELETE CASCADE).
 * Chỉ chạy khi nhân sự chủ động bấm "Bỏ hẳn đơn" (không còn tự xoá đơn treo sau 15 phút).
 */
export async function discardPendingOrder(
  em: EntityManager,
  orderId: number,
  warehouseId: number,
  items: { productId: number; quantity: number }[],
) {
  for (const i of items)
    await em.query(`UPDATE stocks SET quantity = quantity + $3, updated_at = now() WHERE warehouse_id = $1 AND product_id = $2`, [
      warehouseId,
      i.productId,
      i.quantity,
    ]);
  await em.query(`DELETE FROM stock_movements WHERE reference_type = 'ORDER' AND reference_id = $1`, [orderId]);
  await em.query(`DELETE FROM orders WHERE id = $1`, [orderId]);
}
