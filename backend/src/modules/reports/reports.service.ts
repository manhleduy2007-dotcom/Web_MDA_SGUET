import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Múi giờ để gom số liệu theo ngày */
export const TZ = 'Asia/Ho_Chi_Minh';

/** Thời gian giữ kết quả bảng điều khiển (ngắn hơn chu kỳ tự làm mới 10 giây của màn hình) */
const DASHBOARD_CACHE_MS = Number(process.env.DASHBOARD_CACHE_MS ?? 5_000);

export interface ItemStat {
  productId: number;
  name: string;
  unit: string;
  quantity: number;
  revenue: number;
}

export interface DailyRow {
  date: string;
  orders: number;
  cash: number;
  transfer: number;
  revenue: number;
  profit: number;
  donationCash: number;
  donationTransfer: number;
  items: ItemStat[];
}

export interface ShiftRow {
  shiftId: number;
  date: string;
  warehouseName: string;
  leadName: string;
  openedAt: string;
  closedAt: string | null;
  status: 'OPEN' | 'CLOSED';
  orders: number;
  cancelledOrders: number;
  cash: number;
  transfer: number;
  revenue: number;
  donationCash: number;
  donationTransfer: number;
  openingCash: number;
  expectedCash: number;
  closingCashCounted: number | null;
  cashDifference: number | null;
  closingTransferCounted: number | null;
  transferDifference: number | null;
  transferMissingBills: number;
  items: ItemStat[];
}

const num = <T extends Record<string, unknown>>(o: T): T =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v]),
  ) as T;

@Injectable()
export class ReportsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Điều kiện thời gian dùng chung; $1 = from, $2 = to */
  private range(col: string) {
    return `($1::timestamptz IS NULL OR ${col} >= $1) AND ($2::timestamptz IS NULL OR ${col} <= $2)`;
  }

  /**
   * Bảng điều khiển chạy 9 truy vấn và được mọi máy admin tự làm mới mỗi 10 giây
   * → giữ kết quả vài giây + gộp các lần gọi trùng lúc (single-flight) để không tính lại song song.
   */
  private readonly dashCache = new Map<string, { at: number; value: ReturnType<ReportsService['loadDashboard']> }>();

  dashboard(from: string | null, to: string | null) {
    const key = `${from ?? ''}|${to ?? ''}`;
    const now = Date.now();
    const hit = this.dashCache.get(key);
    if (hit && now - hit.at < DASHBOARD_CACHE_MS) return hit.value;
    if (this.dashCache.size > 50) this.dashCache.clear();
    const value = this.loadDashboard(from, to);
    this.dashCache.set(key, { at: now, value });
    // Lỗi thì bỏ khỏi cache để lần sau gọi lại ngay
    value.catch(() => this.dashCache.get(key)?.value === value && this.dashCache.delete(key));
    return value;
  }

  private async loadDashboard(from: string | null, to: string | null) {
    const p = [from, to];
    const r = this.range.bind(this);
    const [totals, donations, byDay, topProducts, byWarehouse, lowStock, pendingTransfers, byHour, emptyPoints] = await Promise.all([
      this.ds.query(
        `SELECT
           COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID'), 0)::bigint AS "revenue",
           COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'CASH'), 0)::bigint AS "cashRevenue",
           COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'), 0)::bigint AS "transferRevenue",
           COUNT(*) FILTER (WHERE o.status = 'PAID')::int AS "paidOrders",
           COUNT(*) FILTER (WHERE o.status = 'PENDING_PAYMENT')::int AS "pendingOrders",
           COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PENDING_PAYMENT'), 0)::bigint AS "pendingAmount",
           COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS "cancelledOrders",
           COALESCE((SELECT SUM(i.quantity) FROM order_items i JOIN orders o3 ON o3.id = i.order_id
                     WHERE o3.status = 'PAID' AND ${r('o3.created_at')}), 0)::int AS "itemsSold",
           COALESCE((SELECT SUM(i.line_total - i.unit_cost * i.quantity)
                     FROM order_items i JOIN orders o2 ON o2.id = i.order_id
                     WHERE o2.status = 'PAID' AND ${r('o2.created_at')}), 0)::bigint AS "grossProfit"
         FROM orders o WHERE ${r('o.created_at')}`,
        p,
      ),
      this.ds.query(
        `SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'CONFIRMED'), 0)::bigint AS "moneyTotal",
                COUNT(*) FILTER (WHERE status = 'CONFIRMED')::int AS "moneyCount",
                COUNT(*) FILTER (WHERE status = 'PENDING_PAYMENT')::int AS "pendingCount"
         FROM donations WHERE ${r('created_at')}`,
        p,
      ),
      this.ds.query(
        `SELECT to_char(created_at AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS "date",
                SUM(total_amount)::bigint AS "revenue", COUNT(*)::int AS "orders"
         FROM orders WHERE status = 'PAID' AND ${r('created_at')}
         GROUP BY 1 ORDER BY 1`,
        p,
      ),
      this.ds.query(
        `SELECT p.id AS "productId", p.name, p.unit, p.image_url AS "imageUrl",
                SUM(i.quantity)::int AS "quantity", SUM(i.line_total)::bigint AS "revenue"
         FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
         WHERE o.status = 'PAID' AND ${r('o.created_at')}
         GROUP BY p.id ORDER BY "quantity" DESC, "revenue" DESC LIMIT 8`,
        p,
      ),
      this.ds.query(
        `SELECT w.id AS "warehouseId", w.name,
                COALESCE(SUM(o.total_amount), 0)::bigint AS "revenue", COUNT(o.id)::int AS "orders"
         FROM warehouses w
         LEFT JOIN orders o ON o.warehouse_id = w.id AND o.status = 'PAID' AND ${r('o.created_at')}
         WHERE w.is_sales_point AND w.is_active
         GROUP BY w.id ORDER BY "revenue" DESC`,
        p,
      ),
      this.ds.query(
        `SELECT p.id AS "productId", p.name, p.unit, w.id AS "warehouseId", w.name AS "warehouseName",
                COALESCE(s.quantity, 0)::int AS "quantity", p.low_stock_threshold AS "threshold"
         FROM stocks s
         JOIN products p ON p.id = s.product_id
         JOIN warehouses w ON w.id = s.warehouse_id
         -- Chỉ những món đã từng có ở điểm bán đó (bỏ qua món chưa bao giờ nhập về điểm)
         WHERE p.is_active AND w.is_active AND w.is_sales_point AND s.quantity <= p.low_stock_threshold
         ORDER BY w.name, s.quantity, p.name LIMIT 60`,
      ),
      this.ds.query(`SELECT COUNT(*)::int AS count FROM stock_transfers WHERE status = 'IN_TRANSIT'`),
      this.ds.query(
        `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE '${TZ}')::int AS hour,
                SUM(total_amount)::bigint AS revenue, COUNT(*)::int AS orders
         FROM orders WHERE status = 'PAID' AND ${r('created_at')}
         GROUP BY 1 ORDER BY 1`,
        p,
      ),
      // Điểm bán đang không còn món nào (chưa ghi nhập hàng / bán hết sạch)
      this.ds.query(
        `SELECT w.id AS "warehouseId", w.name
         FROM warehouses w
         WHERE w.is_active AND w.is_sales_point
           AND NOT EXISTS (SELECT 1 FROM stocks s JOIN products p ON p.id = s.product_id
                           WHERE s.warehouse_id = w.id AND p.is_active AND s.quantity > 0)
         ORDER BY w.name`,
      ),
    ]);

    return {
      totals: num(totals[0]),
      donations: num(donations[0]),
      byDay: byDay.map(num),
      topProducts: topProducts.map(num),
      byWarehouse: byWarehouse.map(num),
      lowStock,
      emptyPoints: emptyPoints as { warehouseId: number; name: string }[],
      pendingTransfers: pendingTransfers[0].count as number,
      byHour: byHour.map(num),
    };
  }

  /** Số liệu theo từng ngày (giờ Việt Nam): tiền, lãi, quyên góp và chi tiết từng mặt hàng */
  async daily(from: string | null, to: string | null): Promise<DailyRow[]> {
    const p = [from, to];
    const day = (col: string) => `to_char(${col} AT TIME ZONE '${TZ}', 'YYYY-MM-DD')`;
    const [sales, items, donations] = await Promise.all([
      this.ds.query(
        `SELECT ${day('o.created_at')} AS date, COUNT(*)::int AS orders,
                COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_method = 'CASH'), 0)::int AS cash,
                COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_method = 'TRANSFER'), 0)::int AS transfer,
                SUM(o.total_amount)::int AS revenue,
                COALESCE(SUM((SELECT SUM(i.line_total - i.unit_cost * i.quantity) FROM order_items i WHERE i.order_id = o.id)), 0)::int AS profit
         FROM orders o WHERE o.status = 'PAID' AND ${this.range('o.created_at')}
         GROUP BY 1`,
        p,
      ),
      this.ds.query(
        `SELECT ${day('o.created_at')} AS date, p.id AS "productId", p.name, p.unit,
                SUM(i.quantity)::int AS quantity, SUM(i.line_total)::int AS revenue
         FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
         WHERE o.status = 'PAID' AND ${this.range('o.created_at')}
         GROUP BY 1, p.id ORDER BY 1, quantity DESC`,
        p,
      ),
      this.ds.query(
        `SELECT ${day('created_at')} AS date,
                COALESCE(SUM(amount) FILTER (WHERE payment_method = 'CASH'), 0)::int AS "donationCash",
                COALESCE(SUM(amount) FILTER (WHERE payment_method = 'TRANSFER'), 0)::int AS "donationTransfer"
         FROM donations WHERE status = 'CONFIRMED' AND ${this.range('created_at')}
         GROUP BY 1`,
        p,
      ),
    ]);

    const map = new Map<string, DailyRow>();
    const get = (date: string) => {
      let r = map.get(date);
      if (!r) {
        r = { date, orders: 0, cash: 0, transfer: 0, revenue: 0, profit: 0, donationCash: 0, donationTransfer: 0, items: [] };
        map.set(date, r);
      }
      return r;
    };
    for (const s of sales) Object.assign(get(s.date), s);
    for (const d of donations) Object.assign(get(d.date), d);
    for (const { date, ...it } of items) get(date).items.push(it as ItemStat);
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Số liệu theo từng ca (lọc theo giờ mở ca) */
  async shifts(from: string | null, to: string | null, warehouseId: number | null = null): Promise<ShiftRow[]> {
    const p = [from, to, warehouseId];
    const rows: Omit<ShiftRow, 'items' | 'expectedCash' | 'cashDifference' | 'transferDifference'>[] & Record<string, unknown>[] =
      await this.ds.query(
        `SELECT s.id AS "shiftId", to_char(s.opened_at AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS date,
                w.name AS "warehouseName", u.full_name AS "leadName", s.opened_at AS "openedAt", s.closed_at AS "closedAt",
                s.status::text AS status, s.opening_cash AS "openingCash", s.closing_cash_expected AS "closingCashExpected",
                s.closing_cash_counted AS "closingCashCounted", s.closing_transfer_counted AS "closingTransferCounted",
                COALESCE(o.orders, 0)::int AS orders, COALESCE(o.cancelled, 0)::int AS "cancelledOrders",
                COALESCE(o.cash, 0)::int AS cash, COALESCE(o.transfer, 0)::int AS transfer,
                COALESCE(o.missing, 0)::int AS "transferMissingBills",
                COALESCE(d.cash, 0)::int AS "donationCash", COALESCE(d.transfer, 0)::int AS "donationTransfer"
         FROM shifts s
         JOIN warehouses w ON w.id = s.warehouse_id
         JOIN users u ON u.id = s.lead_id
         LEFT JOIN LATERAL (
           SELECT COUNT(*) FILTER (WHERE status = 'PAID') AS orders,
                  COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
                  SUM(total_amount) FILTER (WHERE status = 'PAID' AND payment_method = 'CASH') AS cash,
                  SUM(total_amount) FILTER (WHERE status = 'PAID' AND payment_method = 'TRANSFER') AS transfer,
                  COUNT(*) FILTER (WHERE status = 'PAID' AND payment_method = 'TRANSFER'
                                   AND bank_amount IS NULL
                                   AND NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.order_id = orders.id)) AS missing
           FROM orders WHERE shift_id = s.id
         ) o ON true
         LEFT JOIN LATERAL (
           SELECT SUM(amount) FILTER (WHERE payment_method = 'CASH') AS cash,
                  SUM(amount) FILTER (WHERE payment_method = 'TRANSFER') AS transfer
           FROM donations WHERE shift_id = s.id AND status = 'CONFIRMED'
         ) d ON true
         WHERE ${this.range('s.opened_at')} AND ($3::int IS NULL OR s.warehouse_id = $3)
         ORDER BY s.opened_at`,
        p,
      );
    if (!rows.length) return [];

    const items: (ItemStat & { shiftId: number })[] = await this.ds.query(
      `SELECT o.shift_id AS "shiftId", p.id AS "productId", p.name, p.unit,
              SUM(i.quantity)::int AS quantity, SUM(i.line_total)::int AS revenue
       FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
       WHERE o.status = 'PAID' AND o.shift_id = ANY($1)
       GROUP BY 1, p.id ORDER BY quantity DESC`,
      [rows.map((r) => r.shiftId)],
    );
    const byShift = new Map<number, ItemStat[]>();
    for (const { shiftId, ...it } of items) {
      if (!byShift.has(shiftId)) byShift.set(shiftId, []);
      byShift.get(shiftId)!.push(it);
    }

    return rows.map((r) => {
      const { closingCashExpected, ...rest } = r as typeof r & { closingCashExpected: number | null };
      const expectedCash = closingCashExpected ?? r.openingCash + r.cash + r.donationCash;
      return {
        ...(rest as unknown as ShiftRow),
        revenue: r.cash + r.transfer,
        expectedCash,
        cashDifference: r.closingCashCounted === null ? null : r.closingCashCounted - expectedCash,
        transferDifference: r.closingTransferCounted === null ? null : r.closingTransferCounted - r.transfer,
        items: byShift.get(r.shiftId) ?? [],
      };
    });
  }

  /** Từng dòng hàng của từng đơn – sheet "Chi tiết đơn" */
  orderLines(from: string | null, to: string | null) {
    return this.ds.query(
      `SELECT o.created_at AS "createdAt", o.code, w.name AS "warehouseName", o.shift_id AS "shiftId",
              cu.full_name AS "sellerName", o.buyer_name AS "buyerName", o.buyer_phone AS "buyerPhone",
              p.name AS "productName", i.quantity, i.unit_price AS "unitPrice", i.line_total AS "lineTotal",
              o.payment_method::text AS "paymentMethod", o.status::text AS status, fu.full_name AS "confirmedByName",
              EXISTS (SELECT 1 FROM payment_bills b WHERE b.order_id = o.id) AS "hasBill"
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       JOIN products p ON p.id = i.product_id
       JOIN warehouses w ON w.id = o.warehouse_id
       JOIN users cu ON cu.id = o.created_by_id
       LEFT JOIN users fu ON fu.id = o.confirmed_by_id
       WHERE ${this.range('o.created_at')}
       ORDER BY o.created_at, o.id, i.id`,
      [from, to],
    );
  }

  donationRows(from: string | null, to: string | null) {
    return this.ds.query(
      `SELECT d.created_at AS "createdAt", d.code, d.donor_name AS "donorName", d.donor_phone AS "donorPhone",
              d.amount, d.payment_method::text AS "paymentMethod", d.status::text AS status, d.shift_id AS "shiftId",
              u.full_name AS "createdByName",
              EXISTS (SELECT 1 FROM payment_bills b WHERE b.donation_id = d.id) AS "hasBill"
       FROM donations d JOIN users u ON u.id = d.created_by_id
       WHERE ${this.range('d.created_at')}
       ORDER BY d.created_at`,
      [from, to],
    );
  }
}
