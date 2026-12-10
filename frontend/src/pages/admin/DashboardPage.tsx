import {
  CheckCircleFilled,
  ClockCircleOutlined,
  GiftOutlined,
  InboxOutlined,
  RightOutlined,
  ShopOutlined,
  ShoppingOutlined,
  WarningFilled,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Card, Col, DatePicker, Empty, Grid, Row, Segmented, Skeleton, Space, Tooltip, Typography } from 'antd';
import dayjs, { type Dayjs } from '../../utils/dayjs';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../api/client';
import type { Dashboard } from '../../api/types';
import ColumnChart, { type ColumnPoint } from '../../components/ColumnChart';
import { fileUrl } from '../../utils/files';
import { money } from '../../utils/format';

type Preset = 'today' | '7d' | 'all' | 'custom';

const BRAND = 'var(--brand)';
const CASH = '#f47230';
const TRANSFER = '#257de0';
const TINTS = ['#fde2e4', '#fff1b8', '#d9f7be', '#bae7ff', '#efdbff', '#ffd8bf'];

const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

function StatTile({ icon, tint, label, value, hint }: { icon: ReactNode; tint: string; label: string; value: string; hint?: ReactNode }) {
  return (
    <Card styles={{ body: { padding: 18 } }} style={{ height: '100%' }}>
      <Space align="start" size={14}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: tint, display: 'grid', placeItems: 'center', fontSize: 20, color: '#6b1d3f' }}>
          {icon}
        </div>
        <div>
          <div style={{ color: '#666', fontSize: 13 }}>{label}</div>
          <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.25, whiteSpace: 'nowrap' }}>{value}</div>
          {hint && <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 2 }}>{hint}</div>}
        </div>
      </Space>
    </Card>
  );
}

function AttentionItem({ to, tone, icon, text }: { to: string; tone: 'warning' | 'danger' | 'info'; icon: ReactNode; text: ReactNode }) {
  const colors = { warning: ['#fffbe6', '#ad6800'], danger: ['#fff1f0', '#a8071a'], info: ['#e6f4ff', '#0958d9'] }[tone];
  return (
    <Link to={to} style={{ display: 'block' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          borderRadius: 10,
          background: colors[0],
          color: colors[1],
          fontWeight: 500,
        }}
      >
        <span style={{ fontSize: 18 }}>{icon}</span>
        <span style={{ flex: 1 }}>{text}</span>
        <RightOutlined style={{ fontSize: 12 }} />
      </div>
    </Link>
  );
}

/** Thanh ngang thể hiện tỉ lệ (dùng cho điểm bán, món bán chạy) */
function ShareBar({ value, max, color = BRAND }: { value: number; max: number; color?: string }) {
  return (
    <div style={{ height: 8, background: '#f3f0f0', borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ width: `${max ? Math.max(value > 0 ? 3 : 0, (value / max) * 100) : 0}%`, height: '100%', background: color, borderRadius: 4, transition: 'width .3s' }} />
    </div>
  );
}

export default function DashboardPage() {
  const isMobile = !Grid.useBreakpoint().md;
  const [preset, setPreset] = useState<Preset>('all');
  const [custom, setCustom] = useState<[Dayjs, Dayjs] | null>(null);

  const range: [Dayjs, Dayjs] | null =
    preset === 'today' ? [dayjs(), dayjs()] : preset === '7d' ? [dayjs().subtract(6, 'day'), dayjs()] : preset === 'custom' ? custom : null;
  const params = range ? { from: range[0].startOf('day').toISOString(), to: range[1].endOf('day').toISOString() } : {};

  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => get<Dashboard>('/reports/dashboard', params),
    refetchInterval: 60_000,
  });

  const singleDay = !!range && range[0].isSame(range[1], 'day');

  // Dữ liệu biểu đồ: theo giờ nếu xem 1 ngày, theo ngày nếu nhiều ngày (điền 0 cho ngày không bán)
  const chart: ColumnPoint[] = useMemo(() => {
    if (!data) return [];
    if (singleDay) {
      const map = new Map(data.byHour.map((h) => [h.hour, h]));
      const hours = data.byHour.map((h) => h.hour);
      const from = Math.min(7, ...hours);
      const to = Math.max(18, ...hours);
      return Array.from({ length: to - from + 1 }, (_, i) => {
        const h = from + i;
        const row = map.get(h);
        return { key: String(h), label: `${h}h`, title: `${h}:00 – ${h + 1}:00`, value: row?.revenue ?? 0, sub: row ? `${row.orders} đơn` : 'Không có đơn' };
      });
    }
    const map = new Map(data.byDay.map((d) => [d.date, d]));
    let start = range?.[0].startOf('day');
    let end = range?.[1].startOf('day');
    if (!start || !end) {
      if (!data.byDay.length) return [];
      start = dayjs(data.byDay[0].date);
      end = dayjs(data.byDay[data.byDay.length - 1].date);
      // Toàn sự kiện mà mới có ít ngày: hiện tối thiểu 7 ngày cho cân đối
      if (end.diff(start, 'day') < 6) start = end.subtract(6, 'day');
    }
    const days = end.diff(start, 'day') + 1;
    return Array.from({ length: Math.min(days, 62) }, (_, i) => {
      const d = start!.add(i, 'day');
      const key = d.format('YYYY-MM-DD');
      const row = map.get(key);
      return { key, label: d.format('DD/MM'), title: d.format('dddd, DD/MM/YYYY').replace(/^./, (c) => c.toUpperCase()), value: row?.revenue ?? 0, sub: row ? `${row.orders} đơn` : 'Không bán' };
    });
  }, [data, singleDay, range]);

  if (isLoading || !data) {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );
  }

  const { totals, donations } = data;
  const raised = totals.grossProfit + donations.moneyTotal;
  const salesTotal = totals.cashRevenue + totals.transferRevenue;
  const maxQty = Math.max(1, ...data.topProducts.map((p) => p.quantity));
  const maxWh = Math.max(1, ...data.byWarehouse.map((w) => w.revenue));
  const out = data.lowStock.filter((l) => l.quantity <= 0);
  const low = data.lowStock.filter((l) => l.quantity > 0);
  const lowByPoint = data.lowStock.reduce<Record<string, typeof data.lowStock>>((acc, l) => {
    (acc[l.warehouseName] ??= []).push(l);
    return acc;
  }, {});
  const periodLabel = preset === 'today' ? 'hôm nay' : preset === '7d' ? '7 ngày qua' : preset === 'all' ? 'từ đầu sự kiện' : 'trong khoảng đã chọn';

  const emptyPoints = data.emptyPoints ?? [];
  const attention = [
    emptyPoints.length > 0 && (
      <AttentionItem
        key="e"
        to="/admin/stock-sheet"
        tone="danger"
        icon={<WarningFilled />}
        text={<>Chưa có hàng để bán ở {emptyPoints.map((w) => w.name.split(' – ')[0]).join(', ')} – ghi số hàng nhập ở Thống kê hàng hoá</>}
      />
    ),
    totals.pendingOrders > 0 && (
      <AttentionItem key="o" to="/orders" tone="warning" icon={<ClockCircleOutlined />} text={<>{totals.pendingOrders} đơn đang chờ khách chuyển khoản ({money(totals.pendingAmount)})</>} />
    ),
    donations.pendingCount > 0 && (
      <AttentionItem key="d" to="/donations" tone="warning" icon={<GiftOutlined />} text={<>{donations.pendingCount} khoản quyên góp chờ xác nhận</>} />
    ),
    out.length > 0 && (
      <AttentionItem key="x" to="/admin/stock-sheet" tone="danger" icon={<WarningFilled />} text={<>{out.length} món đã HẾT ở điểm bán – cần nhập thêm hàng</>} />
    ),
    low.length > 0 && (
      <AttentionItem key="l" to="/admin/stock-sheet" tone="warning" icon={<InboxOutlined />} text={<>{low.length} món sắp hết ở điểm bán</>} />
    ),
  ].filter(Boolean);

  return (
    <>
      {/* Tiêu đề + chọn khoảng thời gian */}
      <Row justify="space-between" align="middle" gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Tổng quan
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Số liệu {periodLabel} · tự cập nhật, lần cuối lúc {dayjs(dataUpdatedAt).format('HH:mm')}
          </Typography.Text>
        </Col>
        <Col>
          <Space wrap>
            <Segmented
              value={preset}
              onChange={(v) => setPreset(v as Preset)}
              options={[
                { label: 'Hôm nay', value: 'today' },
                { label: '7 ngày', value: '7d' },
                { label: 'Cả sự kiện', value: 'all' },
                { label: 'Tuỳ chọn', value: 'custom' },
              ]}
            />
            {preset === 'custom' && (
              <DatePicker.RangePicker value={custom} onChange={(v) => setCustom(v as [Dayjs, Dayjs] | null)} format="DD/MM/YYYY" />
            )}
          </Space>
        </Col>
      </Row>

      {/* Hàng 1: con số chính */}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={9}>
          <div className="hero-ember" style={{ borderRadius: 12, padding: 22, height: '100%' }}>
            <div style={{ opacity: 0.85, fontSize: 14 }}>Đã gây quỹ được cho các em</div>
            <div style={{ fontSize: 36, fontWeight: 800, lineHeight: 1.2, margin: '4px 0 12px' }}>{money(raised)}</div>
            <Space size={8} wrap>
              <span style={{ background: 'rgba(255,255,255,.16)', borderRadius: 8, padding: '4px 10px', fontSize: 13 }}>
                Lãi bán hàng <b>{money(totals.grossProfit)}</b>
              </span>
              <span style={{ fontSize: 13, opacity: 0.85 }}>+</span>
              <span style={{ background: 'rgba(255,255,255,.16)', borderRadius: 8, padding: '4px 10px', fontSize: 13 }}>
                Quyên góp <b>{money(donations.moneyTotal)}</b>
              </span>
            </Space>
          </div>
        </Col>
        <Col xs={24} sm={8} lg={5}>
          <StatTile
            icon={<ShopOutlined />}
            tint="#fde2e4"
            label="Tiền bán hàng"
            value={money(totals.revenue)}
            hint={<>Tiền thu từ khách (chưa trừ vốn)</>}
          />
        </Col>
        <Col xs={24} sm={8} lg={5}>
          <StatTile
            icon={<ShoppingOutlined />}
            tint="#fff1b8"
            label="Đã bán"
            value={`${totals.itemsSold} món`}
            hint={<>trong {totals.paidOrders} đơn</>}
          />
        </Col>
        <Col xs={24} sm={8} lg={5}>
          <StatTile
            icon={<GiftOutlined />}
            tint="#efdbff"
            label="Tiền quyên góp"
            value={money(donations.moneyTotal)}
            hint={<>{donations.moneyCount} lượt quyên góp</>}
          />
        </Col>
      </Row>

      {/* Hàng 2: việc cần chú ý */}
      <Card style={{ marginTop: 16 }} styles={{ body: { padding: 16 } }}>
        <Typography.Text strong style={{ display: 'block', marginBottom: 10 }}>
          Cần chú ý
        </Typography.Text>
        {attention.length ? (
          <Row gutter={[10, 10]}>
            {attention.map((a, i) => (
              <Col xs={24} md={12} xl={8} key={i}>
                {a}
              </Col>
            ))}
          </Row>
        ) : (
          <Space style={{ color: 'var(--ok)', fontWeight: 500 }}>
            <CheckCircleFilled /> Mọi thứ đang ổn – không có đơn treo, không có món nào sắp hết.
          </Space>
        )}
      </Card>

      {/* Hàng 3: biểu đồ + tiền mặt / chuyển khoản */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={16}>
          <Card
            title={singleDay ? 'Tiền bán được theo từng giờ' : 'Tiền bán được mỗi ngày'}
            extra={isMobile ? undefined : <Typography.Text type="secondary" style={{ fontSize: 12 }}>Chạm vào cột để xem chi tiết</Typography.Text>}
            style={{ height: '100%' }}
          >
            <ColumnChart data={chart} format={money} emptyText="Chưa bán được đơn nào trong khoảng này" />
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="Khách trả bằng gì?" style={{ height: '100%' }}>
            {salesTotal === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có tiền bán hàng" />
            ) : (
              <>
                <div style={{ display: 'flex', gap: 2, height: 14, borderRadius: 7, overflow: 'hidden', marginBottom: 18 }}>
                  {totals.transferRevenue > 0 && <div style={{ flex: totals.transferRevenue, background: TRANSFER }} />}
                  {totals.cashRevenue > 0 && <div style={{ flex: totals.cashRevenue, background: CASH }} />}
                </div>
                {[
                  { label: 'Chuyển khoản (vào quỹ)', value: totals.transferRevenue, color: TRANSFER },
                  { label: 'Tiền mặt (trong két)', value: totals.cashRevenue, color: CASH },
                ].map((r) => (
                  <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid #f3f3f3' }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: r.color, flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>{r.label}</span>
                    <b>{money(r.value)}</b>
                    <span style={{ width: 40, textAlign: 'right', color: 'var(--text-muted)' }}>{pct(r.value, salesTotal)}%</span>
                  </div>
                ))}
              </>
            )}
          </Card>
        </Col>
      </Row>

      {/* Hàng 4: bán chạy + theo điểm bán */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={14}>
          <Card title="Món bán chạy nhất" style={{ height: '100%' }}>
            {!data.topProducts.length ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa bán món nào" />
            ) : (
              data.topProducts.map((p, i) => (
                <div key={p.productId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}>
                  <span style={{ width: 22, textAlign: 'center', fontWeight: 700, color: i < 3 ? BRAND : 'var(--text-muted)' }}>{i + 1}</span>
                  {p.imageUrl ? (
                    <img src={fileUrl(p.imageUrl)} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: TINTS[p.productId % TINTS.length], display: 'grid', placeItems: 'center', fontWeight: 700, color: '#6b1d3f' }}>
                      {p.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                      <span style={{ whiteSpace: 'nowrap' }}>
                        <b>{p.quantity}</b> {p.unit} · <span style={{ color: '#666' }}>{money(p.revenue)}</span>
                      </span>
                    </div>
                    <ShareBar value={p.quantity} max={maxQty} />
                  </div>
                </div>
              ))
            )}
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="Điểm bán nào bán nhiều?" style={{ height: '100%' }}>
            {data.byWarehouse.map((w) => (
              <div key={w.warehouseId} style={{ padding: '8px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontWeight: 600 }}>{w.name}</span>
                  <span>
                    <b>{money(w.revenue)}</b> <span style={{ color: 'var(--text-muted)' }}>· {w.orders} đơn</span>
                  </span>
                </div>
                <ShareBar value={w.revenue} max={maxWh} />
              </div>
            ))}
          </Card>
        </Col>
      </Row>

      {/* Hàng 5: sắp hết hàng, gom theo điểm bán */}
      <Card
        title="Hàng còn ít tại điểm bán"
        style={{ marginTop: 16 }}
        extra={<Link to="/admin/stock-sheet">Thống kê hàng hoá</Link>}
      >
        {emptyPoints.length > 0 && (
          <Typography.Paragraph type="danger" style={{ marginBottom: 8 }}>
            <WarningFilled /> Chưa có hàng: {emptyPoints.map((w) => w.name).join(', ')}
          </Typography.Paragraph>
        )}
        {!data.lowStock.length ? (
          <Space style={{ color: 'var(--ok)' }}>
            <CheckCircleFilled /> {emptyPoints.length ? 'Các điểm đã có hàng đều còn đủ.' : 'Các điểm bán đều còn đủ hàng.'}
          </Space>
        ) : (
          <Row gutter={[16, 16]}>
            {Object.entries(lowByPoint).map(([point, items]) => (
              <Col xs={24} md={12} xl={8} key={point}>
                <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 14, height: '100%' }}>
                  <div style={{ fontWeight: 600, marginBottom: 10 }}>{point}</div>
                  <Space size={[6, 8]} wrap>
                    {items.map((l) => (
                      <Tooltip key={l.productId} title={`Cảnh báo khi còn ≤ ${l.threshold} ${l.unit}`}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 10px',
                            borderRadius: 16,
                            fontSize: 13,
                            background: l.quantity <= 0 ? '#fff1f0' : '#fffbe6',
                            color: l.quantity <= 0 ? '#a8071a' : '#ad6800',
                            border: `1px solid ${l.quantity <= 0 ? '#ffccc7' : '#ffe58f'}`,
                          }}
                        >
                          {l.quantity <= 0 ? <WarningFilled /> : <InboxOutlined />}
                          {l.name} · {l.quantity <= 0 ? 'Hết' : `còn ${l.quantity}`}
                        </span>
                      </Tooltip>
                    ))}
                  </Space>
                </div>
              </Col>
            ))}
          </Row>
        )}
      </Card>
    </>
  );
}
