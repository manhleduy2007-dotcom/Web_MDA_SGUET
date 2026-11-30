import { useQuery } from '@tanstack/react-query';
import { App, Button, Card, DatePicker, Select, Space, Table, Tabs, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get } from '../../api/client';
import type { DailyRow, ItemStat, ShiftReportRow } from '../../api/types';
import { useWarehouses } from '../../hooks/queries';
import { downloadFile } from '../../utils/files';
import { dateTime, money } from '../../utils/format';

const sum = <T,>(rows: readonly T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);

function ItemsMini({ items }: { items: ItemStat[] }) {
  if (!items.length) return <span style={{ color: 'var(--text-muted)' }}>Chưa bán món nào</span>;
  return (
    <Table<ItemStat>
      rowKey="productId"
      size="small"
      pagination={false}
      dataSource={items}
      style={{ maxWidth: 520 }}
      columns={[
        { title: 'Mặt hàng', dataIndex: 'name' },
        {
          title: 'SL',
          dataIndex: 'quantity',
          align: 'right',
          render: (v, r) => (
            <span className="num">
              {v} {r.unit}
            </span>
          ),
        },
        {
          title: 'Thành tiền',
          dataIndex: 'revenue',
          align: 'right',
          render: (v: number) => <span className="num">{money(v)}</span>,
        },
      ]}
    />
  );
}

const Diff = ({ v }: { v: number | null }) =>
  v === null ? (
    <span className="num">—</span>
  ) : v === 0 ? (
    <span className="stat-diff-pos num" style={{ fontWeight: 700 }}>
      0
    </span>
  ) : (
    <b className="stat-diff-neg num">{money(v)}</b>
  );

export default function ReportsPage() {
  const { message } = App.useApp();
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().subtract(6, 'day'), dayjs()]);
  const [warehouseId, setWarehouseId] = useState<number>();
  const [exporting, setExporting] = useState(false);
  const { data: warehouses = [] } = useWarehouses();
  const params = { from: range[0].startOf('day').toISOString(), to: range[1].endOf('day').toISOString() };

  const { data: daily = [], isFetching: loadingDaily } = useQuery({
    queryKey: ['reports', 'daily', params],
    queryFn: () => get<DailyRow[]>('/reports/daily', params),
  });
  const { data: shifts = [], isFetching: loadingShifts } = useQuery({
    queryKey: ['reports', 'shifts', params, warehouseId],
    queryFn: () => get<ShiftReportRow[]>('/reports/shifts', { ...params, warehouseId }),
  });

  // Bảng chéo: mặt hàng × ngày
  const pivot = useMemo(() => {
    const products = new Map<number, { productId: number; name: string; unit: string; byDay: Record<string, number>; qty: number; revenue: number }>();
    for (const d of daily)
      for (const it of d.items) {
        const p = products.get(it.productId) ?? { productId: it.productId, name: it.name, unit: it.unit, byDay: {}, qty: 0, revenue: 0 };
        p.byDay[d.date] = it.quantity;
        p.qty += it.quantity;
        p.revenue += it.revenue;
        products.set(it.productId, p);
      }
    return [...products.values()].sort((a, b) => b.qty - a.qty);
  }, [daily]);

  const totals = {
    revenue: sum(daily, (d) => d.revenue),
    profit: sum(daily, (d) => d.profit),
    donations: sum(daily, (d) => d.donationCash + d.donationTransfer),
    orders: sum(daily, (d) => d.orders),
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadFile('/reports/export.xlsx', params, `bao-cao-mda-${range[0].format('DDMM')}-${range[1].format('DDMM')}.xlsx`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Báo cáo</h1>
        <Space wrap>
          <DatePicker.RangePicker
            value={range}
            onChange={(v) => v?.[0] && v[1] && setRange([v[0], v[1]])}
            format="DD/MM/YYYY"
            allowClear={false}
            presets={[
              { label: 'Hôm nay', value: [dayjs(), dayjs()] },
              { label: 'Hôm qua', value: [dayjs().subtract(1, 'day'), dayjs().subtract(1, 'day')] },
              { label: '7 ngày', value: [dayjs().subtract(6, 'day'), dayjs()] },
              { label: '30 ngày', value: [dayjs().subtract(29, 'day'), dayjs()] },
            ]}
          />
          <Button type="primary" loading={exporting} onClick={exportExcel}>
            Xuất Excel
          </Button>
        </Space>
      </div>

      <div className="ledger-strip" style={{ marginBottom: 16 }}>
        <div className="ledger-cell primary">
          <div className="ledger-label">Doanh thu</div>
          <div className="ledger-value num">{money(totals.revenue)}</div>
        </div>
        <div className="ledger-cell">
          <div className="ledger-label">Lãi bán hàng</div>
          <div className="ledger-value num">{money(totals.profit)}</div>
        </div>
        <div className="ledger-cell">
          <div className="ledger-label">Quyên góp</div>
          <div className="ledger-value num">{money(totals.donations)}</div>
        </div>
        <div className="ledger-cell">
          <div className="ledger-label">Số đơn</div>
          <div className="ledger-value num">{totals.orders}</div>
        </div>
      </div>

      <Card>
        <Tabs
          items={[
            {
              key: 'day',
              label: 'Theo ngày',
              children: (
                <Table<DailyRow>
                  rowKey="date"
                  loading={loadingDaily}
                  dataSource={daily}
                  pagination={false}
                  scroll={{ x: 900 }}
                  expandable={{ expandedRowRender: (d) => <ItemsMini items={d.items} /> }}
                  columns={[
                    {
                      title: 'Ngày',
                      dataIndex: 'date',
                      render: (v) => <span className="num">{dayjs(v).format('DD/MM/YYYY')}</span>,
                    },
                    {
                      title: 'Số đơn',
                      dataIndex: 'orders',
                      align: 'right',
                      render: (v: number) => <span className="num">{v}</span>,
                    },
                    {
                      title: 'Số món',
                      key: 'qty',
                      align: 'right',
                      render: (_, d) => <span className="num">{sum(d.items, (i) => i.quantity)}</span>,
                    },
                    {
                      title: 'Tiền mặt',
                      dataIndex: 'cash',
                      align: 'right',
                      render: (v: number) => <span className="num">{money(v)}</span>,
                    },
                    {
                      title: 'Chuyển khoản',
                      dataIndex: 'transfer',
                      align: 'right',
                      render: (v: number) => <span className="num">{money(v)}</span>,
                    },
                    {
                      title: 'Doanh thu',
                      dataIndex: 'revenue',
                      align: 'right',
                      render: (v: number) => (
                        <b className="num font-display" style={{ color: 'var(--brand-dark)' }}>
                          {money(v)}
                        </b>
                      ),
                    },
                    {
                      title: 'Lãi',
                      dataIndex: 'profit',
                      align: 'right',
                      render: (v: number) => <span className="num">{money(v)}</span>,
                    },
                    {
                      title: 'Quyên góp',
                      key: 'qg',
                      align: 'right',
                      render: (_, d) => <span className="num">{money(d.donationCash + d.donationTransfer)}</span>,
                    },
                  ]}
                  summary={(rows) =>
                    rows.length > 1 ? (
                      <Table.Summary.Row style={{ fontWeight: 700, background: 'var(--surface-subtle)' }}>
                        <Table.Summary.Cell index={0} />
                        <Table.Summary.Cell index={1}>Tổng</Table.Summary.Cell>
                        <Table.Summary.Cell index={2} align="right">
                          <span className="num">{sum(rows, (r) => r.orders)}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={3} align="right">
                          <span className="num">{sum(rows, (r) => sum(r.items, (i) => i.quantity))}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={4} align="right">
                          <span className="num">{money(sum(rows, (r) => r.cash))}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={5} align="right">
                          <span className="num">{money(sum(rows, (r) => r.transfer))}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={6} align="right">
                          <span className="num">{money(sum(rows, (r) => r.revenue))}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={7} align="right">
                          <span className="num">{money(sum(rows, (r) => r.profit))}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={8} align="right">
                          <span className="num">{money(sum(rows, (r) => r.donationCash + r.donationTransfer))}</span>
                        </Table.Summary.Cell>
                      </Table.Summary.Row>
                    ) : null
                  }
                />
              ),
            },
            {
              key: 'items',
              label: 'Số lượng từng món',
              children: (
                <Table
                  rowKey="productId"
                  loading={loadingDaily}
                  dataSource={pivot}
                  pagination={false}
                  scroll={{ x: 300 + daily.length * 90 }}
                  columns={[
                    { title: 'Mặt hàng', dataIndex: 'name', fixed: 'left' },
                    ...daily.map((d) => ({
                      title: dayjs(d.date).format('DD/MM'),
                      key: d.date,
                      align: 'right' as const,
                      render: (_: unknown, p: (typeof pivot)[number]) =>
                        p.byDay[d.date] !== undefined ? (
                          <span className="num">{p.byDay[d.date]}</span>
                        ) : (
                          <span className="num" style={{ color: 'var(--text-faint)' }}>
                            0
                          </span>
                        ),
                    })),
                    {
                      title: 'Tổng SL',
                      dataIndex: 'qty',
                      align: 'right',
                      render: (v, p) => (
                        <b className="num">
                          {v} {p.unit}
                        </b>
                      ),
                    },
                    {
                      title: 'Doanh thu',
                      dataIndex: 'revenue',
                      align: 'right',
                      render: (v: number) => <span className="num">{money(v)}</span>,
                    },
                  ]}
                />
              ),
            },
            {
              key: 'shift',
              label: 'Theo ca',
              children: (
                <>
                  <Select
                    allowClear
                    placeholder="Tất cả điểm bán"
                    style={{ width: 240, marginBottom: 12 }}
                    value={warehouseId}
                    onChange={setWarehouseId}
                    options={warehouses.filter((w) => w.isSalesPoint).map((w) => ({ value: w.id, label: w.name }))}
                  />
                  <Table<ShiftReportRow>
                    rowKey="shiftId"
                    loading={loadingShifts}
                    dataSource={shifts}
                    pagination={{ pageSize: 30, hideOnSinglePage: true }}
                    scroll={{ x: 1200 }}
                    expandable={{ expandedRowRender: (s) => <ItemsMini items={s.items} /> }}
                    columns={[
                      {
                        title: 'Ca',
                        dataIndex: 'shiftId',
                        render: (id) => (
                          <Link to={`/shifts/${id}`} className="num">
                            #{id}
                          </Link>
                        ),
                      },
                      {
                        title: 'Mở ca',
                        dataIndex: 'openedAt',
                        render: (v: string) => <span className="num">{dateTime(v)}</span>,
                      },
                      { title: 'Điểm bán', dataIndex: 'warehouseName' },
                      { title: 'Trưởng ca', dataIndex: 'leadName' },
                      {
                        title: 'Đơn',
                        dataIndex: 'orders',
                        align: 'right',
                        render: (v: number) => <span className="num">{v}</span>,
                      },
                      {
                        title: 'Tiền mặt',
                        dataIndex: 'cash',
                        align: 'right',
                        render: (v: number) => <span className="num">{money(v)}</span>,
                      },
                      {
                        title: 'Chuyển khoản',
                        dataIndex: 'transfer',
                        align: 'right',
                        render: (v: number) => <span className="num">{money(v)}</span>,
                      },
                      {
                        title: 'Doanh thu',
                        dataIndex: 'revenue',
                        align: 'right',
                        render: (v: number) => (
                          <b className="num font-display" style={{ color: 'var(--brand-dark)' }}>
                            {money(v)}
                          </b>
                        ),
                      },
                      {
                        title: 'Quyên góp',
                        key: 'qg',
                        align: 'right',
                        render: (_, s) => <span className="num">{money(s.donationCash + s.donationTransfer)}</span>,
                      },
                      { title: 'Lệch TM', dataIndex: 'cashDifference', align: 'right', render: (v) => <Diff v={v} /> },
                      { title: 'Lệch CK', dataIndex: 'transferDifference', align: 'right', render: (v) => <Diff v={v} /> },
                      {
                        title: 'Thiếu bill',
                        dataIndex: 'transferMissingBills',
                        align: 'right',
                        render: (v) => (v ? <Tag color="orange" className="num">{v}</Tag> : <span className="num">—</span>),
                      },
                      {
                        title: 'TT',
                        dataIndex: 'status',
                        render: (v) => (v === 'OPEN' ? <Tag color="green">Đang mở</Tag> : <Tag>Đã kết</Tag>),
                      },
                    ]}
                  />
                </>
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
