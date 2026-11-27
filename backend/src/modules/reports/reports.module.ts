import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsISO8601, IsOptional } from 'class-validator';
import { DataSource } from 'typeorm';
import { AdminOnly } from '../../common/auth';

class RangeQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

/** Múi giờ để gom doanh thu theo ngày */
const TZ = 'Asia/Ho_Chi_Minh';

@Injectable()
export class ReportsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async dashboard(q: RangeQueryDto) {
    const from = q.from ?? null;
    const to = q.to ?? null;
    // Điều kiện thời gian dùng chung; $1 = from, $2 = to
    const range = (col: string) =>
      `($1::timestamptz IS NULL OR ${col} >= $1) AND ($2::timestamptz IS NULL OR ${col} <= $2)`;
    const p = [from, to];

    const [totals, donations, byDay, topProducts, byWarehouse, lowStock, pendingTransfers] =
      await Promise.all([
        this.ds.query(
          `SELECT
             COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID'), 0)::bigint AS "revenue",
             COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'CASH'), 0)::bigint AS "cashRevenue",
             COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PAID' AND o.payment_method = 'TRANSFER'), 0)::bigint AS "transferRevenue",
             COUNT(*) FILTER (WHERE o.status = 'PAID')::int AS "paidOrders",
             COUNT(*) FILTER (WHERE o.status = 'PENDING_PAYMENT')::int AS "pendingOrders",
             COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'PENDING_PAYMENT'), 0)::bigint AS "pendingAmount",
             COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS "cancelledOrders",
             COALESCE((SELECT SUM(i.line_total - i.unit_cost * i.quantity)
                       FROM order_items i JOIN orders o2 ON o2.id = i.order_id
                       WHERE o2.status = 'PAID' AND ${range('o2.created_at')}), 0)::bigint AS "grossProfit"
           FROM orders o
           WHERE ${range('o.created_at')}`,
          p,
        ),
        this.ds.query(
          `SELECT
             COALESCE(SUM(amount) FILTER (WHERE type = 'MONEY'), 0)::bigint AS "moneyTotal",
             COUNT(*) FILTER (WHERE type = 'MONEY')::int AS "moneyCount",
             COUNT(*) FILTER (WHERE type = 'ITEM')::int AS "itemCount"
           FROM donations WHERE ${range('created_at')}`,
          p,
        ),
        this.ds.query(
          `SELECT to_char(date_trunc('day', created_at AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS "date",
                  SUM(total_amount)::bigint AS "revenue", COUNT(*)::int AS "orders"
           FROM orders WHERE status = 'PAID' AND ${range('created_at')}
           GROUP BY 1 ORDER BY 1`,
          p,
        ),
        this.ds.query(
          `SELECT p.id AS "productId", p.name, p.unit,
                  SUM(i.quantity)::int AS "quantity", SUM(i.line_total)::bigint AS "revenue"
           FROM order_items i
           JOIN orders o ON o.id = i.order_id
           JOIN products p ON p.id = i.product_id
           WHERE o.status = 'PAID' AND ${range('o.created_at')}
           GROUP BY p.id ORDER BY "revenue" DESC LIMIT 10`,
          p,
        ),
        this.ds.query(
          `SELECT w.id AS "warehouseId", w.name,
                  COALESCE(SUM(o.total_amount), 0)::bigint AS "revenue", COUNT(o.id)::int AS "orders"
           FROM warehouses w
           LEFT JOIN orders o ON o.warehouse_id = w.id AND o.status = 'PAID' AND ${range('o.created_at')}
           WHERE w.is_sales_point
           GROUP BY w.id ORDER BY "revenue" DESC`,
          p,
        ),
        this.ds.query(
          `SELECT p.id AS "productId", p.name, p.unit, w.id AS "warehouseId", w.name AS "warehouseName",
                  COALESCE(s.quantity, 0)::int AS "quantity", p.low_stock_threshold AS "threshold"
           FROM products p
           CROSS JOIN warehouses w
           LEFT JOIN stocks s ON s.product_id = p.id AND s.warehouse_id = w.id
           WHERE p.is_active AND w.is_active AND w.is_sales_point
             AND COALESCE(s.quantity, 0) <= p.low_stock_threshold
           ORDER BY "quantity", p.name LIMIT 50`,
        ),
        this.ds.query(`SELECT COUNT(*)::int AS count FROM stock_transfers WHERE status = 'IN_TRANSIT'`),
      ]);

    const num = (o: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v]));

    return {
      totals: num(totals[0]),
      donations: num(donations[0]),
      byDay: byDay.map(num),
      topProducts: topProducts.map(num),
      byWarehouse: byWarehouse.map(num),
      lowStock,
      pendingTransfers: pendingTransfers[0].count as number,
    };
  }
}

@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @AdminOnly()
  @Get('dashboard')
  dashboard(@Query() q: RangeQueryDto) {
    return this.service.dashboard(q);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
