import { QrcodeOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Checkbox, Col, Input, Modal, Row, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Order, OrderStatus, Paginated, PaymentMethod } from '../api/types';
import BillImage from '../components/BillImage';
import LocationBlocks, { type LocationKey } from '../components/LocationBlocks';
import PaymentModal from '../components/PaymentModal';
import ResponsiveTable from '../components/ResponsiveTable';
import { useAuth } from '../hooks/auth';
import { useOverview } from '../hooks/queries';
import { dateTime, locDisplayName, locToneOf, money, ORDER_STATUS, PAYMENT_METHOD } from '../utils/format';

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

  const renderOrderCard = (o: Order) => {
    const st = ORDER_STATUS[o.status];
    return (
      <>
        <div className="m-card-head">
          <div style={{ minWidth: 0 }}>
            <Typography.Text code className="num">
              {o.code}
            </Typography.Text>
            <div style={{ fontWeight: 700, marginTop: 2 }}>
              {o.buyerName || 'Khách lẻ'}
              {o.buyerPhone && (
                <span className="num" style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                  {' '}
                  · {o.buyerPhone}
                </span>
              )}
            </div>
            <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {dateTime(o.createdAt)}
            </div>
          </div>
          <Tag color={st.color} style={{ marginInlineEnd: 0 }}>
            {st.label}
          </Tag>
        </div>
        <div className="num" style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          {o.items.map((i) => `${i.product.name} ×${i.quantity}`).join(' · ')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 8 }}>
          <div>
            <div className="num" style={{ fontSize: 18, fontWeight: 800, color: 'var(--brand-dark)' }}>
              {money(o.totalAmount)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{PAYMENT_METHOD[o.paymentMethod]}</div>
          </div>
          {o.paymentMethod === 'TRANSFER' &&
            (o.billId ? (
              <BillImage billId={o.billId} size={48} />
            ) : (
              <Typography.Text type="warning" style={{ fontSize: 12 }}>
                Chưa có bill
              </Typography.Text>
            ))}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
          {location === 'ALL' && o.warehouse?.name ? `${o.warehouse.name} · ` : ''}Người bán: {o.createdBy?.fullName ?? '—'}
        </div>
        {o.note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Ghi chú: {o.note}</div>}
        {o.cancelReason && (
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            Lý do huỷ: {o.cancelReason}
          </Typography.Text>
        )}
        {(o.status === 'PENDING_PAYMENT' || canCancel(o)) && (
          <div className="m-card-actions">
            {o.status === 'PENDING_PAYMENT' && (
              <Button type="primary" icon={<QrcodeOutlined />} onClick={() => setQrOrderId(o.id)}>
                Xác nhận
              </Button>
            )}
            {canCancel(o) && (
              <Button danger icon={<StopOutlined />} onClick={() => setCancelling(o)}>
                Huỷ
              </Button>
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <h1 className="page-title" style={{ marginBottom: 4 }}>
        Đơn hàng
      </h1>
      <Typography.Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 14 }}>
        Chọn một điểm bán để xem riêng đơn của điểm đó · số liệu trên ô là của hôm nay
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
                <b>{overview.reduce((s, o) => s + o.stats.orders, 0)}</b> đơn ·{' '}
                <b>{money(overview.reduce((s, o) => s + o.stats.revenue, 0))}</b>
              </>,
              <>
                Chờ chuyển khoản: <b>{overview.reduce((s, o) => s + o.stats.pendingOrders, 0)}</b>
              </>,
            ],
          },
          ...overview.map((o) => ({
            key: o.warehouseId,
            title: locDisplayName(o),
            subtitle: o.address,
            tone: locToneOf(o),
            badge: o.stats.pendingOrders ? <Tag color="gold">{o.stats.pendingOrders} chờ CK</Tag> : undefined,
            lines: [
              <>
                <b>{o.stats.orders}</b> đơn · <b>{money(o.stats.revenue)}</b>
              </>,
              <>
                Tiền mặt {money(o.stats.cash)} · CK {money(o.stats.transfer)}
              </>,
              o.stats.transferMissingBills ? (
                <span style={{ color: 'var(--warn)', fontWeight: 600 }}>{o.stats.transferMissingBills} đơn CK chưa có bill</span>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>{o.stats.bills} bill chuyển khoản</span>
              ),
            ],
          })),
        ]}
      />
      <Card
        style={{ marginTop: 16 }}
        title={location === 'ALL' ? 'Tất cả đơn hàng' : `Đơn hàng · ${overview.find((o) => o.warehouseId === location)?.name ?? ''}`}
      >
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
          <Col xs={24} md={4}>
            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
              <Checkbox checked={mine} onChange={(e) => setMine(e.target.checked)}>
                Của tôi
              </Checkbox>
              <Button icon={<ReloadOutlined />} onClick={() => refetch()} aria-label="Tải lại" />
            </Space>
          </Col>
        </Row>

        <ResponsiveTable<Order>
          renderCard={(o) => renderOrderCard(o)}
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 'max-content' }}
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
                  <span key={i.id} className="num">
                    {i.product.name} × {i.quantity} = <b>{money(i.lineTotal)}</b>
                  </span>
                ))}
                {o.note && <Typography.Text type="secondary">Ghi chú: {o.note}</Typography.Text>}
                {o.confirmedBy && <Typography.Text type="secondary">Xác nhận tiền: {o.confirmedBy.fullName}</Typography.Text>}
                {o.paymentRef && (
                  <Typography.Text type="secondary" className="num">
                    Mã GD: {o.paymentRef}
                  </Typography.Text>
                )}
                {o.cancelReason && <Typography.Text type="danger">Lý do huỷ: {o.cancelReason}</Typography.Text>}
              </Space>
            ),
          }}
          columns={[
            {
              title: 'Mã',
              dataIndex: 'code',
              render: (v) => (
                <Typography.Text code className="num" style={{ whiteSpace: 'nowrap' }}>
                  {v}
                </Typography.Text>
              ),
            },
            {
              title: 'Thời gian',
              dataIndex: 'createdAt',
              render: (v: string) => (
                <span className="num" style={{ whiteSpace: 'nowrap' }}>
                  {dateTime(v)}
                </span>
              ),
            },
            {
              title: 'Người mua',
              dataIndex: 'buyerName',
              render: (v, o) => (
                <div style={{ whiteSpace: 'nowrap' }}>
                  {v || 'Khách lẻ'}
                  {o.buyerPhone && (
                    <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {o.buyerPhone}
                    </div>
                  )}
                </div>
              ),
            },
            {
              title: 'Tổng tiền',
              dataIndex: 'totalAmount',
              align: 'right',
              render: (v) => (
                <b className="num" style={{ whiteSpace: 'nowrap' }}>
                  {money(v)}
                </b>
              ),
            },
            {
              title: 'Thanh toán',
              dataIndex: 'paymentMethod',
              render: (v: PaymentMethod, o) => (
                <Space size={8} style={{ whiteSpace: 'nowrap' }}>
                  <span>{PAYMENT_METHOD[v]}</span>
                  {v === 'TRANSFER' &&
                    (o.billId ? (
                      <BillImage billId={o.billId} size={36} />
                    ) : (
                      <Typography.Text type="warning" style={{ fontSize: 12 }}>
                        chưa có bill
                      </Typography.Text>
                    ))}
                </Space>
              ),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: OrderStatus) => <Tag color={ORDER_STATUS[v].color}>{ORDER_STATUS[v].label}</Tag>,
            },
            {
              title: location === 'ALL' ? 'Bán tại' : 'Người bán',
              key: 'seller',
              render: (_, o) => (
                <div style={{ whiteSpace: 'nowrap' }}>
                  {location === 'ALL' && <div title={o.warehouse?.name}>{o.warehouse?.name?.split(' – ')[0]}</div>}
                  <div style={location === 'ALL' ? { fontSize: 12, color: 'var(--text-muted)' } : undefined}>{o.createdBy?.fullName}</div>
                </div>
              ),
            },
            {
              title: '',
              key: 'actions',
              fixed: 'right',
              render: (_, o) => (
                <Space size={6}>
                  {o.status === 'PENDING_PAYMENT' && (
                    <Button size="small" type="primary" icon={<QrcodeOutlined />} onClick={() => setQrOrderId(o.id)}>
                      Xác nhận
                    </Button>
                  )}
                  {canCancel(o) && (
                    <Tooltip title="Huỷ đơn">
                      <Button size="small" danger icon={<StopOutlined />} onClick={() => setCancelling(o)} aria-label="Huỷ đơn" />
                    </Tooltip>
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
          <Typography.Paragraph type="warning" className="num">
            Đơn đã thanh toán {money(cancelling.totalAmount)} – nhớ hoàn tiền cho khách.
          </Typography.Paragraph>
        )}
        <Input.TextArea placeholder="Lý do huỷ *" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
      </Modal>
    </>
  );
}
