import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, isAdmin } from '../../common/auth';
import { likePattern, paginate } from '../../common/http';
import {
  MovementType,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentTransaction,
  Shift,
  ShiftMember,
  ShiftStatus,
} from '../../database/entities';
import { normalizeLines, StockLedgerService } from '../inventory/stock-ledger.service';
import { SettingsService } from '../settings/settings.module';
import { CancelOrderDto, ConfirmPaymentDto, CreateOrderDto, OrderQueryDto } from './orders.dto';

/** Bỏ các ký tự dễ nhầm (0/O, 1/I/L) để khách gõ tay nội dung CK không sai */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ORDER_CODE_PREFIX = 'MDA';
export const ORDER_CODE_REGEX = /MDA[A-HJ-KMNP-Z2-9]{6}/;

function generateOrderCode() {
  let s = ORDER_CODE_PREFIX;
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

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

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: StockLedgerService,
    private readonly settings: SettingsService,
  ) {}

  async create(dto: CreateOrderDto, user: AuthUser) {
    const lines = normalizeLines(dto.items);

    const orderId = await this.ds.transaction(async (em) => {
      const wh = await this.ledger.loadWarehouse(em, dto.warehouseId);
      const shift = await this.resolveShift(em, wh.id, user);
      const products = await this.ledger.loadProducts(em, lines.map((l) => l.productId));

      // Giá luôn lấy từ DB, không tin client
      const items = lines.map((l) => {
        const p = products.get(l.productId)!;
        return {
          productId: p.id,
          quantity: l.quantity,
          unitPrice: p.price,
          unitCost: p.costPrice,
          lineTotal: p.price * l.quantity,
        };
      });
      const totalAmount = items.reduce((s, i) => s + i.lineTotal, 0);
      const isCash = dto.paymentMethod === PaymentMethod.CASH;

      const order = await em.save(
        em.create(Order, {
          code: await this.uniqueCode(em),
          warehouseId: wh.id,
          shiftId: shift?.id ?? null,
          buyerName: dto.buyerName.trim(),
          buyerPhone: dto.buyerPhone?.trim() || null,
          paymentMethod: dto.paymentMethod,
          note: dto.note?.trim() || null,
          totalAmount,
          createdById: user.id,
          // Tiền mặt: thu ngay tại quầy → PAID. Chuyển khoản: chờ xác nhận.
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
      return order.id;
    });
    return this.detail(orderId);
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
      .orderBy('o.id', 'DESC');

    if (q.status) qb.andWhere('o.status = :status', { status: q.status });
    if (q.paymentMethod) qb.andWhere('o.paymentMethod = :pm', { pm: q.paymentMethod });
    if (q.warehouseId) qb.andWhere('o.warehouseId = :wid', { wid: q.warehouseId });
    if (q.shiftId) qb.andWhere('o.shiftId = :sid', { sid: q.shiftId });
    if (q.from) qb.andWhere('o.createdAt >= :from', { from: q.from });
    if (q.to) qb.andWhere('o.createdAt <= :to', { to: q.to });
    if (q.mine) qb.andWhere('o.createdById = :uid', { uid: user.id });
    if (q.search) {
      qb.andWhere('(o.code ILIKE :s OR o.buyerName ILIKE :s OR o.buyerPhone ILIKE :s)', {
        s: likePattern(q.search.trim()),
      });
    }

    // skip/take của TypeORM tự phân trang đúng khi có join 1-n
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    return paginate(items, total, q);
  }

  async detail(id: number) {
    const order = await this.ds.getRepository(Order).findOne({
      where: { id },
      relations: { items: { product: true }, warehouse: true, createdBy: true, confirmedBy: true },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return { ...order, payment: await this.paymentInfo(order) };
  }

  /** Thông tin hiển thị QR (chỉ khi chuyển khoản & chưa thanh toán) */
  private async paymentInfo(order: Order) {
    if (order.paymentMethod !== PaymentMethod.TRANSFER || order.status !== OrderStatus.PENDING_PAYMENT) {
      return null;
    }
    const s = await this.settings.getPayment();
    return {
      qrUrl: SettingsService.buildQrUrl(s, order.totalAmount, order.code),
      bankName: s.bankName,
      accountNo: s.accountNo,
      accountName: s.accountName,
      amount: order.totalAmount,
      content: order.code,
    };
  }

  async confirmPayment(id: number, dto: ConfirmPaymentDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const order = await this.lock(em, id);
      if (order.status === OrderStatus.PAID) throw new BadRequestException('Đơn đã được thanh toán');
      if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Đơn đã bị huỷ');
      await em.update(Order, id, {
        status: OrderStatus.PAID,
        paidAt: new Date(),
        confirmedById: user.id,
        paymentRef: dto.paymentRef?.trim() || null,
      });
    });
    return this.detail(id);
  }

  async cancel(id: number, dto: CancelOrderDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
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
        if (shift?.status === ShiftStatus.CLOSED) {
          throw new ForbiddenException('Ca đã kết thúc, liên hệ admin để huỷ đơn');
        }
      }

      const items = await em.query(`SELECT product_id AS "productId", quantity FROM order_items WHERE order_id = $1`, [id]);
      await this.ledger.applyMany(
        em,
        items.map((i: { productId: number; quantity: number }) => ({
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
      await em.update(Order, id, {
        status: OrderStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: dto.reason.trim(),
      });
    });
    return this.detail(id);
  }

  /**
   * Webhook SePay: tự động xác nhận đơn khi tiền về tài khoản.
   * Idempotent theo (provider, externalId). Chỉ xác nhận khi số tiền >= tổng đơn.
   */
  async handleSepayWebhook(payload: SepayPayload) {
    if (payload.transferType !== 'in' || !payload.transferAmount) return { success: true, result: 'IGNORED' };

    const content = `${payload.content ?? ''} ${payload.description ?? ''}`.toUpperCase().replace(/\s+/g, '');
    const code = content.match(ORDER_CODE_REGEX)?.[0] ?? null;

    return this.ds.transaction(async (em) => {
      const inserted = await em
        .createQueryBuilder()
        .insert()
        .into(PaymentTransaction)
        .values({
          provider: 'sepay',
          externalId: String(payload.id),
          amount: Math.round(payload.transferAmount!),
          content: (payload.content ?? '').slice(0, 500),
          matchedOrderCode: code,
          raw: payload as object,
        })
        .orIgnore()
        .returning(['id'])
        .execute();
      if (!inserted.raw.length) return { success: true, result: 'DUPLICATE' };
      const txId = inserted.raw[0].id as number;

      const setResult = (result: string) => em.update(PaymentTransaction, txId, { result });

      if (!code) {
        await setResult('NO_ORDER_CODE');
        return { success: true, result: 'NO_ORDER_CODE' };
      }
      const order = await em.findOne(Order, { where: { code }, lock: { mode: 'pessimistic_write' } });
      if (!order) {
        await setResult('ORDER_NOT_FOUND');
        return { success: true, result: 'ORDER_NOT_FOUND' };
      }
      if (order.status !== OrderStatus.PENDING_PAYMENT) {
        await setResult(`ORDER_${order.status}`);
        this.logger.warn(`Nhận tiền cho đơn ${code} đang ở trạng thái ${order.status} – cần kiểm tra thủ công`);
        return { success: true, result: `ORDER_${order.status}` };
      }
      if (payload.transferAmount! < order.totalAmount) {
        await setResult(`UNDERPAID:${payload.transferAmount}/${order.totalAmount}`);
        return { success: true, result: 'UNDERPAID' };
      }
      await em.update(Order, order.id, {
        status: OrderStatus.PAID,
        paidAt: new Date(),
        paymentRef: payload.referenceCode ?? String(payload.id),
      });
      await setResult('MATCHED');
      return { success: true, result: 'MATCHED' };
    });
  }

  // ---------------- helpers ----------------

  /**
   * Thành viên phải thuộc ca đang mở tại điểm bán. Admin được bán ngoài ca (bán online...).
   * Nếu có ca đang mở thì đơn luôn gắn vào ca đó để đối soát tiền.
   */
  private async resolveShift(em: EntityManager, warehouseId: number, user: AuthUser) {
    const shift = await em.findOne(Shift, { where: { warehouseId, status: ShiftStatus.OPEN } });
    if (isAdmin(user)) return shift;
    if (!shift) throw new BadRequestException('Điểm bán này chưa mở ca trực');
    const isMember = await em.exists(ShiftMember, { where: { shiftId: shift.id, userId: user.id } });
    if (!isMember) {
      throw new ForbiddenException('Bạn không thuộc ca trực đang mở tại điểm bán này. Nhờ trưởng ca thêm bạn vào ca.');
    }
    return shift;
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
      const code = generateOrderCode();
      if (!(await em.exists(Order, { where: { code } }))) return code;
    }
    throw new Error('Không sinh được mã đơn duy nhất');
  }
}
