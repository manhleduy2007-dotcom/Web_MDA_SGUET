import { CameraOutlined, CopyOutlined, ExportOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Input, Modal, Popconfirm, Result, Space, Spin, Tag, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Donation, Order } from '../api/types';
import { fileUrl, uploadImage } from '../utils/files';
import { money, time } from '../utils/format';
import BillImage from './BillImage';

export type PaymentTarget = { kind: 'order' | 'donation'; id: number } | null;

type Record_ = (Order | Donation) & { kind: 'order' | 'donation' };

const isPaid = (r: Record_) => (r.kind === 'order' ? r.status === 'PAID' : r.status === 'CONFIRMED');
const amountOf = (r: Record_) => (r.kind === 'order' ? (r as Order).totalAmount : (r as Donation).amount);
const nameOf = (r: Record_) => (r.kind === 'order' ? (r as Order).buyerName : (r as Donation).donorName);

/**
 * Xác nhận chuyển khoản theo quy trình "khớp cả ba mới giao hàng":
 *  1. Đơn đã ghi vào hệ thống (tự động)
 *  2. Ảnh bill chuyển khoản của khách
 *  3. Nhân sự đã mở quỹ và thấy tiền vào
 */
export default function PaymentModal({ target, onClose }: { target: PaymentTarget; onClose: () => void }) {
  const qc = useQueryClient();
  const { message } = App.useApp();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fundChecked, setFundChecked] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const base = target?.kind === 'donation' ? '/donations' : '/orders';
  const { data, isLoading } = useQuery({
    queryKey: [target?.kind ?? 'order', target?.id],
    queryFn: async () => ({ ...(await get<Order | Donation>(`${base}/${target!.id}`)), kind: target!.kind }) as Record_,
    enabled: !!target,
    // Dự phòng khi mất kết nối real-time
    refetchInterval: (q) => (q.state.data && !isPaid(q.state.data) && q.state.data.status !== 'CANCELLED' ? 5000 : false),
  });

  useEffect(() => {
    setFundChecked(false);
    setCancelReason('');
  }, [target?.id, target?.kind]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: [target?.kind, target?.id] });
    qc.invalidateQueries({ queryKey: [target?.kind === 'donation' ? 'donations' : 'orders'] });
    qc.invalidateQueries({ queryKey: ['stocks'] });
    qc.invalidateQueries({ queryKey: ['shift'] });
  };

  const onPickBill = async (file: File | undefined) => {
    if (!file || !target) return;
    setUploading(true);
    try {
      await uploadImage(`${base}/${target.id}/bill`, file);
      message.success('Đã lưu ảnh bill');
      refresh();
    } catch (e) {
      message.error(e instanceof Error && !('isAxiosError' in e) ? e.message : errorMessage(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await post(`${base}/${target!.id}/${target!.kind === 'donation' ? 'confirm' : 'confirm-payment'}`, { fundChecked: true });
      refresh();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await post(`${base}/${target!.id}/cancel`, { reason: cancelReason.trim() || 'Khách không chuyển khoản' });
      message.info(target!.kind === 'order' ? 'Đã huỷ đơn, hàng đã hoàn về kho' : 'Đã huỷ khoản quyên góp');
      refresh();
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => message.success('Đã sao chép'));

  const r = data;
  const hasBill = !!r?.bill;
  const needBill = r?.requireBill !== false;
  const ready = fundChecked && (hasBill || !needBill);
  const missing = [!hasBill && needBill && 'ảnh bill', !fundChecked && 'kiểm tra quỹ'].filter(Boolean).join(' và ');
  const transferContent = r?.payment?.content || r?.code || '';

  return (
    <Modal
      open={!!target}
      onCancel={onClose}
      footer={null}
      title={r ? `${r.kind === 'order' ? 'Đơn' : 'Quyên góp'} ${r.code} · ${nameOf(r)}` : 'Thanh toán'}
      destroyOnHidden
      width={460}
      styles={{ body: { paddingTop: 8 } }}
    >
      {isLoading || !r ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Spin />
        </div>
      ) : isPaid(r) ? (
        <Result
          status="success"
          title={r.kind === 'order' ? 'Đã nhận tiền – giao hàng cho khách' : 'Đã nhận tiền quyên góp'}
          subTitle={
            <>
              {nameOf(r)} · <b className="num font-display">{money(amountOf(r))}</b>
              {r.kind === 'order' && (
                <div style={{ marginTop: 8 }} className="num">
                  {(r as Order).items.map((i) => (
                    <div key={i.id}>
                      {i.product.name} × {i.quantity}
                    </div>
                  ))}
                </div>
              )}
            </>
          }
          extra={
            <Button type="primary" size="large" onClick={onClose}>
              Xong
            </Button>
          }
        />
      ) : r.status === 'CANCELLED' ? (
        <Result status="warning" title="Đã huỷ" subTitle={r.cancelReason ?? undefined} />
      ) : r.paymentMethod === 'CASH' ? (
        <Result status="info" title="Khoản tiền mặt" />
      ) : (
        <div>
          {/* Receipt Header */}
          <div className="receipt-head">
            <div style={{ minWidth: 0 }}>
              <div className="sec-label" style={{ marginBottom: 4 }}>
                {r.payment?.fundName ?? (r.kind === 'order' ? 'Quỹ bán hàng' : 'Quỹ quyên góp')}
              </div>
              <Space size={6} wrap>
                <Typography.Text strong code className="num font-display" style={{ fontSize: 15 }}>
                  {r.code}
                </Typography.Text>
                <Button size="small" icon={<CopyOutlined />} onClick={() => copy(transferContent)}>
                  Sao chép
                </Button>
              </Space>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div className="sec-label" style={{ marginBottom: 2 }}>
                Số tiền
              </div>
              <div className="receipt-amount num font-display">{money(amountOf(r))}</div>
            </div>
          </div>

          {/* QR + Thông tin tài khoản */}
          <div className="qr-box">
            {r.payment?.qrUrl ? (
              <img src={fileUrl(r.payment.qrUrl)} alt={`QR ${r.payment.fundName}`} />
            ) : (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 10, textAlign: 'left' }}
                message={`Chưa cấu hình QR cho ${r.payment?.fundName ?? 'quỹ'}. Admin vào Cài đặt để thêm.`}
              />
            )}
            <div
              style={{
                textAlign: 'left',
                borderTop: r.payment?.qrUrl ? '1px solid var(--border-rule)' : undefined,
                paddingTop: r.payment?.qrUrl ? 10 : 0,
                fontSize: 13.5,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {r.payment?.bankName && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Ngân hàng</span>
                  <b>{r.payment.bankName}</b>
                </div>
              )}
              {r.payment?.accountNo && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Số tài khoản</span>
                  <Space size={4}>
                    <b className="num font-display">{r.payment.accountNo}</b>
                    <Button
                      size="small"
                      type="text"
                      icon={<CopyOutlined />}
                      onClick={() => copy(r.payment!.accountNo)}
                      aria-label="Sao chép số tài khoản"
                    />
                  </Space>
                </div>
              )}
              {r.payment?.accountName && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Chủ tài khoản</span>
                  <b>{r.payment.accountName}</b>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ color: 'var(--text-muted)' }}>Nội dung CK</span>
                <Space size={4}>
                  <b className="num font-display" style={{ color: 'var(--brand-dark)' }}>
                    {transferContent}
                  </b>
                  <Button
                    size="small"
                    type="text"
                    icon={<CopyOutlined />}
                    onClick={() => copy(transferContent)}
                    aria-label="Sao chép nội dung chuyển khoản"
                  />
                </Space>
              </div>
            </div>
          </div>

          {r.payment && !r.payment.qrHasAmount && r.payment.qrUrl && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message={
                <>
                  Nhắc khách nhập đúng <b className="num">{money(amountOf(r))}</b> và nội dung <b className="num">{transferContent}</b>
                </>
              }
            />
          )}

          {/* 3 bước đối soát */}
          <div className="receipt-steps" style={{ marginBottom: 14 }}>
            <div className="receipt-step done">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b className="font-display">1. Đã ghi nhận</b>
                <Tag color="green" style={{ marginInlineEnd: 0 }}>
                  Xong
                </Tag>
              </div>
              <div className="num" style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Tạo lúc {time(r.createdAt)} bởi {r.createdBy.fullName}
              </div>
            </div>

            <div className={`receipt-step${hasBill ? ' done' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b className="font-display">
                  2. Tải ảnh bill{' '}
                  {!needBill && (
                    <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 12 }}>
                      (không bắt buộc)
                    </Typography.Text>
                  )}
                </b>
                <Tag color={hasBill ? 'green' : 'gold'} style={{ marginInlineEnd: 0 }}>
                  {hasBill ? 'Đã có bill' : needBill ? 'Cần tải' : 'Tuỳ chọn'}
                </Tag>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={(e) => onPickBill(e.target.files?.[0])}
              />
              <Space style={{ marginTop: 8 }} align="center" wrap>
                {r.bill && <BillImage billId={r.bill.id} size={56} />}
                <Button
                  icon={<CameraOutlined />}
                  loading={uploading}
                  onClick={() => fileInput.current?.click()}
                  type={hasBill ? 'default' : 'primary'}
                >
                  {hasBill ? 'Chụp lại' : 'Chụp / chọn bill'}
                </Button>
                {r.bill && (
                  <span className="num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {time(r.bill.createdAt)} · {r.bill.uploadedBy.fullName}
                  </span>
                )}
              </Space>
            </div>

            <div className={`receipt-step${fundChecked ? ' done' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b className="font-display">3. Kiểm tra biến động số dư</b>
                <Tag color={fundChecked ? 'green' : 'cyan'} style={{ marginInlineEnd: 0 }}>
                  {fundChecked ? 'Đã khớp' : 'Chờ đối soát'}
                </Tag>
              </div>
              <Space direction="vertical" size={8} style={{ marginTop: 8, width: '100%' }}>
                {r.payment?.fundLink && (
                  <Button size="small" icon={<ExportOutlined />} href={r.payment.fundLink} target="_blank" rel="noopener noreferrer">
                    Mở {r.payment.fundName}
                  </Button>
                )}
                <Checkbox checked={fundChecked} onChange={(e) => setFundChecked(e.target.checked)}>
                  Đã thấy tiền vào quỹ <b className="num font-display">{money(amountOf(r))}</b>
                </Checkbox>
              </Space>
            </div>
          </div>

          <Button type="primary" className={ready ? 'cta-accent' : undefined} size="large" block loading={busy} disabled={!ready} onClick={confirm}>
            {ready ? 'Xác nhận đã thu' : `Còn thiếu: ${missing}`}
          </Button>
          <Popconfirm
            title={r.kind === 'order' ? 'Huỷ đơn này? Hàng sẽ hoàn về kho.' : 'Huỷ khoản quyên góp này?'}
            description={<Input placeholder="Lý do (không bắt buộc)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />}
            okText="Huỷ"
            cancelText="Không"
            okButtonProps={{ danger: true }}
            onConfirm={cancel}
          >
            <Button danger type="text" block disabled={busy} style={{ marginTop: 6 }}>
              Khách không chuyển – huỷ
            </Button>
          </Popconfirm>
        </div>
      )}
    </Modal>
  );
}
