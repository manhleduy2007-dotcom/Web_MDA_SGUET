import { PlusOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Form, Input, InputNumber, Modal, Radio, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, get, post } from '../api/client';
import type { Donation, DonationType, Paginated } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts } from '../hooks/queries';
import { dateTime, money, moneyInput, PAYMENT_METHOD } from '../utils/format';

export default function DonationsPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: shifts = [] } = useCurrentShifts();
  const myShifts = isAdmin ? shifts : shifts.filter((s) => s.members.some((m) => m.userId === user?.id));

  const [page, setPage] = useState(1);
  const [type, setType] = useState<DonationType>();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const formType: DonationType = Form.useWatch('type', form) ?? 'MONEY';

  const params = { page, pageSize: 20, type, search: search || undefined };
  const { data, isFetching } = useQuery({
    queryKey: ['donations', params],
    queryFn: () => get<Paginated<Donation>>('/donations', params),
    placeholderData: (p) => p,
  });

  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await post('/donations', v);
      message.success('Đã ghi nhận quyên góp. Cảm ơn!');
      setOpen(false);
      form.resetFields();
      qc.invalidateQueries({ queryKey: ['donations'] });
      qc.invalidateQueries({ queryKey: ['shift'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Quyên góp
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
          Ghi nhận quyên góp
        </Button>
      </Row>
      <Card>
        <Space wrap style={{ marginBottom: 12 }}>
          <Input.Search placeholder="Tên người góp / đồ góp" allowClear onSearch={(v) => { setSearch(v.trim()); setPage(1); }} style={{ width: 260 }} />
          <Select
            allowClear
            placeholder="Loại"
            style={{ width: 140 }}
            value={type}
            onChange={(v) => { setType(v); setPage(1); }}
            options={[
              { value: 'MONEY', label: 'Tiền' },
              { value: 'ITEM', label: 'Đồ vật' },
            ]}
          />
        </Space>
        <Table<Donation>
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 800 }}
          pagination={{ current: page, pageSize: 20, total: data?.total, onChange: setPage }}
          columns={[
            { title: 'Thời gian', dataIndex: 'createdAt', render: dateTime },
            { title: 'Người góp', dataIndex: 'donorName', render: (v, d) => <>{v}{d.donorPhone && <div style={{ fontSize: 12, color: '#888' }}>{d.donorPhone}</div>}</> },
            {
              title: 'Nội dung',
              key: 'content',
              render: (_, d) =>
                d.type === 'MONEY' ? (
                  <>
                    <b>{money(d.amount)}</b> <Tag>{PAYMENT_METHOD[d.paymentMethod!]}</Tag>
                  </>
                ) : (
                  <>
                    <Tag color="purple">Đồ vật</Tag> {d.itemsDescription}
                  </>
                ),
            },
            { title: 'Ca', key: 'shift', render: (_, d) => (d.shift ? `#${d.shift.id} · ${d.shift.warehouse.name}` : '—') },
            { title: 'Ghi chú', dataIndex: 'note' },
            { title: 'Người nhận', dataIndex: ['createdBy', 'fullName'] },
          ]}
        />
      </Card>

      <Modal title="Ghi nhận quyên góp" open={open} onCancel={() => setOpen(false)} onOk={submit} okText="Lưu" confirmLoading={busy} destroyOnHidden>
        <Form form={form} layout="vertical" preserve={false} initialValues={{ type: 'MONEY', paymentMethod: 'CASH', shiftId: myShifts[0]?.id }}>
          <Form.Item name="shiftId" label="Ca trực" rules={[{ required: !isAdmin, message: 'Chọn ca trực' }]}>
            <Select allowClear={isAdmin} placeholder={isAdmin ? 'Không gắn ca' : 'Chọn ca'} options={myShifts.map((s) => ({ value: s.id, label: `#${s.id} · ${s.warehouse.name}` }))} />
          </Form.Item>
          <Form.Item name="donorName" label="Người quyên góp" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="donorPhone" label="SĐT">
            <Input maxLength={20} inputMode="tel" />
          </Form.Item>
          <Form.Item name="type" label="Loại">
            <Radio.Group optionType="button" buttonStyle="solid" options={[{ value: 'MONEY', label: 'Tiền' }, { value: 'ITEM', label: 'Đồ vật' }]} />
          </Form.Item>
          {formType === 'MONEY' ? (
            <Space.Compact block>
              <Form.Item name="amount" label="Số tiền" rules={[{ required: true, message: 'Nhập số tiền' }]} style={{ flex: 2 }}>
                <InputNumber style={{ width: '100%' }} min={1000} step={10000} inputMode="numeric" {...moneyInput} addonAfter="đ" />
              </Form.Item>
              <Form.Item name="paymentMethod" label="Hình thức" style={{ flex: 1 }}>
                <Select options={[{ value: 'CASH', label: 'Tiền mặt' }, { value: 'TRANSFER', label: 'Chuyển khoản' }]} />
              </Form.Item>
            </Space.Compact>
          ) : (
            <Form.Item name="itemsDescription" label="Đồ quyên góp" rules={[{ required: true, message: 'Mô tả đồ quyên góp' }]}>
              <Input.TextArea placeholder="VD: 10 áo ấm trẻ em, 5 đôi giày" maxLength={1000} autoSize={{ minRows: 2 }} />
            </Form.Item>
          )}
          <Form.Item name="note" label="Ghi chú">
            <Input maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
