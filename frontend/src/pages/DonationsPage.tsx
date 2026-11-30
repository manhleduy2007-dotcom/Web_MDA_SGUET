import { PlusOutlined, QrcodeOutlined, StopOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Form, Input, InputNumber, Modal, Segmented, Select, Space, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Donation, DonationStatus, Paginated, PaymentMethod } from '../api/types';
import BillImage from '../components/BillImage';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import ResponsiveTable from '../components/ResponsiveTable';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts } from '../hooks/queries';
import { newRequestId } from '../utils/files';
import { dateTime, DONATION_STATUS, money, moneyInput, PAYMENT_METHOD } from '../utils/format';

export default function DonationsPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: shifts = [] } = useCurrentShifts();
  const myShifts = isAdmin ? shifts : shifts.filter((s) => s.leadId === user?.id || s.members.some((m) => m.userId === user?.id));

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DonationStatus>();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<PaymentTarget>(null);
  const [cancelling, setCancelling] = useState<Donation | null>(null);
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState(newRequestId);
  const [form] = Form.useForm();
  const method: PaymentMethod = Form.useWatch('paymentMethod', form) ?? 'TRANSFER';

  useEffect(() => {
    if (open) setRequestId(newRequestId());
  }, [open]);

  const params = { page, pageSize: 20, status, search: search || undefined };
  const { data, isFetching } = useQuery({
    queryKey: ['donations', params],
    queryFn: () => get<Paginated<Donation>>('/donations', params),
    placeholderData: (p) => p,
  });

  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      const d = await post<Donation>('/donations', { ...v, clientRequestId: requestId });
      setOpen(false);
      form.resetFields();
      qc.invalidateQueries({ queryKey: ['donations'] });
      if (d.paymentMethod === 'TRANSFER') setPayment({ kind: 'donation', id: d.id });
      else message.success(`Đã ghi nhận ${money(d.amount)} tiền mặt. Cảm ơn ${d.donorName}!`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async () => {
    if (!cancelling) return;
    if (reason.trim().length < 2) return message.warning('Nhập lý do huỷ');
    try {
      await post(`/donations/${cancelling.id}/cancel`, { reason: reason.trim() });
      message.success('Đã huỷ');
      setCancelling(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['donations'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Quyên góp</h1>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
          Nhận quyên góp
        </Button>
      </div>
      <Card>
        <Space wrap className="m-filters" style={{ marginBottom: 12 }}>
          <Input.Search
            placeholder="Tên người góp / mã"
            allowClear
            onSearch={(v) => {
              setSearch(v.trim());
              setPage(1);
            }}
            style={{ width: 240 }}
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
            options={Object.entries(DONATION_STATUS).map(([value, { label }]) => ({ value, label }))}
          />
        </Space>
        <ResponsiveTable<Donation>
          renderCard={(d) => (
            <>
              <div className="m-card-head">
                <div style={{ minWidth: 0 }}>
                  <Typography.Text code className="num">
                    {d.code}
                  </Typography.Text>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>
                    {d.donorName || 'Ẩn danh'}
                    {d.donorPhone && (
                      <span className="num" style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                        {' '}
                        · {d.donorPhone}
                      </span>
                    )}
                  </div>
                  <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {dateTime(d.createdAt)}
                  </div>
                </div>
                <Tag color={DONATION_STATUS[d.status].color} style={{ marginInlineEnd: 0 }}>
                  {DONATION_STATUS[d.status].label}
                </Tag>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div className="num" style={{ fontSize: 18, fontWeight: 800, color: 'var(--brand)' }}>
                    {money(d.amount)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{PAYMENT_METHOD[d.paymentMethod]}</div>
                </div>
                {d.paymentMethod === 'TRANSFER' && d.billId && <BillImage billId={d.billId} size={48} />}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                {d.shift ? (
                  <span className="num">
                    Ca #{d.shift.id} · {d.shift.warehouse.name} ·{' '}
                  </span>
                ) : null}
                Người nhận: {d.createdBy?.fullName ?? '—'}
              </div>
              {d.cancelReason && (
                <Typography.Text type="danger" style={{ fontSize: 12 }}>
                  Lý do huỷ: {d.cancelReason}
                </Typography.Text>
              )}
              {(d.status === 'PENDING_PAYMENT' || (d.status !== 'CANCELLED' && isAdmin)) && (
                <div className="m-card-actions">
                  {d.status === 'PENDING_PAYMENT' && (
                    <Button type="primary" icon={<QrcodeOutlined />} onClick={() => setPayment({ kind: 'donation', id: d.id })}>
                      Xác nhận
                    </Button>
                  )}
                  {(isAdmin || (d.status === 'PENDING_PAYMENT' && d.createdById === user?.id)) && (
                    <Button danger icon={<StopOutlined />} onClick={() => setCancelling(d)}>
                      Huỷ
                    </Button>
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
          pagination={{ current: page, pageSize: 20, total: data?.total, onChange: setPage }}
          columns={[
            { title: 'Thời gian', dataIndex: 'createdAt', render: (v) => <span className="num">{dateTime(v)}</span> },
            {
              title: 'Mã',
              dataIndex: 'code',
              render: (v) => (
                <Typography.Text code className="num">
                  {v}
                </Typography.Text>
              ),
            },
            {
              title: 'Người góp',
              dataIndex: 'donorName',
              render: (v, d) => (
                <>
                  {v}
                  {d.donorPhone && (
                    <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {d.donorPhone}
                    </div>
                  )}
                </>
              ),
            },
            {
              title: 'Số tiền',
              dataIndex: 'amount',
              align: 'right',
              render: (v) => <b className="num">{money(v)}</b>,
            },
            { title: 'Hình thức', dataIndex: 'paymentMethod', render: (v: PaymentMethod) => PAYMENT_METHOD[v] },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: DonationStatus, d) => (
                <>
                  <Tag color={DONATION_STATUS[v].color}>{DONATION_STATUS[v].label}</Tag>
                  {d.cancelReason && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.cancelReason}</div>}
                </>
              ),
            },
            {
              title: 'Bill',
              dataIndex: 'billId',
              render: (v: number | null, d) => (d.paymentMethod !== 'TRANSFER' ? '' : v ? <BillImage billId={v} size={40} /> : '—'),
            },
            {
              title: 'Ca',
              key: 'shift',
              render: (_, d) => <span className="num">{d.shift ? `#${d.shift.id} · ${d.shift.warehouse.name}` : '—'}</span>,
            },
            { title: 'Người nhận', dataIndex: ['createdBy', 'fullName'] },
            {
              title: '',
              key: 'a',
              fixed: 'right',
              render: (_, d) => (
                <Space>
                  {d.status === 'PENDING_PAYMENT' && (
                    <Button size="small" type="primary" icon={<QrcodeOutlined />} onClick={() => setPayment({ kind: 'donation', id: d.id })}>
                      Xác nhận
                    </Button>
                  )}
                  {d.status !== 'CANCELLED' && (isAdmin || (d.status === 'PENDING_PAYMENT' && d.createdById === user?.id)) && (
                    <Button size="small" danger icon={<StopOutlined />} onClick={() => setCancelling(d)} aria-label="Huỷ" />
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title="Nhận quyên góp"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={submit}
        okText={method === 'TRANSFER' ? 'Hiện QR quỹ quyên góp' : 'Đã nhận tiền mặt'}
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false} initialValues={{ paymentMethod: 'TRANSFER', shiftId: myShifts[0]?.id }}>
          <Form.Item name="shiftId" label="Ca trực" rules={[{ required: !isAdmin, message: 'Chọn ca trực' }]}>
            <Select
              allowClear={isAdmin}
              placeholder={isAdmin ? 'Không gắn ca' : 'Chọn ca'}
              options={myShifts.map((s) => ({ value: s.id, label: `#${s.id} · ${s.warehouse.name}` }))}
            />
          </Form.Item>
          <Form.Item name="donorName" label="Người quyên góp" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="donorPhone" label="SĐT">
            <Input maxLength={20} inputMode="tel" />
          </Form.Item>
          <Form.Item name="amount" label="Số tiền" rules={[{ required: true, message: 'Nhập số tiền' }]}>
            <InputNumber style={{ width: '100%' }} size="large" min={1000} step={10000} inputMode="numeric" {...moneyInput} addonAfter="đ" />
          </Form.Item>
          <Form.Item name="paymentMethod" label="Hình thức">
            <Segmented
              block
              options={[
                { label: 'Chuyển khoản', value: 'TRANSFER' },
                { label: 'Tiền mặt', value: 'CASH' },
              ]}
            />
          </Form.Item>
          <Form.Item name="note" label="Lời nhắn / ghi chú">
            <Input maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Huỷ ${cancelling?.code ?? ''}`}
        open={!!cancelling}
        onCancel={() => setCancelling(null)}
        onOk={doCancel}
        okText="Huỷ"
        okButtonProps={{ danger: true }}
      >
        <Input.TextArea placeholder="Lý do huỷ *" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
      </Modal>

      <PaymentModal target={payment} onClose={() => setPayment(null)} />
    </>
  );
}
