import { BankOutlined, CameraOutlined, CheckCircleFilled, CopyOutlined, GiftOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Input, InputNumber, Modal, Result, Space, Spin, Switch, Typography } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { errorMessage, get, patch, post } from '../api/client';
import type { Donation, Order, PaymentInfo } from '../api/types';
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
 * Chuyển khoản: bật tự xác nhận qua ngân hàng (GPM Pay) thì tiền về là xong đơn; khách đã chuyển mà tiền chưa về kịp
 * thì chụp bill để giao hàng (tiền về sau tự khớp vào đơn, không tính 2 lần).
 * Không bật ngân hàng: chụp bill của khách xong là tự xác nhận & giao hàng ("mua hẳn").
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
  /** Khách chuyển DƯ để quyên góp thêm → QR gốc không cài số tiền, ghi số tiền thực chuyển */
  const [extraMode, setExtraMode] = useState(false);
  const [paidAmount, setPaidAmount] = useState<number | null>(null);

  const base = target?.kind === 'donation' ? '/donations' : '/orders';
  const { data, isLoading, isError } = useQuery({
    queryKey: [target?.kind ?? 'order', target?.id],
    queryFn: async () => ({ ...(await get<Order | Donation>(`${base}/${target!.id}`)), kind: target!.kind }) as Record_,
    enabled: !!target,
    retry: 1,
    // Dự phòng khi mất kết nối real-time; chờ tiền về ngân hàng thì hỏi dày hơn để báo nhanh
    refetchInterval: (q) =>
      q.state.data && !isPaid(q.state.data) && q.state.data.status !== 'CANCELLED' ? ((q.state.data as Order).bankAuto ? 3000 : 5000) : false,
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
      await post(`${base}/${target!.id}/${target!.kind === 'donation' ? 'confirm' : 'confirm-payment'}`, {
        fundChecked: true,
        ...(extraMode && paidAmount ? { paidAmount } : {}),
      });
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
    // Chuyển dư: còn phải ghi số tiền khách chuyển rồi mới xác nhận
    // (chế độ ngân hàng: xác nhận luôn – số tiền thực chuyển tự ghi khi tiền về)
    if (!extraMode || bankMode) await confirm();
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
  const order = r?.kind === 'order' ? (r as Order) : null;
  const openQ = useQuery({
    queryKey: ['order-open-qr', target?.id],
    queryFn: () => get<PaymentInfo>(`/orders/${target!.id}/open-qr`),
    enabled: !!order && extraMode && order.status === 'PENDING_PAYMENT',
    staleTime: Infinity,
  });
  const pay = extraMode && order ? openQ.data : r?.payment;
  /** Tự xác nhận qua ngân hàng (GPM Pay): không chụp bill, chờ tiền THẬT về tài khoản */
  const bankMode = !!order?.bankAuto;
  const waitedSec = useElapsed(order?.createdAt, bankMode && order?.status === 'PENDING_PAYMENT');
  const total = r ? amountOf(r) ?? 0 : 0;
  const extra = extraMode && paidAmount ? paidAmount - total : 0;
  const hasBill = !!r?.bill;
  const needBill = r?.requireBill !== false;
  // Có bill mà chưa xác nhận được (mất mạng giữa chừng) → hiện nút xác nhận tay
  const ready = bankMode ? hasBill : (hasBill || !needBill) && (!extraMode || (paidAmount ?? 0) >= total);
  const waiting = !!r && r.paymentMethod === 'TRANSFER' && !isPaid(r) && r.status !== 'CANCELLED';

  /** Bấm X / bấm ra ngoài / Esc */
  const requestClose = () => {
    if (!askOnClose || !waiting || hasBill || busy || uploading) return onClose();
    modal.confirm({
      title: r!.kind === 'order' ? 'Bỏ đơn này?' : 'Bỏ khoản quyên góp này?',
      content:
        r!.kind === 'order'
          ? bankMode
            ? 'Chưa thấy tiền về tài khoản. Nếu khách ĐÃ chuyển thì chọn "Tiếp tục đơn" và chờ thêm. Bỏ hẳn thì đơn bị xoá, hàng trả về bàn.'
            : 'Khách chưa chuyển khoản (chưa có bill). Bỏ hẳn thì đơn bị xoá khỏi hệ thống, hàng trả về bàn.'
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
              {order?.bankAmount != null && (
                <div className="bank-ok">
                  <BankOutlined /> Số tiền <b>{money(order.bankAmount)}</b> đã về tài khoản ngân hàng CLB
                  {order.bankAt && <> lúc {time(order.bankAt)}</>}
                  {order.paymentRef && <div className="bank-ok-sub">Mã giao dịch ngân hàng: {order.paymentRef}</div>}
                </div>
              )}
              {order?.paidAmount != null && order.paidAmount > order.totalAmount && <ExtraNote order={order} />}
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
            <Space direction="vertical" style={{ width: '100%' }} size={14}>
              {order && <BuyerNameBox order={order} onSaved={refresh} />}
              <Button type="primary" size="large" onClick={onClose}>
                Xong
              </Button>
            </Space>
          }
        />
      ) : r.status === 'CANCELLED' ? (
        <Result status="warning" title="Đã huỷ" subTitle={r.cancelReason ?? undefined} />
      ) : r.paymentMethod === 'CASH' ? (
        <Result status="info" title="Khoản tiền mặt" />
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          {/* QR */}
          {extraMode && openQ.isLoading ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <Spin />
            </div>
          ) : pay?.qrUrl ? (
            <div className="qr-box">
              <img src={fileUrl(pay.qrUrl)} alt={`QR ${pay.fundName}`} />
            </div>
          ) : (
            <Alert type="warning" showIcon message={`Chưa cấu hình QR cho ${pay?.fundName ?? 'quỹ'}. Admin vào Cài đặt để thêm.`} />
          )}
          <div style={{ textAlign: 'center' }}>
            <Typography.Text type="secondary">{pay?.fundName}</Typography.Text>
            <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--brand)', lineHeight: 1.2 }}>
              {extraMode ? `Đơn ${money(total)}` : money(total)}
            </div>
            <Space size={4}>
              <Typography.Text type="secondary">Nội dung CK:</Typography.Text>
              <Typography.Text strong code style={{ fontSize: 15 }}>
                {r.code}
              </Typography.Text>
              <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(r.code)} aria-label="Sao chép mã" />
            </Space>
          </div>
          {order && (
            <label className={`extra-switch${extraMode ? ' on' : ''}`}>
              <Switch
                checked={extraMode}
                onChange={(v) => {
                  setExtraMode(v);
                  setPaidAmount(null);
                }}
              />
              <span>
                <GiftOutlined /> Khách chuyển dư để <b>quyên góp thêm</b>
              </span>
            </label>
          )}
          {extraMode && (
            <Alert
              type="warning"
              showIcon
              message={
                <>
                  QR không cài sẵn số tiền – khách tự nhập, <b>ít nhất {money(total)}</b>, nội dung <b>{r.code}</b>.
                  {bankMode ? ' Tiền về là web tự ghi phần dư quyên góp.' : ' Chụp bill xong ghi số tiền khách chuyển.'}
                </>
              }
            />
          )}
          {!extraMode && r.payment && !r.payment.qrHasAmount && r.payment.qrUrl && (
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
          {bankMode && (
            <Step done={false} title="2. Chờ tiền về tài khoản CLB">
              <div className="bank-wait">
                <Spin size="small" /> <span>Tiền về là tự chuyển “Đã nhận” – không cần chụp bill</span>
              </div>
              {waitedSec >= 60 && (
                <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 6 }}>
                  Đã {Math.floor(waitedSec / 60)} phút chưa thấy tiền: hỏi khách đã chuyển chưa, nội dung có ghi đúng <b>{r.code}</b> không. Khách đã chuyển
                  mà ghi sai nội dung → báo admin “khớp tay” ở mục Tiền về tài khoản.
                </Typography.Text>
              )}
            </Step>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(e) => onPickBill(e.target.files?.[0])}
          />
          {bankMode ? (
            /* Dự phòng: khách đã chuyển nhưng tiền chưa về (nghẽn mạng ngân hàng), khách vội → chụp bill để giao hàng.
               Tiền về sau sẽ tự khớp vào đơn này, không tính 2 lần. */
            <div className="bank-fallback">
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                Khách đã chuyển nhưng tiền chưa về, khách đang vội?
              </Typography.Text>
              <Button icon={<CameraOutlined />} loading={uploading || busy} onClick={() => fileInput.current?.click()} block size="large">
                Chụp bill để giao hàng
              </Button>
            </div>
          ) : (
          <Step
            done={hasBill}
            title={
              <>
                2. Chụp bill – chụp xong là xong đơn {!needBill && <Typography.Text type="secondary">(không bắt buộc)</Typography.Text>}
              </>
            }
          >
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
          )}

          {extraMode && !bankMode && (
            <Step done={(paidAmount ?? 0) >= total} title="3. Số tiền khách chuyển (xem trên bill)">
              <InputNumber
                size="large"
                style={{ width: '100%', marginTop: 6 }}
                min={0}
                step={1000}
                value={paidAmount}
                onChange={(v) => setPaidAmount(v ?? null)}
                formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '')}
                parser={(v) => Number((v ?? '').replace(/\D/g, '')) as unknown as 0}
                addonAfter="đ"
                placeholder={`vd. ${money(Math.ceil((total + 1) / 50_000) * 50_000)}`}
              />
              {paidAmount != null && paidAmount < total && (
                <Typography.Text type="danger" style={{ fontSize: 12 }}>
                  Ít hơn tiền đơn {money(total)} – kiểm tra lại bill
                </Typography.Text>
              )}
              {extra > 0 && (
                <div className="extra-note" style={{ marginTop: 8 }}>
                  Mua {money(total)}, chuyển {money(paidAmount!)} – quyên góp thêm <b>{money(extra)}</b>
                </div>
              )}
            </Step>
          )}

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

/** Ghi chú đỏ: khách chuyển dư – phần dư đang ở quỹ bán hàng, lead tài chính chuyển sang quỹ quyên góp */
export function ExtraNote({ order, compact }: { order: Pick<Order, 'totalAmount' | 'paidAmount'>; compact?: boolean }) {
  if (order.paidAmount == null || order.paidAmount <= order.totalAmount) return null;
  const extra = order.paidAmount - order.totalAmount;
  return (
    <div className={`extra-note${compact ? ' compact' : ''}`}>
      <GiftOutlined /> Mua {money(order.totalAmount)}, chuyển {money(order.paidAmount)} – <b>dư {money(extra)} quyên góp</b>
      {!compact && <div className="extra-note-sub">Tiền đang ở quỹ bán hàng → chuyển sang quỹ quyên góp</div>}
    </div>
  );
}

/** Sau khi nhận tiền: hỏi tên người mua – không bắt buộc */
function BuyerNameBox({ order, onSaved }: { order: Order; onSaved: () => void }) {
  const { message } = App.useApp();
  const initial = order.buyerName === 'Khách lẻ' ? '' : order.buyerName;
  const [name, setName] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await patch(`/orders/${order.id}/buyer`, { buyerName: name });
      message.success(name.trim() ? 'Đã lưu tên người mua' : 'Đã để trống tên');
      onSaved();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="buyer-hl" style={{ textAlign: 'left' }}>
      <div className="buyer-hl-label">
        Tên người mua <span>(không bắt buộc)</span>
      </div>
      <Space.Compact style={{ width: '100%' }}>
        <Input
          size="large"
          placeholder="Khách muốn để lại tên thì điền"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onPressEnter={save}
        />
        <Button size="large" loading={saving} disabled={name.trim() === initial.trim()} onClick={save}>
          Lưu
        </Button>
      </Space.Compact>
    </div>
  );
}

/** Số giây kể từ lúc tạo đơn (đếm khi đang chờ tiền về) */
function useElapsed(since: string | undefined, on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [on]);
  return since ? Math.max(0, Math.round((now - Date.parse(since)) / 1000)) : 0;
}
