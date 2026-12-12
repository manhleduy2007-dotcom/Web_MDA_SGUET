import { UploadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Form, Input, Radio, Row, Select, Space, Switch, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage, get, put } from '../../api/client';
import { decodeQrFromFile } from '../../utils/qrDecode';
import type { AppSettings, FundSettings, FundType, PaymentInfo, QrMode } from '../../api/types';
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
  // QR mẫu đơn 10.000đ do máy chủ tạo – xem đúng QR khách sẽ quét
  const previewQ = useQuery({
    queryKey: ['settings', 'preview', fund, value.qrPayload, value.mode],
    queryFn: () => get<PaymentInfo>(`/settings/funds/${fund}/preview`),
    enabled: value.mode === 'MOMO_FUND',
  });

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
      if (mode === 'MOMO_FUND') {
        // Đọc mã QR ngay trên máy: lấy nội dung để mỗi đơn tự tạo QR có số tiền
        const payload = await decodeQrFromFile(file);
        if (!payload || !payload.startsWith('000201')) {
          message.error('Không đọc được mã QR trong ảnh – hãy dùng ảnh chụp màn hình "QR góp quỹ" rõ nét');
          return;
        }
        form.setFieldValue('qrPayload', payload);
      }
      // Lưu luôn chế độ đang chọn (+ mã QR đọc được) trước khi tải ảnh:
      // tải ảnh xong form được nạp lại từ máy chủ, chưa lưu thì lựa chọn sẽ mất
      await put(`/settings/funds/${fund}`, { ...form.getFieldsValue(), mode });
      await uploadImage(`/settings/funds/${fund}/qr-image`, file);
      message.success(mode === 'MOMO_FUND' ? 'Đã đọc mã QR – mỗi đơn sẽ tự có QR kèm số tiền' : 'Đã tải ảnh QR');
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
      : mode === 'MOMO_FUND' && value.mode === 'MOMO_FUND' && previewQ.data?.qrUrl
        ? fileUrl(previewQ.data.qrUrl)
        : mode === 'STATIC_QR' || mode === 'MOMO_FUND'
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
                  { value: 'MOMO_FUND', label: 'QR quỹ MoMo (có số tiền)' },
                  { value: 'VIETQR', label: 'VietQR ngân hàng' },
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
                <Form.Item name="accountNo" label="Số tài khoản" rules={[{ required: true, pattern: /^[0-9A-Za-z]{4,30}$/, message: 'Số tài khoản không hợp lệ' }]}>
                  <Input />
                </Form.Item>
                <Form.Item name="accountName" label="Tên chủ tài khoản (không dấu)">
                  <Input style={{ textTransform: 'uppercase' }} />
                </Form.Item>
              </>
            )}
            {mode === 'MOMO_FUND' && (
              <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>
                Tải ảnh chụp màn hình <b>“QR góp quỹ”</b> của quỹ trong MoMo. Web đọc mã đó và tạo cho mỗi đơn một QR riêng
                có sẵn <b>số tiền</b> và <b>mã đơn</b> – khách quét là chuyển, không phải gõ.
                {value.mode === 'MOMO_FUND' && value.accountNo && (
                  <>
                    {' '}
                    Đang dùng: <b>{value.accountNo}</b>.
                  </>
                )}
              </Typography.Paragraph>
            )}
            <Form.Item name="qrPayload" hidden>
              <Input />
            </Form.Item>
            {(mode === 'STATIC_QR' || mode === 'MOMO_FUND') && (
              <Form.Item label="Ảnh QR (VD: “QR góp quỹ” trong MoMo)">
                <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => upload(e.target.files?.[0])} />
                <Button icon={<UploadOutlined />} loading={uploading} onClick={() => fileRef.current?.click()}>
                  {value.qrImageUrl ? 'Đổi ảnh QR' : 'Tải ảnh QR lên'}
                </Button>
              </Form.Item>
            )}
            <Form.Item name="fundLink" label="Link xem quỹ (không bắt buộc)" rules={[{ type: 'url', message: 'Link phải bắt đầu bằng https://' }]}>
              <Input placeholder="https://…" />
            </Form.Item>
            <Button type="primary" onClick={save} loading={busy}>
              Lưu
            </Button>
          </Form>
        </Col>
        <Col xs={24} md={10}>
          <Typography.Text type="secondary">{mode === 'MOMO_FUND' && value.mode === 'MOMO_FUND' ? 'Xem trước – đơn thử 10.000đ' : 'Xem trước'}</Typography.Text>
          {preview ? (
            <div className="qr-box" style={{ marginTop: 8 }}>
              <img src={preview} alt="QR xem trước" />
            </div>
          ) : (
            <div style={{ marginTop: 8, padding: 24, border: '1px dashed #ddd', borderRadius: 12, textAlign: 'center', color: 'var(--text-muted)' }}>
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

  const saveGeneral = async (patch: { requireBillForTransfer?: boolean; bankAutoConfirm?: boolean }) => {
    try {
      await put('/settings/general', {
        requireBillForTransfer: data?.general.requireBillForTransfer ?? true,
        bankAutoConfirm: data?.general.bankAutoConfirm ?? false,
        ...patch,
      });
      qc.invalidateQueries({ queryKey: ['settings'] });
      message.success('Đã lưu');
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <Typography.Title level={4} className="page-title">
        Cài đặt
      </Typography.Title>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Hai quỹ MoMo do lead tài chính quản lý"
        description={
          <>
            <b>QR quỹ MoMo (có số tiền)</b> – khuyên dùng cho quỹ bán hàng: tải ảnh “QR góp quỹ” một lần, mỗi đơn tự có QR riêng kèm số tiền + mã đơn.
            <br />
            <b>Ảnh QR tĩnh</b> – dùng cho quỹ quyên góp: khách quét rồi tự nhập số tiền (góp bao nhiêu cũng được).
            <br />
            <b>VietQR ngân hàng</b> – khi nhận tiền vào tài khoản ngân hàng thường (nhập ngân hàng + số tài khoản).
          </>
        }
      />
      <Row gutter={[16, 16]}>
        {data && (['SALES', 'DONATION'] as FundType[]).map((f) => (
          <Col xs={24} xl={12} key={f}>
            <FundCard fund={f} value={data.funds[f]} />
          </Col>
        ))}
        <Col xs={24}>
          <Card title="Quy trình xác nhận chuyển khoản">
            <Space align="center">
              <Switch checked={!!data?.general.bankAutoConfirm} onChange={(v) => saveGeneral({ bankAutoConfirm: v })} />
              <span>
                <b>Tự xác nhận qua ngân hàng (GPM Pay)</b> – chờ tiền về là chính, chụp bill để dự phòng
              </span>
            </Space>
            <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
              Bật: màn thanh toán của nhân sự hiện <b>“Đang chờ tiền về”</b>. Tiền THẬT về tài khoản CLB, đúng mã đơn và đủ số tiền là đơn tự
              “Đã nhận tiền”. Khách đã chuyển mà tiền chưa về kịp → nhân sự bấm <b>“Chụp bill để giao hàng”</b>; tiền về sau tự khớp vào đúng đơn
              đó, không tính 2 lần. Đơn giao theo bill mà chưa thấy tiền về hiện ở “Tiền về tài khoản” để đối soát. Khoản khách ghi sai nội dung:
              admin khớp tay ở “Tiền về tài khoản”. (Bật hay tắt thì tiền về đúng mã đơn vẫn tự xác nhận – công tắc này chỉ đổi màn hình nhân sự.)
            </Typography.Paragraph>
            <Space align="center" style={{ opacity: data?.general.bankAutoConfirm ? 0.5 : 1 }}>
              <Switch
                checked={data?.general.requireBillForTransfer ?? true}
                disabled={!!data?.general.bankAutoConfirm}
                onChange={(v) => saveGeneral({ requireBillForTransfer: v })}
              />
              <span>Bắt buộc chụp ảnh bill trước khi xác nhận đơn chuyển khoản</span>
            </Space>
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
              {data?.general.bankAutoConfirm
                ? 'Không cần chỉnh khi đã bật tự xác nhận qua ngân hàng: nhân sự luôn phải có bill mới xác nhận tay được.'
                : data?.general.requireBillForTransfer === false
                  ? '⚠️ Đang tắt: nhân sự bấm “Xác nhận & giao hàng” được mà KHÔNG cần bill và chưa có tiền về – không nên để tắt.'
                  : 'Nhân sự chụp bill của khách là giao hàng; admin đối soát tiền vào quỹ sau ở “Đơn hàng & bill”.'}
            </Typography.Paragraph>
          </Card>
        </Col>
      </Row>
    </>
  );
}
