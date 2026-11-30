import { Empty, Grid, Pagination, Spin, Table } from 'antd';
import type { TablePaginationConfig, TableProps } from 'antd';
import type { ReactNode } from 'react';

type Props<T> = TableProps<T> & {
  /** Cách hiển thị 1 dòng dưới dạng thẻ trên điện thoại */
  renderCard: (record: T, index: number) => ReactNode;
  /** Màn hình hẹp hơn breakpoint này thì dùng thẻ (mặc định: dưới md = 768px) */
  cardBelow?: 'md' | 'lg';
};

/**
 * Bảng trên máy tính, danh sách thẻ trên điện thoại.
 * Dùng chung props của antd Table (dataSource, loading, pagination...) để 2 chế độ luôn giống dữ liệu.
 */
export default function ResponsiveTable<T extends object>({ renderCard, cardBelow = 'md', ...table }: Props<T>) {
  const screens = Grid.useBreakpoint();
  const asCards = cardBelow === 'lg' ? !screens.lg : !screens.md;
  if (!asCards) return <Table<T> {...table} />;

  const data = (table.dataSource ?? []) as readonly T[];
  const p = table.pagination as TablePaginationConfig | false | undefined;
  const loading = typeof table.loading === 'object' ? !!table.loading.spinning : !!table.loading;
  const rowKey = table.rowKey;
  const keyOf = (r: T, i: number) =>
    typeof rowKey === 'function' ? rowKey(r, i) : rowKey ? String((r as Record<string, unknown>)[rowKey as string]) : String(i);

  // Phân trang phía client khi Table không có total (dữ liệu đã có đủ)
  const serverSide = !!p && p.total !== undefined && !!p.onChange;
  const pageSize = (p && p.pageSize) || 10;
  const current = (p && p.current) || 1;
  const visible = p && !serverSide && data.length > pageSize ? data.slice((current - 1) * pageSize, current * pageSize) : data;

  return (
    <Spin spinning={loading}>
      {!data.length ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={(table.locale?.emptyText as ReactNode) ?? 'Không có dữ liệu'} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visible.map((r, i) => (
            <div key={keyOf(r, i)} className="m-card">
              {renderCard(r, i)}
            </div>
          ))}
        </div>
      )}
      {p && (p.total ?? data.length) > pageSize && (
        <Pagination
          simple
          style={{ marginTop: 14, textAlign: 'center' }}
          current={current}
          pageSize={pageSize}
          total={p.total ?? data.length}
          onChange={(page, size) => p.onChange?.(page, size)}
        />
      )}
    </Spin>
  );
}

/** Dòng "nhãn – giá trị" trong thẻ */
export function CardRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, padding: '2px 0' }}>
      <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{label}</span>
      <span style={{ textAlign: 'right', minWidth: 0 }}>{children}</span>
    </div>
  );
}
