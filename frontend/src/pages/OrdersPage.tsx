import { QrcodeOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Checkbox, Col, Input, Modal, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Order, OrderStatus, Paginated, PaymentMethod } from '../api/types';
import BillImage from '../components/BillImage';
import PaymentModal from '../components/PaymentModal';
import { useAuth } from '../hooks/auth';
import LocationBlocks, { type LocationKey } from '../components/LocationBlocks';
import { useOverview } from '../hooks/queries';
import { dateTime, money, ORDER_STATUS, PAYMENT_METHOD } from '../utils/format';

export default function OrdersPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: overview = [] } = useOverview();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState<OrderStatus>();
  const [method, setMethod] = useState<PaymentMethod>();
  const [location, setLocation] = useState<LocationKey>('ALL');
  const warehouseId = location === 'ALL' ? undefined : location;
  const [search, setSearch] = useState('');
  const [mine, setMine] = useState(false);
  const [qrOrderId, setQrOrderId] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [reason, setReason] = useState('');

  const params = { page, pageSize, status, paymentMethod: method, warehouseId, search: search || undefined, mine: mine || undefined };
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['orders', params],
    queryFn: () => get<Paginated<Order>>('/orders', params),
    placeholderData: (prev) => prev,
  });

  const doCancel = async () => {
    if (!cancelling) return;
    if (reason.trim().length < 2) return message.warning('Nhập lý do huỷ');
    try {
      await post(`/orders/${cancelling.id}/cancel`, { reason: reason.trim() });
      message.success('Đã huỷ đơn, hàng đã hoàn về kho');
      setCancelling(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const canCancel = (o: Order) =>
    o.status !== 'CANCELLED' && (isAdmin || (o.status === 'PENDING_PAYMENT' && o.createdById === user?.id));

  return (
    <>
      <Typography.Title level={4} style={{ margin: 0 }}>
        Đơn hàng
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
        Chọn một điểm bán để xem riêng đơn của điểm đó · số liệu trên block là của hôm nay
      </Typography.Text>
      <LocationBlocks
        selected={location}
        onSelect={(k) => {
          setLocation(k);
          setPage(1);
        }}
        items={[
          {
            key: 'ALL',
            title: 'Tất cả điểm',
            subtitle: 'Hôm nay',
            lines: [
              <>
                <b>{overview.reduce((s, o) => s + o.stats.orders, 0)}</b> đơn · <b>{money(overview.reduce((s, o) => s + o.stats.revenue, 0))}</b>
              </>,
              <>
                Chờ chuyển khoản: <b>{overview.reduce((s, o) => s + o.stats.pendingOrders, 0)}</b>
              </>,
            ],
          },
          ...overview.map((o) => ({
            key: o.warehouseId,
            title: o.name,
            subtitle: o.address,
            badge: o.stats.pendingOrders ? <Tag color="gold">{o.stats.pendingOrders} chờ CK</Tag> : undefined,
            lines: [
              <>
                <b>{o.stats.orders}</b> đơn · <b>{money(o.stats.revenue)}</b>
              </>,
              <>
                Tiền mặt {money(o.stats.cash)} · CK {money(o.stats.transfer)}
              </>,
              o.stats.transferMissingBills ? (
                <span style={{ color: '#d46b08' }}>{o.stats.transferMissingBills} đơn CK chưa có bill</span>
              ) : (
                <span style={{ color: '#888' }}>{o.stats.bills} bill chuyển khoản</span>
              ),
            ],
          })),
        ]}
      />
      <Card style={{ marginTop: 16 }} title={location === 'ALL' ? 'Tất cả đơn hàng' : `Đơn hàng · ${overview.find((o) => o.warehouseId === location)?.name ?? ''}`}>
        <Row gutter={[8, 8]} style={{ marginBottom: 12 }}>
          <Col xs={24} md={8}>
            <Input.Search
              placeholder="Mã đơn, tên / SĐT người mua"
              allowClear
              onSearch={(v) => {
                setSearch(v.trim());
                setPage(1);
              }}
            />
          </Col>
          <Col xs={12} md={4}>
            <Select
              allowClear
              placeholder="Trạng thái"
              style={{ width: '100%' }}
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={Object.entries(ORDER_STATUS).map(([value, { label }]) => ({ value, label }))}
            />
          </Col>
          <Col xs={12} md={4}>
            <Select
              allowClear
              placeholder="Thanh toán"
              style={{ width: '100%' }}
              value={method}
              onChange={(v) => {
                setMethod(v);
                setPage(1);
              }}
              options={Object.entries(PAYMENT_METHOD).map(([value, label]) => ({ value, label }))}
            />
          </Col>
          <Col xs={8} md={3}>
            <Space>
              <Checkbox checked={mine} onChange={(e) => setMine(e.target.checked)}>
                Của tôi
              </Checkbox>
              <Button icon={<ReloadOutlined />} onClick={() => refetch()} />
            </Space>
          </Col>
        </Row>

        <Table<Order>
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 900 }}
          pagination={{
            current: page,
            pageSize,
            total: data?.total,
            showSizeChanger: true,
            showTotal: (t) => `${t} đơn`,
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
          }}
          expandable={{
            expandedRowRender: (o) => (
              <Space direction="vertical" size={4}>
                {o.items.map((i) => (
                  <span key={i.id}>
                    {i.product.name} × {i.quantity} = <b>{money(i.lineTotal)}</b>
                  </span>
                ))}
                {o.note && <Typography.Text type="secondary">Ghi chú: {o.note}</Typography.Text>}
                {o.confirmedBy && <Typography.Text type="secondary">Xác nhận tiền: {o.confirmedBy.fullName}</Typography.Text>}
                {o.paymentRef && <Typography.Text type="secondary">Mã GD: {o.paymentRef}</Typography.Text>}
                {o.cancelReason && <Typography.Text type="danger">Lý do huỷ: {o.cancelReason}</Typography.Text>}
              </Space>
            ),
          }}
          columns={[
            { title: 'Mã', dataIndex: 'code', render: (v) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Thời gian', dataIndex: 'createdAt', render: dateTime },
            {
              title: 'Người mua',
              dataIndex: 'buyerName',
              render: (v, o) => (
                <>
                  {v}
                  {o.buyerPhone && <div style={{ fontSize: 12, color: '#888' }}>{o.buyerPhone}</div>}
                </>
              ),
            },
            { title: 'Tổng tiền', dataIndex: 'totalAmount', align: 'right', render: (v) => <b>{money(v)}</b> },
            { title: 'Hình thức', dataIndex: 'paymentMethod', render: (v: PaymentMethod) => PAYMENT_METHOD[v] },
            {
              title: 'Bill',
              dataIndex: 'billId',
              render: (v: number | null, o) =>
                o.paymentMethod !== 'TRANSFER' ? '' : v ? <BillImage billId={v} size={40} /> : <Typography.Text type="warning">Chưa có</Typography.Text>,
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: OrderStatus) => <Tag color={ORDER_STATUS[v].color}>{ORDER_STATUS[v].label}</Tag>,
            },
            ...(location === 'ALL' ? [{ title: 'Điểm bán', dataIndex: ['warehouse', 'name'] }] : []),
            { title: 'Người bán', dataIndex: ['createdBy', 'fullName'] },
            {
              title: '',
              key: 'actions',
              fixed: 'right',
              render: (_, o) => (
                <Space>
                  {o.status === 'PENDING_PAYMENT' && (
                    <Button size="small" type="primary" icon={<QrcodeOutlined />} onClick={() => setQrOrderId(o.id)}>
                      Xác nhận
                    </Button>
                  )}
                  {canCancel(o) && (
                    <Button size="small" danger icon={<StopOutlined />} onClick={() => setCancelling(o)}>
                      Huỷ
                    </Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <PaymentModal target={qrOrderId ? { kind: 'order', id: qrOrderId } : null} onClose={() => setQrOrderId(null)} />
      <Modal
        title={`Huỷ đơn ${cancelling?.code ?? ''}`}
        open={!!cancelling}
        onCancel={() => setCancelling(null)}
        onOk={doCancel}
        okText="Huỷ đơn"
        okButtonProps={{ danger: true }}
      >
        {cancelling?.status === 'PAID' && (
          <Typography.Paragraph type="warning">
            Đơn đã thanh toán {money(cancelling.totalAmount)} – nhớ hoàn tiền cho khách.
          </Typography.Paragraph>
        )}
        <Input.TextArea placeholder="Lý do huỷ *" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
      </Modal>
    </>
  );
}
