import { InputNumber, Table, Typography } from 'antd';
import type { StockRow } from '../api/types';
import { CheckOutlined } from '@ant-design/icons';

export type CheckValues = Record<number, number | null>;

/** Bảng kiểm đếm hàng thực tế so với hệ thống (đầu ca / cuối ca) */
export default function StockCheckTable({
  rows,
  values,
  onChange,
}: {
  rows: StockRow[];
  values: CheckValues;
  onChange: (v: CheckValues) => void;
}) {
  return (
    <Table<StockRow>
      rowKey="productId"
      size="small"
      pagination={false}
      dataSource={rows}
      columns={[
        { title: 'Mặt hàng', dataIndex: 'name' },
        { title: 'Hệ thống', dataIndex: 'quantity', align: 'right', width: 90 },
        {
          title: 'Thực tế',
          key: 'actual',
          width: 110,
          render: (_, r) => (
            <InputNumber
              min={0}
              value={values[r.productId]}
              onChange={(v) => onChange({ ...values, [r.productId]: v })}
              style={{ width: 90 }}
              inputMode="numeric"
            />
          ),
        },
        {
          title: 'Lệch',
          key: 'diff',
          align: 'right',
          width: 70,
          render: (_, r) => {
            const v = values[r.productId];
            if (v === null || v === undefined) return '—';
            const d = v - r.quantity;
            return d === 0 ? (
              <CheckOutlined style={{ color: 'var(--ok)' }} aria-label="Khớp" />
            ) : (
              <Typography.Text strong className={d < 0 ? 'stat-diff-neg' : 'stat-diff-pos'}>
                {d > 0 ? `+${d}` : d}
              </Typography.Text>
            );
          },
        },
      ]}
    />
  );
}

export const checksPayload = (values: CheckValues) =>
  Object.entries(values)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([productId, actualQty]) => ({ productId: Number(productId), actualQty: actualQty as number }));
