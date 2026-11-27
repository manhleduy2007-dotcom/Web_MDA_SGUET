import { useQuery } from '@tanstack/react-query';
import { Alert, Card, Col, DatePicker, Empty, Progress, Row, Space, Statistic, Table, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../api/client';
import type { Dashboard } from '../../api/types';
import { money } from '../../utils/format';

function RevenueBars({ data }: { data: Dashboard['byDay'] }) {
  if (!data.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có doanh thu" />;
  const max = Math.max(...data.map((d) => d.revenue), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 180, overflowX: 'auto', paddingTop: 8 }}>
      {data.map((d) => (
        <div key={d.date} style={{ flex: '1 0 34px', textAlign: 'center' }} title={`${d.date}: ${money(d.revenue)} · ${d.orders} đơn`}>
          <div style={{ fontSize: 10, color: '#888', marginBottom: 2 }}>{Math.round(d.revenue / 1000)}k</div>
          <div style={{ height: (d.revenue / max) * 130, minHeight: 2, background: '#b5203a', borderRadius: '4px 4px 0 0' }} />
          <div style={{ fontSize: 11, marginTop: 4 }}>{dayjs(d.date).format('DD/MM')}</div>
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
  const params = range ? { from: range[0].startOf('day').toISOString(), to: range[1].endOf('day').toISOString() } : {};
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => get<Dashboard>('/reports/dashboard', params),
    refetchInterval: 60_000,
  });

  if (isLoading || !data) return <Card loading />;
  const { totals, donations } = data;
  const raised = totals.grossProfit + donations.moneyTotal;

  return (
    <>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }} gutter={[8, 8]}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Tổng quan
        </Typography.Title>
        <DatePicker.RangePicker value={range} onChange={(v) => setRange(v as [Dayjs, Dayjs] | null)} format="DD/MM/YYYY" allowClear />
      </Row>

      {(totals.pendingOrders > 0 || data.pendingTransfers > 0) && (
        <Space direction="vertical" style={{ width: '100%', marginBottom: 16 }}>
          {totals.pendingOrders > 0 && (
            <Alert type="warning" showIcon message={<>{totals.pendingOrders} đơn chờ thanh toán ({money(totals.pendingAmount)}) – <Link to="/orders">xem</Link></>} />
          )}
          {data.pendingTransfers > 0 && (
            <Alert type="info" showIcon message={<>{data.pendingTransfers} phiếu chuyển kho chưa nhận – <Link to="/inventory">xem</Link></>} />
          )}
        </Space>
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12} xl={6}>
          <Card style={{ background: 'linear-gradient(135deg,#b5203a,#e8836b)', color: '#fff' }}>
            <Statistic
              title={<span style={{ color: '#ffe' }}>Quỹ quyên góp (lãi bán hàng + tiền góp)</span>}
              value={raised}
              suffix="đ"
              groupSeparator="."
              valueStyle={{ color: '#fff', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} xl={6}>
          <Card>
            <Statistic title="Doanh thu" value={totals.revenue} suffix="đ" groupSeparator="." />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {totals.paidOrders} đơn · lãi {money(totals.grossProfit)}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={12} xl={6}>
          <Card>
            <Statistic title="Tiền quyên góp" value={donations.moneyTotal} suffix="đ" groupSeparator="." />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {donations.moneyCount} lượt{donations.pendingCount ? ` · ${donations.pendingCount} chờ xác nhận` : ""}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={6}>
          <Card>
            <Typography.Text type="secondary">Tiền mặt / Chuyển khoản</Typography.Text>
            <Progress
              percent={totals.revenue ? Math.round((totals.cashRevenue / totals.revenue) * 100) : 0}
              showInfo={false}
              strokeColor="#b5203a"
              trailColor="#1677ff"
            />
            <Typography.Text style={{ fontSize: 12 }}>
              💵 {money(totals.cashRevenue)} · 📱 {money(totals.transferRevenue)}
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={14}>
          <Card title="Doanh thu theo ngày">
            <RevenueBars data={data.byDay} />
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="Theo điểm bán">
            <Table
              rowKey="warehouseId"
              size="small"
              pagination={false}
              dataSource={data.byWarehouse}
              columns={[
                { title: 'Điểm bán', dataIndex: 'name' },
                { title: 'Đơn', dataIndex: 'orders', align: 'right' },
                { title: 'Doanh thu', dataIndex: 'revenue', align: 'right', render: money },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card title="Mặt hàng bán chạy">
            <Table
              rowKey="productId"
              size="small"
              pagination={false}
              dataSource={data.topProducts}
              columns={[
                { title: 'Mặt hàng', dataIndex: 'name' },
                { title: 'SL', dataIndex: 'quantity', align: 'right', render: (v, r) => `${v} ${r.unit}` },
                { title: 'Doanh thu', dataIndex: 'revenue', align: 'right', render: money },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card title="Sắp hết hàng tại điểm bán">
            <Table
              rowKey={(r) => `${r.warehouseId}-${r.productId}`}
              size="small"
              pagination={{ pageSize: 8, hideOnSinglePage: true }}
              dataSource={data.lowStock}
              columns={[
                { title: 'Mặt hàng', dataIndex: 'name' },
                { title: 'Điểm', dataIndex: 'warehouseName' },
                { title: 'Còn', dataIndex: 'quantity', align: 'right', render: (v) => <Typography.Text type="danger" strong>{v}</Typography.Text> },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </>
  );
}
