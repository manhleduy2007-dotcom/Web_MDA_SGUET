import { DownloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Card, Col, DatePicker, Row, Select, Space, Statistic, Table, Tabs, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from '../../utils/dayjs';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get } from '../../api/client';
import type { DailyRow, ItemStat, ShiftReportRow } from '../../api/types';
import { useWarehouses } from '../../hooks/queries';
import { downloadFile } from '../../utils/files';
import { dateTime, money } from '../../utils/format';
import { CheckOutlined } from '@ant-design/icons';

const sum = <T,>(rows: readonly T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);

function ItemsMini({ items }: { items: ItemStat[] }) {
  if (!items.length) return <Typography.Text type="secondary">Chưa bán món nào</Typography.Text>;
  return (
    <Table<ItemStat>
      rowKey="productId"
      size="small"
      pagination={false}
      dataSource={items}
      style={{ maxWidth: 520 }}
      columns={[
        { title: 'Mặt hàng', dataIndex: 'name' },
        { title: 'SL', dataIndex: 'quantity', align: 'right', render: (v, r) => `${v} ${r.unit}` },
        { title: 'Thành tiền', dataIndex: 'revenue', align: 'right', render: money },
      ]}
    />
  );
}

const Diff = ({ v }: { v: number | null }) =>
  v === null ? <>—</> : v === 0 ? <span className="stat-diff-pos"><CheckOutlined aria-hidden /> 0</span> : <b className="stat-diff-neg">{money(v)}</b>;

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
      <Row justify="space-between" align="middle" gutter={[8, 8]} style={{ marginBottom: 16 }}>
        <Col>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Báo cáo
          </Typography.Title>
        </Col>
        <Col>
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
            <Button type="primary" icon={<DownloadOutlined />} loading={exporting} onClick={exportExcel}>
              Xuất Excel
            </Button>
          </Space>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title="Doanh thu" value={totals.revenue} suffix="đ" groupSeparator="." />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title="Lãi bán hàng" value={totals.profit} suffix="đ" groupSeparator="." />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title="Quyên góp" value={totals.donations} suffix="đ" groupSeparator="." />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title="Số đơn" value={totals.orders} />
          </Card>
        </Col>
      </Row>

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
                    { title: 'Ngày', dataIndex: 'date', render: (v) => dayjs(v).format('DD/MM/YYYY') },
                    { title: 'Số đơn', dataIndex: 'orders', align: 'right' },
                    { title: 'Số món', key: 'qty', align: 'right', render: (_, d) => sum(d.items, (i) => i.quantity) },
                    { title: 'Tiền mặt', dataIndex: 'cash', align: 'right', render: money },
                    { title: 'Chuyển khoản', dataIndex: 'transfer', align: 'right', render: money },
                    { title: 'Doanh thu', dataIndex: 'revenue', align: 'right', render: (v) => <b>{money(v)}</b> },
                    { title: 'Lãi', dataIndex: 'profit', align: 'right', render: money },
                    { title: 'Quyên góp', key: 'qg', align: 'right', render: (_, d) => money(d.donationCash + d.donationTransfer) },
                  ]}
                  summary={(rows) =>
                    rows.length > 1 ? (
                      <Table.Summary.Row style={{ fontWeight: 600 }}>
                        <Table.Summary.Cell index={0} />
                        <Table.Summary.Cell index={1}>Tổng</Table.Summary.Cell>
                        <Table.Summary.Cell index={2} align="right">{sum(rows, (r) => r.orders)}</Table.Summary.Cell>
                        <Table.Summary.Cell index={3} align="right">{sum(rows, (r) => sum(r.items, (i) => i.quantity))}</Table.Summary.Cell>
                        <Table.Summary.Cell index={4} align="right">{money(sum(rows, (r) => r.cash))}</Table.Summary.Cell>
                        <Table.Summary.Cell index={5} align="right">{money(sum(rows, (r) => r.transfer))}</Table.Summary.Cell>
                        <Table.Summary.Cell index={6} align="right">{money(sum(rows, (r) => r.revenue))}</Table.Summary.Cell>
                        <Table.Summary.Cell index={7} align="right">{money(sum(rows, (r) => r.profit))}</Table.Summary.Cell>
                        <Table.Summary.Cell index={8} align="right">{money(sum(rows, (r) => r.donationCash + r.donationTransfer))}</Table.Summary.Cell>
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
                      render: (_: unknown, p: (typeof pivot)[number]) => p.byDay[d.date] ?? <Typography.Text type="secondary">0</Typography.Text>,
                    })),
                    { title: 'Tổng SL', dataIndex: 'qty', align: 'right', render: (v, p) => <b>{v} {p.unit}</b> },
                    { title: 'Doanh thu', dataIndex: 'revenue', align: 'right', render: money },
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
                      { title: 'Ca', dataIndex: 'shiftId', render: (id) => <Link to={`/shifts/${id}`}>#{id}</Link> },
                      { title: 'Vào ca lúc', dataIndex: 'openedAt', render: dateTime },
                      { title: 'Điểm bán', dataIndex: 'warehouseName' },
                      { title: 'Trưởng ca', dataIndex: 'leadName' },
                      { title: 'Đơn', dataIndex: 'orders', align: 'right' },
                      { title: 'Tiền mặt', dataIndex: 'cash', align: 'right', render: money },
                      { title: 'Chuyển khoản', dataIndex: 'transfer', align: 'right', render: money },
                      { title: 'Doanh thu', dataIndex: 'revenue', align: 'right', render: (v) => <b>{money(v)}</b> },
                      { title: 'Quyên góp', key: 'qg', align: 'right', render: (_, s) => money(s.donationCash + s.donationTransfer) },
                      { title: 'Lệch TM', dataIndex: 'cashDifference', align: 'right', render: (v) => <Diff v={v} /> },
                      { title: 'Lệch CK', dataIndex: 'transferDifference', align: 'right', render: (v) => <Diff v={v} /> },
                      {
                        title: 'Thiếu bill',
                        dataIndex: 'transferMissingBills',
                        align: 'right',
                        render: (v) => (v ? <Tag color="orange">{v}</Tag> : '—'),
                      },
                      { title: 'TT', dataIndex: 'status', render: (v) => (v === 'OPEN' ? <Tag color="processing">Đang mở</Tag> : <Tag>Đã kết</Tag>) },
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
