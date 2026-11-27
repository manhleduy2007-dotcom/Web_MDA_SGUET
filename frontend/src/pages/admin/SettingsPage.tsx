import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Form, Input, Row, Select, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage, get, put } from '../../api/client';
import type { PaymentSettings } from '../../api/types';

/** Một số ngân hàng phổ biến (mã BIN Napas) */
const BANKS = [
  { bin: '970422', name: 'MB Bank' },
  { bin: '970436', name: 'Vietcombank' },
  { bin: '970415', name: 'VietinBank' },
  { bin: '970418', name: 'BIDV' },
  { bin: '970405', name: 'Agribank' },
  { bin: '970407', name: 'Techcombank' },
  { bin: '970423', name: 'TPBank' },
  { bin: '970432', name: 'VPBank' },
  { bin: '970416', name: 'ACB' },
  { bin: '970403', name: 'Sacombank' },
  { bin: '970441', name: 'VIB' },
  { bin: '970443', name: 'SHB' },
  { bin: '970448', name: 'OCB' },
  { bin: '970426', name: 'MSB' },
];

export default function SettingsPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm<PaymentSettings>();
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ['settings', 'payment'], queryFn: () => get<PaymentSettings>('/settings/payment') });
  const values = Form.useWatch([], form);

  useEffect(() => {
    if (data) form.setFieldsValue(data);
  }, [data, form]);

  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await put('/settings/payment', { ...v, accountName: v.accountName?.toUpperCase() });
      message.success('Đã lưu');
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const preview =
    values?.bankBin && values?.accountNo
      ? `https://img.vietqr.io/image/${values.bankBin}-${encodeURIComponent(values.accountNo)}-compact2.png?amount=10000&addInfo=MDATEST01&accountName=${encodeURIComponent(values.accountName ?? '')}`
      : null;

  return (
    <>
      <Typography.Title level={4} className="page-title">
        Cài đặt
      </Typography.Title>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title="Tài khoản nhận chuyển khoản (QR)">
            <Form form={form} layout="vertical" onFinish={save}>
              <Form.Item name="bankBin" label="Ngân hàng" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  onChange={(bin) => form.setFieldValue('bankName', BANKS.find((b) => b.bin === bin)?.name ?? '')}
                  options={BANKS.map((b) => ({ value: b.bin, label: `${b.name} (${b.bin})` }))}
                />
              </Form.Item>
              <Form.Item name="bankName" hidden>
                <Input />
              </Form.Item>
              <Form.Item name="accountNo" label="Số tài khoản" rules={[{ required: true, pattern: /^[0-9A-Za-z]{4,30}$/ }]}>
                <Input />
              </Form.Item>
              <Form.Item name="accountName" label="Tên chủ tài khoản (không dấu)">
                <Input style={{ textTransform: 'uppercase' }} />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={busy}>
                Lưu
              </Button>
            </Form>
          </Card>
          <Alert
            style={{ marginTop: 16 }}
            type="info"
            showIcon
            message="Tự động xác nhận tiền về (tuỳ chọn)"
            description={
              <>
                Kết nối tài khoản với <b>SePay</b> (sepay.vn), tạo webhook trỏ về <code>{'{API}'}/api/payments/sepay/webhook</code> với xác thực API
                Key = biến <code>SEPAY_WEBHOOK_KEY</code> trên server. Khi tiền về đúng nội dung mã đơn, đơn sẽ tự chuyển “Đã thanh toán”. Nếu
                không cấu hình, nhân sự bấm “Đã nhận tiền” sau khi kiểm tra.
              </>
            }
          />
        </Col>
        <Col xs={24} lg={10}>
          <Card title="Xem trước QR (10.000đ)">
            {preview ? (
              <div className="qr-box">
                <img src={preview} alt="QR xem trước" />
              </div>
            ) : (
              <Typography.Text type="secondary">Nhập ngân hàng và số tài khoản để xem trước</Typography.Text>
            )}
          </Card>
        </Col>
      </Row>
    </>
  );
}
