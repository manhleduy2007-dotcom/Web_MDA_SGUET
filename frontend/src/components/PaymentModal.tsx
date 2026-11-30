import {
  CameraOutlined,
  CheckCircleFilled,
  CopyOutlined,
  ExportOutlined,
  LockOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Input, Modal, Popconfirm, Result, Space, Spin, Typography } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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

function Step({ done, title, children }: { done: boolean; title: ReactNode; children?: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 10,
        alignItems: 'flex-start',
        padding: '10px 12px',
        borderRadius: 10,
        background: done ? '#f6ffed' : '#fff',
        border: `1px ${done ? 'solid #b7eb8f' : 'dashed #d9d9d9'}`,
      }}
    >
      <CheckCircleFilled style={{ fontSize: 20, marginTop: 2, color: done ? '#52c41a' : '#d9d9d9' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 500 }}>{title}</div>
        {children}
      </div>
    </div>
  );
}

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
              {nameOf(r)} · <b>{money(amountOf(r))}</b>
              {r.kind === 'order' && (
                <div style={{ marginTop: 8 }}>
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
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          {/* QR */}
          {r.payment?.qrUrl ? (
            <div className="qr-box">
              <img src={fileUrl(r.payment.qrUrl)} alt={`QR ${r.payment.fundName}`} />
            </div>
          ) : (
            <Alert type="warning" showIcon message={`Chưa cấu hình QR cho ${r.payment?.fundName ?? 'quỹ'}. Admin vào Cài đặt để thêm.`} />
          )}
          <div style={{ textAlign: 'center' }}>
            <Typography.Text type="secondary">{r.payment?.fundName}</Typography.Text>
            <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--brand)', lineHeight: 1.2 }}>{money(amountOf(r))}</div>
            <Space size={4}>
              <Typography.Text type="secondary">Nội dung CK:</Typography.Text>
              <Typography.Text strong code style={{ fontSize: 15 }}>
                {r.code}
              </Typography.Text>
              <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(r.code)} aria-label="Sao chép mã" />
            </Space>
          </div>
          {r.payment && !r.payment.qrHasAmount && r.payment.qrUrl && (
            <Alert
              type="info"
              showIcon
              message={
                <>
                  Nhắc khách nhập đúng <b>{money(amountOf(r))}</b> và nội dung <b>{r.code}</b>
                </>
              }
            />
          )}

          {/* Checklist */}
          <Step done title="1. Đã ghi vào hệ thống">
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Tạo lúc {time(r.createdAt)} bởi {r.createdBy.fullName}
            </Typography.Text>
          </Step>
          <Step
            done={hasBill}
            title={
              <>
                2. Ảnh bill chuyển khoản {!needBill && <Typography.Text type="secondary">(không bắt buộc)</Typography.Text>}
              </>
            }
          >
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: "none" }}
              onChange={(e) => onPickBill(e.target.files?.[0])}
            />
            <Space style={{ marginTop: 6 }} align="center">
              {r.bill && <BillImage billId={r.bill.id} size={56} />}
              <Button icon={<CameraOutlined />} loading={uploading} onClick={() => fileInput.current?.click()} type={hasBill ? 'default' : 'primary'} ghost={!hasBill}>
                {hasBill ? 'Chụp lại' : 'Chụp bill'}
              </Button>
              {r.bill && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {time(r.bill.createdAt)} · {r.bill.uploadedBy.fullName}
                </Typography.Text>
              )}
            </Space>
          </Step>
          <Step done={fundChecked} title="3. Thấy tiền vào quỹ">
            <Space direction="vertical" size={6} style={{ marginTop: 6 }}>
              {r.payment?.fundLink && (
                <Button size="small" icon={<ExportOutlined />} href={r.payment.fundLink} target="_blank" rel="noopener noreferrer">
                  Mở {r.payment.fundName}
                </Button>
              )}
              <Checkbox checked={fundChecked} onChange={(e) => setFundChecked(e.target.checked)}>
                Đã thấy biến động số dư <b>{money(amountOf(r))}</b>
              </Checkbox>
            </Space>
          </Step>

          <Button type="primary" size="large" block loading={busy} disabled={!ready} icon={ready ? undefined : <LockOutlined />} onClick={confirm}>
            {ready ? (r.kind === 'order' ? 'Xác nhận & giao hàng' : 'Xác nhận đã nhận tiền') : `Còn thiếu: ${missing}`}
          </Button>
          <Popconfirm
            title={r.kind === 'order' ? 'Huỷ đơn này? Hàng sẽ hoàn về kho.' : 'Huỷ khoản quyên góp này?'}
            description={<Input placeholder="Lý do (không bắt buộc)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />}
            okText="Huỷ"
            cancelText="Không"
            okButtonProps={{ danger: true }}
            onConfirm={cancel}
          >
            <Button danger type="text" block disabled={busy}>
              Khách không chuyển – huỷ
            </Button>
          </Popconfirm>
        </Space>
      )}
    </Modal>
  );
}
