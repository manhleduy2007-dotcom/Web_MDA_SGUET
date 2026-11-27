import { CheckCircleFilled, CopyOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Descriptions, Input, Modal, Popconfirm, Result, Space, Spin, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Order } from '../api/types';
import { money } from '../utils/format';

interface Props {
  orderId: number | null;
  onClose: () => void;
}

/** Hiển thị QR chuyển khoản, tự kiểm tra trạng thái mỗi 3 giây (khi bật webhook ngân hàng) */
export default function PaymentModal({ orderId, onClose }: Props) {
  const qc = useQueryClient();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const { data: order, isLoading } = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => get<Order>(`/orders/${orderId}`),
    enabled: !!orderId,
    refetchInterval: (q) => (q.state.data?.status === 'PENDING_PAYMENT' ? 3000 : false),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['stocks'] });
    qc.invalidateQueries({ queryKey: ['order', orderId] });
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await post(`/orders/${orderId}/confirm-payment`, {});
      message.success('Đã xác nhận nhận tiền');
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
      await post(`/orders/${orderId}/cancel`, { reason: cancelReason.trim() || 'Khách không chuyển khoản' });
      message.info('Đã huỷ đơn, hàng đã được hoàn về kho');
      refresh();
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => message.success('Đã sao chép'));
  };

  return (
    <Modal open={!!orderId} onCancel={onClose} footer={null} title={order ? `Đơn ${order.code}` : 'Thanh toán'} destroyOnHidden>
      {isLoading || !order ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Spin />
        </div>
      ) : order.status === 'PAID' ? (
        <Result
          icon={<CheckCircleFilled style={{ color: '#52c41a' }} />}
          title="Đã nhận tiền!"
          subTitle={`${order.buyerName} – ${money(order.totalAmount)}`}
          extra={
            <Button type="primary" size="large" onClick={onClose}>
              Xong
            </Button>
          }
        />
      ) : order.status === 'CANCELLED' ? (
        <Result status="warning" title="Đơn đã bị huỷ" subTitle={order.cancelReason} />
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          {order.payment?.qrUrl ? (
            <div className="qr-box">
              <img src={order.payment.qrUrl} alt="Mã QR chuyển khoản" />
            </div>
          ) : (
            <Alert type="warning" showIcon message="Chưa cấu hình tài khoản nhận tiền. Admin vào Cài đặt để thêm." />
          )}
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Số tiền">
              <Typography.Text strong style={{ fontSize: 18, color: '#b5203a' }}>
                {money(order.totalAmount)}
              </Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="Nội dung CK">
              <Space>
                <Typography.Text strong code>
                  {order.code}
                </Typography.Text>
                <Button size="small" icon={<CopyOutlined />} onClick={() => copy(order.code)} />
              </Space>
            </Descriptions.Item>
            {order.payment?.accountNo && (
              <Descriptions.Item label="Tài khoản">
                {order.payment.bankName} · {order.payment.accountNo}
                <br />
                {order.payment.accountName}
              </Descriptions.Item>
            )}
          </Descriptions>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            <Spin size="small" /> Đang chờ tiền về… Kiểm tra app ngân hàng / lịch sử giao dịch quỹ rồi bấm xác nhận.
          </Typography.Text>
          <Popconfirm
            title="Xác nhận đã nhận đủ tiền?"
            description="Chỉ bấm khi đã thấy giao dịch trong tài khoản."
            okText="Đã nhận"
            onConfirm={confirm}
          >
            <Button type="primary" size="large" block loading={busy}>
              Đã nhận tiền
            </Button>
          </Popconfirm>
          <Popconfirm
            title="Huỷ đơn này?"
            description={
              <Input
                placeholder="Lý do (không bắt buộc)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            }
            okText="Huỷ đơn"
            okButtonProps={{ danger: true }}
            onConfirm={cancel}
          >
            <Button danger block disabled={busy}>
              Huỷ đơn (khách không chuyển)
            </Button>
          </Popconfirm>
        </Space>
      )}
    </Modal>
  );
}
