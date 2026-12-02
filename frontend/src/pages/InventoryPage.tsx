import { CheckOutlined, StopOutlined, SwapOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useMemo, useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type {
  MovementType,
  Paginated,
  StockMovement,
  StockRow,
  StockTransfer,
  TransferStatus,
} from '../api/types';
import ItemLinesField from '../components/ItemLinesField';
import ReceiptsTab from '../components/ReceiptsTab';
import ResponsiveTable from '../components/ResponsiveTable';
import { useAuth } from '../hooks/auth';
import { useProducts, useStocks, useWarehouses } from '../hooks/queries';
import { dateTime, locDisplayCode, MOVEMENT_TYPE, TRANSFER_STATUS } from '../utils/format';

const useInvalidateInventory = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['stocks'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };
};

// ---------------- Tồn kho ----------------

function StockMatrix() {
  const { data: rows = [], isLoading } = useStocks();
  const { data: warehouses = [] } = useWarehouses();

  const data = useMemo(() => {
    const map = new Map<number, { productId: number; name: string; unit: string; threshold: number; qty: Record<number, number>; total: number }>();
    for (const r of rows as StockRow[]) {
      const e = map.get(r.productId) ?? { productId: r.productId, name: r.name, unit: r.unit, threshold: r.lowStockThreshold, qty: {}, total: 0 };
      e.qty[r.warehouseId] = r.quantity;
      e.total += r.quantity;
      map.set(r.productId, e);
    }
    return [...map.values()];
  }, [rows]);

  return (
    <ResponsiveTable
      renderCard={(r) => (
        <>
          <div className="m-card-head" style={{ marginBottom: 8 }}>
            <b>{r.name}</b>
            <span className="num">
              Tổng <b>{r.total}</b> {r.unit}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(warehouses.length || 1, 4)}, 1fr)`, gap: 6 }}>
            {warehouses.map((w) => {
              const q = r.qty[w.id] ?? 0;
              const low = w.isSalesPoint && q <= r.threshold;
              return (
                <div
                  key={w.id}
                  style={{
                    background: low ? 'var(--danger-bg)' : 'var(--surface-subtle)',
                    border: `1px solid ${low ? 'var(--danger-border)' : 'var(--border-rule)'}`,
                    borderRadius: 'var(--radius)',
                    padding: '6px 4px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{locDisplayCode(w)}</div>
                  <div className="num" style={{ fontWeight: 800, color: low ? 'var(--danger)' : 'var(--text)' }}>
                    {q}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      rowKey="productId"
      size="middle"
      loading={isLoading}
      dataSource={data}
      pagination={false}
      scroll={{ x: 200 + warehouses.length * 120 }}
      columns={[
        {
          title: 'Mặt hàng',
          dataIndex: 'name',
          fixed: 'left',
          render: (v, r) => (
            <>
              {v} <Typography.Text type="secondary">({r.unit})</Typography.Text>
            </>
          ),
        },
        ...warehouses.map((w) => ({
          title: locDisplayCode(w),
          key: w.id,
          align: 'right' as const,
          render: (_: unknown, r: (typeof data)[number]) => {
            const q = r.qty[w.id] ?? 0;
            return w.isSalesPoint && q <= r.threshold ? (
              <Typography.Text type="danger" strong className="num">
                {q}
              </Typography.Text>
            ) : (
              <span className="num">{q}</span>
            );
          },
        })),
        { title: 'Tổng', dataIndex: 'total', align: 'right', render: (v) => <b className="num">{v}</b> },
      ]}
    />
  );
}

// ---------------- Chuyển kho ----------------

function TransfersTab() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const invalidate = useInvalidateInventory();
  const { data: warehouses = [] } = useWarehouses();
  const { data: products = [] } = useProducts(false);
  const [status, setStatus] = useState<TransferStatus | undefined>('IN_TRANSIT');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [receiving, setReceiving] = useState<StockTransfer | null>(null);
  const [received, setReceived] = useState<Record<number, number | null>>({});
  const [receiveNote, setReceiveNote] = useState('');
  const [form] = Form.useForm();
  const fromId: number | undefined = Form.useWatch('fromWarehouseId', form);
  const { data: fromStocks = [] } = useStocks(fromId);
  const available = useMemo(() => new Map(fromStocks.map((s) => [s.productId, s.quantity])), [fromStocks]);
  const [busy, setBusy] = useState(false);

  const params = { page, pageSize: 15, status };
  const { data, isFetching } = useQuery({
    queryKey: ['inventory', 'transfers', params],
    queryFn: () => get<Paginated<StockTransfer>>('/inventory/transfers', params),
    placeholderData: (p) => p,
  });

  const create = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await post('/inventory/transfers', v);
      message.success('Đã tạo phiếu chuyển – hàng đã trừ khỏi kho nguồn');
      setCreateOpen(false);
      form.resetFields();
      invalidate();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const receive = async () => {
    if (!receiving) return;
    setBusy(true);
    try {
      const res = await post<{ shortages: string[] }>(`/inventory/transfers/${receiving.id}/receive`, {
        note: receiveNote.trim() || undefined,
        items: receiving.items.map((i) => ({ productId: i.productId, receivedQuantity: received[i.productId] ?? i.quantity })),
      });
      if (res.shortages.length) message.warning(`Đã nhận, có hao hụt: ${res.shortages.join(', ')}`);
      else message.success('Đã nhận đủ hàng');
      setReceiving(null);
      invalidate();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (t: StockTransfer) => {
    try {
      await post(`/inventory/transfers/${t.id}/cancel`);
      message.success('Đã huỷ phiếu, hàng hoàn về kho nguồn');
      invalidate();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const whOptions = warehouses.map((w) => ({ value: w.id, label: w.name }));

  return (
    <>
      <Space wrap className="m-filters" style={{ marginBottom: 12 }}>
        <Button type="primary" icon={<SwapOutlined />} onClick={() => setCreateOpen(true)}>
          Tạo phiếu chuyển
        </Button>
        <Select
          allowClear
          placeholder="Trạng thái"
          style={{ width: 160 }}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={Object.entries(TRANSFER_STATUS).map(([value, { label }]) => ({ value, label }))}
        />
      </Space>
      <ResponsiveTable<StockTransfer>
        renderCard={(t) => (
          <>
            <div className="m-card-head">
              <div>
                <b className="num">#{t.id}</b> · {t.fromWarehouse.name} → <b>{t.toWarehouse.name}</b>
                <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {dateTime(t.createdAt)} · {t.createdBy?.fullName}
                </div>
              </div>
              <Tag color={TRANSFER_STATUS[t.status].color} style={{ marginInlineEnd: 0 }}>
                {TRANSFER_STATUS[t.status].label}
              </Tag>
            </div>
            <div className="num" style={{ fontSize: 13 }}>
              {t.items.map((i) => (
                <div key={i.id}>
                  {i.product.name} × {i.quantity}
                  {i.receivedQuantity !== null && i.receivedQuantity !== i.quantity && (
                    <Typography.Text type="danger"> (nhận {i.receivedQuantity})</Typography.Text>
                  )}
                </div>
              ))}
            </div>
            {t.receivedBy && (
              <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                Nhận: {t.receivedBy.fullName} · {dateTime(t.receivedAt)}
              </div>
            )}
            {t.receiveNote && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.receiveNote}</div>}
            {t.status === 'IN_TRANSIT' && (
              <div className="m-card-actions">
                <Button
                  type="primary"
                  icon={<CheckOutlined />}
                  onClick={() => {
                    setReceived({});
                    setReceiveNote('');
                    setReceiving(t);
                  }}
                >
                  Nhận hàng
                </Button>
                {(isAdmin || t.createdById === user?.id) && (
                  <Popconfirm title="Huỷ phiếu chuyển?" onConfirm={() => cancel(t)}>
                    <Button danger icon={<StopOutlined />}>
                      Huỷ
                    </Button>
                  </Popconfirm>
                )}
              </div>
            )}
          </>
        )}
        rowKey="id"
        size="middle"
        loading={isFetching}
        dataSource={data?.items}
        scroll={{ x: 900 }}
        pagination={{ current: page, pageSize: 15, total: data?.total, onChange: setPage }}
        columns={[
          { title: '#', dataIndex: 'id', render: (v) => <span className="num">#{v}</span> },
          { title: 'Thời gian', dataIndex: 'createdAt', render: (v) => <span className="num">{dateTime(v)}</span> },
          {
            title: 'Từ → Đến',
            key: 'route',
            render: (_, t) => (
              <>
                {t.fromWarehouse.name} → <b>{t.toWarehouse.name}</b>
              </>
            ),
          },
          {
            title: 'Hàng',
            key: 'items',
            render: (_, t) => (
              <div className="num">
                {t.items.map((i) => (
                  <div key={i.id}>
                    {i.product.name} × {i.quantity}
                    {i.receivedQuantity !== null && i.receivedQuantity !== i.quantity && (
                      <Typography.Text type="danger"> (nhận {i.receivedQuantity})</Typography.Text>
                    )}
                  </div>
                ))}
              </div>
            ),
          },
          { title: 'Người tạo', dataIndex: ['createdBy', 'fullName'] },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            render: (v: TransferStatus, t) => (
              <>
                <Tag color={TRANSFER_STATUS[v].color}>{TRANSFER_STATUS[v].label}</Tag>
                {t.receivedBy && (
                  <div className="num" style={{ fontSize: 12 }}>
                    {t.receivedBy.fullName} · {dateTime(t.receivedAt)}
                  </div>
                )}
                {t.receiveNote && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.receiveNote}</div>}
              </>
            ),
          },
          {
            title: '',
            key: 'act',
            fixed: 'right',
            render: (_, t) =>
              t.status === 'IN_TRANSIT' && (
                <Space>
                  <Button
                    size="small"
                    type="primary"
                    icon={<CheckOutlined />}
                    onClick={() => {
                      setReceived({});
                      setReceiveNote('');
                      setReceiving(t);
                    }}
                  >
                    Nhận
                  </Button>
                  {(isAdmin || t.createdById === user?.id) && (
                    <Popconfirm title="Huỷ phiếu chuyển?" onConfirm={() => cancel(t)}>
                      <Button size="small" danger icon={<StopOutlined />} aria-label="Huỷ phiếu" />
                    </Popconfirm>
                  )}
                </Space>
              ),
          },
        ]}
      />

      <Modal
        title="Phiếu chuyển kho"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={create}
        okText="Tạo phiếu"
        confirmLoading={busy}
        width={640}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Space.Compact block>
            <Form.Item name="fromWarehouseId" label="Từ kho" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select options={whOptions} />
            </Form.Item>
            <Form.Item
              name="toWarehouseId"
              label="Đến kho"
              dependencies={['fromWarehouseId']}
              style={{ flex: 1 }}
              rules={[
                { required: true },
                ({ getFieldValue }) => ({
                  validator: async (_, v) => (v && v === getFieldValue('fromWarehouseId') ? Promise.reject(new Error('Phải khác kho nguồn')) : undefined),
                }),
              ]}
            >
              <Select options={whOptions} />
            </Form.Item>
          </Space.Compact>
          <ItemLinesField name="items" products={products.filter((p) => p.isActive)} available={fromId ? available : undefined} />
          <Form.Item name="note" label="Ghi chú" style={{ marginTop: 12 }}>
            <Input.TextArea maxLength={500} autoSize={{ minRows: 1 }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Nhận phiếu chuyển #${receiving?.id ?? ''}`}
        open={!!receiving}
        onCancel={() => setReceiving(null)}
        onOk={receive}
        okText="Xác nhận nhận hàng"
        confirmLoading={busy}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">Đếm hàng thực nhận. Nếu thiếu, sửa số lượng – phần thiếu được ghi là hao hụt.</Typography.Paragraph>
        <Table<StockTransfer['items'][number]>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={receiving?.items}
          columns={[
            { title: 'Mặt hàng', dataIndex: ['product', 'name'] },
            { title: 'Gửi', dataIndex: 'quantity', align: 'right', render: (v) => <span className="num">{v}</span> },
            {
              title: 'Thực nhận',
              key: 'r',
              render: (_, i) => (
                <InputNumber
                  min={0}
                  max={i.quantity}
                  value={received[i.productId] ?? i.quantity}
                  onChange={(v) => setReceived((r) => ({ ...r, [i.productId]: v }))}
                  inputMode="numeric"
                />
              ),
            },
          ]}
        />
        <Input.TextArea
          style={{ marginTop: 12 }}
          placeholder="Ghi chú"
          value={receiveNote}
          onChange={(e) => setReceiveNote(e.target.value)}
          maxLength={500}
        />
      </Modal>
    </>
  );
}

// ---------------- Điều chỉnh (admin) ----------------

function AdjustmentForm() {
  const { message } = App.useApp();
  const invalidate = useInvalidateInventory();
  const { data: warehouses = [] } = useWarehouses();
  const { data: products = [] } = useProducts(false);
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await post('/inventory/adjustments', v);
      message.success('Đã điều chỉnh tồn kho');
      form.resetFields();
      invalidate();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ maxWidth: 640 }}>
      <Typography.Paragraph type="secondary">
        Dùng khi kiểm kê lệch, hàng hỏng/mất. Nhập số <b>dương</b> để tăng, <b>âm</b> để giảm. Mọi điều chỉnh đều lưu lịch sử.
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <Form.Item name="warehouseId" label="Kho" rules={[{ required: true }]}>
          <Select options={warehouses.map((w) => ({ value: w.id, label: w.name }))} />
        </Form.Item>
        <ItemLinesField name="items" products={products} signed qtyField="delta" />
        <Form.Item name="reason" label="Lý do" rules={[{ required: true, message: 'Nhập lý do' }]} style={{ marginTop: 12 }}>
          <Input maxLength={500} placeholder="VD: Kiểm kê ca #12 thiếu 1 khăn" />
        </Form.Item>
        <Popconfirm title="Xác nhận điều chỉnh tồn kho?" onConfirm={submit}>
          <Button type="primary" loading={busy}>
            Điều chỉnh
          </Button>
        </Popconfirm>
      </Form>
    </Card>
  );
}

// ---------------- Lịch sử ----------------

function MovementsTab() {
  const { data: warehouses = [] } = useWarehouses(false);
  const { data: products = [] } = useProducts(false);
  const [page, setPage] = useState(1);
  const [warehouseId, setWarehouseId] = useState<number>();
  const [productId, setProductId] = useState<number>();
  const [type, setType] = useState<MovementType>();
  const params = { page, pageSize: 30, warehouseId, productId, type };
  const { data, isFetching } = useQuery({
    queryKey: ['inventory', 'movements', params],
    queryFn: () => get<Paginated<StockMovement>>('/inventory/movements', params),
    placeholderData: (p) => p,
  });
  const reset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

  return (
    <>
      <Space wrap className="m-filters" style={{ marginBottom: 12 }}>
        <Select
          allowClear
          placeholder="Kho"
          style={{ width: 200 }}
          value={warehouseId}
          onChange={reset(setWarehouseId)}
          options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Mặt hàng"
          style={{ width: 200 }}
          value={productId}
          onChange={reset(setProductId)}
          options={products.map((p) => ({ value: p.id, label: p.name }))}
        />
        <Select
          allowClear
          placeholder="Loại"
          style={{ width: 160 }}
          value={type}
          onChange={reset(setType)}
          options={Object.entries(MOVEMENT_TYPE).map(([value, { label }]) => ({ value, label }))}
        />
      </Space>
      <ResponsiveTable<StockMovement>
        renderCard={(m) => (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div>
                <Tag color={MOVEMENT_TYPE[m.type].color}>{MOVEMENT_TYPE[m.type].label}</Tag>
                <b>{m.product?.name}</b>
              </div>
              <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {m.warehouse?.name} · {dateTime(m.createdAt)} · {m.createdBy?.fullName}
              </div>
              {m.note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.note}</div>}
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <b className={m.quantity < 0 ? 'stat-diff-neg' : 'stat-diff-pos'} style={{ fontSize: 16 }}>
                {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
              </b>
              <div className="num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                còn {m.balanceAfter}
              </div>
            </div>
          </div>
        )}
        rowKey="id"
        size="small"
        loading={isFetching}
        dataSource={data?.items}
        scroll={{ x: 800 }}
        pagination={{ current: page, pageSize: 30, total: data?.total, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'Thời gian', dataIndex: 'createdAt', render: (v) => <span className="num">{dateTime(v)}</span> },
          { title: 'Loại', dataIndex: 'type', render: (v: MovementType) => <Tag color={MOVEMENT_TYPE[v].color}>{MOVEMENT_TYPE[v].label}</Tag> },
          { title: 'Kho', dataIndex: ['warehouse', 'name'] },
          { title: 'Mặt hàng', dataIndex: ['product', 'name'] },
          {
            title: 'SL',
            dataIndex: 'quantity',
            align: 'right',
            render: (v: number) => <b className={v < 0 ? 'stat-diff-neg' : 'stat-diff-pos'}>{v > 0 ? `+${v}` : v}</b>,
          },
          { title: 'Tồn sau', dataIndex: 'balanceAfter', align: 'right', render: (v) => <span className="num">{v}</span> },
          { title: 'Ghi chú', dataIndex: 'note' },
          { title: 'Người thực hiện', dataIndex: ['createdBy', 'fullName'] },
        ]}
      />
    </>
  );
}

export default function InventoryPage() {
  const { isAdmin } = useAuth();
  return (
    <>
      <h1 className="page-title">Kho hàng</h1>
      <Card>
        <Tabs
          items={[
            { key: 'stock', label: 'Tồn kho', children: <StockMatrix /> },
            { key: 'receipt', label: 'Nhập hàng', children: <ReceiptsTab /> },
            { key: 'transfer', label: 'Chuyển kho', children: <TransfersTab /> },
            ...(isAdmin ? [{ key: 'adjust', label: 'Điều chỉnh', children: <AdjustmentForm /> }] : []),
            { key: 'history', label: 'Lịch sử', children: <MovementsTab /> },
          ]}
        />
      </Card>
    </>
  );
}
