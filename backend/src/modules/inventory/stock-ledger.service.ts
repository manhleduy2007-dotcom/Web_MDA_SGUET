import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { MovementType, Product, StockMovement, Warehouse } from '../../database/entities';

export interface StockChange {
  warehouseId: number;
  productId: number;
  /** + nhập, - xuất */
  delta: number;
  type: MovementType;
  userId: number;
  referenceType?: string;
  referenceId?: number;
  note?: string | null;
}

export interface QtyLine {
  productId: number;
  quantity: number;
}

/** Gộp các dòng trùng mặt hàng và sắp xếp theo productId (thứ tự khoá cố định → tránh deadlock) */
export function normalizeLines<T extends QtyLine>(lines: T[]): T[] {
  const map = new Map<number, T>();
  for (const l of lines) {
    const existing = map.get(l.productId);
    if (existing) existing.quantity += l.quantity;
    else map.set(l.productId, { ...l });
  }
  return [...map.values()].sort((a, b) => a.productId - b.productId);
}

/**
 * Điểm DUY NHẤT thay đổi tồn kho. Luôn gọi bên trong transaction.
 * - Xuất: UPDATE có điều kiện quantity >= n  → an toàn khi nhiều người bán cùng lúc.
 * - Nhập: UPSERT.
 * - Mỗi thay đổi ghi 1 dòng vào sổ cái stock_movements.
 */
@Injectable()
export class StockLedgerService {
  async apply(em: EntityManager, c: StockChange): Promise<number> {
    if (!Number.isInteger(c.delta) || c.delta === 0) {
      throw new BadRequestException('Số lượng thay đổi không hợp lệ');
    }

    let balance: number;
    if (c.delta < 0) {
      // Driver pg của TypeORM trả UPDATE ... RETURNING dưới dạng [rows, rowCount]
      const [rows]: [{ quantity: number }[], number] = await em.query(
        `UPDATE stocks SET quantity = quantity + $3, updated_at = now()
         WHERE warehouse_id = $1 AND product_id = $2 AND quantity >= $4
         RETURNING quantity`,
        [c.warehouseId, c.productId, c.delta, -c.delta],
      );
      if (!rows.length) {
        const [product, current] = await Promise.all([
          em.findOne(Product, { where: { id: c.productId }, select: ['name'] }),
          em.query(`SELECT quantity FROM stocks WHERE warehouse_id = $1 AND product_id = $2`, [
            c.warehouseId,
            c.productId,
          ]),
        ]);
        const have = current[0]?.quantity ?? 0;
        throw new BadRequestException(
          `Không đủ hàng "${product?.name ?? c.productId}": tồn ${have}, cần ${-c.delta}`,
        );
      }
      balance = rows[0].quantity;
    } else {
      const rows: { quantity: number }[] = await em.query(
        `INSERT INTO stocks (warehouse_id, product_id, quantity, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (warehouse_id, product_id)
         DO UPDATE SET quantity = stocks.quantity + EXCLUDED.quantity, updated_at = now()
         RETURNING quantity`,
        [c.warehouseId, c.productId, c.delta],
      );
      balance = rows[0].quantity;
    }

    await em.insert(StockMovement, {
      type: c.type,
      warehouseId: c.warehouseId,
      productId: c.productId,
      quantity: c.delta,
      balanceAfter: balance,
      referenceType: c.referenceType ?? null,
      referenceId: c.referenceId ?? null,
      note: c.note ?? null,
      createdById: c.userId,
    });
    return balance;
  }

  async applyMany(em: EntityManager, changes: StockChange[]) {
    const sorted = [...changes].sort(
      (a, b) => a.warehouseId - b.warehouseId || a.productId - b.productId,
    );
    for (const c of sorted) await this.apply(em, c);
  }

  /** Kiểm tra mặt hàng tồn tại & đang bán; trả về map id → Product */
  async loadProducts(em: EntityManager, ids: number[], requireActive = true) {
    const products = await em.find(Product, { where: { id: In(ids) } });
    const map = new Map(products.map((p) => [p.id, p]));
    for (const id of ids) {
      const p = map.get(id);
      if (!p) throw new BadRequestException(`Mặt hàng #${id} không tồn tại`);
      if (requireActive && !p.isActive) throw new BadRequestException(`Mặt hàng "${p.name}" đã ngừng bán`);
    }
    return map;
  }

  async loadWarehouse(em: EntityManager, id: number) {
    const wh = await em.findOneBy(Warehouse, { id });
    if (!wh) throw new BadRequestException(`Kho #${id} không tồn tại`);
    if (!wh.isActive) throw new BadRequestException(`Kho "${wh.name}" đã ngừng hoạt động`);
    return wh;
  }
}
