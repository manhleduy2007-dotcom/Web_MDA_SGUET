import { DownOutlined, GiftOutlined, QrcodeOutlined, StopOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Empty, Input, Modal, Segmented, Skeleton, Tag, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Donation, Order } from '../api/types';
import BillImage from '../components/BillImage';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import { useWarehouses } from '../hooks/queries';
import dayjs from '../utils/dayjs';
import { money, ORDER_STATUS, PAYMENT_METHOD, time } from '../utils/format';

interface ShiftRef {
  id: number;
  warehouseId: number;
  status: string;
  openedAt: string;
  closedAt: string | null;
  label: string | null;
  startTime: string | null;
  endTime: string | null;
  date: string;
  leadName: string | null;
  memberNames: string[] | null;
}
interface History {
  meId: number;
  shifts: ShiftRef[];
  orders: Order[];
  donations: Donation[];
}

interface Block {
  key: string;
  date: string;
  warehouseId: number | null;
  shift: ShiftRef | null;
  orders: Order[];
  donations: Donation[];
}

const DONATION_STATUS: Record<Donation['status'], { label: string; color: string }> = {
  PENDING_PAYMENT: { label: 'Chờ xác nhận', color: 'gold' },
  CONFIRMED: { label: 'Đã nhận', color: 'green' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
};

const vnDate = (iso: string) => dayjs(iso).format('YYYY-MM-DD');
const WEEKDAY = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const dayTitle = (d: string) => {
  const x = dayjs(d);
  const today = dayjs().format('YYYY-MM-DD');
  const rel = d === today ? 'Hôm nay · ' : d === dayjs().subtract(1, 'day').format('YYYY-MM-DD') ? 'Hôm qua · ' : '';
  return `${rel}${WEEKDAY[x.day()]}, ${x.format('DD/MM')}`;
};

/** Số liệu của một nhóm đơn + quyên góp */
function stats(orders: Order[], donations: Donation[]) {
  const live = orders.filter((o) => o.status !== 'CANCELLED');
  const paid = orders.filter((o) => o.status === 'PAID');
  const sum = (xs: Order[]) => xs.reduce((s, o) => s + o.totalAmount, 0);
  const don = donations.filter((d) => d.status !== 'CANCELLED');
  return {
    count: live.length,
    cancelled: orders.length - live.length,
    revenue: sum(live),
    cash: sum(paid.filter((o) => o.paymentMethod === 'CASH')),
    transfer: sum(paid.filter((o) => o.paymentMethod === 'TRANSFER')),
    pending: orders.filter((o) => o.status === 'PENDING_PAYMENT').length + donations.filter((d) => d.status === 'PENDING_PAYMENT').length,
    donCount: don.length,
    donAmount: don.reduce((s, d) => s + d.amount, 0),
  };
}

/**
 * Trang "Đơn hàng" của nhân sự: chỉ đơn và quyên góp chính mình ghi nhận trên máy mình,
 * xếp theo khối Ngày → Ca (điểm bán, tên ca, giờ) cho dễ nhìn.
 */
export default function MySalesPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: warehouses = [] } = useWarehouses();
  const { data, isLoading } = useQuery({
    queryKey: ['orders', 'my-history'],
    queryFn: () => get<History>('/orders/my-history'),
  });
  const [point, setPoint] = useState<string>('ALL');
  // Mở/gập từng khối ca (mặc định: hôm nay mở, ngày cũ gập)
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [pay, setPay] = useState<PaymentTarget>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [reason, setReason] = useState('');

  const whName = (id: number | null) => {
    const w = warehouses.find((x) => x.id === id);
    if (!w) return 'Khác';
    return w.code === 'HL' ? 'Hoà Lạc' : w.code;
  };

  const blocks = useMemo(() => {
    if (!data) return [];
    const shiftById = new Map(data.shifts.map((s) => [s.id, s]));
    const map = new Map<string, Block>();
    const blockFor = (shiftId: number | null, createdAt: string, warehouseId: number | null) => {
      const shift = shiftId ? shiftById.get(shiftId) ?? null : null;
      const date = shift?.date ?? vnDate(createdAt);
      const wid = shift?.warehouseId ?? warehouseId;
      const key = shift ? `s${shift.id}` : `x${date}-${wid}`;
      let b = map.get(key);
      if (!b) map.set(key, (b = { key, date, warehouseId: wid, shift, orders: [], donations: [] }));
      return b;
    };
    data.shifts.forEach((sh) => blockFor(sh.id, sh.openedAt, sh.warehouseId));
    data.orders.forEach((o) => blockFor(o.shiftId, o.createdAt, o.warehouseId).orders.push(o));
    data.donations.forEach((d) => blockFor(d.shiftId, d.createdAt, null).donations.push(d));
    return [...map.values()].sort(
      (a, b) => b.date.localeCompare(a.date) || (b.shift?.startTime ?? '').localeCompare(a.shift?.startTime ?? ''),
    );
  }, [data]);

  const points = useMemo(() => {
    const ids = [...new Set(blocks.map((b) => b.warehouseId))];
    return ids.map((id) => ({ id, n: blocks.filter((b) => b.warehouseId === id).length }));
  }, [blocks]);

  const shown = point === 'ALL' ? blocks : blocks.filter((b) => String(b.warehouseId) === point);
  const days = useMemo(() => {
    const m = new Map<string, Block[]>();
    shown.forEach((b) => m.set(b.date, [...(m.get(b.date) ?? []), b]));
    return [...m.entries()];
  }, [shown]);
  const total = stats(
    shown.flatMap((b) => b.orders),
    shown.flatMap((b) => b.donations),
  );
  // Bấm vào ca mới xổ danh sách đơn
  const isOpen = (b: Block) => openMap[b.key] ?? false;
  const meId = data?.meId;
  const isMine = (x: { createdById: number }) => x.createdById === meId;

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

  return (
    <>
      <Typography.Title level={4} style={{ margin: 0 }}>
        Đơn hàng các ca của tôi
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
        Mọi ca bạn đã trực. Bấm vào một ca để xem tất cả đơn cả team bán trong ca đó –{' '}
        <span className="ms-legend-me">đơn tô xanh</span> là đơn bán bằng máy của bạn.
      </Typography.Text>

      {isLoading ? (
        <Skeleton active />
      ) : !blocks.length ? (
        <Empty description="Bạn chưa trực ca nào" style={{ marginTop: 48 }} />
      ) : (
        <>
          <div className="ms-total two">
            <div>
              <b>{new Set(shown.map((b) => b.key)).size}</b>
              <span>ca đã trực</span>
            </div>
            <div className="me">
              <b>{shown.flatMap((b) => b.orders).filter((o) => isMine(o) && o.status !== 'CANCELLED').length}</b>
              <span>đơn bạn bán / {total.count} đơn cả team</span>
            </div>
          </div>

          {points.length > 1 && (
            <Segmented
              block
              style={{ margin: '12px 0' }}
              value={point}
              onChange={(v) => setPoint(String(v))}
              options={[
                { value: 'ALL', label: `Tất cả (${blocks.length})` },
                ...points.map((p) => ({ value: String(p.id), label: `${whName(p.id)} (${p.n})` })),
              ]}
            />
          )}

          {(() => {
            const myPending =
              shown.flatMap((b) => b.orders).filter((o) => isMine(o) && o.status === 'PENDING_PAYMENT').length +
              shown.flatMap((b) => b.donations).filter((x) => isMine(x) && x.status === 'PENDING_PAYMENT').length;
            return myPending > 0 ? (
              <Alert
                type="warning"
                showIcon
                style={{ margin: '12px 0' }}
                message={`Bạn còn ${myPending} khoản chuyển khoản chưa xác nhận — mở ca có chữ “Chờ” để xác nhận.`}
              />
            ) : null;
          })()}

          {days.map(([date, list]) => {
            const d = stats(
              list.flatMap((b) => b.orders),
              list.flatMap((b) => b.donations),
            );
            return (
              <section key={date} className="ms-day">
                <header className="ms-day-head">
                  <h3>{dayTitle(date)}</h3>
                  <span>
                    {list.length} ca · {d.count} đơn
                  </span>
                </header>
                {list.map((b) => {
                  const s = stats(b.orders, b.donations);
                  const open = isOpen(b);
                  const mineCount = b.orders.filter((o) => isMine(o) && o.status !== 'CANCELLED').length;
                  const team = b.shift ? [b.shift.leadName, ...(b.shift.memberNames ?? []).filter((n) => n !== b.shift?.leadName)].filter(Boolean) : [];
                  return (
                    <article key={b.key} className={`ms-shift${open ? ' open' : ''}`}>
                      <button
                        type="button"
                        className="ms-shift-head"
                        aria-expanded={open}
                        onClick={() => setOpenMap((m) => ({ ...m, [b.key]: !open }))}
                      >
                        <span className="ms-pt">{whName(b.warehouseId)}</span>
                        <span className="ms-title">
                          <b>{b.shift?.label ?? 'Ngoài ca'}</b>
                          {b.shift?.startTime && (
                            <small>
                              {b.shift.startTime}–{b.shift.endTime}
                              {team.length > 0 && ` · ${team.join(', ')}`}
                            </small>
                          )}
                        </span>
                        <span className="ms-money">
                          {s.count} đơn
                          <small className={mineCount ? 'me' : ''}>bạn bán {mineCount}</small>
                          {s.donCount > 0 && <small>{s.donCount} quyên góp</small>}
                        </span>
                        <DownOutlined className="ms-caret" />
                      </button>
                      {(s.pending > 0 || s.cancelled > 0) && (
                        <div className="ms-chips">
                          {s.pending > 0 && <span className="warn">Chờ xác nhận {s.pending}</span>}
                          {s.cancelled > 0 && <span className="muted">Huỷ {s.cancelled}</span>}
                        </div>
                      )}
                      {open && (
                        <ul className="ms-list">
                          {b.orders.map((o) => (
                            <li key={`o${o.id}`} className={`${isMine(o) ? 'me' : ''}${o.status === 'CANCELLED' ? ' cancel' : ''}`}>
                              <span className="ms-time">{time(o.createdAt)}</span>
                              <span className="ms-main">
                                <b>
                                  {o.buyerName || 'Khách lẻ'}
                                  {isMine(o) ? <span className="ms-me">Máy bạn</span> : <span className="ms-by">{o.createdBy?.fullName ?? '—'}</span>}
                                </b>
                                <small>
                                  {o.code} · {o.items.map((i) => `${i.product.name} ×${i.quantity}`).join(', ')}
                                </small>
                                {o.cancelReason && <small className="danger">Lý do huỷ: {o.cancelReason}</small>}
                              </span>
                              <span className="ms-amt">
                                {money(o.totalAmount)}
                                <small>{PAYMENT_METHOD[o.paymentMethod]}</small>
                              </span>
                              <span className="ms-act">
                                {o.paymentMethod === 'TRANSFER' && o.billId ? <BillImage billId={o.billId} size={34} /> : null}
                                {o.status === 'PENDING_PAYMENT' && isMine(o) ? (
                                  <>
                                    <Button size="small" type="primary" icon={<QrcodeOutlined />} onClick={() => setPay({ kind: 'order', id: o.id })}>
                                      Xác nhận
                                    </Button>
                                    <Button size="small" danger icon={<StopOutlined />} aria-label="Huỷ đơn" onClick={() => setCancelling(o)} />
                                  </>
                                ) : (
                                  <Tag color={ORDER_STATUS[o.status].color} style={{ marginInlineEnd: 0 }}>
                                    {ORDER_STATUS[o.status].label}
                                  </Tag>
                                )}
                              </span>
                            </li>
                          ))}
                          {b.donations.map((d) => (
                            <li key={`d${d.id}`} className={`don${isMine(d) ? ' me' : ''}${d.status === 'CANCELLED' ? ' cancel' : ''}`}>
                              <span className="ms-time">{time(d.createdAt)}</span>
                              <span className="ms-main">
                                <b>
                                  <GiftOutlined /> {d.donorName || 'Ẩn danh'}
                                  {isMine(d) ? <span className="ms-me">Máy bạn</span> : <span className="ms-by">{d.createdBy?.fullName ?? '—'}</span>}
                                </b>
                                <small>Quyên góp · {d.code}</small>
                              </span>
                              <span className="ms-amt">
                                {money(d.amount)}
                                <small>{PAYMENT_METHOD[d.paymentMethod]}</small>
                              </span>
                              <span className="ms-act">
                                {d.status === 'PENDING_PAYMENT' && isMine(d) ? (
                                  <Button size="small" type="primary" icon={<QrcodeOutlined />} onClick={() => setPay({ kind: 'donation', id: d.id })}>
                                    Xác nhận
                                  </Button>
                                ) : (
                                  <Tag color={DONATION_STATUS[d.status].color} style={{ marginInlineEnd: 0 }}>
                                    {DONATION_STATUS[d.status].label}
                                  </Tag>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </section>
            );
          })}
        </>
      )}

      <PaymentModal target={pay} onClose={() => setPay(null)} />
      <Modal
        title={`Huỷ đơn ${cancelling?.code ?? ''}`}
        open={!!cancelling}
        onCancel={() => setCancelling(null)}
        onOk={doCancel}
        okText="Huỷ đơn"
        okButtonProps={{ danger: true }}
      >
        <Input.TextArea placeholder="Lý do huỷ *" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
      </Modal>
    </>
  );
}
