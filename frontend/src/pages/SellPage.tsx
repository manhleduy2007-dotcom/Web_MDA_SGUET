import { DeleteOutlined, GiftOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  App,
  Badge,
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Grid,
  Input,
  InputNumber,
  Modal,
  Row,
  Space,
  Typography,
} from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage, post } from '../api/client';
import type { Order, PaymentMethod, ScheduleView, Shift, StockRow, Warehouse } from '../api/types';
import OpenShiftModal, { type OpenShiftTarget } from '../components/OpenShiftModal';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import QtyStepper from '../components/QtyStepper';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts, useMySchedules, useStocks, useWarehouses } from '../hooks/queries';
import { useSyncLocTheme } from '../hooks/theme';
import { fileUrl, newRequestId } from '../utils/files';
import { locDisplayCode, locThemeOf, locToneOf, money, moneyInput, vnNowHm, vnToday } from '../utils/format';

const WH_KEY = 'mda_sell_warehouse';
const ALL = '__all__';
const TONES = ['brand', 'cyan', 'amber', 'palm'] as const;

// Hằng số rỗng cố định tránh re-render vòng lặp trong React effect khi query đang tải
const EMPTY_WAREHOUSES: Warehouse[] = [];
const EMPTY_SHIFTS: Shift[] = [];
const EMPTY_SCHEDULES: ScheduleView[] = [];
const EMPTY_STOCKS: StockRow[] = [];

const shortPlaceName = (w: Warehouse) => {
  const display = locDisplayCode(w);
  return (
    w.name
      .replace(new RegExp(`^(?:${w.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${display.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|HL|HOLA)\\s*[–-]\\s*`, 'i'), '')
      .trim() || w.name
  );
};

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

function ProductThumb({ s, size = 56 }: { s: StockRow; size?: number }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = brokenUrl === s.imageUrl;

  if (s.imageUrl && !broken) {
    return (
      <img
        src={fileUrl(s.imageUrl)}
        alt={s.name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setBrokenUrl(s.imageUrl ?? '')}
        style={{
          width: size,
          height: size,
          objectFit: 'cover',
          borderRadius: 'var(--radius)',
          border: '1px solid var(--border-subtle)',
          flexShrink: 0,
          display: 'block',
        }}
      />
    );
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 'var(--radius)',
        border: '1px solid var(--cyan-border)',
        flexShrink: 0,
        background: 'var(--cyan-bg)',
        display: 'grid',
        placeItems: 'center',
        fontFamily: 'var(--font-display)',
        fontWeight: 700,
        fontSize: size / 2.5,
        color: 'var(--info)',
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
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;
  // Compact segmented picker dưới 768px để giữ các món đầu + nút +Thêm trên nếp gấp 375x812
  const isCompactPhone = !screens.md;
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: warehousesData } = useWarehouses();
  const { data: shiftsData, isSuccess: shiftsLoaded } = useCurrentShifts();
  const { data: mySchedulesData, isSuccess: schedulesLoaded } = useMySchedules(!!user);

  const warehouses = warehousesData ?? EMPTY_WAREHOUSES;
  const shifts = shiftsData ?? EMPTY_SHIFTS;
  const mySchedules = mySchedulesData ?? EMPTY_SCHEDULES;
  const salesPoints = useMemo(() => warehouses.filter((w) => w.isSalesPoint), [warehouses]);

  const [warehouseId, setWarehouseId] = useState<number | undefined>(() => {
    const qWh = Number(searchParams.get('wh'));
    return qWh > 0 ? qWh : readSaved();
  });
  const [category, setCategory] = useState<string>(() => searchParams.get('cat') || ALL);

  const syncUrl = useCallback(
    (nextWh?: number, nextCat = category) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (nextWh) p.set('wh', String(nextWh));
          else p.delete('wh');
          if (nextCat && nextCat !== ALL) p.set('cat', nextCat);
          else p.delete('cat');
          p.delete('q');
          return p;
        },
        { replace: true },
      );
    },
    [category, setSearchParams],
  );

  // Khôi phục vị trí bán hàng cuối cùng đã chọn; chỉ tự chọn mặc định khi chưa có lựa chọn hợp lệ
  const [autoPicked, setAutoPicked] = useState(false);
  useEffect(() => {
    if (autoPicked || !shiftsLoaded || !schedulesLoaded || !salesPoints.length) return;
    const qWh = Number(searchParams.get('wh'));
    const hasValidQuery = qWh > 0 && salesPoints.some((w) => w.id === qWh);
    const valid = !!warehouseId && salesPoints.some((w) => w.id === warehouseId);
    let nextId = warehouseId;
    if (hasValidQuery) {
      nextId = qWh;
    } else if (!valid) {
      const todayStr = vnToday();
      const nowStr = vnNowHm();
      const myScheduleToday = mySchedules
        .filter((s) => s.date === todayStr && s.kind === 'SHIFT' && s.endTime > nowStr && s.shift?.status !== 'CLOSED')
        .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
      const myShiftMatch =
        shifts.find((s) => s.leadId === user?.id || s.members.some((m) => m.userId === user?.id)) ??
        (myScheduleToday ? { warehouseId: myScheduleToday.warehouseId } : undefined);
      nextId =
        (myShiftMatch && salesPoints.some((w) => w.id === myShiftMatch.warehouseId) ? myShiftMatch.warehouseId : undefined) ??
        shifts.find((s) => salesPoints.some((w) => w.id === s.warehouseId))?.warehouseId ??
        salesPoints[0].id;
    }
    if (nextId !== warehouseId) setWarehouseId(nextId);
    try {
      if (nextId) localStorage.setItem(WH_KEY, String(nextId));
    } catch {
      /* ignore */
    }
    setAutoPicked(true);
  }, [shiftsLoaded, schedulesLoaded, mySchedules, shifts, salesPoints, warehouseId, user?.id, autoPicked, searchParams]);

  useEffect(() => {
    try {
      if (warehouseId) localStorage.setItem(WH_KEY, String(warehouseId));
    } catch {
      /* ignore */
    }
  }, [warehouseId]);

  const today = vnToday();
  const nowHm = vnNowHm();
  const openWhShift = shifts.find((s) => s.warehouseId === warehouseId);
  const myShift = shifts.find((s) => s.leadId === user?.id || s.members.some((m) => m.userId === user?.id));
  const inShift = !!openWhShift && (openWhShift.leadId === user?.id || openWhShift.members.some((m) => m.userId === user?.id));
  const mySchedule = useMemo(
    () =>
      mySchedules
        .filter((s) => s.date === today && s.kind === 'SHIFT' && !s.shift && s.endTime > nowHm)
        .sort((a, b) => Number(b.warehouseId === warehouseId) - Number(a.warehouseId === warehouseId) || a.startTime.localeCompare(b.startTime))[0],
    [mySchedules, today, nowHm, warehouseId],
  );
  const selectedWh = salesPoints.find((w) => w.id === warehouseId);
  useSyncLocTheme(locThemeOf(selectedWh));
  const canSell = isAdmin || inShift;

  const [joining, setJoining] = useState(false);
  const [openTarget, setOpenTarget] = useState<OpenShiftTarget | null>(null);

  const { data: stocksData, isLoading } = useStocks(warehouseId);
  const stocks = stocksData ?? EMPTY_STOCKS;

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
  const [requestId, setRequestId] = useState(newRequestId);

  useEffect(() => setRequestId(newRequestId()), [cart, buyerName, buyerPhone, note, method, warehouseId]);

  const selectWarehouse = (nextId: number) => {
    if (nextId === warehouseId) return;
    try {
      localStorage.setItem(WH_KEY, String(nextId));
    } catch {
      /* ignore */
    }
    setWarehouseId(nextId);
    setCart((c) => (c.length ? [] : c));
    syncUrl(nextId, category);
  };

  const selectCategory = (nextCat: string) => {
    setCategory(nextCat);
    syncUrl(warehouseId, nextCat);
  };

  const stockMap = useMemo(() => new Map(stocks.map((s) => [s.productId, s.quantity])), [stocks]);
  const inCart = (id: number) => cart.find((l) => l.productId === id)?.quantity ?? 0;
  const total = cart.reduce((s, l) => s + l.price * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);

  // Tồn kho giảm -> tự hạ số lượng trong giỏ nếu vượt (bỏ qua nếu giỏ đang trống)
  useEffect(() => {
    if (!stocks.length) return;
    setCart((c) => {
      if (!c.length) return c;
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
  }, [stocks.length, stockMap, message]);

  const categories = useMemo(
    () => [...new Set(stocks.map((s) => s.category).filter((c): c is string => !!c))].sort(),
    [stocks],
  );
  const visible = stocks.filter((s) => category === ALL || (s.category ?? '') === category);

  const joinShift = async () => {
    if (!openWhShift) return;
    setJoining(true);
    try {
      await post(`/shifts/${openWhShift.id}/join`);
      message.success(`Đã vào ca #${openWhShift.id}`);
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['schedules'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setJoining(false);
    }
  };

  const setQty = (s: StockRow, nextQty: number) => {
    const max = stockMap.get(s.productId) ?? s.quantity;
    const qty = Math.min(Math.max(0, nextQty), max);
    if (nextQty > max) {
      message.warning(`"${s.name}" chỉ còn ${max} ${s.unit}`);
    }
    setCart((c) => {
      if (qty <= 0) return c.filter((l) => l.productId !== s.productId);
      if (c.some((l) => l.productId === s.productId)) {
        return c.map((l) => (l.productId === s.productId ? { ...l, quantity: qty } : l));
      }
      return [...c, { productId: s.productId, name: s.name, unit: s.unit, price: s.price, quantity: qty }];
    });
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

  // Trạng thái ca: thu gọn 1 dòng trên mobile nhỏ để giữ sản phẩm ở nửa trên màn hình
  const shiftBanner = inShift && openWhShift ? (
    <div className="shift-strip tone-ok">
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="font-display"
          style={{
            fontWeight: 800,
            fontSize: isCompactPhone ? 13.5 : 15,
            textTransform: 'uppercase',
            letterSpacing: 'var(--tracking-caps-tight)',
          }}
        >
          {isCompactPhone ? `Đang trực ca #${openWhShift.id}` : `Đang trực ca #${openWhShift.id}${openWhShift.schedule ? ` · ${openWhShift.schedule.label}` : ''}`}
        </div>
        {!isCompactPhone && (
          <div className="num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Trưởng ca: {openWhShift.lead.fullName} · {openWhShift.members.length} người
          </div>
        )}
      </div>
      <Link to={`/shifts/${openWhShift.id}`}>
        <Button>Chi tiết</Button>
      </Link>
    </div>
  ) : openWhShift ? (
    <div className="shift-strip tone-info">
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="font-display"
          style={{
            fontWeight: 800,
            fontSize: isCompactPhone ? 13.5 : 15,
            textTransform: 'uppercase',
            letterSpacing: 'var(--tracking-caps-tight)',
          }}
        >
          Ca <span className="num">#{openWhShift.id}</span> đang mở{isCompactPhone ? ` · ${openWhShift.members.length} người` : ` tại ${openWhShift.warehouse.name}`}
        </div>
        {!isCompactPhone && (
          <div className="num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Trưởng ca: {openWhShift.lead.fullName} · {openWhShift.members.length} người
            {isAdmin ? ' · Admin có thể tạo đơn hoặc vào ca' : ' · Bấm “Vào ca” để bán hàng'}
          </div>
        )}
      </div>
      <Space size={8} style={{ flexShrink: 0 }}>
        <Link to={`/shifts/${openWhShift.id}`}>
          <Button>Chi tiết</Button>
        </Link>
        <Button type="primary" className="cta-accent" loading={joining} onClick={joinShift} style={{ minHeight: 40 }}>
          Vào ca
        </Button>
      </Space>
    </div>
  ) : mySchedule ? (
    <div className="shift-strip tone-info">
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="font-display"
          style={{
            fontWeight: 800,
            fontSize: isCompactPhone ? 13.5 : 15,
            textTransform: 'uppercase',
            letterSpacing: 'var(--tracking-caps-tight)',
          }}
        >
          {mySchedule.label} (<span className="num">{mySchedule.startTime}–{mySchedule.endTime}</span>)
        </div>
        {!isCompactPhone && (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {mySchedule.warehouseName}
            {mySchedule.lead ? ` · Trưởng ca: ${mySchedule.lead.fullName}` : ''}
          </div>
        )}
      </div>
      <Button type="primary" className="cta-accent" onClick={() => setOpenTarget({ schedule: mySchedule })} style={{ minHeight: 40 }}>
        Nhận ca
      </Button>
    </div>
  ) : (
    <div className="shift-strip tone-warn">
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="font-display"
          style={{
            fontWeight: 800,
            fontSize: isCompactPhone ? 13.5 : 15,
            textTransform: 'uppercase',
            letterSpacing: 'var(--tracking-caps-tight)',
          }}
        >
          {selectedWh ? locDisplayCode(selectedWh) : 'Điểm bán'} chưa mở ca
        </div>
        {!isCompactPhone && (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {myShift
              ? `Bạn đang trực ca #${myShift.id} tại ${myShift.warehouse.name}.`
              : isAdmin
                ? 'Admin vẫn tạo đơn được (không gắn ca), hoặc mở ca mới.'
                : 'Chưa có ca nào mở tại điểm này. Xem lịch trực hoặc nhờ trưởng ca nhận ca.'}
          </div>
        )}
      </div>
      <Space size={8} style={{ flexShrink: 0 }}>
        <Link to="/shifts">
          <Button>Ca trực</Button>
        </Link>
        {isAdmin && (
          <Button type="primary" onClick={() => setOpenTarget({ warehouseId })} style={{ minHeight: 40 }}>
            Mở ca
          </Button>
        )}
      </Space>
    </div>
  );

  const cartPanel = (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      {cart.length === 0 ? (
        <Empty description="Chạm “+ Thêm” ở mặt hàng để đưa vào giỏ" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <div className="ios-group">
          {cart.map((l) => (
            <div key={l.productId} className="ios-row" style={{ padding: '10px 12px', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="product-name-caps">{l.name}</div>
                <Typography.Text type="secondary" className="num" style={{ fontSize: 12.5 }}>
                  {money(l.price)} × {l.quantity} = <b>{money(l.price * l.quantity)}</b>
                </Typography.Text>
              </div>
              <QtyStepper size="small" value={l.quantity} min={1} max={stockMap.get(l.productId)} onChange={(v) => setLineQty(l.productId, v)} />
              <Button
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() => setLineQty(l.productId, 0)}
                aria-label={`Xoá ${l.name}`}
                style={{ minWidth: 40, minHeight: 40 }}
              />
            </div>
          ))}
        </div>
      )}
      <Input placeholder="Tên người mua *" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} size="large" maxLength={120} />
      <Input placeholder="SĐT (không bắt buộc)" value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} inputMode="tel" maxLength={20} />
      <Input.TextArea placeholder="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} autoSize={{ minRows: 1, maxRows: 3 }} maxLength={500} />
      <div className="cart-summary-band">
        <div className="pay-switch" role="radiogroup" aria-label="Phương thức thanh toán">
          {(['TRANSFER', 'CASH'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              data-method={m}
              className={`pay-opt${method === m ? ' active' : ''}`}
              onClick={() => setMethod(m)}
            >
              {m === 'TRANSFER' ? 'Chuyển khoản' : 'Tiền mặt'}
            </button>
          ))}
        </div>
        <Row justify="space-between" align="middle">
          <span className="sec-label" style={{ margin: 0 }}>
            Tổng (<span className="num">{count}</span> món)
          </span>
          <span className="num font-display" style={{ fontSize: 26, fontWeight: 800, color: 'var(--heading)', lineHeight: 1.1 }}>
            {money(total)}
          </span>
        </Row>
        <Button type="primary" className="cta-accent" size="large" block onClick={checkout} loading={submitting} disabled={!canSell || !cart.length} style={{ minHeight: 48 }}>
          {method === 'CASH' ? 'Thu tiền mặt' : 'Thanh toán – hiện QR'}
        </Button>
      </div>
    </Space>
  );

  return (
    <>
      <div className="page-header sell-page-header" style={{ marginBottom: 10 }}>
        <h1 className="page-title">Bán hàng</h1>
      </div>

      {/* Bộ chọn điểm bán: compact 1 hàng trên iPhone nhỏ (<768px), thẻ rõ trên tablet/desktop */}
      {salesPoints.length > 0 &&
        (isCompactPhone ? (
          <div className="sell-loc-seg" role="group" aria-label="Chọn điểm bán">
            {salesPoints.map((w) => {
              const active = w.id === warehouseId;
              const whShift = shifts.find((s) => s.warehouseId === w.id);
              const isMine = !!whShift && (whShift.leadId === user?.id || whShift.members.some((m) => m.userId === user?.id));
              const sub = isMine ? `★ Ca #${whShift.id}` : whShift ? `Ca #${whShift.id}` : 'Trống';
              const tone = locToneOf(w);
              return (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={active}
                  data-tone={tone}
                  className={`sell-loc-seg-btn${active ? ' active' : ''}`}
                  onClick={() => selectWarehouse(w.id)}
                >
                  <span className="sell-loc-seg-code">{locDisplayCode(w)}</span>
                  <span className="sell-loc-seg-sub num">{sub}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="sell-loc-bar" role="group" aria-label="Chọn điểm bán">
            {salesPoints.map((w) => {
              const active = w.id === warehouseId;
              const whShift = shifts.find((s) => s.warehouseId === w.id);
              const isMine = !!whShift && (whShift.leadId === user?.id || whShift.members.some((m) => m.userId === user?.id));
              const tone = locToneOf(w);
              return (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={active}
                  data-tone={tone}
                  className={`sell-loc-btn${active ? ' active' : ''}`}
                  onClick={() => selectWarehouse(w.id)}
                >
                  <span className="sell-loc-top">
                    <span className="sell-loc-code">{locDisplayCode(w)}</span>
                    {active && <span className="sell-loc-active-chip">Đang chọn</span>}
                  </span>
                  <span className="sell-loc-name">{shortPlaceName(w)}</span>
                  <span className={`sell-loc-meta num${isMine ? ' in-shift' : whShift ? ' open-shift' : ''}`}>
                    {isMine ? `★ Ca của bạn (#${whShift.id})` : whShift ? `● Ca #${whShift.id} đang mở` : '○ Chưa mở ca'}
                  </span>
                </button>
              );
            })}
          </div>
        ))}

      {shiftBanner}

      <Row gutter={16}>
        <Col xs={24} lg={14} xl={15}>
          {categories.length > 0 && (
            <div className="cat-pills" role="group" aria-label="Lọc danh mục">
              {[ALL, ...categories].map((c, idx) => {
                const active = category === c;
                const tone = c === ALL ? 'all' : TONES[(idx - 1) % TONES.length];
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={active}
                    data-tone={tone}
                    className={`cat-pill${active ? ' active' : ''}`}
                    onClick={() => selectCategory(c)}
                  >
                    {c === ALL ? 'Tất cả' : c}
                  </button>
                );
              })}
            </div>
          )}
          {isLoading ? (
            <Card loading />
          ) : (
            <div className="pos-list">
              {visible.length === 0 && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <Empty description="Không có mặt hàng" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                </div>
              )}
              {visible.map((s) => {
                const n = inCart(s.productId);
                const left = s.quantity - n;
                const out = s.quantity <= 0;
                return (
                  <div key={s.productId} className={`pos-item${n > 0 ? ' active' : ''}${out ? ' out' : ''}`}>
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <ProductThumb key={s.imageUrl ?? 'none'} s={s} size={isMobile ? 54 : 60} />
                      {n > 0 && (
                        <span className="pos-incart" aria-label={`${n} trong giỏ`}>
                          {n}
                        </span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="name">{s.name}</div>
                      <div className="price num">{money(s.price)}</div>
                      <div
                        className="num"
                        style={{
                          fontSize: 12.5,
                          color: !out && left > 0 && left <= s.lowStockThreshold ? 'var(--warn)' : 'var(--text-muted)',
                          fontWeight: !out && left > 0 && left <= s.lowStockThreshold ? 600 : 400,
                        }}
                      >
                        {out ? 'Hết hàng' : left <= 0 ? 'Đã chọn tối đa' : `${left <= s.lowStockThreshold ? 'Sắp hết · ' : ''}Còn ${left} ${s.unit}`}
                      </div>
                    </div>
                    <div className="pos-actions">
                      {n === 0 ? (
                        <button type="button" className="pos-add-btn" disabled={!canSell || out} onClick={() => setQty(s, 1)}>
                          + Thêm
                        </button>
                      ) : (
                        <div className="pos-inline-stepper">
                          <button type="button" disabled={!canSell} onClick={() => setQty(s, n - 1)} aria-label={`Giảm ${s.name}`}>
                            −
                          </button>
                          <span className="qty num">{n}</span>
                          <button type="button" className="plus" disabled={!canSell || left <= 0} onClick={() => setQty(s, n + 1)} aria-label={`Tăng ${s.name}`}>
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <Link to="/donations" className="pos-item pos-donate-item">
                <div className="pos-donate-icon" aria-hidden="true">
                  <GiftOutlined />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="name">Quyên góp</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Ghi nhận ủng hộ trực tiếp</div>
                </div>
                <div className="pos-actions">
                  <span className="pos-donate-cta">Quyên góp →</span>
                </div>
              </Link>
            </div>
          )}
        </Col>
        {!isMobile && (
          <Col lg={10} xl={9}>
            <Card
              title={
                <Space>
                  <span>Giỏ hàng</span>
                  {count > 0 && <Badge count={count} style={{ backgroundColor: 'var(--brand)', color: 'var(--cta-ink)', fontWeight: 700 }} />}
                </Space>
              }
              className="pos-cart-sticky"
            >
              {cartPanel}
            </Card>
          </Col>
        )}
      </Row>

      <section className="bottom-cream-band sell-footer-band" aria-label="Thông tin bàn trực hiện tại">
        <span>
          <strong className="font-display" style={{ color: 'var(--heading)', letterSpacing: 'var(--tracking-caps)', textTransform: 'uppercase', marginRight: 6 }}>
            {selectedWh ? `${locDisplayCode(selectedWh)} · ${shortPlaceName(selectedWh)}` : 'Điểm bán'}
          </strong>
          <span className="num">({visible.length} mặt hàng khả dụng)</span>
        </span>
        <Space size={14} wrap>
          <Link to="/orders" style={{ fontWeight: 600 }}>
            Xem đơn hàng →
          </Link>
          <Link to="/shifts" style={{ fontWeight: 600 }}>
            Ca trực →
          </Link>
        </Space>
      </section>

      {isMobile && (
        <>
          <div className="pos-mobile-bar">
            <div>
              <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {count} món {selectedWh ? `· ${locDisplayCode(selectedWh)}` : ''}
              </div>
              <div className="num font-display" style={{ fontSize: 21, fontWeight: 800, color: 'var(--heading)', lineHeight: 1.1 }}>
                {money(total)}
              </div>
            </div>
            <Badge count={count} offset={[-6, 2]} style={{ backgroundColor: 'var(--brand)', color: 'var(--cta-ink)', fontWeight: 700 }}>
              <Button
                type="primary"
                className="cta-accent"
                size="large"
                onClick={() => setCartOpen(true)}
                disabled={!cart.length}
                style={{ minHeight: 44 }}
              >
                Thanh toán
              </Button>
            </Badge>
          </div>
          <Drawer title={`Giỏ hàng (${count})`} placement="bottom" height="90%" open={cartOpen} onClose={() => setCartOpen(false)}>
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
          <Row justify="space-between" align="middle">
            <span>
              Khách: <b>{buyerName}</b>
            </span>
            <b className="num font-display" style={{ color: 'var(--heading)', fontSize: 19 }}>
              {money(total)}
            </b>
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
                <Button key={v} className="num" onClick={() => setCashGiven(v)} style={{ minHeight: 40 }}>
                  {money(v)}
                </Button>
              ))}
          </Space>
          {cashGiven !== null && cashGiven > 0 && (
            <div
              className="num font-display"
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: cashGiven >= total ? 'var(--ok)' : 'var(--danger)',
              }}
            >
              {cashGiven >= total ? `Tiền thừa trả khách: ${money(cashGiven - total)}` : `Còn thiếu: ${money(total - cashGiven)}`}
            </div>
          )}
        </Space>
      </Modal>

      <PaymentModal target={payment} onClose={() => setPayment(null)} />
      <OpenShiftModal target={openTarget} onClose={() => setOpenTarget(null)} />
    </>
  );
}
