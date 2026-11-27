import { DeleteOutlined, ShoppingCartOutlined } from '@ant-design/icons';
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
  List,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Typography,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, post } from '../api/client';
import type { Order, PaymentMethod } from '../api/types';
import PaymentModal from '../components/PaymentModal';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts, useStocks, useWarehouses } from '../hooks/queries';
import { money, moneyInput } from '../utils/format';

const WH_KEY = 'mda_sell_warehouse';

interface CartLine {
  productId: number;
  name: string;
  unit: string;
  price: number;
  quantity: number;
}

export default function SellPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const isMobile = !Grid.useBreakpoint().lg;

  const { data: warehouses = [] } = useWarehouses();
  const { data: shifts = [] } = useCurrentShifts();
  const salesPoints = warehouses.filter((w) => w.isSalesPoint);

  const [warehouseId, setWarehouseId] = useState<number | undefined>(() => {
    const saved = Number(localStorage.getItem(WH_KEY));
    return saved || undefined;
  });

  // Mặc định chọn điểm bán của ca mà mình đang trực
  useEffect(() => {
    if (warehouseId && salesPoints.some((w) => w.id === warehouseId)) return;
    const myShift = shifts.find((s) => s.members.some((m) => m.userId === user?.id));
    const fallback = myShift?.warehouseId ?? salesPoints[0]?.id;
    if (fallback) setWarehouseId(fallback);
  }, [shifts, salesPoints, warehouseId, user?.id]);

  useEffect(() => {
    if (warehouseId) localStorage.setItem(WH_KEY, String(warehouseId));
  }, [warehouseId]);

  const shift = shifts.find((s) => s.warehouseId === warehouseId);
  const inShift = !!shift?.members.some((m) => m.userId === user?.id);
  const canSell = isAdmin || inShift;

  const { data: stocks = [], isLoading } = useStocks(warehouseId);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [cashGiven, setCashGiven] = useState<number | null>(null);
  const [paymentOrderId, setPaymentOrderId] = useState<number | null>(null);

  // Đổi điểm bán thì xoá giỏ để tránh bán nhầm kho
  useEffect(() => setCart([]), [warehouseId]);

  const stockMap = useMemo(() => new Map(stocks.map((s) => [s.productId, s.quantity])), [stocks]);
  const total = cart.reduce((s, l) => s + l.price * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);

  const visible = stocks.filter(
    (s) => !search || s.name.toLowerCase().includes(search.toLowerCase()) || s.sku.toLowerCase().includes(search.toLowerCase()),
  );

  const add = (productId: number) => {
    const s = stocks.find((x) => x.productId === productId);
    if (!s) return;
    const inCart = cart.find((l) => l.productId === productId)?.quantity ?? 0;
    if (inCart >= s.quantity) {
      message.warning(`"${s.name}" chỉ còn ${s.quantity} ${s.unit}`);
      return;
    }
    setCart((c) =>
      c.some((l) => l.productId === productId)
        ? c.map((l) => (l.productId === productId ? { ...l, quantity: l.quantity + 1 } : l))
        : [...c, { productId, name: s.name, unit: s.unit, price: s.price, quantity: 1 }],
    );
  };

  const setQty = (productId: number, q: number | null) => {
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
    if (!buyerName.trim()) return message.warning('Vui lòng nhập tên người mua');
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
        items: cart.map((l) => ({ productId: l.productId, quantity: l.quantity })),
      });
      qc.invalidateQueries({ queryKey: ['stocks'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      setCashOpen(false);
      setCartOpen(false);
      reset();
      if (order.paymentMethod === 'TRANSFER') setPaymentOrderId(order.id);
      else message.success(`Đã bán đơn ${order.code} – ${money(order.totalAmount)}`);
    } catch (e) {
      message.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } finally {
      setSubmitting(false);
    }
  };

  const cartPanel = (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      {cart.length === 0 ? (
        <Empty description="Chạm vào mặt hàng để thêm" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <List
          size="small"
          dataSource={cart}
          renderItem={(l) => (
            <List.Item
              actions={[<Button key="del" type="text" danger icon={<DeleteOutlined />} onClick={() => setQty(l.productId, 0)} />]}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{l.name}</div>
                <Typography.Text type="secondary">{money(l.price)}</Typography.Text>
              </div>
              <InputNumber
                min={0}
                max={stockMap.get(l.productId)}
                value={l.quantity}
                onChange={(v) => setQty(l.productId, v)}
                style={{ width: 72 }}
                inputMode="numeric"
              />
            </List.Item>
          )}
        />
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
          { label: 'Tiền mặt', value: 'CASH' },
          { label: 'Chuyển khoản', value: 'TRANSFER' },
        ]}
      />
      <Divider style={{ margin: 0 }} />
      <Row justify="space-between" align="middle">
        <Typography.Text>Tổng ({count} món)</Typography.Text>
        <Typography.Title level={3} style={{ margin: 0, color: '#b5203a' }}>
          {money(total)}
        </Typography.Title>
      </Row>
      <Button type="primary" size="large" block onClick={checkout} loading={submitting} disabled={!canSell || !cart.length}>
        {method === 'CASH' ? 'Thu tiền mặt' : 'Tạo mã QR'}
      </Button>
    </Space>
  );

  return (
    <>
      <Row gutter={[16, 16]} align="middle" style={{ marginBottom: 16 }}>
        <Col flex="auto">
          <Typography.Title level={4} className="page-title" style={{ marginBottom: 0 }}>
            Bán hàng
          </Typography.Title>
        </Col>
        <Col xs={24} sm={12} md={8}>
          <Select
            style={{ width: '100%' }}
            size="large"
            value={warehouseId}
            onChange={setWarehouseId}
            placeholder="Chọn điểm bán"
            options={salesPoints.map((w) => ({ value: w.id, label: w.name }))}
          />
        </Col>
      </Row>

      {!shift && (
        <Alert
          type={isAdmin ? 'info' : 'warning'}
          showIcon
          style={{ marginBottom: 16 }}
          message={isAdmin ? 'Điểm bán chưa mở ca – admin vẫn bán được (đơn không gắn ca).' : 'Điểm bán này chưa mở ca trực.'}
          action={<Link to="/shifts">Mở ca</Link>}
        />
      )}
      {shift && !inShift && !isAdmin && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Bạn chưa thuộc ca #${shift.id} (trưởng ca: ${shift.lead.fullName}). Nhờ trưởng ca thêm bạn vào ca để bán.`}
        />
      )}

      <Row gutter={16}>
        <Col xs={24} lg={15} xl={16}>
          <Input.Search placeholder="Tìm mặt hàng…" allowClear value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 12 }} />
          {isLoading ? (
            <Card loading />
          ) : visible.length === 0 ? (
            <Empty description="Không có mặt hàng" />
          ) : (
            <div className="pos-grid">
              {visible.map((s) => {
                const left = s.quantity - (cart.find((l) => l.productId === s.productId)?.quantity ?? 0);
                const disabled = !canSell || left <= 0;
                const inCart = cart.find((l) => l.productId === s.productId)?.quantity;
                return (
                  <Badge.Ribbon key={s.productId} text={inCart} color="#b5203a" style={{ display: inCart ? undefined : 'none' }}>
                    <Card className={`pos-product ${disabled ? 'disabled' : ''}`} hoverable={!disabled} onClick={() => !disabled && add(s.productId)}>
                      <span className="name">{s.name}</span>
                      <span className="price">{money(s.price)}</span>
                      <Typography.Text type={left <= s.lowStockThreshold ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
                        Còn {left} {s.unit}
                      </Typography.Text>
                    </Card>
                  </Badge.Ribbon>
                );
              })}
            </div>
          )}
        </Col>
        {!isMobile && (
          <Col lg={9} xl={8}>
            <Card title={<><ShoppingCartOutlined /> Giỏ hàng</>} className="pos-cart-sticky">
              {cartPanel}
            </Card>
          </Col>
        )}
      </Row>

      {isMobile && (
        <>
          <div className="pos-mobile-bar">
            <div>
              <div style={{ fontSize: 12, color: '#888' }}>{count} món</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#b5203a' }}>{money(total)}</div>
            </div>
            <Button type="primary" size="large" icon={<ShoppingCartOutlined />} onClick={() => setCartOpen(true)} disabled={!cart.length}>
              Thanh toán
            </Button>
          </div>
          <Drawer title="Giỏ hàng" placement="bottom" height="90%" open={cartOpen} onClose={() => setCartOpen(false)}>
            {cartPanel}
          </Drawer>
        </>
      )}

      <Modal
        title="Thu tiền mặt"
        open={cashOpen}
        onCancel={() => setCashOpen(false)}
        onOk={submit}
        okText="Xác nhận đã thu"
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <Row justify="space-between">
            <span>Khách: <b>{buyerName}</b></span>
            <b style={{ color: '#b5203a', fontSize: 18 }}>{money(total)}</b>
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
          {cashGiven !== null && cashGiven > 0 && (
            <Typography.Text type={cashGiven >= total ? 'success' : 'danger'} strong>
              {cashGiven >= total ? `Tiền thừa trả khách: ${money(cashGiven - total)}` : `Còn thiếu: ${money(total - cashGiven)}`}
            </Typography.Text>
          )}
        </Space>
      </Modal>

      <PaymentModal orderId={paymentOrderId} onClose={() => setPaymentOrderId(null)} />
    </>
  );
}
