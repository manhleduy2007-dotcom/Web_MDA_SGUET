import {
  CameraOutlined,
  CheckCircleFilled,
  CopyOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Modal, Result, Space, Spin, Typography } from 'antd';
import { useRef, useState, type ReactNode } from 'react';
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
 * Chuyển khoản: chụp bill của khách xong là tự xác nhận & giao hàng ("mua hẳn").
 * Lỡ bấm X / bấm ra ngoài khi chưa có bill → hỏi "Bỏ hẳn đơn" (xoá sạch, hàng về kho) hay "Tiếp tục đơn".
 * (Nhân sự không cầm quỹ nên không có bước kiểm tra biến động số dư – admin đối soát sau theo bill.)
 *
 * askOnClose=false (trang admin): đóng cửa sổ chỉ là đóng, không hỏi bỏ đơn.
 */
export default function PaymentModal({
  target,
  onClose,
  askOnClose = true,
}: {
  target: PaymentTarget;
  onClose: () => void;
  askOnClose?: boolean;
}) {
  const qc = useQueryClient();
  const { message, modal } = App.useApp();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  const base = target?.kind === 'donation' ? '/donations' : '/orders';
  const { data, isLoading, isError } = useQuery({
    queryKey: [target?.kind ?? 'order', target?.id],
    queryFn: async () => ({ ...(await get<Order | Donation>(`${base}/${target!.id}`)), kind: target!.kind }) as Record_,
    enabled: !!target,
    retry: 1,
    // Dự phòng khi mất kết nối real-time
    refetchInterval: (q) => (q.state.data && !isPaid(q.state.data) && q.state.data.status !== 'CANCELLED' ? 5000 : false),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: [target?.kind, target?.id] });
    qc.invalidateQueries({ queryKey: [target?.kind === 'donation' ? 'donations' : 'orders'] });
    qc.invalidateQueries({ queryKey: ['stocks'] });
    qc.invalidateQueries({ queryKey: ['shift'] });
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await post(`${base}/${target!.id}/${target!.kind === 'donation' ? 'confirm' : 'confirm-payment'}`, { fundChecked: true });
      refresh();
      return true;
    } catch (e) {
      message.error(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Chụp bill xong → tự xác nhận luôn (không cần bấm thêm nút) */
  const onPickBill = async (file: File | undefined) => {
    if (!file || !target) return;
    setUploading(true);
    try {
      await uploadImage(`${base}/${target.id}/bill`, file);
    } catch (e) {
      message.error(e instanceof Error && !('isAxiosError' in e) ? e.message : errorMessage(e));
      return;
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
    refresh();
    await confirm();
  };

  /** Bỏ hẳn: đơn chưa có bill bị xoá sạch khỏi hệ thống, hàng về kho */
  const discard = async () => {
    try {
      await post(`${base}/${target!.id}/cancel`, { reason: 'Bỏ đơn – khách không chuyển khoản' });
      message.info(target!.kind === 'order' ? 'Đã bỏ đơn, hàng đã về kho' : 'Đã bỏ khoản quyên góp');
      // Đơn đã bị xoá → bỏ khỏi cache, đừng tải lại (sẽ 404)
      qc.removeQueries({ queryKey: [target!.kind, target!.id] });
      onClose();
      qc.invalidateQueries({ queryKey: [target!.kind === 'donation' ? 'donations' : 'orders'] });
      qc.invalidateQueries({ queryKey: ['stocks'] });
      qc.invalidateQueries({ queryKey: ['shift'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => message.success('Đã sao chép'));

  const r = data;
  const hasBill = !!r?.bill;
  const needBill = r?.requireBill !== false;
  const ready = hasBill || !needBill;
  const waiting = !!r && r.paymentMethod === 'TRANSFER' && !isPaid(r) && r.status !== 'CANCELLED';

  /** Bấm X / bấm ra ngoài / Esc */
  const requestClose = () => {
    if (!askOnClose || !waiting || hasBill || busy || uploading) return onClose();
    modal.confirm({
      title: r!.kind === 'order' ? 'Bỏ đơn này?' : 'Bỏ khoản quyên góp này?',
      content:
        r!.kind === 'order'
          ? 'Khách chưa chuyển khoản (chưa có bill). Bỏ hẳn thì đơn bị xoá khỏi hệ thống, hàng trả về bàn.'
          : 'Chưa có bill chuyển khoản. Bỏ hẳn thì khoản này bị xoá khỏi hệ thống.',
      okText: 'Bỏ hẳn đơn',
      okButtonProps: { danger: true },
      cancelText: 'Tiếp tục đơn',
      onOk: discard,
    });
  };

  return (
    <Modal
      open={!!target}
      onCancel={requestClose}
      footer={null}
      title={r ? `${r.kind === 'order' ? 'Đơn' : 'Quyên góp'} ${r.code} · ${nameOf(r)}` : 'Thanh toán'}
      destroyOnHidden
      width={460}
      styles={{ body: { paddingTop: 8 } }}
    >
      {isError && !r ? (
        <Result status="warning" title="Không còn đơn này" subTitle="Đơn đã bị bỏ (khách không chuyển khoản) hoặc không tải được." />
      ) : isLoading || !r ? (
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
          <Step done title="1. Khách quét mã & chuyển khoản">
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Tạo lúc {time(r.createdAt)} bởi {r.createdBy.fullName}
            </Typography.Text>
          </Step>
          <Step
            done={hasBill}
            title={
              <>
                2. Chụp bill – chụp xong là xong đơn {!needBill && <Typography.Text type="secondary">(không bắt buộc)</Typography.Text>}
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
              <Button
                icon={<CameraOutlined />}
                loading={uploading || busy}
                onClick={() => fileInput.current?.click()}
                type="primary"
                size="large"
                ghost={hasBill}
              >
                {hasBill ? 'Chụp lại' : 'Chụp bill'}
              </Button>
              {r.bill && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {time(r.bill.createdAt)} · {r.bill.uploadedBy.fullName}
                </Typography.Text>
              )}
            </Space>
          </Step>

          {/* Có bill mà chưa xác nhận được (lỗi mạng) / quỹ không bắt buộc bill → nút xác nhận tay */}
          {ready && (
            <Button type="primary" size="large" block loading={busy} onClick={confirm}>
              {r.kind === 'order' ? 'Xác nhận & giao hàng' : 'Xác nhận đã nhận tiền'}
            </Button>
          )}
        </Space>
      )}
    </Modal>
  );
}
