import { CameraOutlined, PlusOutlined, QrcodeOutlined, StopOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Form, Input, InputNumber, Modal, Row, Segmented, Select, Space, Tag, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { AppSettings, Donation, DonationStatus, Paginated, PaymentMethod } from '../api/types';
import BillImage from '../components/BillImage';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import { useAuth } from '../hooks/auth';
import { useMyDuty } from '../hooks/queries';
import ResponsiveTable from '../components/ResponsiveTable';
import { dateTime, donationAmount, moneyInput, PAYMENT_METHOD } from '../utils/format';
import { newRequestId, uploadImage } from '../utils/files';

const STATUS: Record<DonationStatus, { label: string; color: string }> = {
  PENDING_PAYMENT: { label: 'Chờ xác nhận', color: 'gold' },
  CONFIRMED: { label: 'Đã nhận', color: 'green' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
};

const pointOf = (d: Donation) => {
  const w = d.warehouse ?? d.shift?.warehouse;
  if (!w) return null;
  const code = 'code' in w ? w.code : w.name.split(' – ')[0];
  return code === 'HL' || /hoà lạc/i.test(w.name) ? 'Hoà Lạc' : code;
};

export default function DonationsPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  // Điểm nhận: chọn tự do G3 / GD4 / Hoà Lạc
  const { data: points = [] } = useQuery({ queryKey: ['donations', 'points'], queryFn: () => get<{ id: number; code: string; name: string }[]>('/donations/points') });
  // Ảnh QR quyên góp cố định (admin tải lên ở Cài đặt → Quỹ quyên góp)
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: () => get<AppSettings>('/settings') });
  const fund = settings?.funds.DONATION;
  const { data: duty = [] } = useMyDuty(!isAdmin);
  const defaultPoint = duty.find((d) => d.selling)?.warehouse.id ?? duty[0]?.warehouse.id ?? points[0]?.id;
  const pointLabel = (p: { code: string; name: string }) => (p.code === 'HL' ? 'Hoà Lạc' : p.code);

  const [qrBig, setQrBig] = useState(false);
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
  // Ảnh bill chuyển khoản – bắt buộc khi nhận quyên góp chuyển khoản
  const [bill, setBill] = useState<File | null>(null);
  const [billPreview, setBillPreview] = useState<string | null>(null);
  const [billError, setBillError] = useState(false);
  const billInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setRequestId(newRequestId());
      setBill(null);
      setBillError(false);
    }
  }, [open]);

  useEffect(() => {
    if (!bill) return setBillPreview(null);
    const url = URL.createObjectURL(bill);
    setBillPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [bill]);

  const params = { page, pageSize: 20, status, search: search || undefined };
  const { data, isFetching } = useQuery({
    queryKey: ['donations', params],
    queryFn: () => get<Paginated<Donation>>('/donations', params),
    placeholderData: (p) => p,
  });

  const submit = async () => {
    const v = await form.validateFields();
    const isTransfer = v.paymentMethod === 'TRANSFER';
    if (isTransfer && !bill) {
      setBillError(true);
      return message.warning('Chụp bill chuyển khoản của khách trước');
    }
    setBusy(true);
    try {
      // Bấm lại sau khi mạng lỗi: cùng clientRequestId → server trả lại đúng khoản đã tạo, không tạo trùng
      let d = await post<Donation>('/donations', { ...v, amount: isTransfer ? undefined : v.amount, clientRequestId: requestId });
      if (isTransfer && d.status !== 'CONFIRMED') {
        await uploadImage(`/donations/${d.id}/bill`, bill!);
        d = await post<Donation>(`/donations/${d.id}/confirm`, {});
      }
      setOpen(false);
      form.resetFields();
      qc.invalidateQueries({ queryKey: ['donations'] });
      message.success(
        d.paymentMethod === 'TRANSFER' ? `Đã ghi nhận quyên góp chuyển khoản của ${d.donorName}. Cảm ơn!` : `Đã ghi nhận quyên góp tiền mặt. Cảm ơn ${d.donorName}!`,
      );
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
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Quyên góp
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
          Nhận quyên góp
        </Button>
      </Row>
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
            options={Object.entries(STATUS).map(([value, { label }]) => ({ value, label }))}
          />
        </Space>
        <ResponsiveTable<Donation>
          renderCard={(d) => (
            <>
              <div className="m-card-head">
                <div style={{ minWidth: 0 }}>
                  {isAdmin && <Typography.Text code>{d.code}</Typography.Text>}
                  <div style={{ fontWeight: 600, marginTop: isAdmin ? 2 : 0 }}>
                    {d.donorName || 'Ẩn danh'}
                    {d.donorPhone && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> · {d.donorPhone}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{dateTime(d.createdAt)}</div>
                </div>
                <Tag color={STATUS[d.status].color} style={{ marginInlineEnd: 0 }}>
                  {STATUS[d.status].label}
                </Tag>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#c41d7f' }}>{donationAmount(d.amount)}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{PAYMENT_METHOD[d.paymentMethod]}</div>
                </div>
                {d.paymentMethod === 'TRANSFER' && d.billId && <BillImage billId={d.billId} size={48} />}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                {pointOf(d) ? `${pointOf(d)} · ` : ''}Người nhận: {d.createdBy?.fullName ?? '—'}
              </div>
              {d.cancelReason && <Typography.Text type="danger" style={{ fontSize: 12 }}>Lý do huỷ: {d.cancelReason}</Typography.Text>}
              {(d.status === 'PENDING_PAYMENT' || (d.status !== 'CANCELLED' && isAdmin)) && (
                <div className="m-card-actions">
                  {d.status === 'PENDING_PAYMENT' && isAdmin && (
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
            { title: 'Thời gian', dataIndex: 'createdAt', render: dateTime },
            // Mã chỉ admin cần (đối chiếu sao kê); nhân sự xem mã ở khung chuyển khoản
            ...(isAdmin ? [{ title: 'Mã', dataIndex: 'code', render: (v: string) => <Typography.Text code>{v}</Typography.Text> }] : []),
            {
              title: 'Người góp',
              dataIndex: 'donorName',
              render: (v, d) => (
                <>
                  {v}
                  {d.donorPhone && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.donorPhone}</div>}
                </>
              ),
            },
            { title: 'Số tiền', dataIndex: 'amount', align: 'right', render: (v: number | null) => <b>{donationAmount(v)}</b> },
            { title: 'Hình thức', dataIndex: 'paymentMethod', render: (v: PaymentMethod) => PAYMENT_METHOD[v] },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: DonationStatus, d) => (
                <>
                  <Tag color={STATUS[v].color}>{STATUS[v].label}</Tag>
                  {d.cancelReason && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.cancelReason}</div>}
                </>
              ),
            },
            {
              title: 'Bill',
              dataIndex: 'billId',
              render: (v: number | null, d) => (d.paymentMethod !== 'TRANSFER' ? '' : v ? <BillImage billId={v} size={40} /> : '—'),
            },
            { title: 'Điểm nhận', key: 'point', render: (_, d) => pointOf(d) ?? '—' },
            { title: 'Người nhận', dataIndex: ['createdBy', 'fullName'] },
            {
              title: '',
              key: 'a',
              fixed: 'right',
              render: (_, d) => (
                <Space>
                  {d.status === 'PENDING_PAYMENT' && isAdmin && (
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
        okText={method === 'TRANSFER' ? 'Ghi nhận quyên góp' : 'Đã nhận tiền mặt'}
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false} initialValues={{ paymentMethod: 'TRANSFER', warehouseId: defaultPoint }}>
          <Form.Item name="warehouseId" label="Điểm nhận" rules={[{ required: !isAdmin, message: 'Chọn điểm nhận' }]}>
            <Segmented block options={points.map((p) => ({ value: p.id, label: pointLabel(p) }))} />
          </Form.Item>
          <Form.Item name="donorName" label="Người quyên góp" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input size="large" placeholder="VD: Cô Lan, nhóm bạn K69…" maxLength={120} />
          </Form.Item>
          <Form.Item name="donorPhone" label="SĐT">
            <Input size="large" inputMode="tel" maxLength={20} />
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
          {method === 'CASH' && (
            <Form.Item
              name="amount"
              label="Số tiền mặt đã nhận"
              rules={[
                { required: true, message: 'Nhập số tiền' },
                { type: 'number', min: 1000, message: 'Tối thiểu 1.000đ' },
              ]}
            >
              <InputNumber size="large" inputMode="numeric" style={{ width: '100%' }} min={0} step={1000} addonAfter="đ" placeholder="VD: 50.000" {...moneyInput} />
            </Form.Item>
          )}
          {method === 'TRANSFER' && (
            <div className="don-qr">
              {fund?.qrImageUrl ? (
                <button type="button" className="don-qr-btn" onClick={() => setQrBig(true)} aria-label="Phóng to mã QR">
                  <img src={fund.qrImageUrl} alt="Mã QR quyên góp" />
                  <span>Chạm để phóng to cho khách quét</span>
                </button>
              ) : (
                <div className="don-qr-empty">
                  <QrcodeOutlined />
                  <span>Chưa có ảnh QR quyên góp{isAdmin ? ' – thêm ở Cài đặt → Quỹ quyên góp' : ' – báo admin thêm ảnh'}</span>
                </div>
              )}
              <p>
                Khách quét mã, góp <b>bao nhiêu cũng được</b>
                {fund?.displayName ? ` · ${fund.displayName}` : ''}
              </p>
            </div>
          )}
          {method === 'TRANSFER' && (
            <Form.Item label="Bill chuyển khoản" required validateStatus={billError && !bill ? 'error' : undefined} help={billError && !bill ? 'Chụp bill của khách' : undefined}>
              <input
                ref={billInput}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setBill(f);
                  e.target.value = '';
                }}
              />
              <div className="don-bill">
                {billPreview && <img src={billPreview} alt="Bill chuyển khoản" />}
                <Button icon={<CameraOutlined />} size="large" block={!billPreview} onClick={() => billInput.current?.click()}>
                  {bill ? 'Chụp lại' : 'Chụp bill khách đã chuyển'}
                </Button>
              </div>
            </Form.Item>
          )}
          <Form.Item name="note" label="Lời nhắn / ghi chú">
            <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal open={qrBig && !!fund?.qrImageUrl} onCancel={() => setQrBig(false)} footer={null} centered width={520} className="qr-big-modal" title="Quét mã để quyên góp">
        {fund?.qrImageUrl && <img src={fund.qrImageUrl} alt="Mã QR quyên góp" className="qr-big-img" onClick={() => setQrBig(false)} />}
      </Modal>

      <Modal title={`Huỷ ${cancelling?.code ?? ''}`} open={!!cancelling} onCancel={() => setCancelling(null)} onOk={doCancel} okText="Huỷ" okButtonProps={{ danger: true }}>
        <Input.TextArea placeholder="Lý do huỷ *" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
      </Modal>

      <PaymentModal target={payment} onClose={() => setPayment(null)} />
    </>
  );
}
