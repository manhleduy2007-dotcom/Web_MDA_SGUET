import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Form, Input, Radio, Row, Select, Switch } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage, get, put } from '../../api/client';
import type { AppSettings, FundSettings, FundType, QrMode } from '../../api/types';
import { fileUrl, uploadImage } from '../../utils/files';

/** Một số ngân hàng phổ biến (mã BIN Napas). BVBank dùng cho STK gắn với ví MoMo. */
const BANKS = [
  { bin: '970454', name: 'BVBank (Bản Việt) – STK ví MoMo' },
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

function FundCard({ fund, value }: { fund: FundType; value: FundSettings }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm<FundSettings>();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mode: QrMode = Form.useWatch('mode', form) ?? value.mode;
  const bankBin = Form.useWatch('bankBin', form);
  const accountNo = Form.useWatch('accountNo', form);
  const accountName = Form.useWatch('accountName', form);

  useEffect(() => form.setFieldsValue(value), [value, form]);

  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await put(`/settings/funds/${fund}`, v);
      message.success('Đã lưu');
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      await uploadImage(`/settings/funds/${fund}/qr-image`, file);
      message.success('Đã tải ảnh QR');
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const preview =
    mode === 'VIETQR' && bankBin && accountNo
      ? `https://img.vietqr.io/image/${bankBin}-${encodeURIComponent(accountNo)}-compact2.png?amount=10000&addInfo=MDATEST01&accountName=${encodeURIComponent(accountName ?? '')}`
      : mode === 'STATIC_QR'
        ? fileUrl(value.qrImageUrl)
        : undefined;

  return (
    <Card title={value.displayName} style={{ height: '100%' }}>
      <Row gutter={16}>
        <Col xs={24} md={14}>
          <Form form={form} layout="vertical" initialValues={value}>
            <Form.Item name="displayName" label="Tên hiển thị">
              <Input maxLength={80} />
            </Form.Item>
            <Form.Item name="mode" label="Cách hiện QR">
              <Radio.Group
                optionType="button"
                buttonStyle="solid"
                options={[
                  { value: 'VIETQR', label: 'VietQR (có số tiền)' },
                  { value: 'STATIC_QR', label: 'Ảnh QR tĩnh' },
                  { value: 'NONE', label: 'Chưa dùng' },
                ]}
              />
            </Form.Item>
            {mode === 'VIETQR' && (
              <>
                <Form.Item name="bankBin" label="Ngân hàng" rules={[{ required: true, message: 'Chọn ngân hàng' }]}>
                  <Select
                    showSearch
                    optionFilterProp="label"
                    onChange={(bin) => form.setFieldValue('bankName', BANKS.find((b) => b.bin === bin)?.name.split(' – ')[0] ?? '')}
                    options={BANKS.map((b) => ({ value: b.bin, label: `${b.name} (${b.bin})` }))}
                  />
                </Form.Item>
                <Form.Item name="bankName" hidden>
                  <Input />
                </Form.Item>
                <Form.Item
                  name="accountNo"
                  label="Số tài khoản"
                  rules={[{ required: true, pattern: /^[0-9A-Za-z]{4,30}$/, message: 'Số tài khoản không hợp lệ' }]}
                >
                  <Input className="num" />
                </Form.Item>
                <Form.Item name="accountName" label="Tên chủ tài khoản (không dấu)">
                  <Input style={{ textTransform: 'uppercase' }} />
                </Form.Item>
              </>
            )}
            {mode === 'STATIC_QR' && (
              <Form.Item label="Ảnh QR (VD: “QR góp quỹ” trong MoMo)">
                <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => upload(e.target.files?.[0])} />
                <Button loading={uploading} onClick={() => fileRef.current?.click()}>
                  {value.qrImageUrl ? 'Đổi ảnh QR' : 'Tải ảnh QR lên'}
                </Button>
              </Form.Item>
            )}
            <Form.Item
              name="fundLink"
              label="Link xem quỹ (để nhân sự mở kiểm tra số dư)"
              rules={[{ type: 'url', message: 'Link phải bắt đầu bằng https://' }]}
            >
              <Input placeholder="https://…" />
            </Form.Item>
            <Button type="primary" onClick={save} loading={busy}>
              Lưu cấu hình quỹ
            </Button>
          </Form>
        </Col>
        <Col xs={24} md={10}>
          <div className="sec-label">Xem trước QR</div>
          {preview ? (
            <div className="qr-box" style={{ marginTop: 8, marginBottom: 0 }}>
              <img src={preview} alt="QR xem trước" style={{ marginBottom: 0 }} />
            </div>
          ) : (
            <div
              style={{
                marginTop: 8,
                padding: 24,
                border: '1px dashed var(--border-control)',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--surface-subtle)',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 13,
              }}
            >
              Chưa có QR
            </div>
          )}
        </Col>
      </Row>
    </Card>
  );
}

export default function SettingsPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['settings'], queryFn: () => get<AppSettings>('/settings') });

  const toggleBill = async (v: boolean) => {
    try {
      await put('/settings/general', { requireBillForTransfer: v });
      qc.invalidateQueries({ queryKey: ['settings'] });
      message.success('Đã lưu');
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Cài đặt hệ thống</h1>
      </div>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Hai quỹ MoMo do lead tài chính quản lý"
        description={
          <>
            <b>Ảnh QR tĩnh</b>: tải ảnh “QR góp quỹ” trong MoMo lên – khách quét rồi tự nhập số tiền và mã đơn (web hiển thị sẵn để đọc cho khách).
            <br />
            <b>VietQR</b>: QR có sẵn số tiền + nội dung, khách chỉ cần quét. Cần số tài khoản ngân hàng nhận tiền (ví MoMo có STK tương ứng tại BVBank,
            xem trong mục “QR nhận tiền” của MoMo). Nên chuyển thử 1.000đ để kiểm tra trước khi dùng.
          </>
        }
      />
      <Row gutter={[16, 16]}>
        {data &&
          (['SALES', 'DONATION'] as FundType[]).map((f) => (
            <Col xs={24} xl={12} key={f}>
              <FundCard fund={f} value={data.funds[f]} />
            </Col>
          ))}
        <Col xs={24}>
          <Card title="Quy trình xác nhận chuyển khoản">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <Switch checked={data?.general.requireBillForTransfer ?? true} onChange={toggleBill} />
              <span style={{ fontWeight: 600 }}>Bắt buộc chụp ảnh bill trước khi xác nhận đơn chuyển khoản</span>
            </label>
            <div style={{ marginTop: 8, color: 'var(--text-muted)', fontSize: 13 }}>
              Luôn bắt buộc tích “Đã thấy tiền vào quỹ”. Tắt mục này nếu quầy quá đông và cần xác nhận nhanh hơn.
            </div>
          </Card>
        </Col>
      </Row>
    </>
  );
}
