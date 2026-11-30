import { AppstoreOutlined, CheckCircleFilled, HomeOutlined, InboxOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, AutoComplete, Button, Card, Col, Empty, Input, InputNumber, Row, Space, Table, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Paginated, Product, StockReceipt } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useProducts, useStocks } from '../hooks/queries';
import { fileUrl } from '../utils/files';
import { dateTime, money, moneyInput } from '../utils/format';
import QtyStepper from './QtyStepper';
import ResponsiveTable from './ResponsiveTable';

const BRAND = 'var(--brand)';
const TINTS = ['#fde2e4', '#fff1b8', '#d9f7be', '#bae7ff', '#efdbff', '#ffd8bf'];

interface WarehouseStat {
  warehouseId: number;
  code: string;
  name: string;
  address: string | null;
  isSalesPoint: boolean;
  receipts: number;
  quantity: number;
  cost: number;
  lastAt: string | null;
  stockNow: number;
}

interface ReceiptSummary {
  byWarehouse: WarehouseStat[];
  byProduct: { productId: number; name: string; unit: string; warehouseId: number; quantity: number; cost: number }[];
}

type Selected = 'ALL' | number;

function Thumb({ p }: { p: Product }) {
  return p.imageUrl ? (
    <img src={fileUrl(p.imageUrl)} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
  ) : (
    <div style={{ width: 40, height: 40, borderRadius: 8, flexShrink: 0, background: TINTS[p.id % TINTS.length], display: 'grid', placeItems: 'center', fontWeight: 700, color: '#5c2230' }}>
      {p.name.charAt(0).toUpperCase()}
    </div>
  );
}

/** Ô chọn kho: tên + số liệu nhập hàng tóm tắt */
function WarehouseBlock({
  active,
  onClick,
  icon,
  title,
  subtitle,
  lines,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  subtitle?: string | null;
  lines: ReactNode[];
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}
      style={{
        cursor: 'pointer',
        height: '100%',
        borderRadius: 12,
        padding: 16,
        background: active ? '#fff5f6' : '#fff',
        border: `${active ? 2 : 1}px solid ${active ? BRAND : '#f0e6e6'}`,
        transition: 'border-color .15s, background .15s',
      }}
    >
      <Space align="start" size={12} style={{ width: '100%' }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, display: 'grid', placeItems: 'center', fontSize: 18, background: active ? BRAND : '#f6f0f0', color: active ? '#fff' : BRAND }}>
          {icon}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>
            {title} {active && <CheckCircleFilled style={{ color: BRAND, fontSize: 14 }} />}
          </div>
          {subtitle && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>{subtitle}</div>}
          <div style={{ marginTop: 6, fontSize: 13, color: '#444', lineHeight: 1.6 }}>
            {lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      </Space>
    </div>
  );
}

/** Form nhập nhanh: chỉ cần chỉnh số lượng từng món + nguồn hàng */
function QuickReceipt({ warehouse, suppliers }: { warehouse: WarehouseStat; suppliers: string[] }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const { data: products = [] } = useProducts();
  const { data: stocks = [] } = useStocks(warehouse.warehouseId);
  const stockMap = useMemo(() => new Map(stocks.map((s) => [s.productId, s.quantity])), [stocks]);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [cost, setCost] = useState<Record<number, number | null>>({});
  const [supplier, setSupplier] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // Đổi kho → xoá số đang nhập dở
  useEffect(() => {
    setQty({});
    setCost({});
    setNote('');
  }, [warehouse.warehouseId]);

  const lines = products.filter((p) => (qty[p.id] ?? 0) > 0);
  const totalQty = lines.reduce((s, p) => s + qty[p.id], 0);
  const unitCost = (p: Product) => cost[p.id] ?? p.costPrice;
  const totalCost = lines.reduce((s, p) => s + qty[p.id] * unitCost(p), 0);
  const visible = products.filter((p) => !search || p.name.toLowerCase().includes(search.toLowerCase()));

  const submit = () => {
    if (!lines.length) return message.warning('Chưa nhập số lượng món nào');
    modal.confirm({
      title: `Nhập hàng vào ${warehouse.name}?`,
      icon: <InboxOutlined style={{ color: BRAND }} />,
      okText: 'Nhập hàng',
      cancelText: 'Xem lại',
      content: (
        <div style={{ marginTop: 8 }}>
          {lines.map((p) => (
            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{p.name}</span>
              <b>
                +{qty[p.id]} {p.unit}
              </b>
            </div>
          ))}
          <div style={{ borderTop: '1px solid #eee', marginTop: 8, paddingTop: 8, color: '#666' }}>
            Nguồn hàng: <b>{supplier.trim() || '(không ghi)'}</b>
            <br />
            Tiền vốn: <b>{money(totalCost)}</b>
          </div>
        </div>
      ),
      onOk: async () => {
        setBusy(true);
        try {
          await post('/inventory/receipts', {
            warehouseId: warehouse.warehouseId,
            supplier: supplier.trim() || undefined,
            note: note.trim() || undefined,
            items: lines.map((p) => ({ productId: p.id, quantity: qty[p.id], unitCost: unitCost(p) })),
          });
          message.success(`Đã nhập ${totalQty} món vào ${warehouse.name}`);
          setQty({});
          setNote('');
          qc.invalidateQueries({ queryKey: ['inventory'] });
          qc.invalidateQueries({ queryKey: ['stocks'] });
        } catch (e) {
          message.error(errorMessage(e));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <Card
      title={
        <Space>
          <InboxOutlined style={{ color: BRAND }} />
          Nhập hàng vào {warehouse.name}
        </Space>
      }
      style={{ marginTop: 16 }}
      styles={{ body: { paddingTop: 12 } }}
    >
      <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
        <Col xs={24} md={10}>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 4 }}>Nguồn hàng (mua ở đâu / ai gửi)</div>
          <AutoComplete
            style={{ width: '100%' }}
            value={supplier}
            onChange={setSupplier}
            options={suppliers.map((s) => ({ value: s }))}
            filterOption={(input, o) => (o?.value ?? '').toLowerCase().includes(input.toLowerCase())}
            placeholder="VD: Chợ Đồng Xuân, anh Minh gửi…"
          />
        </Col>
        <Col xs={24} md={8}>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 4 }}>Ghi chú</div>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Không bắt buộc" />
        </Col>
        <Col xs={24} md={6}>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 4 }}>Tìm món</div>
          <Input prefix={<SearchOutlined />} allowClear value={search} onChange={(e) => setSearch(e.target.value)} />
        </Col>
      </Row>

      {!products.length ? (
        <Empty description="Chưa có mặt hàng – admin thêm ở trang Mặt hàng" />
      ) : (
        <div style={{ border: '1px solid #f3f0f0', borderRadius: 10 }}>
          {visible.map((p, i) => {
            const n = qty[p.id] ?? 0;
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                  padding: '10px 12px',
                  borderTop: i ? '1px solid #f3f0f0' : undefined,
                  background: n > 0 ? '#fff9f9' : undefined,
                }}
              >
                <Thumb p={p} />
                <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Đang có {stockMap.get(p.id) ?? 0} {p.unit}
                    {n > 0 && (
                      <b style={{ color: 'var(--ok)' }}>
                        {' '}
                        → {(stockMap.get(p.id) ?? 0) + n} {p.unit}
                      </b>
                    )}
                  </div>
                </div>
                <Space size={8} wrap>
                  <InputNumber inputMode="numeric"
                    size="small"
                    min={0}
                    value={cost[p.id] ?? p.costPrice}
                    onChange={(v) => setCost((c) => ({ ...c, [p.id]: v }))}
                    style={{ width: 170 }}
                    addonBefore="Vốn/1"
                    addonAfter="đ"
                    {...moneyInput}
                  />
                  <QtyStepper value={n} min={0} onChange={(v) => setQty((q) => ({ ...q, [p.id]: v }))} />
                </Space>
              </div>
            );
          })}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 14,
          padding: '12px 14px',
          borderRadius: 10,
          background: '#faf7f7',
        }}
      >
        <span>
          {lines.length ? (
            <>
              <b>{lines.length}</b> loại · <b>{totalQty}</b> món · vốn <b>{money(totalCost)}</b>
            </>
          ) : (
            <Typography.Text type="secondary">Bấm + ở các món cần nhập</Typography.Text>
          )}
        </span>
        <Space>
          {lines.length > 0 && <Button onClick={() => setQty({})}>Xoá hết</Button>}
          <Button type="primary" icon={<InboxOutlined />} loading={busy} disabled={!lines.length} onClick={submit}>
            Nhập hàng
          </Button>
        </Space>
      </div>
    </Card>
  );
}

export default function ReceiptsTab() {
  const { isAdmin } = useAuth();
  const [selected, setSelected] = useState<Selected>('ALL');
  const [page, setPage] = useState(1);

  const { data: summary } = useQuery({
    queryKey: ['inventory', 'receipts-summary'],
    queryFn: () => get<ReceiptSummary>('/inventory/receipts/summary'),
  });
  const warehouseId = selected === 'ALL' ? undefined : selected;
  const { data: history, isFetching } = useQuery({
    queryKey: ['inventory', 'receipts', warehouseId, page],
    queryFn: () => get<Paginated<StockReceipt>>('/inventory/receipts', { page, pageSize: 10, warehouseId }),
    placeholderData: (p) => p,
  });

  const whs = summary?.byWarehouse ?? [];
  const current = whs.find((w) => w.warehouseId === selected);
  const suppliers = useMemo(
    () => [...new Set((history?.items ?? []).map((r) => r.supplier).filter((s): s is string => !!s))],
    [history],
  );
  const all = whs.reduce(
    (a, w) => ({ receipts: a.receipts + w.receipts, quantity: a.quantity + w.quantity, cost: a.cost + w.cost, stock: a.stock + w.stockNow }),
    { receipts: 0, quantity: 0, cost: 0, stock: 0 },
  );

  // Bảng tổng hợp: mặt hàng × kho
  const matrix = useMemo(() => {
    const rows = new Map<number, { productId: number; name: string; unit: string; byWh: Record<number, number>; total: number; cost: number }>();
    for (const r of summary?.byProduct ?? []) {
      const row = rows.get(r.productId) ?? { productId: r.productId, name: r.name, unit: r.unit, byWh: {}, total: 0, cost: 0 };
      row.byWh[r.warehouseId] = r.quantity;
      row.total += r.quantity;
      row.cost += r.cost;
      rows.set(r.productId, row);
    }
    return [...rows.values()].sort((a, b) => b.total - a.total);
  }, [summary]);

  const pick = (s: Selected) => {
    setSelected(s);
    setPage(1);
  };

  return (
    <>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        Chọn một kho để xem lịch sử nhập của kho đó{isAdmin && ' và nhập hàng mới'}. “Tất cả kho” là bảng tổng hợp cả các kho.
      </Typography.Paragraph>

      <Row gutter={[12, 12]}>
        <Col xs={24} sm={12} xl={6}>
          <WarehouseBlock
            active={selected === 'ALL'}
            onClick={() => pick('ALL')}
            icon={<AppstoreOutlined />}
            title="Tất cả kho"
            subtitle="Tổng hợp"
            lines={[
              <>
                <b>{all.receipts}</b> lần nhập · <b>{all.quantity}</b> món
              </>,
              <>Tiền vốn: <b>{money(all.cost)}</b></>,
              <>Đang tồn: <b>{all.stock}</b> món</>,
            ]}
          />
        </Col>
        {whs.map((w) => (
          <Col xs={24} sm={12} xl={6} key={w.warehouseId}>
            <WarehouseBlock
              active={selected === w.warehouseId}
              onClick={() => pick(w.warehouseId)}
              icon={<HomeOutlined />}
              title={w.name}
              subtitle={w.address ?? (w.isSalesPoint ? 'Điểm bán' : 'Kho chứa')}
              lines={[
                <>
                  <b>{w.receipts}</b> lần nhập · <b>{w.quantity}</b> món
                </>,
                <>Đang tồn: <b>{w.stockNow}</b> món</>,
                <span style={{ color: 'var(--text-muted)' }}>{w.lastAt ? `Lần cuối: ${dateTime(w.lastAt)}` : 'Chưa nhập lần nào'}</span>,
              ]}
            />
          </Col>
        ))}
      </Row>

      {current && isAdmin && <QuickReceipt warehouse={current} suppliers={suppliers} />}

      {selected === 'ALL' && (
        <Card title="Đã nhập bao nhiêu – theo từng kho" style={{ marginTop: 16 }}>
          <Table
            rowKey="productId"
            size="small"
            dataSource={matrix}
            pagination={false}
            scroll={{ x: 300 + whs.length * 110 }}
            locale={{ emptyText: 'Chưa nhập hàng lần nào' }}
            columns={[
              { title: 'Mặt hàng', dataIndex: 'name', fixed: 'left' },
              ...whs.map((w) => ({
                title: w.name,
                key: w.warehouseId,
                align: 'right' as const,
                render: (_: unknown, r: (typeof matrix)[number]) => r.byWh[w.warehouseId] ?? <Typography.Text type="secondary">–</Typography.Text>,
              })),
              { title: 'Tổng', dataIndex: 'total', align: 'right', render: (v, r) => <b>{v} {r.unit}</b> },
              { title: 'Tiền vốn', dataIndex: 'cost', align: 'right', render: money },
            ]}
          />
        </Card>
      )}

      <Card title={selected === 'ALL' ? 'Lịch sử nhập hàng (tất cả kho)' : `Lịch sử nhập hàng – ${current?.name ?? ''}`} style={{ marginTop: 16 }}>
        <ResponsiveTable<StockReceipt>
          renderCard={(r) => (
            <>
              <div className="m-card-head">
                <div>
                  <b>{r.supplier ?? 'Không rõ nguồn'}</b>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {dateTime(r.createdAt)} · {r.createdBy?.fullName}
                  </div>
                </div>
                {selected === 'ALL' && <Tag style={{ marginInlineEnd: 0 }}>{r.warehouse?.name}</Tag>}
              </div>
              <Space size={[4, 4]} wrap>
                {r.items.map((i) => (
                  <Tag key={i.id} color="green">
                    {i.product.name} +{i.quantity}
                  </Tag>
                ))}
              </Space>
              {!!r.totalCost && <div style={{ marginTop: 6, fontSize: 13 }}>Tiền vốn: <b>{money(r.totalCost)}</b></div>}
            </>
          )}
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={history?.items}
          scroll={{ x: 760 }}
          locale={{ emptyText: 'Chưa có lần nhập nào' }}
          pagination={{ current: page, pageSize: 10, total: history?.total, onChange: setPage, hideOnSinglePage: true }}
          columns={[
            { title: 'Thời gian', dataIndex: 'createdAt', render: dateTime, width: 150 },
            ...(selected === 'ALL' ? [{ title: 'Kho', dataIndex: ['warehouse', 'name'], render: (v: string) => <Tag>{v}</Tag> }] : []),
            { title: 'Nguồn hàng', dataIndex: 'supplier', render: (v) => v ?? <Typography.Text type="secondary">—</Typography.Text> },
            {
              title: 'Hàng nhập',
              key: 'items',
              render: (_, r) => (
                <Space size={[4, 4]} wrap>
                  {r.items.map((i) => (
                    <Tag key={i.id} color="green">
                      {i.product.name} +{i.quantity}
                    </Tag>
                  ))}
                </Space>
              ),
            },
            { title: 'Tiền vốn', dataIndex: 'totalCost', align: 'right', render: money },
            { title: 'Người nhập', dataIndex: ['createdBy', 'fullName'] },
          ]}
        />
      </Card>
    </>
  );
}
