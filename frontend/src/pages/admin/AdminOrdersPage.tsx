import {
  DownloadOutlined,
  LeftOutlined,
  QrcodeOutlined,
  ReloadOutlined,
  RightOutlined,
  StarFilled,
  StopOutlined,
  WarningFilled,
  GiftOutlined,
  BankOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, DatePicker, Empty, Input, Modal, Segmented, Select, Space, Spin, Tag, Tooltip, Typography } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { errorMessage, get, post } from '../../api/client';
import type { Order, OrderStatus, Paginated, PaymentMethod } from '../../api/types';
import BillImage from '../../components/BillImage';
import PaymentModal, { ExtraNote } from '../../components/PaymentModal';
import ResponsiveTable from '../../components/ResponsiveTable';
import { useOverview } from '../../hooks/queries';
import dayjs, { type Dayjs } from '../../utils/dayjs';
import { downloadFile } from '../../utils/files';
import { money, ORDER_STATUS, PAYMENT_METHOD, time } from '../../utils/format';

/* ---- Dữ liệu tổng quan 1 ngày: GET /orders/day ---- */
interface DayStats {
  orders: number;
  cash: number;
  transfer: number;
  cashOrders: number;
  transferOrders: number;
  pending: number;
  missingBills: number;
  cancelled: number;
  /** Đơn khách chuyển dư để quyên góp + tổng tiền dư (đang ở quỹ bán hàng) */
  extraOrders?: number;
  extra?: number;
}
interface DayGroup {
  key: string;
  shiftId: number | null;
  label: string;
  startTime: string | null;
  endTime: string | null;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  status: 'OPEN' | 'CLOSED' | null;
  leadName: string | null;
  stats: DayStats;
}
interface DaySummary {
  date: string;
  total: DayStats;
  groups: DayGroup[];
}

type Pay = 'ALL' | PaymentMethod;
const pointLabel = (code: string, name: string) => (code === 'HL' ? 'Hoà Lạc' : code || name);

/**
 * Admin: đơn hàng + bill chuyển khoản trong 1 trang.
 * Chọn điểm → chọn ngày → bấm "Cả ngày" hoặc 1 ca → lọc Tiền mặt / Chuyển khoản → xem đơn kèm ảnh bill.
 */
export default function AdminOrdersPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: points = [] } = useOverview();

  const [warehouseId, setWarehouseId] = useState<number | 'ALL'>('ALL');
  const [day, setDay] = useState<Dayjs>(() => dayjs());
  const [groupKey, setGroupKey] = useState<string>('day');
  const [pay, setPay] = useState<Pay>('ALL');
  const [status, setStatus] = useState<OrderStatus>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [qrOrderId, setQrOrderId] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [reason, setReason] = useState('');
  const [exporting, setExporting] = useState(false);

  const wid = warehouseId === 'ALL' ? undefined : warehouseId;
  const date = day.format('YYYY-MM-DD');
  const isToday = day.isSame(dayjs(), 'day');

  // Đổi điểm / ngày → về "Cả ngày"
  useEffect(() => {
    setGroupKey('day');
    setPage(1);
  }, [wid, date]);

  const summaryQ = useQuery({
    queryKey: ['orders', 'day', date, wid ?? 'all'],
    queryFn: () => get<DaySummary>('/orders/day', { date, warehouseId: wid }),
  });
  const summary = summaryQ.data;
  const group = summary?.groups.find((g) => g.key === groupKey);
  const stats = group?.stats ?? summary?.total;

  const params = {
    page,
    pageSize,
    from: day.startOf('day').toISOString(),
    to: day.endOf('day').toISOString(),
    warehouseId: group?.shiftId ? undefined : wid,
    shiftId: group?.shiftId ?? undefined,
    noShift: group?.key === 'none' ? true : undefined,
    paymentMethod: pay === 'ALL' ? undefined : pay,
    status,
    search: search || undefined,
  };
  const ordersQ = useQuery({
    queryKey: ['orders', params],
    queryFn: () => get<Paginated<Order>>('/orders', params),
    // Ca chưa ai vào → chắc chắn không có đơn
    enabled: !group || !!group.shiftId || group.key === 'none',
    placeholderData: (prev) => prev,
  });
  const orders = group && !group.shiftId && group.key !== 'none' ? [] : (ordersQ.data?.items ?? []);

  const scopeName = useMemo(() => {
    const p = points.find((x) => x.warehouseId === wid);
    const where = p ? pointLabel(p.code, p.name) : 'Tất cả điểm';
    const when = isToday ? 'hôm nay' : day.format('DD/MM');
    return group ? `${where} · ${group.label} ${when}` : `${where} · cả ngày ${when}`;
  }, [points, wid, group, isToday, day]);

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

  const exportBills = async () => {
    setExporting(true);
    try {
      const p = points.find((x) => x.warehouseId === wid);
      await downloadFile(
        '/bills/export.xlsx',
        { warehouseId: wid, from: day.startOf('day').toISOString(), to: day.endOf('day').toISOString() },
        `bill-${(p?.code ?? 'tat-ca').toLowerCase()}-${day.format('DDMM')}.xlsx`,
      );
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const payBill = (o: Order, size: number) =>
    o.paymentMethod === 'TRANSFER' &&
    (o.billId ? (
      <BillImage billId={o.billId} size={size} />
    ) : o.bankAmount != null ? (
      <Tag icon={<BankOutlined />} color="green" style={{ marginInlineEnd: 0 }}>
        khớp NH
      </Tag>
    ) : o.status === 'PAID' ? (
      <Tag icon={<WarningFilled />} color="orange" style={{ marginInlineEnd: 0 }}>
        thiếu bill
      </Tag>
    ) : null);

  const actions = (o: Order, small: boolean) => (
    <Space size={6}>
      {o.status === 'PENDING_PAYMENT' && (
        <Button size={small ? 'small' : 'middle'} type="primary" icon={<QrcodeOutlined />} onClick={() => setQrOrderId(o.id)}>
          Xác nhận
        </Button>
      )}
      {o.status !== 'CANCELLED' && (
        <Tooltip title="Huỷ đơn">
          <Button size={small ? 'small' : 'middle'} danger icon={<StopOutlined />} onClick={() => setCancelling(o)} aria-label="Huỷ đơn" />
        </Tooltip>
      )}
    </Space>
  );

  const items = (o: Order) => o.items.map((i) => `${i.product.name} ×${i.quantity}`).join(' · ');
  const showPoint = warehouseId === 'ALL';

  return (
    <>
      <Typography.Title level={4} style={{ margin: 0 }}>
        Đơn hàng & bill
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
        Chọn ngày → bấm “Cả ngày” hoặc một ca → lọc tiền mặt / chuyển khoản. Đơn chuyển khoản có ảnh bill ngay bên cạnh.
      </Typography.Text>

      {/* Điểm + ngày */}
      <Card styles={{ body: { padding: 12 } }}>
        <div className="ao-bar">
          <Segmented<number | 'ALL'>
            value={warehouseId}
            onChange={(v) => setWarehouseId(v as number | 'ALL')}
            options={[{ label: 'Tất cả điểm', value: 'ALL' }, ...points.map((p) => ({ label: pointLabel(p.code, p.name), value: p.warehouseId }))]}
          />
          <Space.Compact>
            <Button icon={<LeftOutlined />} onClick={() => setDay((d) => d.subtract(1, 'day'))} aria-label="Ngày trước" />
            <DatePicker value={day} onChange={(v) => v && setDay(v)} format="dd DD/MM/YYYY" allowClear={false} style={{ width: 160 }} />
            <Button icon={<RightOutlined />} onClick={() => setDay((d) => d.add(1, 'day'))} aria-label="Ngày sau" />
          </Space.Compact>
          {!isToday && <Button onClick={() => setDay(dayjs())}>Hôm nay</Button>}
          <span style={{ flex: 1 }} />
          <Button icon={<ReloadOutlined />} onClick={() => qc.invalidateQueries({ queryKey: ['orders'] })} aria-label="Tải lại" />
          <Button icon={<DownloadOutlined />} loading={exporting} onClick={exportBills}>
            Xuất bill Excel
          </Button>
        </div>
      </Card>

      {/* Cả ngày + từng ca */}
      <Spin spinning={summaryQ.isFetching && !summary}>
        <div className="ao-groups">
          {summary && (
            <GroupChip
              active={groupKey === 'day'}
              onClick={() => setGroupKey('day')}
              title="Cả ngày"
              sub={isToday ? 'Hôm nay' : day.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase())}
              s={summary.total}
            />
          )}
          {summary?.groups.map((g) => (
            <GroupChip
              key={g.key}
              active={groupKey === g.key}
              disabled={!g.shiftId && g.key !== 'none'}
              onClick={() => setGroupKey(g.key)}
              title={
                <>
                  {g.label}
                  {showPoint && g.warehouseCode && <Tag style={{ marginLeft: 6, marginInlineEnd: 0 }}>{pointLabel(g.warehouseCode, g.warehouseName)}</Tag>}
                </>
              }
              sub={
                <>
                  {g.startTime && `${g.startTime}–${g.endTime ?? '…'}`}
                  {g.leadName && (
                    <>
                      {' · '}
                      <StarFilled style={{ color: '#faad14' }} /> {g.leadName}
                    </>
                  )}
                  {g.status === 'OPEN' && <Tag color="green" style={{ marginLeft: 6 }}>Đang trực</Tag>}
                  {!g.shiftId && g.key !== 'none' && ' · chưa ai vào ca'}
                </>
              }
              s={g.stats}
            />
          ))}
          {summary && !summary.groups.length && !summary.total.orders && (
            <Empty style={{ gridColumn: '1 / -1', margin: '8px 0' }} image={Empty.PRESENTED_IMAGE_SIMPLE} description="Ngày này không có ca nào trong lịch" />
          )}
        </div>
      </Spin>

      {/* Danh sách đơn */}
      <Card
        style={{ marginTop: 12 }}
        title={<span style={{ whiteSpace: 'normal' }}>{scopeName}</span>}
        styles={{ body: { paddingTop: 12 } }}
      >
        <div className="ao-filters">
          <Segmented
            value={pay}
            onChange={(v) => {
              setPay(v as Pay);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: `Tất cả · ${stats?.orders ?? 0}` },
              { value: 'CASH', label: `Tiền mặt · ${stats?.cashOrders ?? 0}` },
              { value: 'TRANSFER', label: `Chuyển khoản · ${stats?.transferOrders ?? 0}` },
            ]}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            style={{ width: 160 }}
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={Object.entries(ORDER_STATUS).map(([value, { label }]) => ({ value, label }))}
          />
          <Input.Search
            placeholder="Mã đơn, tên / SĐT người mua"
            allowClear
            style={{ maxWidth: 280 }}
            onSearch={(v) => {
              setSearch(v.trim());
              setPage(1);
            }}
          />
        </div>

        {stats && (
          <div className="ao-sum">
            {(pay === 'ALL' || pay === 'CASH') && (
              <span>
                Tiền mặt <b>{money(stats.cash)}</b>
              </span>
            )}
            {(pay === 'ALL' || pay === 'TRANSFER') && (
              <span>
                Chuyển khoản <b>{money(stats.transfer)}</b>
              </span>
            )}
            {pay !== 'CASH' && stats.pending > 0 && <Tag color="gold">{stats.pending} đơn chờ xác nhận CK</Tag>}
            {pay !== 'CASH' && stats.missingBills > 0 && (
              <Tag icon={<WarningFilled />} color="orange">
                {stats.missingBills} đơn CK thiếu bill
              </Tag>
            )}
            {pay !== 'CASH' && !!stats.extraOrders && (
              <Tag color="red" icon={<GiftOutlined />}>
                {stats.extraOrders} đơn chuyển dư · {money(stats.extra ?? 0)} cần chuyển sang quỹ quyên góp
              </Tag>
            )}
            {stats.cancelled > 0 && <span className="muted">{stats.cancelled} đơn đã huỷ</span>}
          </div>
        )}

        <ResponsiveTable<Order>
          rowKey="id"
          size="middle"
          loading={ordersQ.isFetching}
          dataSource={orders}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có đơn nào" /> }}
          pagination={{
            current: page,
            pageSize,
            total: ordersQ.data?.total,
            showSizeChanger: true,
            hideOnSinglePage: true,
            showTotal: (t) => `${t} đơn`,
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
          }}
          renderCard={(o) => (
            <>
              <div className="m-card-head">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>
                    {o.buyerName || 'Khách lẻ'}
                    {o.buyerPhone && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> · {o.buyerPhone}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {time(o.createdAt)} · {o.createdBy?.fullName ?? '—'}
                    {showPoint && o.warehouse && ` · ${o.warehouse.name.split(' – ')[0]}`}
                  </div>
                </div>
                <Tag color={ORDER_STATUS[o.status].color} style={{ marginInlineEnd: 0 }}>
                  {ORDER_STATUS[o.status].label}
                </Tag>
              </div>
              <div style={{ fontSize: 13, color: '#555', lineHeight: 1.5 }}>{items(o)}</div>
              <ExtraNote order={o} compact />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 8 }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--brand)' }}>{money(o.totalAmount)}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{PAYMENT_METHOD[o.paymentMethod]}</div>
                </div>
                {payBill(o, 56)}
              </div>
              {o.cancelReason && <Typography.Text type="danger" style={{ fontSize: 12 }}>Lý do huỷ: {o.cancelReason}</Typography.Text>}
              {o.status !== 'CANCELLED' && <div className="m-card-actions">{actions(o, false)}</div>}
            </>
          )}
          expandable={{
            expandedRowRender: (o) => (
              <Space direction="vertical" size={4}>
                <Typography.Text code>{o.code}</Typography.Text>
                {o.items.map((i) => (
                  <span key={i.id}>
                    {i.product.name} × {i.quantity} = <b>{money(i.lineTotal)}</b>
                  </span>
                ))}
                <ExtraNote order={o} />
                {o.note && <Typography.Text type="secondary">Ghi chú: {o.note}</Typography.Text>}
                {o.confirmedBy && <Typography.Text type="secondary">Xác nhận tiền: {o.confirmedBy.fullName}</Typography.Text>}
                {o.paymentRef && <Typography.Text type="secondary">Mã GD: {o.paymentRef}</Typography.Text>}
                {o.cancelReason && <Typography.Text type="danger">Lý do huỷ: {o.cancelReason}</Typography.Text>}
              </Space>
            ),
          }}
          columns={[
            { title: 'Giờ', dataIndex: 'createdAt', width: 70, render: (v: string) => time(v) },
            {
              title: 'Người mua',
              dataIndex: 'buyerName',
              render: (v, o) => (
                <div style={{ whiteSpace: 'nowrap' }}>
                  {v || 'Khách lẻ'}
                  {o.buyerPhone && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{o.buyerPhone}</div>}
                </div>
              ),
            },
            { title: 'Hàng', key: 'items', render: (_, o) => <div style={{ minWidth: 180, maxWidth: 320 }}>{items(o)}</div> },
            {
              title: 'Tổng tiền',
              dataIndex: 'totalAmount',
              align: 'right',
              render: (v, o) => (
                <>
                  <b style={{ whiteSpace: 'nowrap' }}>{money(v)}</b>
                  {o.bankAmount != null && (
                    <div className="bank-cell" title={o.paymentRef ? `Mã NH ${o.paymentRef}` : undefined}>
                      <BankOutlined /> NH nhận {money(o.bankAmount)}
                    </div>
                  )}
                  {o.paidAmount != null && o.paidAmount > o.totalAmount && (
                    <div className="extra-cell">
                      <GiftOutlined /> chuyển {money(o.paidAmount)}
                      <br />
                      dư {money(o.paidAmount - o.totalAmount)}
                    </div>
                  )}
                </>
              ),
            },
            {
              title: 'Thanh toán · bill',
              dataIndex: 'paymentMethod',
              render: (v: PaymentMethod, o) => (
                <Space size={8} style={{ whiteSpace: 'nowrap' }}>
                  <span>{PAYMENT_METHOD[v]}</span>
                  {payBill(o, 40)}
                </Space>
              ),
            },
            { title: 'Trạng thái', dataIndex: 'status', render: (v: OrderStatus) => <Tag color={ORDER_STATUS[v].color}>{ORDER_STATUS[v].label}</Tag> },
            {
              title: showPoint ? 'Bán tại · người bán' : 'Người bán',
              key: 'seller',
              render: (_, o) => (
                <div style={{ whiteSpace: 'nowrap' }}>
                  {showPoint && <div>{o.warehouse?.name?.split(' – ')[0]}</div>}
                  <div style={showPoint ? { fontSize: 12, color: 'var(--text-muted)' } : undefined}>{o.createdBy?.fullName}</div>
                </div>
              ),
            },
            { title: '', key: 'actions', fixed: 'right', render: (_, o) => actions(o, true) },
          ]}
        />
      </Card>

      <PaymentModal target={qrOrderId ? { kind: 'order', id: qrOrderId } : null} onClose={() => setQrOrderId(null)} askOnClose={false} />
      <Modal
        title={`Huỷ đơn ${cancelling?.code ?? ''}`}
        open={!!cancelling}
        onCancel={() => setCancelling(null)}
        onOk={doCancel}
        okText="Huỷ đơn"
        okButtonProps={{ danger: true }}
      >
        {cancelling?.status === 'PAID' && (
          <Typography.Paragraph type="warning">Đơn đã thanh toán {money(cancelling.totalAmount)} – nhớ hoàn tiền cho khách.</Typography.Paragraph>
        )}
        <Input.TextArea placeholder="Lý do huỷ *" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
      </Modal>
    </>
  );
}

function GroupChip({
  active,
  disabled,
  onClick,
  title,
  sub,
  s,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: ReactNode;
  sub: ReactNode;
  s: DayStats;
}) {
  return (
    <button type="button" className={`ao-chip${active ? ' on' : ''}`} disabled={disabled} onClick={onClick}>
      <div className="t">{title}</div>
      <div className="s">{sub}</div>
      <div className="n">
        <b>{s.orders}</b> đơn
        {s.orders > 0 && (
          <>
            <span>TM {money(s.cash)}</span>
            <span>CK {money(s.transfer)}</span>
          </>
        )}
      </div>
      {(s.pending > 0 || s.missingBills > 0) && (
        <div className="w">
          {s.pending > 0 && <span>{s.pending} chờ CK</span>}
          {s.missingBills > 0 && <span>{s.missingBills} thiếu bill</span>}
        </div>
      )}
    </button>
  );
}
