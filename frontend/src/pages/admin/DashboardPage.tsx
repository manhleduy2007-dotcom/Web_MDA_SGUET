import { useQuery } from '@tanstack/react-query';
import { Card, Col, DatePicker, Empty, Grid, Row, Segmented, Skeleton, Space, Tooltip } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get } from '../../api/client';
import type { Dashboard } from '../../api/types';
import ColumnChart, { type ColumnPoint } from '../../components/ColumnChart';
import { fileUrl } from '../../utils/files';
import { money } from '../../utils/format';

type Preset = 'today' | '7d' | 'all' | 'custom';
type AttentionTone = 'warn' | 'danger' | 'info';

const CASH = 'var(--cyan)';
const TRANSFER = 'var(--brand)';

const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);
const shareColor = (i: number) => (i === 0 ? 'var(--brand)' : i === 1 ? 'var(--amber)' : i === 2 ? 'var(--cyan)' : 'var(--border-control)');

const ATTENTION_TONE: Record<AttentionTone, { className: string; style?: CSSProperties; color: string; tag: string }> = {
  warn: { className: 'shift-strip tone-warn', color: 'var(--warn)', tag: 'Chú ý' },
  danger: {
    className: 'shift-strip',
    style: { borderColor: 'var(--danger-border)', borderLeft: '4px solid var(--danger)', background: 'var(--danger-bg)' },
    color: 'var(--danger)',
    tag: 'Khẩn',
  },
  info: { className: 'shift-strip tone-info', color: 'var(--info)', tag: 'Kho' },
};

function AttentionButton({ to, tone, text }: { to: string; tone: AttentionTone; text: ReactNode }) {
  const navigate = useNavigate();
  const st = ATTENTION_TONE[tone];
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className={st.className}
      style={{
        width: '100%',
        marginBottom: 0,
        cursor: 'pointer',
        textAlign: 'left',
        font: 'inherit',
        color: 'var(--text)',
        flexWrap: 'nowrap',
        ...st.style,
      }}
    >
      <span style={{ flex: 1, minWidth: 0, fontWeight: 500, fontSize: 13.5 }}>
        <span
          style={{
            color: st.color,
            fontWeight: 600,
            marginRight: 6,
            fontSize: 12.5,
          }}
        >
          {st.tag} ·
        </span>
        {text}
      </span>
      <span style={{ color: st.color, fontWeight: 700, fontSize: 12.5, flexShrink: 0, whiteSpace: 'nowrap' }}>
        Xem →
      </span>
    </button>
  );
}

/** Thanh ngang thể hiện tỉ lệ (bo tròn mềm trên nền phụ) */
function ShareBar({ value, max, color = 'var(--brand)' }: { value: number; max: number; color?: string }) {
  const widthPct = max ? Math.max(value > 0 ? 4 : 0, (value / max) * 100) : 0;
  return (
    <div
      style={{
        height: 8,
        background: 'var(--surface-subtle)',
        borderRadius: 'var(--radius-pill)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${widthPct}%`,
          height: '100%',
          background: color,
          borderRadius: 'var(--radius-pill)',
          transition: 'width .3s',
        }}
      />
    </div>
  );
}

function ProductThumb({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const src = imageUrl ? fileUrl(imageUrl) : undefined;
  const showImg = !!src && brokenSrc !== src;
  if (showImg) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setBrokenSrc(src)}
        style={{
          width: 40,
          height: 40,
          borderRadius: 'var(--radius)',
          border: '1px solid var(--border-subtle)',
          background: 'var(--surface-subtle)',
          objectFit: 'cover',
          flexShrink: 0,
        }}
      />
    );
  }
  return (
    <div
      className="font-display"
      style={{
        width: 40,
        height: 40,
        borderRadius: 'var(--radius)',
        border: '1px solid var(--cyan-border)',
        background: 'var(--cyan-bg)',
        display: 'grid',
        placeItems: 'center',
        fontWeight: 700,
        color: 'var(--info)',
        flexShrink: 0,
      }}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </div>
  );
}

export default function DashboardPage() {
  const isMobile = !Grid.useBreakpoint().md;
  const [preset, setPreset] = useState<Preset>('all');
  const [custom, setCustom] = useState<[Dayjs, Dayjs] | null>(null);

  const range = useMemo<[Dayjs, Dayjs] | null>(() => {
    if (preset === 'today') return [dayjs(), dayjs()];
    if (preset === '7d') return [dayjs().subtract(6, 'day'), dayjs()];
    if (preset === 'custom') return custom;
    return null;
  }, [preset, custom]);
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
        return {
          key: String(h),
          label: `${h}h`,
          title: `${h}:00 – ${h + 1}:00`,
          value: row?.revenue ?? 0,
          sub: row ? `${row.orders} đơn` : 'Không có đơn',
        };
      });
    }
    const map = new Map(data.byDay.map((d) => [d.date, d]));
    let start = range?.[0].startOf('day');
    let end = range?.[1].startOf('day');
    if (!start || !end) {
      if (!data.byDay.length) return [];
      start = dayjs(data.byDay[0].date);
      end = dayjs(data.byDay[data.byDay.length - 1].date);
      if (end.diff(start, 'day') < 6) start = end.subtract(6, 'day');
    }
    const days = end.diff(start, 'day') + 1;
    return Array.from({ length: Math.min(days, 62) }, (_, i) => {
      const d = start!.add(i, 'day');
      const key = d.format('YYYY-MM-DD');
      const row = map.get(key);
      return {
        key,
        label: d.format('DD/MM'),
        title: d.format('dddd, DD/MM/YYYY').replace(/^./, (c) => c.toUpperCase()),
        value: row?.revenue ?? 0,
        sub: row ? `${row.orders} đơn` : 'Không bán',
      };
    });
  }, [data, singleDay, range]);

  if (isLoading || !data) {
    return (
      <>
        <div className="page-header">
          <h1 className="page-title">Tổng quan</h1>
        </div>
        <Card>
          <Skeleton active paragraph={{ rows: 10 }} />
        </Card>
      </>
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

  const attention = [
    totals.pendingOrders > 0 && (
      <AttentionButton
        key="o"
        to="/orders"
        tone="warn"
        text={
          <>
            <span className="num">{totals.pendingOrders}</span> đơn chờ khách chuyển khoản (<span className="num">{money(totals.pendingAmount)}</span>)
          </>
        }
      />
    ),
    donations.pendingCount > 0 && (
      <AttentionButton
        key="d"
        to="/donations"
        tone="warn"
        text={
          <>
            <span className="num">{donations.pendingCount}</span> khoản quyên góp chờ xác nhận
          </>
        }
      />
    ),
    data.pendingTransfers > 0 && (
      <AttentionButton
        key="t"
        to="/inventory"
        tone="info"
        text={
          <>
            <span className="num">{data.pendingTransfers}</span> phiếu chuyển kho đang trên đường, chưa bấm nhận
          </>
        }
      />
    ),
    out.length > 0 && (
      <AttentionButton
        key="x"
        to="/inventory"
        tone="danger"
        text={
          <>
            <span className="num">{out.length}</span> món đã HẾT ở điểm bán – cần chuyển thêm hàng
          </>
        }
      />
    ),
    low.length > 0 && (
      <AttentionButton
        key="l"
        to="/inventory"
        tone="warn"
        text={
          <>
            <span className="num">{low.length}</span> món sắp hết ở điểm bán
          </>
        }
      />
    ),
  ].filter(Boolean);

  return (
    <>
      {/* Tiêu đề + chọn khoảng thời gian */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Tổng quan</h1>
          <div className="num" style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
            Số liệu {periodLabel} · tự cập nhật, lần cuối lúc {dayjs(dataUpdatedAt).format('HH:mm')}
          </div>
        </div>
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
      </div>

      {/* Hàng 1: Ledger Strip 4 ô (nhấn sắc theo chỉ số) */}
      <div className="ledger-strip">
        <div className="ledger-cell tone-brand">
          <div className="ledger-label">Tổng doanh thu</div>
          <div className="ledger-value num">{money(totals.revenue)}</div>
          <div className="ledger-sub num">
            Tiền mặt {money(totals.cashRevenue)} · CK {money(totals.transferRevenue)}
          </div>
        </div>
        <div className="ledger-cell tone-cyan">
          <div className="ledger-label">Tiền lãi ước tính</div>
          <div className="ledger-value num">{money(totals.grossProfit)}</div>
          <div className="ledger-sub num" style={{ color: 'var(--info)', fontWeight: 600 }}>
            Tổng gây quỹ {money(raised)}
          </div>
        </div>
        <div className="ledger-cell tone-amber">
          <div className="ledger-label">Số đơn hàng</div>
          <div className="ledger-value num">{totals.paidOrders} đơn</div>
          <div className="ledger-sub num">{totals.itemsSold} món đã bán</div>
        </div>
        <div className="ledger-cell tone-ok">
          <div className="ledger-label">Quỹ quyên góp</div>
          <div className="ledger-value num">{money(donations.moneyTotal)}</div>
          <div className="ledger-sub num" style={{ color: 'var(--ok)', fontWeight: 600 }}>
            {donations.moneyCount} lượt quyên góp
          </div>
        </div>
      </div>

      {/* Hàng 2: Việc cần chú ý */}
      <Card style={{ marginTop: 16 }} styles={{ body: { padding: 16 } }}>
        <div className="sec-label">Cần chú ý</div>
        {attention.length ? (
          <Row gutter={[10, 10]}>
            {attention.map((a, i) => (
              <Col xs={24} md={12} xl={8} key={i}>
                {a}
              </Col>
            ))}
          </Row>
        ) : (
          <div className="shift-strip tone-ok" style={{ marginBottom: 0, color: 'var(--ok)', fontWeight: 600 }}>
            Mọi thứ đang ổn – không có đơn treo, không có món nào sắp hết.
          </div>
        )}
      </Card>

      {/* Hàng 3: Biểu đồ + Tiền mặt / Chuyển khoản */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={16}>
          <Card
            className="card-tone-brand"
            title={
              <span className="title-dot">
                {singleDay ? 'Tiền bán được theo từng giờ' : 'Tiền bán được mỗi ngày'}
              </span>
            }
            extra={
              isMobile ? undefined : (
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Chạm vào cột để xem chi tiết</span>
              )
            }
            style={{ height: '100%' }}
          >
            <ColumnChart data={chart} format={money} emptyText="Chưa bán được đơn nào trong khoảng này" />
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card className="card-tone-cyan" title={<span className="title-dot tone-cyan">Khách trả bằng gì?</span>} style={{ height: '100%' }}>
            {salesTotal === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có tiền bán hàng" />
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    height: 14,
                    borderRadius: 'var(--radius-pill)',
                    background: 'var(--surface-subtle)',
                    overflow: 'hidden',
                    marginBottom: 18,
                  }}
                >
                  {totals.transferRevenue > 0 && <div style={{ flex: totals.transferRevenue, background: TRANSFER }} />}
                  {totals.cashRevenue > 0 && (
                    <div
                      style={{
                        flex: totals.cashRevenue,
                        background: CASH,
                        borderLeft: totals.transferRevenue > 0 ? '2px solid var(--surface)' : undefined,
                      }}
                    />
                  )}
                </div>
                {[
                  { label: 'Chuyển khoản (vào quỹ)', value: totals.transferRevenue, color: TRANSFER },
                  { label: 'Tiền mặt (trong két)', value: totals.cashRevenue, color: CASH },
                ].map((r) => (
                  <div
                    key={r.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 0',
                      borderTop: '1px solid var(--border-rule)',
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 3,
                        background: r.color,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ flex: 1 }}>{r.label}</span>
                    <b className="num font-display">{money(r.value)}</b>
                    <span className="num" style={{ width: 42, textAlign: 'right', color: 'var(--text-muted)' }}>
                      {pct(r.value, salesTotal)}%
                    </span>
                  </div>
                ))}
              </>
            )}
          </Card>
        </Col>
      </Row>

      {/* Hàng 4: Món bán chạy + Theo điểm bán */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={14}>
          <Card className="card-tone-amber" title={<span className="title-dot tone-amber">Món bán chạy nhất</span>} style={{ height: '100%' }}>
            {!data.topProducts.length ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa bán món nào" />
            ) : (
              data.topProducts.map((p, i) => (
                <div
                  key={p.productId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '9px 0',
                    borderBottom: i < data.topProducts.length - 1 ? '1px solid var(--border-rule)' : undefined,
                  }}
                >
                  <span
                    className="num font-display"
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 12.5,
                      fontWeight: 700,
                      flexShrink: 0,
                      background:
                        i === 0
                          ? 'var(--brand-soft)'
                          : i === 1
                            ? 'var(--yellow-bg)'
                            : i === 2
                              ? 'var(--cyan-bg)'
                              : 'var(--surface-subtle)',
                      color:
                        i === 0 ? 'var(--brand-dark)' : i === 1 ? 'var(--warn)' : i === 2 ? 'var(--info)' : 'var(--text-muted)',
                    }}
                  >
                    {i + 1}
                  </span>
                  <ProductThumb name={p.name} imageUrl={p.imageUrl} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </span>
                      <span className="num" style={{ whiteSpace: 'nowrap' }}>
                        <b>{p.quantity}</b> {p.unit} · <span style={{ color: 'var(--text-muted)' }}>{money(p.revenue)}</span>
                      </span>
                    </div>
                    <ShareBar value={p.quantity} max={maxQty} color={shareColor(i)} />
                  </div>
                </div>
              ))
            )}
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card className="card-tone-cyan" title={<span className="title-dot tone-cyan">Điểm bán nào bán nhiều?</span>} style={{ height: '100%' }}>
            {!data.byWarehouse.length ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có số liệu điểm bán" />
            ) : (
              data.byWarehouse.map((w, i) => (
                <div
                  key={w.warehouseId}
                  style={{
                    padding: '9px 0',
                    borderBottom: i < data.byWarehouse.length - 1 ? '1px solid var(--border-rule)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontWeight: 600 }}>{w.name}</span>
                    <span className="num">
                      <b className="font-display">{money(w.revenue)}</b> <span style={{ color: 'var(--text-muted)' }}>· {w.orders} đơn</span>
                    </span>
                  </div>
                  <ShareBar value={w.revenue} max={maxWh} color={shareColor(i)} />
                </div>
              ))
            )}
          </Card>
        </Col>
      </Row>

      {/* Hàng 5: Sắp hết hàng, gom theo điểm bán */}
      <Card
        className="card-tone-brand"
        title={<span className="title-dot">Hàng còn ít tại điểm bán</span>}
        style={{ marginTop: 16 }}
        extra={<Link to="/inventory">Xem kho →</Link>}
      >
        {!data.lowStock.length ? (
          <div style={{ color: 'var(--ok)', fontWeight: 600 }}>Các điểm bán đều còn đủ hàng.</div>
        ) : (
          <Row gutter={[16, 16]}>
            {Object.entries(lowByPoint).map(([point, items]) => (
              <Col xs={24} md={12} xl={8} key={point}>
                <div className="neo-box" style={{ height: '100%' }}>
                  <div
                    className="font-display"
                    style={{
                      fontWeight: 700,
                      marginBottom: 10,
                      paddingBottom: 8,
                      borderBottom: '1px solid var(--border-rule)',
                    }}
                  >
                    {point}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {items.map((l) => {
                      const empty = l.quantity <= 0;
                      return (
                        <Tooltip key={l.productId} title={`Cảnh báo khi còn ≤ ${l.threshold} ${l.unit}`}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '7px 10px',
                              borderRadius: 'var(--radius)',
                              fontSize: 13,
                              background: empty ? 'var(--danger-bg)' : 'var(--warn-bg)',
                              color: empty ? 'var(--danger)' : 'var(--text)',
                              border: `1px solid ${empty ? 'var(--danger-border)' : 'var(--warn-border)'}`,
                            }}
                          >
                            <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {l.name}
                            </span>
                            <b
                              className="num"
                              style={{
                                flexShrink: 0,
                                whiteSpace: 'nowrap',
                                color: empty ? 'var(--danger)' : 'var(--warn)',
                              }}
                            >
                              {empty ? 'HẾT' : `còn ${l.quantity} ${l.unit}`}
                            </b>
                          </div>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>
              </Col>
            ))}
          </Row>
        )}
      </Card>
    </>
  );
}
