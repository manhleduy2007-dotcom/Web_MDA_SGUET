import { DeleteOutlined, LoginOutlined, ShoppingCartOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Col,
  Divider,
  Drawer,
  Empty,
  Grid,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, post } from '../api/client';
import type { Order, PaymentMethod, StockRow } from '../api/types';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import QtyStepper from '../components/QtyStepper';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts, useMySchedules, useStocks, useWarehouses } from '../hooks/queries';
import { fileUrl, newRequestId } from '../utils/files';
import { money, moneyInput } from '../utils/format';
import { vnNowHm, vnToday } from '../utils/dayjs';

const WH_KEY = 'mda_sell_warehouse';
const ALL = '__all__';
const TINTS = ['#fde2e4', '#fff1b8', '#d9f7be', '#bae7ff', '#efdbff', '#ffd8bf'];

interface CartLine {
  productId: number;
  name: string;
  unit: string;
  price: number;
  quantity: number;
}

const readSaved = () => {
  try {
    return Number(localStorage.getItem(WH_KEY)) || undefined;
  } catch {
    return undefined;
  }
};

function ProductThumb({ s, size = 64 }: { s: StockRow; size?: number }) {
  if (s.imageUrl) {
    return <img src={fileUrl(s.imageUrl)} alt="" style={{ width: size, height: size, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }} />;
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        flexShrink: 0,
        background: TINTS[s.productId % TINTS.length],
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: size / 2.6,
        color: '#5c2230',
      }}
    >
      {s.name.trim().charAt(0).toUpperCase()}
    </div>
  );
}

export default function SellPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const isMobile = !Grid.useBreakpoint().lg;

  const { data: warehouses = [] } = useWarehouses();
  const { data: shifts = [], isSuccess: shiftsLoaded } = useCurrentShifts();
  const salesPoints = useMemo(() => warehouses.filter((w) => w.isSalesPoint), [warehouses]);

  const [warehouseId, setWarehouseId] = useState<number | undefined>(readSaved);
  const { data: mySchedules = [], isSuccess: schedulesLoaded } = useMySchedules(!!user);

  // Tự chọn điểm bán: ca mình đang trực → điểm có lịch trực của mình hôm nay → điểm đang có ca mở → điểm đầu tiên
  const [autoPicked, setAutoPicked] = useState(false);
  useEffect(() => {
    if (!shiftsLoaded || !schedulesLoaded || !salesPoints.length) return;
    // Luôn theo giờ VN (máy người dùng có thể đặt sai múi giờ)
    const today = vnToday();
    const nowHm = vnNowHm();
    const mySchedule = mySchedules
      .filter((s) => s.date === today && s.endTime > nowHm && s.shift?.status !== 'CLOSED')
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    const myShift =
      shifts.find((s) => s.members.some((m) => m.userId === user?.id)) ??
      (mySchedule ? { warehouseId: mySchedule.warehouseId } : undefined);
    const valid = warehouseId && salesPoints.some((w) => w.id === warehouseId);
    if (myShift && myShift.warehouseId !== warehouseId && !autoPicked) {
      setWarehouseId(myShift.warehouseId);
    } else if (!valid || (!autoPicked && !shifts.some((s) => s.warehouseId === warehouseId) && shifts.length)) {
      setWarehouseId(shifts.find((s) => salesPoints.some((w) => w.id === s.warehouseId))?.warehouseId ?? salesPoints[0].id);
    }
    setAutoPicked(true);
  }, [shiftsLoaded, schedulesLoaded, mySchedules, shifts, salesPoints, warehouseId, user?.id, autoPicked]);
  useEffect(() => {
    try {
      if (warehouseId) localStorage.setItem(WH_KEY, String(warehouseId));
    } catch {
      /* ignore */
    }
  }, [warehouseId]);

  const shift = shifts.find((s) => s.warehouseId === warehouseId);
  const inShift = !!shift?.members.some((m) => m.userId === user?.id);
  // Chỉ người có tên trong lịch của ca này mới vào ca được (backend cũng chặn)
  const inSchedule = !!shift && mySchedules.some((sc) => sc.shift?.id === shift.id);
  const canSell = isAdmin || inShift;
  const [joining, setJoining] = useState(false);

  const { data: allStocks = [], isLoading } = useStocks(warehouseId);
  // Mỗi điểm chỉ bán những món đã nhập/chuyển về điểm đó (Hoà Lạc không hiện hàng chỉ bán ở Xuân Thuỷ)
  const stocks = useMemo(() => allStocks.filter((s) => s.stocked), [allStocks]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>(ALL);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [cart, setCart] = useState<CartLine[]>([]);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('TRANSFER');
  const [submitting, setSubmitting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [cashGiven, setCashGiven] = useState<number | null>(null);
  const [payment, setPayment] = useState<PaymentTarget>(null);
  // Mã chống tạo đơn trùng: giữ nguyên khi bấm lại (mạng chập chờn), đổi khi nội dung đơn thay đổi
  const [requestId, setRequestId] = useState(newRequestId);
  useEffect(() => setRequestId(newRequestId()), [cart, buyerName, buyerPhone, note, method, warehouseId]);

  // Đổi điểm bán thì xoá giỏ để tránh bán nhầm kho
  useEffect(() => {
    setCart([]);
    setPicks({});
  }, [warehouseId]);

  const stockMap = useMemo(() => new Map(stocks.map((s) => [s.productId, s.quantity])), [stocks]);
  const inCart = (id: number) => cart.find((l) => l.productId === id)?.quantity ?? 0;
  const total = cart.reduce((s, l) => s + l.price * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);

  // Tồn kho giảm (máy khác vừa bán) → tự hạ số lượng trong giỏ nếu vượt
  useEffect(() => {
    setCart((c) => {
      let changed = false;
      const next = c
        .map((l) => {
          const max = stockMap.get(l.productId) ?? 0;
          if (l.quantity > max) {
            changed = true;
            return { ...l, quantity: max };
          }
          return l;
        })
        .filter((l) => l.quantity > 0);
      if (changed) message.warning('Tồn kho vừa thay đổi, giỏ hàng đã được cập nhật');
      return changed ? next : c;
    });
  }, [stockMap, message]);

  const categories = useMemo(
    () => [...new Set(stocks.map((s) => s.category).filter((c): c is string => !!c))].sort(),
    [stocks],
  );
  const visible = stocks.filter((s) => {
    if (category !== ALL && (s.category ?? '') !== category) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return s.name.toLowerCase().includes(q) || s.sku.toLowerCase().includes(q);
  });

  const joinShift = async () => {
    if (!shift) return;
    setJoining(true);
    try {
      await post(`/shifts/${shift.id}/join`);
      message.success(`Đã vào ca #${shift.id}`);
      qc.invalidateQueries({ queryKey: ['shifts'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setJoining(false);
    }
  };

  const addToCart = (s: StockRow) => {
    const want = picks[s.productId] ?? 1;
    const left = s.quantity - inCart(s.productId);
    const qty = Math.min(want, left);
    if (qty <= 0) {
      message.warning(`"${s.name}" đã hết hàng`);
      return;
    }
    setCart((c) =>
      c.some((l) => l.productId === s.productId)
        ? c.map((l) => (l.productId === s.productId ? { ...l, quantity: l.quantity + qty } : l))
        : [...c, { productId: s.productId, name: s.name, unit: s.unit, price: s.price, quantity: qty }],
    );
    setPicks((p) => ({ ...p, [s.productId]: 1 }));
    message.success({ content: `Đã thêm ${qty} ${s.name}`, duration: 1 });
    if (qty < want) message.warning(`Chỉ còn ${left} ${s.unit}`);
  };

  const setLineQty = (productId: number, q: number | null) => {
    const max = stockMap.get(productId) ?? 0;
    const qty = Math.min(Math.max(0, q ?? 0), max);
    setCart((c) => (qty === 0 ? c.filter((l) => l.productId !== productId) : c.map((l) => (l.productId === productId ? { ...l, quantity: qty } : l))));
  };

  const reset = () => {
    setCart([]);
    setBuyerName('');
    setBuyerPhone('');
    setNote('');
    setCashGiven(null);
  };

  const checkout = () => {
    if (!cart.length) return message.warning('Giỏ hàng trống');
    if (!buyerName.trim()) return message.warning('Nhập tên người mua');
    if (method === 'CASH') setCashOpen(true);
    else void submit();
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const order = await post<Order>('/orders', {
        warehouseId,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim() || undefined,
        paymentMethod: method,
        note: note.trim() || undefined,
        clientRequestId: requestId,
        items: cart.map((l) => ({ productId: l.productId, quantity: l.quantity })),
      });
      qc.invalidateQueries({ queryKey: ['stocks'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      setCashOpen(false);
      setCartOpen(false);
      reset();
      if (order.paymentMethod === 'TRANSFER') setPayment({ kind: 'order', id: order.id });
      else message.success(`Đã bán đơn ${order.code} – ${money(order.totalAmount)}`);
    } catch (e) {
      message.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } finally {
      setSubmitting(false);
    }
  };

  const shiftBanner = !shift ? (
    <Alert
      type={isAdmin ? 'info' : 'warning'}
      showIcon
      style={{ marginBottom: 12 }}
      message={isAdmin ? 'Điểm bán chưa mở ca – admin vẫn bán được (đơn không gắn ca).' : 'Điểm bán này chưa mở ca trực.'}
      action={<Link to="/shifts">Mở ca</Link>}
    />
  ) : !inShift && !isAdmin && !inSchedule ? (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 12 }}
      message={`Ca #${shift.id} đang mở ở đây (trưởng ca ${shift.lead.fullName})`}
      description="Bạn không có tên trong ca này nên chưa bán được ở điểm này. Kiểm tra ca của bạn, hoặc nhờ trưởng ca / admin thêm bạn vào ca."
      action={<Link to="/my-shifts">Ca của tôi</Link>}
    />
  ) : !inShift && !isAdmin ? (
    <Card style={{ marginBottom: 12, borderColor: 'var(--brand)' }} styles={{ body: { padding: 14 } }}>
      <Row align="middle" gutter={[12, 12]}>
        <Col flex="auto">
          <div style={{ fontWeight: 600 }}>Ca #{shift.id} đang mở tại đây</div>
          <Typography.Text type="secondary">Trưởng ca: {shift.lead.fullName} · {shift.members.length} người</Typography.Text>
        </Col>
        <Col>
          <Button type="primary" size="large" icon={<LoginOutlined />} loading={joining} onClick={joinShift}>
            Vào ca
          </Button>
        </Col>
      </Row>
    </Card>
  ) : (
    <div style={{ marginBottom: 12 }}>
      <Tag color="green">Đang trực ca #{shift.id}</Tag>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Trưởng ca {shift.lead.fullName}
      </Typography.Text>
    </div>
  );

  const cartPanel = (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      {cart.length === 0 ? (
        <Empty description="Chọn số lượng rồi bấm “Thêm vào giỏ”" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <div>
          {cart.map((l) => (
            <div key={l.productId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{l.name}</div>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {money(l.price)} × {l.quantity} = <b>{money(l.price * l.quantity)}</b>
                </Typography.Text>
              </div>
              <QtyStepper size="small" value={l.quantity} min={1} max={stockMap.get(l.productId)} onChange={(v) => setLineQty(l.productId, v)} />
              <Button type="text" danger icon={<DeleteOutlined />} onClick={() => setLineQty(l.productId, 0)} aria-label="Xoá" />
            </div>
          ))}
        </div>
      )}
      <Input placeholder="Tên người mua *" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} size="large" maxLength={120} />
      <Input placeholder="SĐT (không bắt buộc)" value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} inputMode="tel" maxLength={20} />
      <Input.TextArea placeholder="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} autoSize={{ minRows: 1, maxRows: 3 }} maxLength={500} />
      <Segmented
        block
        size="large"
        value={method}
        onChange={(v) => setMethod(v as PaymentMethod)}
        options={[
          { label: 'Chuyển khoản', value: 'TRANSFER' },
          { label: 'Tiền mặt', value: 'CASH' },
        ]}
      />
      <Divider style={{ margin: 0 }} />
      <Row justify="space-between" align="middle">
        <Typography.Text>Tổng ({count} món)</Typography.Text>
        <Typography.Title level={3} style={{ margin: 0, color: 'var(--brand)' }}>
          {money(total)}
        </Typography.Title>
      </Row>
      <Button type="primary" size="large" block onClick={checkout} loading={submitting} disabled={!canSell || !cart.length}>
        {method === 'CASH' ? 'Thu tiền mặt' : 'Thanh toán – hiện QR'}
      </Button>
    </Space>
  );

  return (
    <>
      <Row gutter={[12, 12]} align="middle" style={{ marginBottom: 12 }}>
        <Col flex="auto">
          <Typography.Title level={4} style={{ margin: 0 }}>
            Bán hàng
          </Typography.Title>
        </Col>
        <Col xs={20} sm={12} md={8}>
          <Select
            style={{ width: '100%' }}
            size="large"
            value={warehouseId}
            onChange={setWarehouseId}
            placeholder="Chọn điểm bán"
            options={salesPoints.map((w) => ({ value: w.id, label: w.name }))}
          />
        </Col>
        {isMobile && (
          <Col>
            <Badge count={count} color="var(--brand)">
              <Button size="large" icon={<ShoppingCartOutlined />} onClick={() => setCartOpen(true)} aria-label="Giỏ hàng" />
            </Badge>
          </Col>
        )}
      </Row>

      {shiftBanner}

      <Row gutter={16}>
        <Col xs={24} lg={15} xl={16}>
          <Input.Search placeholder="Tìm mặt hàng…" allowClear value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 10 }} />
          {categories.length > 0 && (
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 10, WebkitOverflowScrolling: 'touch' }}>
              {[ALL, ...categories].map((c) => (
                <Tag.CheckableTag
                  key={c}
                  checked={category === c}
                  onChange={() => setCategory(c)}
                  style={{ padding: '4px 12px', fontSize: 14, borderRadius: 16, border: '1px solid #e5e5e5', whiteSpace: 'nowrap' }}
                >
                  {c === ALL ? 'Tất cả' : c}
                </Tag.CheckableTag>
              ))}
            </div>
          )}
          {isLoading ? (
            <Card loading />
          ) : visible.length === 0 ? (
            stocks.length === 0 ? (
              // Điểm chưa từng nhập/chuyển hàng về – nói rõ lý do thay vì "Không có mặt hàng"
              <Empty
                description={
                  isAdmin
                    ? 'Điểm này chưa có hàng. Nhập hàng hoặc chuyển kho về điểm này để bắt đầu bán.'
                    : 'Điểm này chưa có hàng. Nhờ admin nhập hàng về điểm này.'
                }
              >
                {isAdmin && (
                  <Link to="/inventory">
                    <Button type="primary">Đi tới Kho hàng</Button>
                  </Link>
                )}
              </Empty>
            ) : (
              <Empty description={search ? `Không tìm thấy món "${search}"` : 'Không có món nào trong nhóm này'} />
            )
          ) : (
            <div className="pos-list">
              {visible.map((s) => {
                const left = s.quantity - inCart(s.productId);
                const out = left <= 0;
                const n = inCart(s.productId);
                return (
                  <div key={s.productId} className={`pos-item ${out ? 'out' : ''}`}>
                    <div style={{ position: 'relative' }}>
                      <ProductThumb s={s} size={isMobile ? 64 : 72} />
                      {n > 0 && (
                        <span className="pos-incart" aria-label={`${n} trong giỏ`}>
                          {n}
                        </span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="name">{s.name}</div>
                      <div className="price">{money(s.price)}</div>
                      <Typography.Text type={out ? 'secondary' : left <= s.lowStockThreshold ? 'warning' : 'secondary'} style={{ fontSize: 12 }}>
                        {out ? 'Hết hàng' : `${left <= s.lowStockThreshold ? 'Sắp hết · ' : ''}Còn ${left} ${s.unit}`}
                      </Typography.Text>
                    </div>
                    <div className="pos-actions">
                      <QtyStepper size="small" value={Math.min(picks[s.productId] ?? 1, Math.max(1, left))} max={Math.max(1, left)} onChange={(v) => setPicks((p) => ({ ...p, [s.productId]: v }))} />
                      <Button type="primary" className="pos-add" disabled={!canSell || out} onClick={() => addToCart(s)}>
                        Thêm vào giỏ
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Col>
        {!isMobile && (
          <Col lg={9} xl={8}>
            <Card
              title={
                <Space>
                  <Badge count={count} color="var(--brand)" size="small">
                    <ShoppingCartOutlined style={{ fontSize: 18 }} />
                  </Badge>
                  Giỏ hàng
                </Space>
              }
              className="pos-cart-sticky"
            >
              {cartPanel}
            </Card>
          </Col>
        )}
      </Row>

      {isMobile && (
        <>
          <div className="pos-mobile-bar">
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{count} món</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--brand)' }}>{money(total)}</div>
            </div>
            <Badge count={count} color="var(--brand)" offset={[-6, 2]}>
              <Button type="primary" size="large" icon={<ShoppingCartOutlined />} onClick={() => setCartOpen(true)} disabled={!cart.length}>
                Xem giỏ hàng
              </Button>
            </Badge>
          </div>
          <Drawer title={`Giỏ hàng (${count})`} placement="bottom" height="92%" open={cartOpen} onClose={() => setCartOpen(false)}>
            {cartPanel}
          </Drawer>
        </>
      )}

      <Modal
        title="Thu tiền mặt"
        open={cashOpen}
        onCancel={() => setCashOpen(false)}
        onOk={submit}
        okText="Đã thu tiền"
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <Row justify="space-between">
            <span>
              Khách: <b>{buyerName}</b>
            </span>
            <b style={{ color: 'var(--brand)', fontSize: 18 }}>{money(total)}</b>
          </Row>
          <InputNumber
            style={{ width: '100%' }}
            size="large"
            placeholder="Khách đưa (để tính tiền thừa)"
            value={cashGiven}
            onChange={(v) => setCashGiven(v)}
            min={0}
            step={10000}
            inputMode="numeric"
            {...moneyInput}
          />
          <Space wrap>
            {[total, 50000, 100000, 200000, 500000]
              .filter((v, i, a) => v >= total && a.indexOf(v) === i)
              .map((v) => (
                <Button key={v} size="small" onClick={() => setCashGiven(v)}>
                  {money(v)}
                </Button>
              ))}
          </Space>
          {cashGiven !== null && cashGiven > 0 && (
            <Typography.Text type={cashGiven >= total ? 'success' : 'danger'} strong style={{ fontSize: 16 }}>
              {cashGiven >= total ? `Tiền thừa trả khách: ${money(cashGiven - total)}` : `Còn thiếu: ${money(total - cashGiven)}`}
            </Typography.Text>
          )}
        </Space>
      </Modal>

      <PaymentModal target={payment} onClose={() => setPayment(null)} />
    </>
  );
}
