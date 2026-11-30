import { ArrowLeftOutlined, ExportOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Input,
  InputNumber,
  Modal,
  Result,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, get, post, put } from '../api/client';
import type { AppSettings, Discrepancy, ItemStat, Order, Paginated, Shift, StockCheck } from '../api/types';
import { DiscrepancyAlert } from '../components/OpenShiftModal';
import ResponsiveTable from '../components/ResponsiveTable';
import StockCheckTable, { checksPayload, type CheckValues } from '../components/StockCheckTable';
import { useAuth } from '../hooks/auth';
import { useStocks, useUserOptions } from '../hooks/queries';
import { dateTime, money, moneyInput, ORDER_STATUS, PAYMENT_METHOD, SHIFT_STATUS, time } from '../utils/format';

function CloseShiftModal({
  shift,
  open,
  onClose,
}: {
  shift: Shift;
  open: boolean;
  onClose: () => void;
}) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const { data: stocks = [] } = useStocks(open ? shift.warehouseId : undefined);
  const [checks, setChecks] = useState<CheckValues>({});
  const [cash, setCash] = useState<number | null>(null);
  const [transfer, setTransfer] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => get<AppSettings>('/settings'),
    enabled: open,
  });
  const salesFund = settings?.funds.SALES;
  const transferExpected = shift.summary?.transferSales ?? 0;
  const [loading, setLoading] = useState(false);
  const expected = shift.summary?.expectedCash ?? 0;

  useEffect(() => {
    if (open) setChecks(Object.fromEntries(stocks.map((s) => [s.productId, s.quantity])));
  }, [stocks, open]);

  const submit = async () => {
    if (cash === null) return message.warning('Nhập số tiền mặt đếm được');
    setLoading(true);
    try {
      const res = await post<{ discrepancies: Discrepancy[] }>(`/shifts/${shift.id}/close`, {
        closingCashCounted: cash,
        closingTransferCounted: transfer ?? undefined,
        closingNote: note.trim() || undefined,
        stockChecks: checksPayload(checks),
      });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['shift', shift.id] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['schedules'] });
      onClose();
      const diff = cash - expected;
      if (res.discrepancies.length || diff !== 0) {
        modal.warning({
          title: 'Kết ca có chênh lệch',
          content: (
            <Space direction="vertical">
              {diff !== 0 && <b className="stat-diff-neg">Tiền mặt lệch {money(diff)}</b>}
              <DiscrepancyAlert items={res.discrepancies} title="Hàng tồn lệch" />
              <span>Hãy ghi chú và báo lên group nhân sự.</span>
            </Space>
          ),
        });
      } else {
        message.success('Đã kết ca – mọi thứ khớp!');
      }
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={`Kết ca #${shift.id}`}
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText="Kết ca"
      confirmLoading={loading}
      width={640}
      destroyOnHidden
    >
      <Space direction="vertical" style={{ width: '100%' }}>
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="Tiền mặt dự kiến">
            <b className="num">{money(expected)}</b>
            <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              = bàn giao {money(shift.summary?.openingCash)} + bán {money(shift.summary?.cashSales)} + quyên góp{' '}
              {money(shift.summary?.cashDonations)}
            </div>
          </Descriptions.Item>
        </Descriptions>
        <Typography.Text strong>
          Tiền mặt đếm thực tế <Typography.Text type="danger">*</Typography.Text>
        </Typography.Text>
        <InputNumber
          size="large"
          aria-label="Tiền mặt đếm thực tế"
          style={{ width: '100%' }}
          placeholder="Đếm tiền trong hộp rồi nhập"
          min={0}
          step={10000}
          value={cash}
          onChange={setCash}
          inputMode="numeric"
          {...moneyInput}
          addonAfter="đ"
        />
        {cash !== null && (
          <Typography.Text strong className={cash - expected === 0 ? 'stat-diff-pos' : 'stat-diff-neg'}>
            {cash - expected === 0 ? 'Khớp dự kiến' : `Lệch ${money(cash - expected)}`}
          </Typography.Text>
        )}
        <Divider orientation="left" plain>
          <span className="num">
            Đối chiếu chuyển khoản ({shift.summary?.transferOrders ?? 0} đơn · {money(transferExpected)})
          </span>
        </Divider>
        {!!shift.summary?.transferMissingBills && (
          <Typography.Text type="warning" className="num">
            {shift.summary.transferMissingBills} đơn chuyển khoản chưa có ảnh bill
          </Typography.Text>
        )}
        {salesFund?.fundLink && (
          <Button icon={<ExportOutlined />} href={salesFund.fundLink} target="_blank" rel="noopener noreferrer">
            Mở {salesFund.displayName} để kiểm tra
          </Button>
        )}
        <Typography.Text strong>
          Tổng chuyển khoản của ca thấy trên quỹ <Typography.Text type="secondary">(không bắt buộc)</Typography.Text>
        </Typography.Text>
        <InputNumber
          aria-label="Tổng chuyển khoản của ca thấy trên quỹ"
          style={{ width: '100%' }}
          placeholder="Hỏi người giữ quỹ rồi nhập"
          min={0}
          step={10000}
          value={transfer}
          onChange={setTransfer}
          inputMode="numeric"
          {...moneyInput}
          addonAfter="đ"
        />
        {transfer !== null && (
          <Typography.Text strong className={transfer - transferExpected === 0 ? 'stat-diff-pos' : 'stat-diff-neg'}>
            {transfer - transferExpected === 0 ? 'Khớp với hệ thống' : `Lệch ${money(transfer - transferExpected)} so với hệ thống`}
          </Typography.Text>
        )}
        <Input.TextArea
          placeholder="Ghi chú quan trọng (nếu có)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
        />
        <Divider orientation="left" plain>
          Kiểm đếm hàng cuối ca
        </Divider>
        <StockCheckTable rows={stocks} values={checks} onChange={setChecks} />
      </Space>
    </Modal>
  );
}

function ItemsTable({ items }: { items: ItemStat[] }) {
  return (
    <Table<ItemStat>
      rowKey="productId"
      size="small"
      pagination={false}
      dataSource={items}
      locale={{ emptyText: 'Chưa bán món nào' }}
      columns={[
        { title: 'Mặt hàng', dataIndex: 'name' },
        {
          title: 'SL',
          dataIndex: 'quantity',
          align: 'right',
          render: (v, r) => (
            <span className="num">
              {v} {r.unit}
            </span>
          ),
        },
        {
          title: 'Thành tiền',
          dataIndex: 'revenue',
          align: 'right',
          render: (v) => <span className="num">{money(v)}</span>,
        },
      ]}
      summary={(rows) =>
        rows.length ? (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0}>
              <b>Tổng</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right">
              <b className="num">{rows.reduce((s, r) => s + r.quantity, 0)}</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <b className="num">{money(rows.reduce((s, r) => s + r.revenue, 0))}</b>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        ) : null
      }
    />
  );
}

function ChecksTable({ checks }: { checks: StockCheck[] }) {
  return (
    <Table<StockCheck>
      rowKey="id"
      size="small"
      pagination={false}
      dataSource={checks}
      columns={[
        { title: 'Mặt hàng', dataIndex: ['product', 'name'] },
        { title: 'Hệ thống', dataIndex: 'expectedQty', align: 'right', render: (v) => <span className="num">{v}</span> },
        { title: 'Thực tế', dataIndex: 'actualQty', align: 'right', render: (v) => <span className="num">{v}</span> },
        {
          title: 'Lệch',
          key: 'diff',
          align: 'right',
          render: (_, c) => {
            const d = c.actualQty - c.expectedQty;
            return d === 0 ? (
              <span style={{ color: 'var(--ok)', fontWeight: 700, fontSize: 12 }}>Khớp</span>
            ) : (
              <b className={d < 0 ? 'stat-diff-neg' : 'stat-diff-pos'}>{d > 0 ? `+${d}` : d}</b>
            );
          },
        },
      ]}
    />
  );
}

export default function ShiftDetailPage() {
  const id = Number(useParams().id);
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: users = [] } = useUserOptions();
  const [closeOpen, setCloseOpen] = useState(false);
  const [memberIds, setMemberIds] = useState<number[] | null>(null);

  const { data: shift, isLoading, isError } = useQuery({
    queryKey: ['shift', id],
    queryFn: () => get<Shift>(`/shifts/${id}`),
    refetchInterval: (q) => (q.state.data?.status === 'OPEN' ? 20_000 : false),
  });
  const { data: orders } = useQuery({
    queryKey: ['orders', { shiftId: id }],
    queryFn: () => get<Paginated<Order>>('/orders', { shiftId: id, pageSize: 200 }),
    enabled: !!shift,
  });

  const canManage = !!shift && shift.status === 'OPEN' && (isAdmin || shift.leadId === user?.id);
  const isMember = !!shift?.members.some((m) => m.userId === user?.id);
  const join = async () => {
    try {
      await post(`/shifts/${id}/join`);
      message.success('Đã vào ca');
      qc.invalidateQueries({ queryKey: ['shift', id] });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };
  const opening = useMemo(() => shift?.stockChecks?.filter((c) => c.phase === 'OPENING') ?? [], [shift]);
  const closing = useMemo(() => shift?.stockChecks?.filter((c) => c.phase === 'CLOSING') ?? [], [shift]);

  if (isLoading) return <Card loading />;
  if (isError || !shift) {
    return <Result status="404" title="Không tìm thấy ca" extra={<Link to="/shifts">Quay lại</Link>} />;
  }
  const s = shift.summary!;
  const totalSales = s.cashSales + s.transferSales;
  const totalDonations = s.cashDonations + s.transferDonations;

  const saveMembers = async () => {
    try {
      await put(`/shifts/${id}/members`, { memberIds: memberIds ?? [] });
      message.success('Đã cập nhật thành viên');
      setMemberIds(null);
      qc.invalidateQueries({ queryKey: ['shift', id] });
      qc.invalidateQueries({ queryKey: ['shifts'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <Link to="/shifts" style={{ fontWeight: 600 }}>
            <ArrowLeftOutlined /> Ca trực
          </Link>
          <h1 className="page-title">
            Ca <span className="num">#{shift.id}</span> – {shift.warehouse.name}
          </h1>
          <Tag color={SHIFT_STATUS[shift.status].color} style={{ marginInlineEnd: 0 }}>
            {SHIFT_STATUS[shift.status].label}
          </Tag>
        </div>
        <Space wrap>
          {shift.status === 'OPEN' && !isMember && (
            <Button type="primary" onClick={join}>
              Vào ca
            </Button>
          )}
          {canManage && (
            <Button type="primary" danger onClick={() => setCloseOpen(true)}>
              Kết ca
            </Button>
          )}
        </Space>
      </div>

      {shift.status === 'CLOSED' && s.currentExpectedCash !== s.expectedCash && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Có đơn bị huỷ/sửa sau khi kết ca: tiền mặt dự kiến lúc kết ca ${money(s.expectedCash)}, hiện tại ${money(s.currentExpectedCash)}. Nhớ đối chiếu với bộ phận tài chính.`}
        />
      )}

      {/* Ledger Strip 4 ô (không icon) */}
      <div className="ledger-strip">
        <div className="ledger-cell primary">
          <span className="ledger-label">Doanh thu ca</span>
          <span className="ledger-value num">{money(totalSales)}</span>
          <span className="ledger-sub num">
            {s.paidOrders} đơn đã thu{s.pendingOrders ? ` · ${s.pendingOrders} chờ CK` : ''}
          </span>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">Bán tiền mặt</span>
          <span className="ledger-value num">{money(s.cashSales)}</span>
          <span className="ledger-sub num">
            Mở ca {money(s.openingCash)} · QG {money(s.cashDonations)}
          </span>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">Bán chuyển khoản</span>
          <span className="ledger-value num">{money(s.transferSales)}</span>
          <span className="ledger-sub num">
            {s.transferOrders} đơn
            {s.transferMissingBills > 0 ? ` · ${s.transferMissingBills} thiếu bill` : ''}
          </span>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">{s.closingCashCounted === null ? 'Tiền mặt dự kiến' : 'Chênh lệch tiền mặt'}</span>
          <span
            className="ledger-value num"
            style={{
              color:
                s.closingCashCounted === null
                  ? undefined
                  : s.cashDifference
                    ? 'var(--danger)'
                    : 'var(--ok)',
            }}
          >
            {money(s.closingCashCounted === null ? s.expectedCash : (s.cashDifference ?? 0))}
          </span>
          <span className="ledger-sub num">
            {s.closingCashCounted === null
              ? `Quyên góp: ${money(totalDonations)}`
              : `Đếm ${money(s.closingCashCounted)} / dự kiến ${money(s.expectedCash)}`}
          </span>
        </div>
      </div>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}>
          <Card title="Thông tin ca">
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Trưởng ca">{shift.lead.fullName}</Descriptions.Item>
              <Descriptions.Item label="Mở lúc">
                <span className="num">{dateTime(shift.openedAt)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Kết lúc">
                <span className="num">{dateTime(shift.closedAt)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Tiền nhận bàn giao">
                <span className="num">{money(s.openingCash)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Tiền mặt dự kiến">
                <span className="num">{money(s.expectedCash)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Tiền mặt đếm cuối ca">
                <span className="num">{s.closingCashCounted === null ? '—' : money(s.closingCashCounted)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Chuyển khoản">
                <span className="num">
                  {s.transferOrders} đơn · {money(s.transferSales)}
                </span>
                {s.transferMissingBills > 0 && (
                  <Typography.Text type="warning" className="num">
                    {' '}
                    · {s.transferMissingBills} đơn thiếu bill
                  </Typography.Text>
                )}
              </Descriptions.Item>
              {s.closingTransferCounted !== null && (
                <Descriptions.Item label="CK thấy trên quỹ">
                  <span className="num">{money(s.closingTransferCounted)}</span>{' '}
                  {s.transferDifference ? (
                    <b className="stat-diff-neg">(lệch {money(s.transferDifference)})</b>
                  ) : (
                    <span className="stat-diff-pos">Khớp</span>
                  )}
                </Descriptions.Item>
              )}
              <Descriptions.Item label="Quyên góp trong ca">
                <span className="num">
                  {money(totalDonations)} (TM {money(s.cashDonations)} · CK {money(s.transferDonations)})
                </span>
              </Descriptions.Item>
              <Descriptions.Item label="Đơn">
                <span className="num">
                  {s.paidOrders} đã thanh toán · {s.pendingOrders} chờ ({money(s.pendingAmount)}) · {s.cancelledOrders} huỷ
                </span>
              </Descriptions.Item>
              {shift.openingNote && <Descriptions.Item label="Ghi chú đầu ca">{shift.openingNote}</Descriptions.Item>}
              {shift.closingNote && <Descriptions.Item label="Ghi chú cuối ca">{shift.closingNote}</Descriptions.Item>}
            </Descriptions>
            <Divider orientation="left" plain>
              Thành viên
            </Divider>
            {canManage ? (
              <Space.Compact style={{ width: '100%' }}>
                <Select
                  mode="multiple"
                  style={{ width: '100%' }}
                  showSearch
                  optionFilterProp="label"
                  value={memberIds ?? shift.members.filter((m) => m.userId !== shift.leadId).map((m) => m.userId)}
                  onChange={setMemberIds}
                  options={users.filter((u) => u.id !== shift.leadId).map((u) => ({ value: u.id, label: u.fullName }))}
                />
                <Button type="primary" disabled={memberIds === null} onClick={saveMembers}>
                  Lưu
                </Button>
              </Space.Compact>
            ) : (
              <Space size={[6, 6]} wrap>
                {shift.members.map((m) => (
                  <Tag key={m.userId} style={{ marginInlineEnd: 0 }}>
                    {m.user.fullName}
                  </Tag>
                ))}
              </Space>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Đã bán trong ca" style={{ marginBottom: 16 }}>
            <ItemsTable items={s.items} />
          </Card>
          <Card title="Kiểm đếm đầu ca" style={{ marginBottom: 16 }}>
            {opening.length ? <ChecksTable checks={opening} /> : <Typography.Text type="secondary">Không có</Typography.Text>}
          </Card>
          {shift.status === 'CLOSED' && (
            <Card title="Kiểm đếm cuối ca">
              {closing.length ? <ChecksTable checks={closing} /> : <Typography.Text type="secondary">Không có</Typography.Text>}
            </Card>
          )}
        </Col>
      </Row>

      <Card title={`Đơn hàng trong ca (${orders?.total ?? 0})`} style={{ marginTop: 16 }}>
        <ResponsiveTable<Order>
          renderCard={(o) => (
            <>
              <div className="m-card-head">
                <div>
                  <b className="num">{o.code}</b>{' '}
                  <span className="num" style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    {time(o.createdAt)}
                  </span>
                  {o.buyerName && <div style={{ fontSize: 13 }}>{o.buyerName}</div>}
                </div>
                <Tag color={ORDER_STATUS[o.status].color} style={{ marginInlineEnd: 0 }}>
                  {ORDER_STATUS[o.status].label}
                </Tag>
              </div>
              <div className="num" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                {o.items.map((i) => `${i.product.name} ×${i.quantity}`).join(' · ')}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{PAYMENT_METHOD[o.paymentMethod]}</span>
                <b className="num">{money(o.totalAmount)}</b>
              </div>
            </>
          )}
          rowKey="id"
          size="small"
          dataSource={orders?.items}
          scroll={{ x: 600 }}
          pagination={{ pageSize: 20 }}
          columns={[
            { title: 'Giờ', dataIndex: 'createdAt', render: (v) => <span className="num">{time(v)}</span> },
            { title: 'Mã', dataIndex: 'code', render: (v) => <span className="num">{v}</span> },
            { title: 'Người mua', dataIndex: 'buyerName' },
            {
              title: 'Mặt hàng',
              key: 'items',
              render: (_, o) => <span className="num">{o.items.map((i) => `${i.product.name}×${i.quantity}`).join(', ')}</span>,
            },
            {
              title: 'Tiền',
              dataIndex: 'totalAmount',
              align: 'right',
              render: (v) => <span className="num">{money(v)}</span>,
            },
            {
              title: 'HT',
              dataIndex: 'paymentMethod',
              render: (v: Order['paymentMethod']) => PAYMENT_METHOD[v],
            },
            {
              title: 'TT',
              dataIndex: 'status',
              render: (v: Order['status']) => <Tag color={ORDER_STATUS[v].color}>{ORDER_STATUS[v].label}</Tag>,
            },
          ]}
        />
      </Card>

      {canManage && <CloseShiftModal shift={shift} open={closeOpen} onClose={() => setCloseOpen(false)} />}
    </>
  );
}
